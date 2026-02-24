"""
MCP OAuth 2.1 Discovery & Token Exchange
==========================================
Implements the MCP spec OAuth flow:
  1. Discover auth server via Protected Resource Metadata
  2. Dynamic client registration (optional)
  3. Authorization code exchange with PKCE
  4. Token refresh
"""

import hashlib
import logging
import secrets
import time
from dataclasses import dataclass, field
from uuid import UUID

import httpx

logger = logging.getLogger("app.ai.mcp.oauth")

# ---------------------------------------------------------------------------
# Data classes
# ---------------------------------------------------------------------------


@dataclass
class OAuthServerMetadata:
    authorization_endpoint: str
    token_endpoint: str
    registration_endpoint: str | None = None
    scopes_supported: list[str] = field(default_factory=list)
    code_challenge_methods_supported: list[str] = field(default_factory=list)


@dataclass
class OAuthClientInfo:
    client_id: str
    client_secret: str | None = None


@dataclass
class TokenResponse:
    access_token: str
    refresh_token: str | None = None
    expires_in: int | None = None
    token_type: str = "Bearer"


@dataclass
class OAuthPendingState:
    """Stored between /oauth/start and /oauth/callback."""
    code_verifier: str
    server_url: str
    user_id: UUID
    instance_id: UUID | None
    auth_metadata: OAuthServerMetadata
    client_id: str
    client_secret: str | None = None
    created_at: float = 0.0

    def __post_init__(self):
        if not self.created_at:
            self.created_at = time.time()


# In-memory state store with TTL (single-server deployment)
_oauth_states: dict[str, OAuthPendingState] = {}
_STATE_TTL_SECONDS = 600  # 10 minutes

# Cache of dynamically registered clients: auth_server_url → OAuthClientInfo
_registered_clients: dict[str, OAuthClientInfo] = {}


def _cleanup_expired_states():
    """Remove states older than TTL."""
    now = time.time()
    expired = [k for k, v in _oauth_states.items() if now - v.created_at > _STATE_TTL_SECONDS]
    for k in expired:
        del _oauth_states[k]


def store_pending_state(state_key: str, state: OAuthPendingState):
    _cleanup_expired_states()
    _oauth_states[state_key] = state


def pop_pending_state(state_key: str) -> OAuthPendingState | None:
    return _oauth_states.pop(state_key, None)


# ---------------------------------------------------------------------------
# PKCE helpers
# ---------------------------------------------------------------------------

def _b64url_encode(data: bytes) -> str:
    """Base64url-encode without padding."""
    import base64
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def generate_pkce_pair() -> tuple[str, str]:
    """Generate PKCE code_verifier and S256 code_challenge."""
    code_verifier = secrets.token_urlsafe(64)
    digest = hashlib.sha256(code_verifier.encode("ascii")).digest()
    code_challenge = _b64url_encode(digest)
    return code_verifier, code_challenge


# ---------------------------------------------------------------------------
# OAuth Discovery
# ---------------------------------------------------------------------------

async def discover_auth_server(server_url: str) -> OAuthServerMetadata | None:
    """
    Discover OAuth authorization server for an MCP server.

    1. GET server_url → expect 401 with WWW-Authenticate header
    2. Extract resource_metadata URL from header
    3. Fetch Protected Resource Metadata
    4. Extract authorization_servers[0]
    5. Fetch Authorization Server Metadata from .well-known
    6. Return parsed metadata

    Returns None if server doesn't require/support OAuth.
    """
    async with httpx.AsyncClient(timeout=10.0) as client:
        # Step 1: Probe the server for 401 + WWW-Authenticate.
        # Use a short timeout to avoid hanging on SSE endpoints that stream data.
        www_auth = ""
        try:
            # Try HEAD first (avoids SSE stream), fall back to GET
            for method in [client.head, client.get]:
                try:
                    resp = await method(server_url, follow_redirects=True, timeout=5.0)
                    if resp.status_code == 401:
                        www_auth = resp.headers.get("www-authenticate", "")
                        break
                    if resp.status_code == 405 and method == client.head:
                        continue  # HEAD not allowed, try GET
                    # Non-401 → server doesn't require auth or doesn't support OAuth
                    logger.debug(f"OAuth discovery: {server_url} returned {resp.status_code}, not 401")
                    # Still try .well-known as a fallback (some servers don't 401 on probe)
                    break
                except httpx.ReadTimeout:
                    # SSE endpoint that started streaming → not a 401, try .well-known
                    logger.debug(f"OAuth discovery: {method.__name__} timed out (likely SSE stream)")
                    break
        except httpx.HTTPError as e:
            logger.debug(f"OAuth discovery: probe failed for {server_url}: {e}")

        from urllib.parse import urlparse
        parsed = urlparse(server_url)
        origin = f"{parsed.scheme}://{parsed.netloc}"

        # Step 2: Try to find auth metadata
        resource_metadata_url = None
        if www_auth:
            resource_metadata_url = _parse_resource_metadata_url(www_auth)

        if not resource_metadata_url:
            # Try well-known resource metadata at origin
            resource_metadata_url = f"{origin}/.well-known/oauth-protected-resource"

        # Step 3: Fetch Protected Resource Metadata
        try:
            resp = await client.get(resource_metadata_url)
            resp.raise_for_status()
            resource_meta = resp.json()
        except Exception as e:
            logger.debug(f"OAuth discovery: failed to fetch resource metadata: {e}")
            # Try falling back to auth server metadata at origin
            return await _try_wellknown_fallback(client, server_url)

        # Step 4: Get authorization server URL
        auth_servers = resource_meta.get("authorization_servers", [])
        if not auth_servers:
            logger.debug("OAuth discovery: no authorization_servers in resource metadata")
            return await _try_wellknown_fallback(client, server_url)

        auth_server_url = auth_servers[0]

        # Step 5: Fetch Authorization Server Metadata
        return await _fetch_auth_server_metadata(client, auth_server_url)


