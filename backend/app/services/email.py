"""Email service for sending verification codes via Resend."""
import logging
import resend

from app.core.config import settings

logger = logging.getLogger(__name__)


def send_verification_code(email: str, code: str) -> bool:
    """Send a verification code email. Returns True on success, False on failure."""
    if not settings.RESEND_API_KEY:
        logger.warning("RESEND_API_KEY not set — printing code to console")
        print(f"\n{'='*50}")
        print(f"VERIFICATION CODE for {email}: {code}")
        print(f"{'='*50}\n")
        return True

    resend.api_key = settings.RESEND_API_KEY

    try:
        resend.Emails.send({
            "from": settings.EMAIL_FROM,
            "to": [email],
            "subject": f"{code} is your Plane verification code",
            "html": (
                f'<div style="font-family: -apple-system, BlinkMacSystemFont, sans-serif; max-width: 400px; margin: 0 auto; padding: 40px 20px;">'
                f'<h2 style="margin: 0 0 8px; font-size: 20px; font-weight: 600;">Your verification code</h2>'
                f'<p style="margin: 0 0 24px; color: #6b7280; font-size: 14px;">Enter this code to sign in to Plane.</p>'
                f'<div style="background: #f3f4f6; border-radius: 8px; padding: 20px; text-align: center; margin-bottom: 24px;">'
                f'<span style="font-size: 32px; font-weight: 700; letter-spacing: 6px; font-family: monospace;">{code}</span>'
                f'</div>'
                f'<p style="margin: 0; color: #9ca3af; font-size: 12px;">This code expires in 10 minutes. If you didn\'t request this, ignore this email.</p>'
                f'</div>'
            ),
        })
        return True
    except Exception as e:
        logger.error(f"Failed to send verification email to {email}: {e}")
        return False
