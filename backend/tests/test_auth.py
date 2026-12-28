import pytest

from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.main import app
from app.db.session import Base, get_db
from app.db.models import User, EmailVerificationToken
from app.routes import auth as auth_module
from app.services import email_service
from app.core.verification import hash_verification_token


test_engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)

TestingSessionLocal = sessionmaker(
    bind=test_engine,
    autoflush=False,
    autocommit=False,
)


@pytest.fixture
def client(monkeypatch):
    Base.metadata.create_all(bind=test_engine)

    sent_tokens = []

    def fake_email(recipient, token):
        sent_tokens.append(token)
        return True

    monkeypatch.setattr(
        auth_module,
        "send_verification_email",
        fake_email,
    )

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as test_client:
        yield test_client, sent_tokens

    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=test_engine)


def signup_payload():
    return {
        "full_name": "Test User",
        "email": "test@example.com",
        "password": "SecurePass123",
        "confirm_password": "SecurePass123",
        "phone_number": None,
        "terms_accepted": True,
        "terms_version": "1.0",
    }


def register(client):
    response = client.post("/auth/signup", json=signup_payload())
    assert response.status_code == 201
    return response


def verify(client, token):
    return client.get("/auth/verify-email", params={"token": token})


def test_successful_signup(client):
    api, tokens = client
    response = register(api)

    assert response.json()["verification_required"] is True
    assert response.json()["email"] == "test@example.com"
    assert len(tokens) == 1

    db = TestingSessionLocal()
    try:
        user = db.query(User).filter_by(email="test@example.com").first()
        assert user is not None
        assert user.is_email_verified is False

        verification = db.query(EmailVerificationToken).first()
        assert verification.token_hash == hash_verification_token(tokens[0])
        assert verification.token_hash != tokens[0]
    finally:
        db.close()


def test_duplicate_email_rejected(client):
    api, _ = client
    register(api)

    response = api.post("/auth/signup", json=signup_payload())

    assert response.status_code == 409


def test_unverified_login_rejected(client):
    api, _ = client
    register(api)

    response = api.post(
        "/auth/login",
        json={
            "email": "test@example.com",
            "password": "SecurePass123",
        },
    )

    assert response.status_code == 403


def test_wrong_password_rejected(client):
    api, tokens = client
    register(api)
    verify(api, tokens[0])

    response = api.post(
        "/auth/login",
        json={
            "email": "test@example.com",
            "password": "WrongPassword123",
        },
    )

    assert response.status_code == 401


def test_successful_verification_and_login(client):
    api, tokens = client
    register(api)

    response = verify(api, tokens[0])
    assert response.status_code == 200

    login = api.post(
        "/auth/login",
        json={
            "email": "test@example.com",
            "password": "SecurePass123",
        },
    )

    assert login.status_code == 200
    assert login.json()["access_token"]


def test_verification_token_cannot_be_reused(client):
    api, tokens = client
    register(api)

    assert verify(api, tokens[0]).status_code == 200
    assert verify(api, tokens[0]).status_code == 400


def test_invalid_verification_token_rejected(client):
    api, _ = client
    register(api)

    response = verify(api, "invalid-token")

    assert response.status_code == 400


def test_expired_verification_token_rejected(client):
    api, tokens = client
    register(api)

    db = TestingSessionLocal()
    try:
        verification = db.query(EmailVerificationToken).first()
        verification.expires_at = datetime.now(timezone.utc) - timedelta(hours=1)
        db.commit()
    finally:
        db.close()

    response = verify(api, tokens[0])
    assert response.status_code == 400


def test_profile_requires_authentication(client):
    api, _ = client
    response = api.get("/auth/me")

    assert response.status_code == 401


