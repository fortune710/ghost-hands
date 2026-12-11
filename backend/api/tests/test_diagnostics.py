import json
import logging

from app.diagnostics import RedactWebSocketAccess, logger


def test_session_and_signaling_events_do_not_expose_payloads(client, monkeypatch):
    entries: list[str] = []
    monkeypatch.setattr(logger, "info", lambda message: entries.append(message))
    response = client.post("/api/v1/sessions", json={"host_name": "Private Name"})
    assert response.status_code == 201
    session = response.json()
    with client.websocket_connect(f"/ws/v1/sessions/{session['code']}") as socket:
        socket.send_json({"t": "auth", "proto": 1, "host_token": "secret-token"})
        assert socket.receive_json()["code"] == "UNAUTHORIZED"
    events = [json.loads(entry) for entry in entries]
    assert {item["event"] for item in events} >= {"session_created", "host_auth_failed"}
    combined = json.dumps(events)
    for secret in (session["code"], session["host_token"], "Private Name", "secret-token"):
        assert secret not in combined


def test_websocket_access_filter_suppresses_url_and_ip():
    record = logging.LogRecord(
        "uvicorn.error",
        logging.INFO,
        "",
        0,
        '127.0.0.1 - "WebSocket /ws/v1/sessions/SECRET"',
        (),
        None,
    )
    assert not RedactWebSocketAccess().filter(record)
