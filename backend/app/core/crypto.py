"""
Token encryption utilities using Fernet symmetric encryption.
Used for encrypting OAuth tokens at rest in the database.
"""

import logging
import warnings

from cryptography.fernet import Fernet

from app.core.config import settings

logger = logging.getLogger(__name__)

_fernet: Fernet | None = None


def _get_fernet() -> Fernet:
    """Lazy-init Fernet instance from settings or auto-generated key."""
    global _fernet
    if _fernet is not None:
        return _fernet

    key = settings.ENCRYPTION_KEY
    if not key:
        key = Fernet.generate_key().decode()
        warnings.warn(
            "ENCRYPTION_KEY not set — using auto-generated key. "
            "OAuth tokens will NOT survive server restarts. "
            "Set ENCRYPTION_KEY env var for production.",
            UserWarning,
        )
        logger.warning("ENCRYPTION_KEY not configured — auto-generated ephemeral key in use")

    _fernet = Fernet(key.encode() if isinstance(key, str) else key)
    return _fernet


def encrypt_token(plaintext: str) -> str:
    """Encrypt a token string. Returns base64-encoded ciphertext."""
    return _get_fernet().encrypt(plaintext.encode()).decode()


def decrypt_token(ciphertext: str) -> str:
    """Decrypt a previously encrypted token. Returns plaintext string."""
    return _get_fernet().decrypt(ciphertext.encode()).decode()
