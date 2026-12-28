import smtplib
from email.message import EmailMessage

from app.core.config import settings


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

    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT) as server:
        server.starttls()
        server.login(
            settings.SMTP_USERNAME,
            settings.SMTP_PASSWORD,
        )
        refused_recipients = server.send_message(message)

    return not refused_recipients
