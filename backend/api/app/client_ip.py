from __future__ import annotations

from ipaddress import ip_address, ip_network

from fastapi import Request, WebSocket


def _client_ip(connection: Request | WebSocket) -> str:
    peer = connection.client.host if connection.client else "unknown"
    try:
        address = ip_address(peer)
        trusted = any(
            address in ip_network(item.strip(), strict=False)
            for item in connection.app.state.settings.trusted_proxy_ips.split(",")
            if item.strip()
        )
        if trusted:
            return str(ip_address(connection.headers.get("x-real-ip", "")))
    except ValueError:
        pass
    return peer


def client_ip_from_request(request: Request) -> str:
    return _client_ip(request)


def client_ip_from_websocket(websocket: WebSocket) -> str:
    return _client_ip(websocket)
