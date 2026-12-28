from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.core.security import hash_password, verify_password
from app.core.tokens import create_access_token
from app.core.verification import (
    generate_verification_token,
    hash_verification_token,
    get_verification_expiry,
    is_token_expired,
)
from app.db.models import User, EmailVerificationToken
from app.db.session import get_db
from app.schemas.auth import (
    LoginRequest,
    SignupRequest,
    SignupResponse,
    ResendVerificationRequest,
    TokenResponse,
    UserResponse,
)
from app.services.email_service import send_verification_email

router = APIRouter(prefix="/auth", tags=["Authentication"])

@router.post("/resend-verification")
def resend_verification(
    data: ResendVerificationRequest,
    db: Session = Depends(get_db),
):
    email = str(data.email).lower().strip()
    generic_response = {
        "message": "If the account exists and is unverified, a verification email will be sent."
    }

    user = db.query(User).filter(User.email == email).first()

    if not user or not user.is_active or user.is_email_verified:
        return generic_response

    raw_token = generate_verification_token()

    verification = EmailVerificationToken(
        user_id=user.id,
        token_hash=hash_verification_token(raw_token),
        expires_at=get_verification_expiry(),
    )

    db.add(verification)
    db.commit()

    try:
        delivered = send_verification_email(user.email, raw_token)
    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Email delivery failed. Please retry later.",
        )

    if not delivered:
        raise HTTPException(
            status_code=503,
            detail="Email delivery failed. Please retry later.",
        )

    # Expire previous links only after the replacement email is accepted.
    db.query(EmailVerificationToken).filter(
        EmailVerificationToken.user_id == user.id,
        EmailVerificationToken.id != verification.id,
        EmailVerificationToken.used_at.is_(None),
    ).update(
        {"used_at": datetime.now(timezone.utc)},
        synchronize_session=False,
    )
    db.commit()

    return generic_response

@router.post(
    "/signup",
    response_model=SignupResponse,
    status_code=status.HTTP_201_CREATED,
)
def signup(data: SignupRequest, db: Session = Depends(get_db)):
    email = str(data.email).lower().strip()

    if db.query(User).filter(User.email == email).first():
        raise HTTPException(
            status_code=409,
            detail="An account with this email already exists",
        )

    raw_token = generate_verification_token()

    user = User(
        full_name=data.full_name.strip(),
        email=email,
        password_hash=hash_password(data.password.get_secret_value()),
        phone_number=data.phone_number,
        is_email_verified=False,
        terms_accepted=True,
        terms_version=data.terms_version,
        terms_accepted_at=datetime.now(timezone.utc),
    )

    db.add(user)
    db.flush()

    verification = EmailVerificationToken(
        user_id=user.id,
        token_hash=hash_verification_token(raw_token),
        expires_at=get_verification_expiry(),
    )

    db.add(verification)
    db.commit()

    try:
        delivered = send_verification_email(email, raw_token)
    except Exception:
        # Account and hashed token remain stored.
        # A resend-verification endpoint will handle delivery retries.
        raise HTTPException(
            status_code=503,
            detail="Account created, but verification email delivery failed. Please retry verification.",
        )

    if not delivered:
        raise HTTPException(
            status_code=503,
            detail="Account created, but verification email delivery failed. Please retry verification.",
        )

    return SignupResponse(
        message="Account created. Check your email to verify your account.",
        email=email,
    )


@router.get("/verify-email")
def verify_email(token: str, db: Session = Depends(get_db)):
    token_hash = hash_verification_token(token)

    verification = (
        db.query(EmailVerificationToken)
        .filter(
            EmailVerificationToken.token_hash == token_hash,
            EmailVerificationToken.used_at.is_(None),
        )
        .with_for_update()
        .first()
    )

    if not verification or is_token_expired(verification.expires_at):
        raise HTTPException(
            status_code=400,
            detail="Verification link is invalid or expired",
        )

    user = db.get(User, verification.user_id)

    if not user or not user.is_active:
        raise HTTPException(status_code=400, detail="Account unavailable")

    user.is_email_verified = True
    verification.used_at = datetime.now(timezone.utc)

    db.commit()

    return {"message": "Email verified successfully. You can now log in."}


@router.post("/login", response_model=TokenResponse)
def login(data: LoginRequest, db: Session = Depends(get_db)):
    email = str(data.email).lower().strip()
    user = db.query(User).filter(User.email == email).first()

    if not user or not verify_password(
        data.password.get_secret_value(),
        user.password_hash,
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    if not user.is_active:
        raise HTTPException(status_code=403, detail="This account is inactive")

    if not user.is_email_verified:
        raise HTTPException(
            status_code=403,
            detail="Please verify your email before logging in",
        )

    token = create_access_token(user.id)

    return TokenResponse(
        access_token=token,
        user=UserResponse.model_validate(user),
    )


@router.get("/me", response_model=UserResponse)
def get_profile(current_user: User = Depends(get_current_user)):
    return current_user
