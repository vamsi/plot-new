"""Email service for sending verification codes via Resend."""
import logging
import resend

from app.core.config import settings

logger = logging.getLogger(__name__)


def send_verification_code(email: str, code: str) -> bool:
    """Send a verification code email. Returns True on success, False on failure."""
    if not settings.RESEND_API_KEY:
        print(f"\n{'='*50}")
        print(f"  VERIFICATION CODE for {email}: {code}")
        print(f"{'='*50}\n")
        return True

    resend.api_key = settings.RESEND_API_KEY

    try:
        resend.Emails.send({
            "from": settings.EMAIL_FROM,
            "to": [email],
            "subject": f"{code} is your Plot verification code",
            "html": (
                f'<div style="font-family: -apple-system, BlinkMacSystemFont, sans-serif; max-width: 400px; margin: 0 auto; padding: 40px 20px;">'
                f'<h2 style="margin: 0 0 8px; font-size: 20px; font-weight: 600;">Your verification code</h2>'
                f'<p style="margin: 0 0 24px; color: #6b7280; font-size: 14px;">Enter this code to sign in to Plot.</p>'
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


def send_proactive_notification(to_email: str, user_name: str, title: str, body: str, action_label: str, action_url: str) -> bool:
    """Send a proactive AI notification email. Returns True on success."""
    if not settings.RESEND_API_KEY:
        logger.info("PROACTIVE NOTIFICATION for %s — %s: %s", to_email, title, body)
        return True

    resend.api_key = settings.RESEND_API_KEY
    full_url = f"{settings.FRONTEND_URL}{action_url}" if action_url.startswith("/") else action_url

    try:
        resend.Emails.send({
            "from": settings.EMAIL_FROM,
            "to": [to_email],
            "subject": title,
            "html": (
                f'<div style="font-family: -apple-system, BlinkMacSystemFont, sans-serif; max-width: 480px; margin: 0 auto; padding: 40px 20px;">'
                f'<p style="margin: 0 0 4px; color: #9ca3af; font-size: 12px;">Plot AI Assistant</p>'
                f'<h2 style="margin: 0 0 16px; font-size: 18px; font-weight: 600;">{title}</h2>'
                f'<p style="margin: 0 0 24px; color: #374151; font-size: 14px; line-height: 1.6;">{body}</p>'
                f'<a href="{full_url}" style="display: inline-block; background: #2563EB; color: #fff; '
                f'padding: 10px 24px; border-radius: 8px; text-decoration: none; font-size: 14px; font-weight: 500;">'
                f'{action_label}</a>'
                f'<p style="margin: 24px 0 0; color: #9ca3af; font-size: 11px;">'
                f'This is an automated suggestion from your Plot AI assistant. '
                f'<a href="{settings.FRONTEND_URL}/settings" style="color: #6b7280;">Manage notifications</a></p>'
                f'</div>'
            ),
        })
        return True
    except Exception as e:
        logger.error(f"Failed to send proactive notification to {to_email}: {e}")
        return False


def send_collaborator_invite(to_email: str, inviter_name: str, plot_name: str, plot_url: str) -> bool:
    """Send a collaborator invite email. Returns True on success, False on failure."""
    if not settings.RESEND_API_KEY:
        logger.warning("RESEND_API_KEY not set — logging invite to console")
        logger.info("COLLABORATOR INVITE for %s — Plot: %s, From: %s", to_email, plot_name, inviter_name)
        return True

    resend.api_key = settings.RESEND_API_KEY

    try:
        resend.Emails.send({
            "from": settings.EMAIL_FROM,
            "to": [to_email],
            "subject": f'{inviter_name} shared "{plot_name}" with you on Plot',
            "html": (
                f'<div style="font-family: -apple-system, BlinkMacSystemFont, sans-serif; max-width: 480px; margin: 0 auto; padding: 40px 20px;">'
                f'<h2 style="margin: 0 0 8px; font-size: 20px; font-weight: 600;">You\'ve been invited to a plot</h2>'
                f'<p style="margin: 0 0 24px; color: #6b7280; font-size: 14px;">'
                f'{inviter_name} shared <strong>{plot_name}</strong> with you on Plot.</p>'
                f'<a href="{plot_url}" style="display: inline-block; background: #2563EB; color: #fff; '
                f'padding: 10px 24px; border-radius: 6px; text-decoration: none; font-size: 14px; font-weight: 500;">'
                f'Open Plot</a>'
                f'<p style="margin: 24px 0 0; color: #9ca3af; font-size: 12px;">'
                f'If you don\'t have a Plot account yet, you\'ll be able to sign up and access the plot.</p>'
                f'</div>'
            ),
        })
        return True
    except Exception as e:
        logger.error(f"Failed to send collaborator invite email to {to_email}: {e}")
        return False
