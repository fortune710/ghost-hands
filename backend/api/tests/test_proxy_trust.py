from fastapi.testclient import TestClient

from app.main import create_app
from app.settings import Settings


def test_only_trusted_peer_can_supply_client_ip() -> None:
    app = create_app(Settings(trusted_proxy_ips="172.30.43.2"))
    with TestClient(app, client=("203.0.113.1", 1234)) as client:
        for _ in range(10):
            assert (
                client.post(
                    "/api/v1/sessions", json={}, headers={"X-Real-IP": "1.2.3.4"}
                ).status_code
                == 201
            )
        assert (
            client.post("/api/v1/sessions", json={}, headers={"X-Real-IP": "1.2.3.5"}).status_code
            == 429
        )
    app = create_app(Settings(trusted_proxy_ips="172.30.43.2"))
    with TestClient(app, client=("172.30.43.2", 1234)) as client:
        for _ in range(10):
            assert (
                client.post(
                    "/api/v1/sessions", json={}, headers={"X-Real-IP": "1.2.3.4"}
                ).status_code
                == 201
            )
        assert (
            client.post("/api/v1/sessions", json={}, headers={"X-Real-IP": "1.2.3.5"}).status_code
            == 201
        )
