from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import socket
import ssl
import time
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from app.diagnostics import event
from app.settings import Settings

# Coturn / RFC 5389 long-term credential style used with static-auth-secret:
# username = "<expiry_unix>:<user_id>", credential = base64(HMAC-SHA1(secret, username))
ICE_TTL_S = 3600


def mint_turn_credential(
    secret: str,
    *,
    user_id: str = "gh",
    ttl_s: int = ICE_TTL_S,
    now: int | None = None,
) -> tuple[str, str, int]:
    """Return (username, credential, ttl_s) for time-limited TURN access."""
    expiry = (now if now is not None else int(time.time())) + ttl_s
    username = f"{expiry}:{user_id}"
    digest = hmac.new(secret.encode("utf-8"), username.encode("utf-8"), hashlib.sha1).digest()
    credential = base64.b64encode(digest).decode("ascii")
    return username, credential, ttl_s


def ice_servers_for(
    settings: Settings,
    *,
    user_id: str = "gh",
    now: int | None = None,
) -> tuple[list[dict[str, Any]], int]:
    """Return (ice_servers, ttl_s). STUN always; TURN when secret + URLs configured."""
    servers: list[dict[str, Any]] = []
    if settings.stun_url_list:
        servers.append({"urls": settings.stun_url_list})

    ttl = settings.turn_credential_ttl_s
    if settings.turn_provider == "coturn" and settings.turn_url_list and settings.turn_secret:
        username, credential, ttl = mint_turn_credential(
            settings.turn_secret,
            user_id=user_id,
            ttl_s=ttl,
            now=now,
        )
        servers.append(
            {
                "urls": settings.turn_url_list,
                "username": username,
                "credential": credential,
            }
        )
    return servers, ttl


class TurnUnavailable(Exception):
    """Credential generation failed; details must not reach clients or logs."""


def _cloudflare_credentials(
    settings: Settings, *, attempt_id: str | None = None
) -> tuple[list[dict[str, Any]], int]:
    started = time.monotonic()
    event("turn_credentials_started", attempt_id=attempt_id, stage="turn")
    if not settings.cloudflare_turn_key_id or not settings.cloudflare_turn_key_secret:
        event(
            "turn_credentials_failed",
            attempt_id=attempt_id,
            stage="turn",
            reason="missing_credentials",
        )
        raise TurnUnavailable("TURN is not configured")
    key_id = settings.cloudflare_turn_key_id
    if not key_id.isalnum():
        event(
            "turn_credentials_failed", attempt_id=attempt_id, stage="turn", reason="invalid_key_id"
        )
        raise TurnUnavailable("Invalid TURN configuration")
    try:
        request = Request(
            f"https://rtc.live.cloudflare.com/v1/turn/keys/{key_id}/credentials/generate-ice-servers",
            data=json.dumps({"ttl": settings.turn_credential_ttl_s}).encode(),
            headers={
                "Authorization": f"Bearer {settings.cloudflare_turn_key_secret}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        with urlopen(request, timeout=5) as response:
            body = json.loads(response.read(65537))
        servers = body["iceServers"]
        if not isinstance(servers, list) or not servers:
            raise ValueError("Missing ICE servers")
        has_turn = False
        for server in servers:
            if not isinstance(server, dict):
                raise ValueError("Invalid ICE server")
            urls = server.get("urls")
            urls = [urls] if isinstance(urls, str) else urls
            if not isinstance(urls, list) or not urls or not all(isinstance(u, str) for u in urls):
                raise ValueError("Invalid ICE URLs")
            if any(u.startswith(("turn:", "turns:")) for u in urls):
                if not isinstance(server.get("username"), str) or not server["username"]:
                    raise ValueError("Missing TURN username")
                if not isinstance(server.get("credential"), str) or not server["credential"]:
                    raise ValueError("Missing TURN credential")
                has_turn = True
        if not has_turn:
            raise ValueError("Missing TURN server")
        event(
            "turn_credentials_succeeded",
            attempt_id=attempt_id,
            stage="turn",
            elapsed_ms=int((time.monotonic() - started) * 1000),
        )
        return servers, settings.turn_credential_ttl_s
    except HTTPError as exc:
        event(
            "turn_credentials_failed",
            attempt_id=attempt_id,
            stage="turn",
            reason="http_error",
            http_status=exc.code,
            elapsed_ms=int((time.monotonic() - started) * 1000),
        )
        raise TurnUnavailable("TURN credential service unavailable") from exc
    except (URLError, TimeoutError, OSError) as exc:
        cause = exc.reason if isinstance(exc, URLError) else exc
        reason = (
            "dns_error"
            if isinstance(cause, socket.gaierror)
            else "timeout"
            if isinstance(cause, TimeoutError)
            else "tls_error"
            if isinstance(cause, ssl.SSLError)
            else "network_error"
        )
        event(
            "turn_credentials_failed",
            attempt_id=attempt_id,
            stage="turn",
            reason=reason,
            elapsed_ms=int((time.monotonic() - started) * 1000),
        )
        raise TurnUnavailable("TURN credential service unavailable") from exc
    except (ValueError, KeyError, TypeError) as exc:
        event(
            "turn_credentials_failed",
            attempt_id=attempt_id,
            stage="turn",
            reason="invalid_response",
            elapsed_ms=int((time.monotonic() - started) * 1000),
        )
        raise TurnUnavailable("TURN credential service unavailable") from exc


async def get_ice_servers(
    settings: Settings, *, user_id: str = "gh", attempt_id: str | None = None
) -> tuple[list[dict[str, Any]], int]:
    if settings.turn_provider == "cloudflare":
        return await asyncio.to_thread(_cloudflare_credentials, settings, attempt_id=attempt_id)
    if attempt_id:
        event("ice_servers_local_ready", attempt_id=attempt_id, stage="turn")
    return ice_servers_for(settings, user_id=user_id)
