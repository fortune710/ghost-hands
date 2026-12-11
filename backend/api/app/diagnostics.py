"""Structured connection events; never accept untrusted payloads or exception text."""

from __future__ import annotations

import json
import logging
import re
from datetime import UTC, datetime

logger = logging.getLogger("ghosthands.diagnostics")


def event(
    name: str,
    *,
    session_id: str | None = None,
    role: str | None = None,
    attempt_id: str | None = None,
    stage: str | None = None,
    reason: str | None = None,
    http_status: int | None = None,
    elapsed_ms: int | None = None,
) -> None:
    payload: dict[str, str | int] = {
        "timestamp": datetime.now(UTC).isoformat(),
        "component": "backend",
        "event": name,
    }
    if session_id:
        payload["session_id"] = session_id
    if role in ("host", "pointer"):
        payload["role"] = role
    if attempt_id and re.fullmatch(r"[0-9a-f]{32}", attempt_id):
        payload["attempt_id"] = attempt_id
    if stage in {
        "validation",
        "rate_limit",
        "code_generation",
        "code_lookup",
        "turn",
        "storage",
        "response",
    }:
        payload["stage"] = stage
    if reason in {
        "invalid_request",
        "rate_limited",
        "code_exhausted",
        "missing_credentials",
        "invalid_key_id",
        "http_error",
        "network_error",
        "dns_error",
        "timeout",
        "tls_error",
        "invalid_response",
        "unexpected_error",
        "storage_error",
    }:
        payload["reason"] = reason
    if http_status is not None and 100 <= http_status <= 599:
        payload["http_status"] = http_status
    if elapsed_ms is not None and elapsed_ms >= 0:
        payload["elapsed_ms"] = elapsed_ms
    logger.info(json.dumps(payload, separators=(",", ":")))


class RedactWebSocketAccess(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        return "WebSocket" not in record.getMessage()


def configure() -> None:
    if not any(getattr(h, "_ghosthands", False) for h in logger.handlers):
        handler = logging.StreamHandler()
        handler.setFormatter(logging.Formatter("%(message)s"))
        handler._ghosthands = True  # type: ignore[attr-defined]
        logger.addHandler(handler)
    logger.setLevel(logging.INFO)
    logger.propagate = False
    logging.getLogger("uvicorn.access").disabled = True
    uvicorn_error = logging.getLogger("uvicorn.error")
    if not any(isinstance(f, RedactWebSocketAccess) for f in uvicorn_error.filters):
        uvicorn_error.addFilter(RedactWebSocketAccess())
