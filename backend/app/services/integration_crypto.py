"""Fernet encrypt/decrypt for integration credentials."""
import hashlib
import json
from cryptography.fernet import Fernet
import base64

from app.core.config import settings


def _get_fernet() -> Fernet:
    """Derive a Fernet key from SECRET_KEY (or INTEGRATION_ENCRYPTION_KEY if set)."""
    raw_key = getattr(settings, "INTEGRATION_ENCRYPTION_KEY", None) or settings.SECRET_KEY
    # Fernet requires a 32-byte base64-encoded key; derive via SHA-256
    digest = hashlib.sha256(raw_key.encode()).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_credential(data: dict) -> str:
    """Encrypt a credential dict to a Fernet token string."""
    f = _get_fernet()
    return f.encrypt(json.dumps(data).encode()).decode()


def decrypt_credential(encrypted: str) -> dict:
    """Decrypt a Fernet token string back to a credential dict."""
    f = _get_fernet()
    return json.loads(f.decrypt(encrypted.encode()).decode())
