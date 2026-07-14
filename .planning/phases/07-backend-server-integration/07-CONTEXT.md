# Phase 07: Backend Server Integration - Context

**Gathered:** 2026-07-14  
**Status:** Ready for planning  
**Source:** Interactive discussion (gsd-discuss-phase 7)

<domain>
## Phase Boundary

Build the Node.js Express Socket.io server and integrate Room signaling in Web and Android clients:
- **Server:** Initialize an Express server with Socket.io inside a new `server/` directory at the project root. The server manages signaling rooms mapped to session UUIDs and logs transmission stats (throughput/loss rates). In-memory state will be used, skipping multi-instance Redis/Bull scaling for Phase 7.
- **Signaling:** Client devices exchange missing chunk data by sending integer arrays of missing chunk indices (e.g. `[2, 5, 8]`) rather than binary bitmasks.
- **Dynamic FPS Control:** Senders listen to socket speed feedback events and adjust QR loop intervals dynamically between 0.5 fps (2000ms delay) and 5.0 fps (200ms delay). If missing chunk feedback exceeds 10% of total chunks, step down FPS; if it falls below 2%, step up FPS.
- **Android Client:** Include `io.socket:socket.io-client:2.1.0` inside `build.gradle.kts` and manage connection lifecycles within `SenderViewModel` and `ReceiverViewModel`.

</domain>

<decisions>
## Implementation Decisions

### Backend Server Configuration
- **D-01 (Server Folder):** The server code resides in a new root directory named `server/` with its own `package.json`, target dependency `socket.io` and `express`, and a start script.
- **D-02 (State Management):** Rooms and connection states are stored in-memory within the Node.js process. Redis adapter and Bull queue setups are deferred.

### Signaling Room Protocol
- **D-03 (Room Join):** Senders and Receivers emit `join-room` with payload `{ room: sessionId }` upon entering active transfer screen states.
- **D-04 (Feedback Channel):** Senders listen to `bitmap-update` containing `{ missing: [2, 5, 8], total: 42 }`. Senders process this to alter local QR frame cycle timings.
- **D-05 (Completed Event):** Senders emit `transfer-completed` upon completing their display run, signaling receivers to shut down camera bindings.

### Adaptive Rate Algorithm
- **D-06 (FPS Boundaries):** Adjust loop interval delays between 200ms (5.0 fps) and 2000ms (0.5 fps). Start loop at a conservative default of 1.5 fps (666ms delay).
- **D-07 (Tuning Trigger):**
  - If `missing.size / total > 0.10` (more than 10% packets lost), multiply loop delay by 1.3x (slowing down).
  - If `missing.size / total < 0.02` (less than 2% loss), multiply loop delay by 0.85x (speeding up).

### Android Integration
- **D-08 (Library Integration):** Add `implementation("io.socket:socket.io-client:2.1.0")` dependency inside the Android app gradle build script.
- **D-09 (ViewModel connection):** Connection is initialized in ViewModel coroutine scope upon transition to Sending/Receiving states, and disconnected on reset.

</decisions>

<canonical_refs>
## Canonical References

- `web/src/components/Sender.jsx` — Web sender logic reference
- `android/app/src/main/java/com/aircode/ui/SenderViewModel.kt` — Android Sender ViewModel
- `android/app/src/main/java/com/aircode/ui/ReceiverViewModel.kt` — Android Receiver ViewModel
- `.planning/REQUIREMENTS.md` — SRV-SOCKET requirements

</canonical_refs>

<specifics>
## Specific Ideas

- Create Socket.io server connection strings in Android and Web that default to `http://localhost:3000` (or local network IP when deploying on real devices).
- Use local Wi-Fi connectivity to route socket signaling messages (zero internet requirements).

</specifics>

<deferred>
## Deferred Ideas

- **Redis Adapter clustering:** Scaling to multiple backend server node instances via Redis socket adapter deferred to future staging optimizations.
- **Bull Queue processing:** Bull queue tasks for post-transfer analysis logging deferred.

</deferred>
