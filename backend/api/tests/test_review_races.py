import asyncio
from types import SimpleNamespace

import pytest

from app.domain.session import PointerPeer, create_session
from app.store.memory import InMemorySessionStore
from app.ws.signaling import _handle_host


def session_at(clock):
    return create_session(
        host_name="Host",
        max_pointers=1,
        unused_ttl_s=600,
        max_ttl_s=7200,
        auto_admit=False,
        now=clock.now(),
    )


@pytest.mark.asyncio
async def test_code_insertion_does_not_replace_existing_session(clock):
    store = InMemorySessionStore()
    first = session_at(clock)
    second = session_at(clock)
    second.code = first.code
    results = await asyncio.gather(store.put_if_available(first), store.put_if_available(second))
    assert results == [True, False]
    assert await store.get(first.code) is first


@pytest.mark.asyncio
async def test_approval_does_not_restore_session_ended_during_turn_request(app, clock, monkeypatch):
    session = session_at(clock)
    peer = PointerPeer(peer_id="p_test", name="Ada", color="#4FC3F7")
    session.pointers[peer.peer_id] = peer
    await app.state.store.put(session)
    entered, release = asyncio.Event(), asyncio.Event()
    messages = []

    async def turn(*args, **kwargs):
        entered.set()
        await release.wait()
        return [], 3600

    async def send_json(payload):
        messages.append(payload)

    monkeypatch.setattr("app.ws.signaling.get_ice_servers", turn)
    socket = SimpleNamespace(send_json=send_json)
    task = asyncio.create_task(
        _handle_host(
            {"t": "approve", "peer": peer.peer_id},
            websocket=socket,
            session_code=session.code,
            store=app.state.store,
            registry=app.state.registry,
            settings=app.state.settings,
            metrics=app.state.metrics,
            lifecycle=app.state.lifecycle,
        )
    )
    await entered.wait()
    await app.state.store.delete(session.code)
    release.set()
    assert await task == "end"
    assert await app.state.store.get(session.code) is None
    assert not peer.approved
    assert messages[-1]["t"] == "session_ended"


@pytest.mark.asyncio
async def test_concurrent_auto_joins_do_not_overfill_room(app, clock, monkeypatch):
    import json

    from app.ws.signaling import session_ws

    session = session_at(clock)
    session.auto_admit = True
    await app.state.store.put(session)
    entered = 0
    both_entered, release = asyncio.Event(), asyncio.Event()

    async def turn(*args, **kwargs):
        nonlocal entered
        entered += 1
        if entered == 2:
            both_entered.set()
        await release.wait()
        return [], 3600

    class Socket:
        def __init__(self):
            self.app = app
            self.client = SimpleNamespace(host="127.0.0.1")
            self.headers = {}
            self.messages = []
            self.finished = asyncio.Event()
            self.first = True

        async def accept(self):
            pass

        async def receive_text(self):
            if self.first:
                self.first = False
                return json.dumps({"t": "join", "name": "Ada", "color": "#4FC3F7", "proto": 1})
            await self.finished.wait()
            raise asyncio.CancelledError

        async def send_json(self, payload):
            self.messages.append(payload)
            if payload.get("t") in ("approved", "error"):
                self.finished.set()

        async def close(self, code):
            self.finished.set()

    monkeypatch.setattr("app.ws.signaling.get_ice_servers", turn)
    sockets = [Socket(), Socket()]
    tasks = [asyncio.create_task(session_ws(socket, session.code)) for socket in sockets]
    await asyncio.wait_for(both_entered.wait(), 2)
    release.set()
    await asyncio.wait_for(asyncio.gather(*(socket.finished.wait() for socket in sockets)), 2)
    assert sorted(msg["t"] for socket in sockets for msg in socket.messages) == [
        "approved",
        "error",
    ]
    assert any(msg.get("code") == "ROOM_FULL" for socket in sockets for msg in socket.messages)
    await asyncio.gather(*tasks, return_exceptions=True)