def test_authenticated_profile(client):
    api, tokens = client
    register(api)
    verify(api, tokens[0])

    login = api.post(
        "/auth/login",
        json={
            "email": "test@example.com",
            "password": "SecurePass123",
        },
    )

    token = login.json()["access_token"]

    response = api.get(
        "/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    assert response.json()["email"] == "test@example.com"


def test_invalid_access_token_rejected(client):
    api, _ = client

    response = api.get(
        "/auth/me",
        headers={"Authorization": "Bearer invalid-token"},
    )

    assert response.status_code == 401

def test_resend_verification_for_unverified_user(client):
    test_client, sent_tokens = client
    register(test_client)

    response = test_client.post(
        "/auth/resend-verification",
        json={"email": "test@example.com"},
    )

    assert response.status_code == 200
    assert len(sent_tokens) == 2
    assert "If the account exists" in response.json()["message"]
    assert verify(test_client, sent_tokens[0]).status_code == 400
    assert verify(test_client, sent_tokens[1]).status_code == 200

    login = test_client.post(
        "/auth/login",
        json={"email": "test@example.com", "password": "SecurePass123"},
    )
    assert login.status_code == 200
    assert login.json()["access_token"]


def test_resend_delivery_refusal_returns_503_and_keeps_old_link(client, monkeypatch):
    test_client, sent_tokens = client
    register(test_client)
    original_token = sent_tokens[0]
    monkeypatch.setattr(auth_module, "send_verification_email", lambda *_: False)

    response = test_client.post(
        "/auth/resend-verification",
        json={"email": "test@example.com"},
    )

    assert response.status_code == 503
    assert verify(test_client, original_token).status_code == 200


def test_resend_verification_does_not_reveal_unknown_email(client):
    test_client, sent_tokens = client

    response = test_client.post(
        "/auth/resend-verification",
        json={"email": "unknown@example.com"},
    )

    assert response.status_code == 200
    assert "If the account exists" in response.json()["message"]
    assert len(sent_tokens) == 0


def test_resend_verification_for_verified_user(client):
    test_client, sent_tokens = client
    register(test_client)

    raw_token = sent_tokens[0]
    verify(test_client, raw_token)

    response = test_client.post(
        "/auth/resend-verification",
        json={"email": "test@example.com"},
    )

    assert response.status_code == 200
    assert len(sent_tokens) == 1


def test_verification_email_uses_configured_frontend_origin(monkeypatch):
    frontend_url = "http://localhost:5173"
    token = "test-verification-token"
    sent_messages = []

    monkeypatch.setattr(email_service.settings, "SMTP_HOST", "smtp.example.test")
    monkeypatch.setattr(email_service.settings, "SMTP_PORT", 587)
    monkeypatch.setattr(email_service.settings, "SMTP_USERNAME", "sender@example.test")
    monkeypatch.setattr(email_service.settings, "SMTP_PASSWORD", "test-password")
    monkeypatch.setattr(email_service.settings, "SMTP_FROM_EMAIL", "sender@example.test")
    monkeypatch.setattr(email_service.settings, "FRONTEND_URL", frontend_url)

    class FakeSMTP:
        def __init__(self, host, port):
            assert host == "smtp.example.test"
            assert port == 587

        def __enter__(self):
            return self

        def __exit__(self, *_):
            return False

        def starttls(self):
            pass

        def login(self, username, password):
            assert username == "sender@example.test"
            assert password == "test-password"

        def send_message(self, message):
            sent_messages.append(message)
            return {}

    monkeypatch.setattr(email_service.smtplib, "SMTP", FakeSMTP)

    assert email_service.send_verification_email("user@example.test", token) is True
    assert f"{frontend_url}/verify-email?token={token}" in sent_messages[0].get_content()


def test_verification_email_reports_refused_recipient(monkeypatch):
    for name, value in {
        "SMTP_HOST": "smtp.example.test",
        "SMTP_PORT": 587,
        "SMTP_USERNAME": "sender@example.test",
        "SMTP_PASSWORD": "test-password",
        "SMTP_FROM_EMAIL": "sender@example.test",
        "FRONTEND_URL": "http://localhost:5173",
    }.items():
        monkeypatch.setattr(email_service.settings, name, value)

    class RefusingSMTP:
        def __init__(self, *_):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_):
            return False

        def starttls(self):
            pass

        def login(self, *_):
            pass

        def send_message(self, _message):
            return {"user@example.test": (550, b"recipient refused")}

    monkeypatch.setattr(email_service.smtplib, "SMTP", RefusingSMTP)

    assert email_service.send_verification_email(
        "user@example.test", "test-verification-token"
    ) is False
