import jwt

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.db.models import RefreshSession, User
from app.core.tokens import decode_access_token
from app.core.verification import is_token_expired


oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")


def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> User:

    credentials_error = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired authentication token",
        headers={"WWW-Authenticate": "Bearer"},
    )

    try:
        payload = decode_access_token(token)
        user_id = int(payload.get("sub", ""))
        session_id = int(payload.get("sid", ""))

        if payload.get("type") != "access":
            raise credentials_error

    except (jwt.InvalidTokenError, ValueError, TypeError):
        raise credentials_error

    user = db.get(User, user_id)
    auth_session = db.get(RefreshSession, session_id)

    if (
        user is None
        or not user.is_active
        or not user.is_email_verified
        or auth_session is None
        or auth_session.user_id != user.id
        or auth_session.revoked_at is not None
        or is_token_expired(auth_session.expires_at)
    ):
        raise credentials_error

    return user
