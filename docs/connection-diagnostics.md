# Connection diagnostics

The Mac desktop app has a **Diagnostics** button. It opens a separate local
window showing up to 500 structured events from the control and overlay windows.
Use **Copy diagnostics** to copy its contents or **Clear** to discard them.
If copying fails, select the text and copy it manually. Closing the diagnostics
window hides it; events are retained in memory until the app exits or Clear is
pressed. Logs are not uploaded.

On the iPhone, pointer events are written to the browser console only. For
Safari, enable Web Inspector in iPhone Settings > Safari > Advanced, connect the
iPhone to the Mac, enable Safari's developer features on the Mac, and select the
phone and Ghost Hands page in Safari's Develop menu. View the Console and filter
for `"component":"pointer"`. Browser interface labels can vary by OS version.
Backend JSON events appear in the terminal running the API. Uvicorn access logs
are suppressed because session codes appear in WebSocket URLs.

For Docker, follow backend output with `docker compose -f backend/api/docker-compose.yml logs -f api`
or `docker compose -f compose.production.yaml logs -f backend`. With `just dev`,
the backend writes to the same terminal as the other development processes.

Session-creation events share a random `attempt_id`. A 503 emits
`session_create_failed` at stage `turn`; look for the preceding
`turn_credentials_failed` with the same attempt ID. Its safe `reason` can be
`missing_credentials`, `invalid_key_id`, `http_error` (with numeric
`http_status`), `dns_error`, `timeout`, `tls_error`, `network_error`, or
`invalid_response`. HTTP response bodies, URLs, tokens, and exception text are
never logged. The desktop diagnostics window records `session_http_503` for the
client side; correlate the two by timestamp.

## Connection stages

1. The Mac emits `session_create_started`, `session_create_succeeded`, and
   `session_handoff_sent`; the overlay emits `session_handoff_received`.
2. Each client opens signaling, then sends or receives auth/join/approval events.
   The backend logs session creation, authentication, admission, and relay events.
3. The pointer emits `offer_created`, the overlay emits `offer_received`,
   `offer_applied`, and `answer_created`, then the pointer emits `answer_applied`.
4. ICE candidates are generated and applied. `ice_candidate_discarded` with
   `not_ready` indicates an early candidate was dropped. Peer connection and ICE
   state changes are recorded; candidate contents are never logged.
5. `channel_open` for both `pose` and `ctrl` marks the usable connection.
   `negotiation_stalled` indicates that the connection was not ready after 15 s.
   `ice_servers_configured` indicates whether TURN was offered, not whether it
   was used or successfully connected.

For a repeatable check, end any old session, create a new one, and record whether
the phone reaches Live. Copy the Mac log and inspect the phone console. Repeat
several times on the same Wi-Fi, then on cellular; compare event order and the
stalled event. Do not share unrelated console output, which may include sensitive
data from the browser or other tools.

Diagnostics contain no names, session codes, tokens, IP addresses, camera data,
SDP, ICE candidate contents, raw messages, or exception messages. The backend
uses an opaque session ID; separate client attempt IDs can be correlated by time.
