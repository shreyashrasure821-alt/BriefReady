import smtplib
import ssl
from email.message import EmailMessage

from app.core.config import settings


SMTP_TIMEOUT = 15


def send_verification_email(
    recipient: str,
    verification_token: str,
) -> bool:
    required = [
        settings.SMTP_HOST,
        settings.SMTP_USERNAME,
        settings.SMTP_PASSWORD,
        settings.SMTP_FROM_EMAIL,
    ]

    if not all(required):
        raise RuntimeError("SMTP email configuration is incomplete")

    verification_url = (
        f"{settings.FRONTEND_URL.rstrip('/')}"
        f"/verify-email?token={verification_token}"
    )

    message = EmailMessage()
    message["Subject"] = "Verify your BriefReady account"
    message["From"] = settings.SMTP_FROM_EMAIL
    message["To"] = recipient

    message.set_content(
        f"""
Welcome to BriefReady!

Please verify your email address using the link below:

{verification_url}

This verification link expires in 24 hours.

If you did not create this account, you can ignore this email.
"""
    )

    tls_context = ssl.create_default_context()

    with smtplib.SMTP(
        settings.SMTP_HOST,
        settings.SMTP_PORT,
        timeout=SMTP_TIMEOUT,
    ) as server:
        server.starttls(context=tls_context)
        server.login(
            settings.SMTP_USERNAME,
            settings.SMTP_PASSWORD,
        )
        refused_recipients = server.send_message(message)

    return not refused_recipients


def send_password_reset_email(
    recipient: str,
    reset_token: str,
) -> bool:
    required = [
        settings.SMTP_HOST,
        settings.SMTP_USERNAME,
        settings.SMTP_PASSWORD,
        settings.SMTP_FROM_EMAIL,
    ]

    if not all(required):
        raise RuntimeError("SMTP email configuration is incomplete")

    reset_url = (
        f"{settings.FRONTEND_URL.rstrip('/')}"
        f"/reset-password?token={reset_token}"
    )

    message = EmailMessage()
    message["Subject"] = "Reset your BriefReady password"
    message["From"] = settings.SMTP_FROM_EMAIL
    message["To"] = recipient

    message.set_content(
        "A password reset was requested for your BriefReady account.\n\n"
        f"Reset your password using this link:\n{reset_url}\n\n"
        "This link expires in 30 minutes. "
        "If you did not request this, ignore this email.\n"
    )

    tls_context = ssl.create_default_context()

    with smtplib.SMTP(
        settings.SMTP_HOST,
        settings.SMTP_PORT,
        timeout=SMTP_TIMEOUT,
    ) as server:
        server.starttls(context=tls_context)
        server.login(
            settings.SMTP_USERNAME,
            settings.SMTP_PASSWORD,
        )
        refused_recipients = server.send_message(message)

    return not refused_recipients