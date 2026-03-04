"""Security utilities - password hashing, JWT tokens, validation."""
import logging
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional, Any, TypedDict
import bcrypt
import jwt
from jwt.exceptions import PyJWTError as JWTError
from fastapi.responses import Response

from app.core.config import settings

logger = logging.getLogger(__name__)

# =============================================================================
# COMMON PASSWORDS (subset - in production, use a larger list)
# =============================================================================

COMMON_PASSWORDS = {
    "password", "123456", "12345678", "qwerty", "abc123", "monkey", "1234567",
    "letmein", "trustno1", "dragon", "baseball", "iloveyou", "master", "sunshine",
    "ashley", "bailey", "shadow", "123123", "654321", "superman", "qazwsx",
    "michael", "football", "password1", "password123", "welcome", "welcome1",
    "admin", "login", "passw0rd", "starwars", "hello", "charlie", "donald",
}

# =============================================================================
# PASSWORD VALIDATION
# =============================================================================

class PasswordValidationError(Exception):
    """Raised when password validation fails."""
    pass


def validate_password_strength(password: str, email: str = None, username: str = None) -> None:
    """
    Validate password strength similar to Django's validators.

    Raises PasswordValidationError if validation fails.
    """
    errors = []

    # Minimum length
    if len(password) < 8:
        errors.append("Password must be at least 8 characters long.")

    # Maximum length (bcrypt limit is 72 bytes)
    if len(password) > 72:
        errors.append("Password must not exceed 72 characters.")

    # Check for uppercase
    if not re.search(r'[A-Z]', password):
        errors.append("Password must contain at least one uppercase letter.")

    # Check for lowercase
    if not re.search(r'[a-z]', password):
        errors.append("Password must contain at least one lowercase letter.")

    # Check for digit
    if not re.search(r'\d', password):
        errors.append("Password must contain at least one digit.")

    # Check for special character
    if not re.search(r'[!@#$%^&*(),.?":{}|<>_\-+=\[\]\\;\'`~]', password):
        errors.append("Password must contain at least one special character.")

    # Check against common passwords
    if password.lower() in COMMON_PASSWORDS:
        errors.append("This password is too common. Please choose a more unique password.")

    # Check similarity to email/username
    if email:
        email_local = email.split('@')[0].lower()
        if email_local in password.lower() or password.lower() in email_local:
            errors.append("Password is too similar to your email address.")

    if username:
        if username.lower() in password.lower() or password.lower() in username.lower():
            errors.append("Password is too similar to your username.")

    # Check for sequential characters
    if re.search(r'(012|123|234|345|456|567|678|789|890|abc|bcd|cde|def|efg|fgh|ghi|hij|ijk|jkl|klm|lmn|mno|nop|opq|pqr|qrs|rst|stu|tuv|uvw|vwx|wxy|xyz)', password.lower()):
        errors.append("Password contains sequential characters.")

    # Check for repeated characters
    if re.search(r'(.)\1{2,}', password):
        errors.append("Password contains too many repeated characters.")

    if errors:
        raise PasswordValidationError(" ".join(errors))


# =============================================================================
# PASSWORD HASHING
# =============================================================================

