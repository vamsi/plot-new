"""Authentication routes - passwordless and traditional."""
from fastapi import APIRouter, Depends, HTTPException, status, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import get_token_jti, blacklist_token
from app.schemas import (
    UserResponse,
    TokenResponse,
    TokenRefresh,
    SendCodeRequest,
    SendCodeResponse,
    VerifyCodeRequest,
    VerifyCodeResponse,
)
from app.services.auth import AuthService
from app.middlewares.rate_limit import auth_rate_limit, login_rate_limiter

router = APIRouter(dependencies=[Depends(auth_rate_limit)])


# =============================================================================
# PASSWORDLESS AUTH (PRIMARY)
# =============================================================================

@router.post("/send-code", response_model=SendCodeResponse)
async def send_verification_code(
    request: Request,
    data: SendCodeRequest,
    db: AsyncSession = Depends(get_db)
):
    """
    Send a verification code to the user's email.

    This is the first step of passwordless authentication.
    Works for both new users (signup) and existing users (login).
    """
    client_ip = request.client.host if request.client else "unknown"
    identifier = f"{client_ip}:send-code:{data.email}"

    # Rate limit code sending
    is_locked, remaining = login_rate_limiter.is_locked_out(identifier)
    if is_locked:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many requests. Please try again in {remaining} seconds.",
            headers={"Retry-After": str(remaining)}
        )

    auth_service = AuthService(db)

    # Generate verification code
    code = auth_service.generate_verification_code(data.email)

    # TODO: Send email with code
    # In production, integrate with email service (SendGrid, AWS SES, etc.)
    # For development, we log the code
    print(f"\n{'='*50}")
    print(f"VERIFICATION CODE for {data.email}: {code}")
    print(f"{'='*50}\n")

    return SendCodeResponse(
        message="Verification code sent to your email",
        email=data.email,
        expires_in=600,
    )


@router.post("/verify-code", response_model=VerifyCodeResponse)
async def verify_code(
    request: Request,
    data: VerifyCodeRequest,
    db: AsyncSession = Depends(get_db)
):
    """
    Verify the code and authenticate the user.

    If the user doesn't exist, a new account is created automatically.
    Returns access and refresh tokens on success.
    """
    client_ip = request.client.host if request.client else "unknown"
    identifier = f"{client_ip}:verify:{data.email}"

    # Rate limit verification attempts
    is_locked, remaining = login_rate_limiter.is_locked_out(identifier)
    if is_locked:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many failed attempts. Please try again in {remaining} seconds.",
            headers={"Retry-After": str(remaining)}
        )

    delay = login_rate_limiter.get_delay_seconds(identifier)
    if delay > 0:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Please wait {delay} seconds before trying again.",
            headers={"Retry-After": str(delay)}
        )

    auth_service = AuthService(db)

    # Verify the code
    success, error_message = auth_service.verify_code(data.email, data.code)

    if not success:
        login_rate_limiter.record_attempt(identifier, success=False)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=error_message,
        )

    # Code verified - authenticate or create user
    user, is_new_user = await auth_service.authenticate_or_create_user(data.email)

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is disabled",
        )

    # Record successful attempt
    login_rate_limiter.record_attempt(identifier, success=True)

    # Create tokens
    tokens = auth_service.create_tokens(user)

    return VerifyCodeResponse(
        access_token=tokens["access_token"],
        refresh_token=tokens["refresh_token"],
        token_type=tokens["token_type"],
        is_new_user=is_new_user,
    )


# =============================================================================
# TOKEN MANAGEMENT
# =============================================================================

@router.post("/refresh", response_model=TokenResponse)
async def refresh_token(token_data: TokenRefresh, db: AsyncSession = Depends(get_db)):
    """
    Refresh access token using refresh token.

    Returns new access and refresh tokens.
    """
    auth_service = AuthService(db)

    tokens = await auth_service.refresh_tokens(token_data.refresh_token)
    if not tokens:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return tokens


@router.post("/logout")
async def logout(request: Request):
    """
    Logout user.

    Invalidates the token by adding it to the blacklist.
    The token will be rejected on future requests until it expires.
    """
    auth_header = request.headers.get("Authorization")
    blacklisted = False
    jti = None

    if auth_header and auth_header.startswith("Bearer "):
        token = auth_header[7:]
        jti = get_token_jti(token)
        blacklisted = blacklist_token(token)

    return {
        "message": "Logged out successfully",
        "blacklisted": blacklisted,
        "jti": jti,
    }


# =============================================================================
# LEGACY PASSWORD AUTH (Keep for backwards compatibility or admin users)
# =============================================================================

@router.post("/login", response_model=TokenResponse, include_in_schema=False)
async def login_with_password(
    request: Request,
    email: str,
    password: str,
    db: AsyncSession = Depends(get_db)
):
    """
    Legacy password-based login.

    Kept for backwards compatibility. Use /send-code and /verify-code for
    passwordless authentication.
    """
    client_ip = request.client.host if request.client else "unknown"
    identifier = f"{client_ip}:{email}"

    is_locked, remaining = login_rate_limiter.is_locked_out(identifier)
    if is_locked:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Too many failed attempts. Please try again in {remaining} seconds.",
            headers={"Retry-After": str(remaining)}
        )

    delay = login_rate_limiter.get_delay_seconds(identifier)
    if delay > 0:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Please wait {delay} seconds before trying again.",
            headers={"Retry-After": str(delay)}
        )

    auth_service = AuthService(db)
    user = await auth_service.authenticate_user(email, password)

    if not user:
        login_rate_limiter.record_attempt(identifier, success=False)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is disabled",
        )

    login_rate_limiter.record_attempt(identifier, success=True)
    tokens = auth_service.create_tokens(user)
    return tokens
