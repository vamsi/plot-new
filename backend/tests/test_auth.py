"""Tests for authentication endpoints (/api/auth/*)."""
import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user.user import User
from app.services.auth import verification_store
from app.core.security import create_access_token, create_refresh_token
from tests.conftest import auth_headers


# =============================================================================
# POST /api/auth/send-code
# =============================================================================


class TestSendCode:
    """Tests for the send-code endpoint."""

    async def test_send_code_success(self, client: AsyncClient):
        """Sending a code to a valid email returns 200 with expected shape."""
        resp = await client.post(
            "/api/auth/send-code",
            json={"email": "newuser@example.com"},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["email"] == "newuser@example.com"
        assert body["expires_in"] == 600
        assert "message" in body

    async def test_send_code_invalid_email(self, client: AsyncClient):
        """Sending a code with a malformed email returns 422."""
        resp = await client.post(
            "/api/auth/send-code",
            json={"email": "not-an-email"},
        )
        assert resp.status_code == 422

    async def test_send_code_missing_email(self, client: AsyncClient):
        """Omitting the email field returns 422."""
        resp = await client.post(
            "/api/auth/send-code",
            json={},
        )
        assert resp.status_code == 422


# =============================================================================
# POST /api/auth/verify-code
# =============================================================================


class TestVerifyCode:
    """Tests for the verify-code endpoint."""

    async def test_verify_code_success_new_user(self, client: AsyncClient):
        """Verifying a correct code for a new email creates a user and returns tokens."""
        email = "brand-new-user@example.com"
        # Generate code via the in-memory store directly
        code = verification_store.generate_code(email)

        resp = await client.post(
            "/api/auth/verify-code",
            json={"email": email, "code": code},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert "access_token" in body
        assert "refresh_token" in body
        assert body["token_type"] == "bearer"
        assert body["is_new_user"] is True

    async def test_verify_code_success_existing_user(
        self, client: AsyncClient, test_user: User
    ):
        """Verifying a correct code for an existing user returns tokens."""
        code = verification_store.generate_code(test_user.email)

        resp = await client.post(
            "/api/auth/verify-code",
            json={"email": test_user.email, "code": code},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["is_new_user"] is False
        assert "access_token" in body

    async def test_verify_code_wrong_code(self, client: AsyncClient):
        """Providing the wrong code returns 400."""
        email = "wrong-code@example.com"
        verification_store.generate_code(email)

        resp = await client.post(
            "/api/auth/verify-code",
            json={"email": email, "code": "000000"},
        )
        assert resp.status_code == 400

    async def test_verify_code_no_code_requested(self, client: AsyncClient):
        """Verifying without requesting a code first returns 400."""
        resp = await client.post(
            "/api/auth/verify-code",
            json={"email": "nobody@example.com", "code": "123456"},
        )
        assert resp.status_code == 400

    async def test_verify_code_invalid_format(self, client: AsyncClient):
        """Code that is too short or too long is rejected at validation level."""
        resp = await client.post(
            "/api/auth/verify-code",
            json={"email": "user@example.com", "code": "12"},
        )
        assert resp.status_code == 422


# =============================================================================
# POST /api/auth/refresh
# =============================================================================


class TestRefreshToken:
    """Tests for the refresh-token endpoint."""

    async def test_refresh_success(self, client: AsyncClient, test_user: User):
        """A valid refresh token returns new access + refresh tokens."""
        refresh = create_refresh_token(
            {"sub": str(test_user.id), "email": test_user.email}
        )
        resp = await client.post(
            "/api/auth/refresh",
            json={"refresh_token": refresh},
        )
        assert resp.status_code == 200
        body = resp.json()
        assert "access_token" in body
        assert "refresh_token" in body
        assert body["token_type"] == "bearer"

    async def test_refresh_invalid_token(self, client: AsyncClient):
        """An invalid refresh token returns 401."""
        resp = await client.post(
            "/api/auth/refresh",
            json={"refresh_token": "garbage.token.here"},
        )
        assert resp.status_code == 401

    async def test_refresh_access_token_rejected(
        self, client: AsyncClient, test_user: User
    ):
        """An access token (type=access) used as refresh token is rejected."""
        access = create_access_token(
            {"sub": str(test_user.id), "email": test_user.email}
        )
        resp = await client.post(
            "/api/auth/refresh",
            json={"refresh_token": access},
        )
        assert resp.status_code == 401


# =============================================================================
# POST /api/auth/logout
# =============================================================================


class TestLogout:
    """Tests for the logout endpoint."""

    async def test_logout_with_token(self, client: AsyncClient, test_user: User):
        """Logging out with a valid token blacklists it."""
        headers = auth_headers(test_user)
        resp = await client.post("/api/auth/logout", headers=headers)
        assert resp.status_code == 200
        body = resp.json()
        assert body["message"] == "Logged out successfully"
        assert body["blacklisted"] is True
        assert body["jti"] is not None

    async def test_logout_without_token(self, client: AsyncClient):
        """Logging out without a token still returns 200 (graceful)."""
        resp = await client.post("/api/auth/logout")
        assert resp.status_code == 200
        body = resp.json()
        assert body["blacklisted"] is False

    async def test_blacklisted_token_rejected(
        self, client: AsyncClient, test_user: User
    ):
        """After logout, the blacklisted token cannot be used for auth."""
        headers = auth_headers(test_user)

        # Logout to blacklist the token
        await client.post("/api/auth/logout", headers=headers)

        # Try to use the same token to access a protected endpoint
        resp = await client.get("/api/plots", headers=headers)
        assert resp.status_code == 401
