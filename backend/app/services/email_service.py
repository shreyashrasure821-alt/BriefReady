
import json
from urllib.request import Request, urlopen

from app.core.config import settings


RESEND_API_URL = "https://api.resend.com/emails"
REQUEST_TIMEOUT = 20


def _send_email(recipient: str, subject: str, content: str) -> bool:
    api_key = settings.RESEND_API_KEY

    if not api_key:
        raise RuntimeError("Resend API configuration is incomplete")

    payload = {
        "from": settings.SMTP_FROM_EMAIL,
        "to": [recipient],
        "subject": subject,
        "text": content,
    }

    request = Request(
        RESEND_API_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={
    "Authorization": f"Bearer {api_key}",
    "Content-Type": "application/json",
    "Accept": "application/json",
    "User-Agent": "BriefReady/1.0",
},
        method="POST",
    )

    with urlopen(request, timeout=REQUEST_TIMEOUT) as response:
        return response.status in (200, 201)


def send_verification_email(
    recipient: str,
    verification_token: str,
) -> bool:
    verification_url = (
        f"{settings.FRONTEND_URL.rstrip('/')}"
        f"/verify-email?token={verification_token}"
    )

    content = f"""
Welcome to BriefReady!

Please verify your email address using the link below:

{verification_url}

This verification link expires in 24 hours.

If you did not create this account, you can ignore this email.
"""

    return _send_email(
        recipient,
        "Verify your BriefReady account",
        content,
    )


def send_password_reset_email(
    recipient: str,
    reset_token: str,
) -> bool:
    reset_url = (
        f"{settings.FRONTEND_URL.rstrip('/')}"
        f"/reset-password?token={reset_token}"
    )

    content = (
        "A password reset was requested for your BriefReady account.\n\n"
        f"Reset your password using this link:\n{reset_url}\n\n"
        "This link expires in 30 minutes. "
        "If you did not request this, ignore this email.\n"
    )

    return _send_email(
        recipient,
        "Reset your BriefReady password",
        content,
    )
