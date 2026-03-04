"""Authentication routes - passwordless and traditional."""
from fastapi import APIRouter, Depends, HTTPException, status, Request
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.core.security import get_token_jti, blacklist_token, set_auth_cookies, clear_auth_cookies
from app.schemas import (
    UserResponse,
    TokenRefresh,
    SendCodeRequest,
    SendCodeResponse,
    VerifyCodeRequest,
    VerifyCodeResponse,
)
from app.services.auth import AuthService
from app.services.email import send_verification_code as send_code_email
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

    # Send code via Resend in production, falls back to console if no API key
    send_code_email(data.email, code)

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
    Tokens are set as httpOnly cookies — they are NOT in the response body.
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
    user, is_new_user, resolved_invites = await auth_service.authenticate_or_create_user(data.email)

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is disabled",
        )

    # Record successful attempt
    login_rate_limiter.record_attempt(identifier, success=True)

    # Create tokens
    tokens = auth_service.create_tokens(user)

    response_data = VerifyCodeResponse(
        is_new_user=is_new_user,
        resolved_invites=resolved_invites,
    )
    response = JSONResponse(content=jsonable_encoder(response_data))
    set_auth_cookies(response, tokens)
    return response


# =============================================================================
# TOKEN MANAGEMENT
# =============================================================================

@router.post("/refresh")
async def refresh_token(
    request: Request,
    token_data: TokenRefresh = None,
    db: AsyncSession = Depends(get_db),
):
    """
    Refresh access token using refresh token.

    Reads refresh token from httpOnly cookie first, then request body.
    Tokens are set as httpOnly cookies — NOT returned in the response body.
    """
    # Try cookie first, then request body
    refresh_tok = request.cookies.get(settings.REFRESH_COOKIE_NAME)
    from_cookie = bool(refresh_tok)

    if not refresh_tok and token_data:
        refresh_tok = token_data.refresh_token

    if not refresh_tok:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No refresh token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # CSRF defense-in-depth: require X-Requested-With when using cookie auth
    if from_cookie and not request.headers.get("x-requested-with"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="CSRF validation failed",
        )

    auth_service = AuthService(db)

    tokens = await auth_service.refresh_tokens(refresh_tok)
    if not tokens:
        response = JSONResponse(
            status_code=401,
            content={"detail": "Invalid or expired refresh token"},
        )
        clear_auth_cookies(response)
        return response

    response = JSONResponse(content={"status": "refreshed"})
    set_auth_cookies(response, tokens)
    return response


@router.post("/logout")
async def logout(request: Request):
    """
    Logout user.

    Invalidates both access and refresh tokens by adding them to the blacklist.
    Clears httpOnly auth cookies.
    """
    # Try cookie first, then Bearer header
    token = request.cookies.get(settings.ACCESS_COOKIE_NAME)
    from_cookie = bool(token)
    if not token:
        auth_header = request.headers.get("Authorization")
        if auth_header and auth_header.startswith("Bearer "):
            token = auth_header[7:]

    # CSRF defense-in-depth: require X-Requested-With when using cookie auth
    if from_cookie and not request.headers.get("x-requested-with"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="CSRF validation failed",
        )

    blacklisted = False
    jti = None
    if token:
        jti = get_token_jti(token)
        blacklisted = blacklist_token(token)

    # Also blacklist the refresh token so it can't mint new access tokens
    refresh_tok = request.cookies.get(settings.REFRESH_COOKIE_NAME)
    if refresh_tok:
        blacklist_token(refresh_tok)

    response = JSONResponse(content={
        "message": "Logged out successfully",
        "blacklisted": blacklisted,
        "jti": jti,
    })
    clear_auth_cookies(response)
    return response


# =============================================================================
# LEGACY PASSWORD AUTH (Keep for backwards compatibility or admin users)
# =============================================================================

@router.post("/login", include_in_schema=False)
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
    response = JSONResponse(content={"status": "ok"})
    set_auth_cookies(response, tokens)
    return response
