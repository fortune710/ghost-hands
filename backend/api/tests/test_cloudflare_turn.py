import io
import json
import socket
import ssl
from urllib.error import HTTPError, URLError

import pytest
from fastapi.testclient import TestClient

from app.diagnostics import logger
from app.main import create_app
from app.settings import Settings
from app.turn import TurnUnavailable, get_ice_servers


class Response(io.BytesIO):
    pass


def settings() -> Settings:
    return Settings(
        turn_provider="cloudflare",
        cloudflare_turn_key_id="abc123",
        cloudflare_turn_key_secret="secret",
        turn_credential_ttl_s=3600,
    )


@pytest.mark.asyncio
async def test_cloudflare_credential_request(monkeypatch) -> None:
    def open_request(request, timeout):
        assert request.full_url.endswith("/keys/abc123/credentials/generate-ice-servers")
        assert request.get_header("Authorization") == "Bearer secret"
        assert json.loads(request.data) == {"ttl": 3600}
        assert timeout == 5
        return Response(
            json.dumps(
                {
                    "iceServers": [
                        {
                            "urls": ["turns:turn.cloudflare.com:443?transport=tcp"],
                            "username": "user",
                            "credential": "credential",
                        }
                    ]
                }
            ).encode()
        )

    monkeypatch.setattr("app.turn.urlopen", open_request)
    ice, ttl = await get_ice_servers(settings())
    assert ttl == 3600
    assert ice[0]["username"] == "user"


@pytest.mark.asyncio
async def test_cloudflare_rejects_invalid_response(monkeypatch) -> None:
    monkeypatch.setattr(
        "app.turn.urlopen", lambda *_args, **_kwargs: Response(b'{"iceServers": []}')
    )
    with pytest.raises(TurnUnavailable):
        await get_ice_servers(settings())


def test_provider_failure_is_redacted_and_does_not_create_session(monkeypatch) -> None:
    def fail(*_args, **_kwargs):
        raise URLError("secret must not appear")

    monkeypatch.setattr("app.turn.urlopen", fail)
    app = create_app(settings())
    with TestClient(app) as client:
        response = client.post("/api/v1/sessions", json={})
        assert response.status_code == 503
        assert response.json() == {"detail": {"error": "TURN_UNAVAILABLE"}}
        assert "secret" not in response.text
        assert "ghosthands_active_sessions 0" in client.get("/metrics").text


@pytest.mark.parametrize(
    ("failure", "reason", "status"),
    [
        (HTTPError("https://secret.example", 403, "secret body", {}, None), "http_error", 403),
        (URLError("secret network details"), "network_error", None),
        (URLError(socket.gaierror("secret DNS details")), "dns_error", None),
        (URLError(ssl.SSLError("secret TLS details")), "tls_error", None),
        (TimeoutError("secret timeout details"), "timeout", None),
    ],
)
def test_session_turn_failure_logs_safe_reason(monkeypatch, failure, reason, status) -> None:
    entries: list[str] = []
    monkeypatch.setattr(logger, "info", lambda message: entries.append(message))

    def fail(*_args, **_kwargs):
        raise failure

    monkeypatch.setattr("app.turn.urlopen", fail)
    with TestClient(create_app(settings())) as client:
        response = client.post("/api/v1/sessions", json={"host_name": "Private Name"})
    assert response.status_code == 503
    events = [json.loads(entry) for entry in entries]
    turn = next(entry for entry in events if entry["event"] == "turn_credentials_failed")
    failed = next(entry for entry in events if entry["event"] == "session_create_failed")
    assert turn["reason"] == reason
    assert turn.get("http_status") == status
    assert failed["attempt_id"] == turn["attempt_id"]
    assert "secret" not in json.dumps(events).lower()
    assert "Private Name" not in json.dumps(events)


@pytest.mark.parametrize(
    "case,expected_reason", [("missing", "missing_credentials"), ("malformed", "invalid_response")]
)
def test_turn_configuration_and_response_failures_are_logged(monkeypatch, case, expected_reason):
    entries: list[str] = []
    monkeypatch.setattr(logger, "info", lambda message: entries.append(message))
    config = settings()
    if case == "missing":
        config.cloudflare_turn_key_secret = ""
    else:
        monkeypatch.setattr(
            "app.turn.urlopen", lambda *_args, **_kwargs: Response(b"not json secret")
        )
    with TestClient(create_app(config)) as client:
        assert client.post("/api/v1/sessions", json={}).status_code == 503
    events = [json.loads(entry) for entry in entries]
    assert any(entry.get("reason") == expected_reason for entry in events)
    assert "secret" not in json.dumps(events)


def test_invalid_request_and_storage_failure_are_logged(client, app, monkeypatch) -> None:
    entries: list[str] = []
    monkeypatch.setattr(logger, "info", lambda message: entries.append(message))
    assert client.post("/api/v1/sessions", json={"host_name": "x" * 25}).status_code == 422

    async def fail_storage(_session):
        raise RuntimeError("secret storage details")

    monkeypatch.setattr(app.state.store, "put_if_available", fail_storage)
    assert client.post("/api/v1/sessions", json={}).status_code == 500
    events = [json.loads(entry) for entry in entries]
    assert any(entry.get("reason") == "invalid_request" for entry in events)
    assert any(entry.get("reason") == "storage_error" for entry in events)
    assert "secret" not in json.dumps(events)