def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a password against a hash."""
    try:
        return bcrypt.checkpw(
            plain_password.encode('utf-8'),
            hashed_password.encode('utf-8')
        )
    except (TypeError, ValueError) as e:
        logger.warning("Password verification failed: %s", e)
        return False


def get_password_hash(password: str) -> str:
    """Hash a password using bcrypt with cost factor 12."""
    salt = bcrypt.gensalt(rounds=12)  # Cost factor 12 (Django uses 12 for bcrypt)
    hashed = bcrypt.hashpw(password.encode('utf-8'), salt)
    return hashed.decode('utf-8')


# =============================================================================
# JWT TOKENS
# =============================================================================

def generate_jti() -> str:
    """Generate a unique JWT ID for token tracking."""
    return secrets.token_urlsafe(32)


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    """
    Create a JWT access token.

    Includes:
    - exp: Expiration time
    - iat: Issued at time
    - jti: Unique token ID (for blacklisting)
    - type: Token type identifier
    """
    to_encode = data.copy()
    now = datetime.now(timezone.utc)

    if expires_delta:
        expire = now + expires_delta
    else:
        expire = now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)

    to_encode.update({
        "exp": expire,
        "iat": now,
        "jti": generate_jti(),
        "type": "access"
    })

    encoded_jwt = jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)
    return encoded_jwt


def create_refresh_token(data: dict) -> str:
    """
    Create a JWT refresh token.

    Includes:
    - exp: Expiration time
    - iat: Issued at time
    - jti: Unique token ID (for blacklisting)
    - type: Token type identifier
    """
    to_encode = data.copy()
    now = datetime.now(timezone.utc)
    expire = now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)

    to_encode.update({
        "exp": expire,
        "iat": now,
        "jti": generate_jti(),
        "type": "refresh"
    })

    encoded_jwt = jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)
    return encoded_jwt


def decode_token(token: str, check_blacklist: bool = True) -> Optional[dict[str, Any]]:
    """
    Decode and validate a JWT token.

    Args:
        token: The JWT token to decode
        check_blacklist: Whether to check if the token is blacklisted

    Returns None if token is invalid, expired, or blacklisted.
    """
    try:
        payload = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM],
            options={"require": ["exp", "iat"]}
        )

        # Check if token is blacklisted
        if check_blacklist:
            from app.services.auth import token_blacklist
            jti = payload.get("jti")
            if jti and token_blacklist.is_blacklisted(jti):
                return None

        return payload
    except JWTError:
        return None


def blacklist_token(token: str) -> bool:
    """
    Add a token to the blacklist.

    Args:
        token: The JWT token to blacklist

    Returns:
        True if the token was blacklisted, False if it couldn't be processed
    """
    try:
        # Decode without blacklist check to get the JTI and expiration
        payload = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM],
            options={"verify_exp": False}
        )
        jti = payload.get("jti")
        exp = payload.get("exp")

        if not jti or not exp:
            return False

        from app.services.auth import token_blacklist
        token_blacklist.add(jti, float(exp))
        return True
    except JWTError:
        return False


def get_token_jti(token: str) -> Optional[str]:
    """Extract JTI from a token without full validation."""
    try:
        # Decode without verification to get JTI for blacklist check
        payload = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM],
            options={"verify_exp": False}
        )
        return payload.get("jti")
    except JWTError:
        return None


# =============================================================================
# AUTH COOKIE HELPERS
# =============================================================================

# Refresh cookie is scoped to auth endpoints only
REFRESH_COOKIE_PATH = "/api/auth"


class AuthTokens(TypedDict):
    access_token: str
    refresh_token: str
    token_type: str


def set_auth_cookies(response: Response, tokens: AuthTokens) -> None:
    """Set httpOnly JWT cookies + a non-httpOnly indicator cookie."""
    response.set_cookie(
        key=settings.ACCESS_COOKIE_NAME,
        value=tokens["access_token"],
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        path=settings.COOKIE_PATH,
        domain=settings.COOKIE_DOMAIN,
    )
    response.set_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        value=tokens["refresh_token"],
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        path=REFRESH_COOKIE_PATH,
        domain=settings.COOKIE_DOMAIN,
    )
    response.set_cookie(
        key=settings.AUTH_INDICATOR_COOKIE,
        value="1",
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
        httponly=False,              # JS-readable — just a "probably logged in" hint
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        path=settings.COOKIE_PATH,
        domain=settings.COOKIE_DOMAIN,
    )


# Map cookie names to their paths (must match set_auth_cookies)
_COOKIE_PATHS: dict[str, str] = {
    settings.REFRESH_COOKIE_NAME: REFRESH_COOKIE_PATH,
}


def clear_auth_cookies(response: Response) -> None:
    """Clear all auth cookies."""
    for name in [settings.ACCESS_COOKIE_NAME, settings.REFRESH_COOKIE_NAME, settings.AUTH_INDICATOR_COOKIE]:
        response.delete_cookie(
            key=name,
            path=_COOKIE_PATHS.get(name, settings.COOKIE_PATH),
            domain=settings.COOKIE_DOMAIN,
        )
