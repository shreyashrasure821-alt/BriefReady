
from datetime import datetime, timedelta, timezone
import logging
from urllib.error import HTTPError

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.core.security import hash_password, verify_password
from app.core.config import settings
from app.core.rate_limit import enforce_rate_limit
from app.core.tokens import (
    create_access_token,
    create_refresh_token,
    hash_refresh_token,
    refresh_expiry,
)
from app.core.verification import (
    generate_verification_token,
    hash_verification_token,
    get_verification_expiry,
    is_token_expired,
)
from app.db.models import (
    Brief,
    EmailVerificationToken,
    PasswordResetToken,
    RefreshSession,
    User,
)
from app.db.session import get_db
from app.schemas.auth import (
    LoginRequest,
    SignupRequest,
    SignupResponse,
    ResendVerificationRequest,
    ForgotPasswordRequest,
    ResetPasswordRequest,
    ProfileUpdateRequest,
    PasswordChangeRequest,
    AccountDeleteRequest,
    TokenResponse,
    UserResponse,
)
from app.services.email_service import (
    send_password_reset_email,
    send_verification_email,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])
logger = logging.getLogger(__name__)


def set_refresh_cookie(
    response: Response,
    token: str,
    expires_at,
    persistent: bool = False,
):
    max_age = (
        max(
            0,
            int(
                (
                    expires_at - datetime.now(timezone.utc)
                ).total_seconds()
            ),
        )
        if persistent
        else None
    )

    response.set_cookie(
        key=settings.REFRESH_TOKEN_COOKIE,
        value=token,
        max_age=max_age,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        path="/auth",
    )


def revoke_user_sessions(db: Session, user_id: int) -> None:
    db.query(RefreshSession).filter(
        RefreshSession.user_id == user_id,
        RefreshSession.revoked_at.is_(None),
    ).update(
        {"revoked_at": datetime.now(timezone.utc)},
        synchronize_session=False,
    )


# ============================================================
# EMAIL VERIFICATION HELPER
# ============================================================

def issue_verification_email(
    db: Session,
    user: User,
) -> bool:
    raw_token = generate_verification_token()

    verification = EmailVerificationToken(
        user_id=user.id,
        token_hash=hash_verification_token(raw_token),
        expires_at=get_verification_expiry(),
    )

    db.add(verification)
    db.commit()
    db.refresh(verification)

    try:
        delivered = send_verification_email(
            user.email,
            raw_token,
        )

    except HTTPError as exc:
        error_body = exc.read().decode("utf-8", errors="replace")

        logger.warning(
            "Resend API rejected email (status=%s, response=%s)",
            exc.code,
            error_body[:1000],
        )

        raise HTTPException(
            status_code=503,
            detail="Email delivery failed. Please retry later.",
        ) from exc

    except Exception as exc:
        logger.warning(
            "Verification email delivery failed (error_type=%s)",
            type(exc).__name__,
        )

        raise HTTPException(
            status_code=503,
            detail="Email delivery failed. Please retry later.",
        ) from exc

    if not delivered:
        logger.warning(
            "Verification email was refused by SMTP"
        )

        raise HTTPException(
            status_code=503,
            detail="Email delivery failed. Please retry later.",
        )

    # Invalidate only older tokens after successful email acceptance.
    db.query(EmailVerificationToken).filter(
        EmailVerificationToken.user_id == user.id,
        EmailVerificationToken.id < verification.id,
        EmailVerificationToken.used_at.is_(None),
    ).update(
        {"used_at": datetime.now(timezone.utc)},
        synchronize_session=False,
    )

    db.commit()

    return True


# ============================================================
# RESEND VERIFICATION
# ============================================================

