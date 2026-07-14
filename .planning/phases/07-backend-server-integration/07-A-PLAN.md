---
phase: 7
wave: 1
plan_id: "07-A"
name: "Backend Server: Node.js Socket.io Signaling & Web Integration"
requirements: "SRV-SOCKET"
depends_on: []
files_modified:
  - "server/package.json"
  - "server/index.js"
  - "web/package.json"
  - "web/src/components/Sender.jsx"
  - "web/src/components/Receiver.jsx"
autonomous: true
---

# Plan: Backend Server & Web Integration

Setup the signaling room coordination backend using Node.js, Express, and Socket.io, and integrate signaling capabilities into the web-side clients.

---

## Tasks

<task>
<name>Create Node.js Socket.io Server</name>
<read_first>
- [07-CONTEXT.md](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/.planning/phases/07-backend-server-integration/07-CONTEXT.md)
</read_first>
<action>
Create `server/` folder.
Write `server/package.json` with dependencies `express` and `socket.io`.
Write `server/index.js` to initialize the Express app and bind the Socket.io server on port 3000.
Implement room event routing: `join-room` binds sockets to room sessions, `bitmap-update` broadcasts missing frames to room siblings, and `transfer-completed` signals completion.
</action>
<acceptance_criteria>
- `server/package.json` and `server/index.js` exist.
- Server launches successfully on port 3000.
- Handles socket events: `join-room`, `bitmap-update`, `transfer-completed`.
</acceptance_criteria>
</task>

<task>
<name>Integrate Socket.io Client in Web App</name>
<read_first>
- [web/package.json](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/web/package.json)
- [web/src/components/Sender.jsx](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/web/src/components/Sender.jsx)
- [web/src/components/Receiver.jsx](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/web/src/components/Receiver.jsx)
</read_first>
<action>
Add `socket.io-client` to `web/package.json` dependencies.
Update `web/src/components/Sender.jsx` and `web/src/components/Receiver.jsx` to initialize a socket connection when a session starts.
Join the Room corresponding to the active Session UUID.
Implement sending/receiving missing chunk feedback logs.
</action>
<acceptance_criteria>
- `web/package.json` includes `socket.io-client`.
- Web components initiate connection and emit room events.
</acceptance_criteria>
</task>

---

## Verification Plan

### Automated Tests
- Run simple node test scripts inside `server/` using a mock client to assert room event relaying.

### Manual Verification
- Start Node server, open Web Sender and Web Receiver in two browser tabs with the same session, check socket connection logs, and verify indices list exchange works.