def _parse_resource_metadata_url(www_auth: str) -> str | None:
    """Extract resource_metadata URL from WWW-Authenticate: Bearer header."""
    import re
    # Look for resource_metadata="<url>"
    match = re.search(r'resource_metadata="([^"]+)"', www_auth)
    if match:
        return match.group(1)
    return None


async def _try_wellknown_fallback(
    client: httpx.AsyncClient, server_url: str
) -> OAuthServerMetadata | None:
    """Try fetching .well-known/oauth-authorization-server from the server's origin."""
    from urllib.parse import urlparse
    parsed = urlparse(server_url)
    origin = f"{parsed.scheme}://{parsed.netloc}"
    return await _fetch_auth_server_metadata(client, origin)


async def _fetch_auth_server_metadata(
    client: httpx.AsyncClient, auth_server_url: str
) -> OAuthServerMetadata | None:
    """Fetch and parse OAuth Authorization Server Metadata."""
    # Strip trailing slash
    base = auth_server_url.rstrip("/")
    wellknown_url = f"{base}/.well-known/oauth-authorization-server"

    try:
        resp = await client.get(wellknown_url)
        resp.raise_for_status()
        meta = resp.json()
    except Exception as e:
        logger.debug(f"OAuth discovery: failed to fetch auth server metadata from {wellknown_url}: {e}")
        return None

    authorization_endpoint = meta.get("authorization_endpoint")
    token_endpoint = meta.get("token_endpoint")

    if not authorization_endpoint or not token_endpoint:
        logger.debug("OAuth discovery: missing required endpoints in auth server metadata")
        return None

    return OAuthServerMetadata(
        authorization_endpoint=authorization_endpoint,
        token_endpoint=token_endpoint,
        registration_endpoint=meta.get("registration_endpoint"),
        scopes_supported=meta.get("scopes_supported", []),
        code_challenge_methods_supported=meta.get("code_challenge_methods_supported", ["S256"]),
    )


# ---------------------------------------------------------------------------
# Dynamic Client Registration
# ---------------------------------------------------------------------------

async def register_client(
    metadata: OAuthServerMetadata,
    redirect_uri: str,
    client_name: str = "Plot App",
) -> OAuthClientInfo:
    """
    Register a client dynamically with the auth server.
    Caches result per registration_endpoint.
    """
    if not metadata.registration_endpoint:
        raise ValueError("Auth server does not support dynamic client registration")

    # Check cache
    cache_key = metadata.registration_endpoint
    if cache_key in _registered_clients:
        return _registered_clients[cache_key]

    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            metadata.registration_endpoint,
            json={
                "client_name": client_name,
                "redirect_uris": [redirect_uri],
                "grant_types": ["authorization_code", "refresh_token"],
                "response_types": ["code"],
                "token_endpoint_auth_method": "none",  # public client
            },
        )
        resp.raise_for_status()
        data = resp.json()

    info = OAuthClientInfo(
        client_id=data["client_id"],
        client_secret=data.get("client_secret"),
    )
    _registered_clients[cache_key] = info
    return info


# ---------------------------------------------------------------------------
# Token Exchange
# ---------------------------------------------------------------------------

async def exchange_code(
    metadata: OAuthServerMetadata,
    code: str,
    code_verifier: str,
    redirect_uri: str,
    client_id: str,
    client_secret: str | None = None,
) -> TokenResponse:
    """Exchange authorization code for tokens."""
    payload = {
        "grant_type": "authorization_code",
        "code": code,
        "redirect_uri": redirect_uri,
        "client_id": client_id,
        "code_verifier": code_verifier,
    }
    if client_secret:
        payload["client_secret"] = client_secret

    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            metadata.token_endpoint,
            data=payload,
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )
        resp.raise_for_status()
        data = resp.json()

    return TokenResponse(
        access_token=data["access_token"],
        refresh_token=data.get("refresh_token"),
        expires_in=data.get("expires_in"),
        token_type=data.get("token_type", "Bearer"),
    )


async def refresh_access_token(
    metadata: OAuthServerMetadata,
    refresh_token: str,
    client_id: str,
    client_secret: str | None = None,
) -> TokenResponse:
    """Refresh an expired access token."""
    payload = {
        "grant_type": "refresh_token",
        "refresh_token": refresh_token,
        "client_id": client_id,
    }
    if client_secret:
        payload["client_secret"] = client_secret

    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(
            metadata.token_endpoint,
            data=payload,
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )
        resp.raise_for_status()
        data = resp.json()

    return TokenResponse(
        access_token=data["access_token"],
        refresh_token=data.get("refresh_token", refresh_token),  # Some servers don't rotate
        expires_in=data.get("expires_in"),
        token_type=data.get("token_type", "Bearer"),
    )