@router.post("/resend-verification")
def resend_verification(
    data: ResendVerificationRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    enforce_rate_limit(
        db,
        request,
        "resend-verification",
        5,
    )

    email = str(data.email).lower().strip()

    generic_response = {
        "message": (
            "If the account exists and is unverified, "
            "a verification email will be sent."
        )
    }

    user = db.query(User).filter(
        User.email == email
    ).first()

    if (
        not user
        or not user.is_active
        or user.is_email_verified
    ):
        return generic_response

    issue_verification_email(db, user)

    return generic_response


# ============================================================
# SIGNUP
# ============================================================

@router.post(
    "/signup",
    response_model=SignupResponse,
    status_code=status.HTTP_201_CREATED,
)
def signup(
    data: SignupRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    enforce_rate_limit(
        db,
        request,
        "signup",
        5,
    )

    email = str(data.email).lower().strip()

    existing_user = db.query(User).filter(
        User.email == email
    ).first()

    # Existing account handling
    if existing_user:

        # Resend only for active, unverified accounts.
        if (
            existing_user.is_active
            and not existing_user.is_email_verified
        ):
            try:
                issue_verification_email(
                    db,
                    existing_user,
                )

            except HTTPException as exc:
                logger.warning(
                    "Existing account verification resend failed "
                    "(status_code=%s)",
                    exc.status_code,
                )

        return SignupResponse(
            message=(
                "If this address can receive account setup "
                "instructions, they will be sent."
            ),
            email=email,
        )

    # Create new account
    user = User(
        full_name=data.full_name.strip(),
        email=email,
        password_hash=hash_password(
            data.password.get_secret_value()
        ),
        phone_number=data.phone_number,
        is_email_verified=False,
        terms_accepted=data.terms_accepted,
        terms_version=data.terms_version,
        terms_accepted_at=datetime.now(timezone.utc),
        privacy_accepted=data.privacy_accepted,
        privacy_version=data.privacy_version,
        privacy_accepted_at=datetime.now(timezone.utc),
    )

    db.add(user)
    db.commit()
    db.refresh(user)

    # Send verification email
    try:
        issue_verification_email(
            db,
            user,
        )

    except HTTPException as exc:
        raise HTTPException(
            status_code=503,
            detail=(
                "Account created, but verification email "
                "delivery failed. Please retry verification."
            ),
        ) from exc

    return SignupResponse(
        message=(
            "Account created. Check your email "
            "to verify your account."
        ),
        email=email,
    )


# ============================================================
# VERIFY EMAIL
# ============================================================

@router.get("/verify-email")
def verify_email(
    token: str,
    db: Session = Depends(get_db),
):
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

    if (
        not verification
        or is_token_expired(verification.expires_at)
    ):
        raise HTTPException(
            status_code=400,
            detail="Verification link is invalid or expired",
        )

    user = db.get(
        User,
        verification.user_id,
    )

    if not user or not user.is_active:
        raise HTTPException(
            status_code=400,
            detail="Account unavailable",
        )

    user.is_email_verified = True
    verification.used_at = datetime.now(timezone.utc)

    db.commit()

    return {
        "message": (
            "Email verified successfully. "
            "You can now log in."
        )
    }


# ============================================================
# LOGIN
# ============================================================

@router.post(
    "/login",
    response_model=TokenResponse,
)
def login(
    data: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    enforce_rate_limit(
        db,
        request,
        "login",
        8,
    )

    email = str(data.email).lower().strip()

    user = db.query(User).filter(
        User.email == email
    ).first()

    if not user or not verify_password(
        data.password.get_secret_value(),
        user.password_hash,
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    if not user.is_active:
        raise HTTPException(
            status_code=403,
            detail="This account is inactive",
        )

    if not user.is_email_verified:
        raise HTTPException(
            status_code=403,
            detail="Please verify your email before logging in",
        )

    refresh_token = create_refresh_token()
    expires_at = refresh_expiry(data.remember_me)

    auth_session = RefreshSession(
        user_id=user.id,
        token_hash=hash_refresh_token(refresh_token),
        expires_at=expires_at,
    )

    db.add(auth_session)
    db.commit()
    db.refresh(auth_session)

    set_refresh_cookie(
        response,
        refresh_token,
        expires_at,
        data.remember_me,
    )

    return TokenResponse(
        access_token=create_access_token(
            user.id,
            auth_session.id,
        ),
        user=UserResponse.model_validate(user),
    )


# ============================================================
# CURRENT USER PROFILE
# ============================================================

@router.get(
    "/me",
    response_model=UserResponse,
)
def get_profile(
    current_user: User = Depends(get_current_user),
):
    return current_user


# ============================================================
# REFRESH SESSION
# ============================================================

@router.post(
    "/refresh",
    response_model=TokenResponse,
)
def refresh_session(
    response: Response,
    refresh_token: str | None = Cookie(
        default=None,
        alias=settings.REFRESH_TOKEN_COOKIE,
    ),
    db: Session = Depends(get_db),
):
    if not refresh_token:
        raise HTTPException(
            status_code=401,
            detail="Session expired. Please sign in again.",
        )

    session = db.query(RefreshSession).filter(
        RefreshSession.token_hash
        == hash_refresh_token(refresh_token),
        RefreshSession.revoked_at.is_(None),
    ).first()

    if not session or is_token_expired(session.expires_at):
        response.delete_cookie(
            settings.REFRESH_TOKEN_COOKIE,
            path="/auth",
            secure=settings.COOKIE_SECURE,
            httponly=True,
            samesite=settings.COOKIE_SAMESITE,
        )

        raise HTTPException(
            status_code=401,
            detail="Session expired. Please sign in again.",
        )

    user = db.get(
        User,
        session.user_id,
    )

    if (
        not user
        or not user.is_active
        or not user.is_email_verified
    ):
        session.revoked_at = datetime.now(timezone.utc)
        db.commit()

        response.delete_cookie(
            settings.REFRESH_TOKEN_COOKIE,
            path="/auth",
            secure=settings.COOKIE_SECURE,
            httponly=True,
            samesite=settings.COOKIE_SAMESITE,
        )

        raise HTTPException(
            status_code=401,
            detail="Session expired. Please sign in again.",
        )

    expires_at = session.expires_at

    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(
            tzinfo=timezone.utc
        )

    persistent = (
        expires_at - datetime.now(timezone.utc)
        > timedelta(days=1)
    )

    rotated = create_refresh_token()

    session.token_hash = hash_refresh_token(rotated)

    db.commit()

    set_refresh_cookie(
        response,
        rotated,
        expires_at,
        persistent,
    )

    return TokenResponse(
        access_token=create_access_token(
            user.id,
            session.id,
        ),
        user=UserResponse.model_validate(user),
    )


# ============================================================
# LOGOUT
# ============================================================

@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
)
def logout(
    response: Response,
    refresh_token: str | None = Cookie(
        default=None,
        alias=settings.REFRESH_TOKEN_COOKIE,
    ),
    db: Session = Depends(get_db),
):
    if refresh_token:
        session = db.query(RefreshSession).filter(
            RefreshSession.token_hash
            == hash_refresh_token(refresh_token),
            RefreshSession.revoked_at.is_(None),
        ).first()

        if session:
            session.revoked_at = datetime.now(timezone.utc)
            db.commit()

    response.delete_cookie(
        settings.REFRESH_TOKEN_COOKIE,
        path="/auth",
        secure=settings.COOKIE_SECURE,
        httponly=True,
        samesite=settings.COOKIE_SAMESITE,
    )

    response.status_code = status.HTTP_204_NO_CONTENT

    return response


# ============================================================
# FORGOT PASSWORD
# ============================================================

@router.post("/forgot-password")
def forgot_password(
    data: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    enforce_rate_limit(
        db,
        request,
        "forgot-password",
        5,
    )

    email = str(data.email).lower().strip()

    user = db.query(User).filter(
        User.email == email
    ).first()

    generic = {
        "message": (
            "If the account is eligible, "
            "password reset instructions will be sent."
        )
    }

    if (
        not user
        or not user.is_active
        or not user.is_email_verified
    ):
        return generic

    raw_token = generate_verification_token()

    db.query(PasswordResetToken).filter(
        PasswordResetToken.user_id == user.id,
        PasswordResetToken.used_at.is_(None),
    ).update(
        {"used_at": datetime.now(timezone.utc)},
        synchronize_session=False,
    )

    reset = PasswordResetToken(
        user_id=user.id,
        token_hash=hash_verification_token(raw_token),
        expires_at=(
            datetime.now(timezone.utc)
            + timedelta(
                minutes=settings.PASSWORD_RESET_EXPIRE_MINUTES
            )
        ),
    )

    db.add(reset)
    db.commit()

    try:
        delivered = send_password_reset_email(
            user.email,
            raw_token,
        )

    except Exception as exc:
        logger.warning(
            "Password reset email delivery failed "
            "(error_type=%s)",
            type(exc).__name__,
        )
        return generic

    if not delivered:
        logger.warning(
            "Password reset email was refused by SMTP"
        )

    return generic


# ============================================================
# RESET PASSWORD
# ============================================================

@router.post("/reset-password")
def reset_password(
    data: ResetPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    enforce_rate_limit(
        db,
        request,
        "reset-password",
        8,
    )

    reset = db.query(PasswordResetToken).filter(
        PasswordResetToken.token_hash
        == hash_verification_token(data.token),
        PasswordResetToken.used_at.is_(None),
    ).first()

    if not reset or is_token_expired(reset.expires_at):
        raise HTTPException(
            status_code=400,
            detail="Password reset link is invalid or expired",
        )

    user = db.get(
        User,
        reset.user_id,
    )

    if not user or not user.is_active:
        raise HTTPException(
            status_code=400,
            detail="Password reset link is invalid or expired",
        )

    user.password_hash = hash_password(
        data.password.get_secret_value()
    )

    reset.used_at = datetime.now(timezone.utc)

    revoke_user_sessions(
        db,
        user.id,
    )

    db.commit()

    return {
        "message": (
            "Password updated. Sign in with your new password."
        )
    }


# ============================================================
# UPDATE PROFILE
# ============================================================

@router.patch(
    "/me",
    response_model=UserResponse,
)
def update_profile(
    data: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    current_user.full_name = data.full_name.strip()

    current_user.phone_number = (
        data.phone_number.strip()
        if data.phone_number
        else None
    )

    db.commit()
    db.refresh(current_user)

    return current_user


# ============================================================
# CHANGE PASSWORD
# ============================================================

@router.post("/change-password")
def change_password(
    data: PasswordChangeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(
        data.current_password.get_secret_value(),
        current_user.password_hash,
    ):
        raise HTTPException(
            status_code=400,
            detail="Current password is incorrect",
        )

    current_user.password_hash = hash_password(
        data.password.get_secret_value()
    )

    revoke_user_sessions(
        db,
        current_user.id,
    )

    db.commit()

    return {
        "message": (
            "Password changed. "
            "Please sign in again on your devices."
        )
    }


# ============================================================
# DELETE ACCOUNT
# ============================================================

@router.delete(
    "/me",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_account(
    data: AccountDeleteRequest,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(
        data.password.get_secret_value(),
        current_user.password_hash,
    ):
        raise HTTPException(
            status_code=400,
            detail="Password is incorrect",
        )

    for model in (
        Brief,
        RefreshSession,
        PasswordResetToken,
        EmailVerificationToken,
    ):
        db.query(model).filter(
            model.user_id == current_user.id
        ).delete(
            synchronize_session=False
        )

    db.delete(current_user)
    db.commit()

    response.delete_cookie(
        settings.REFRESH_TOKEN_COOKIE,
        path="/auth",
        secure=settings.COOKIE_SECURE,
        httponly=True,
        samesite=settings.COOKIE_SAMESITE,
    )

    response.status_code = status.HTTP_204_NO_CONTENT

    return response
