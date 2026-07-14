# Phase 07: Backend Server Integration - Research

## Research Summary

This phase integrates signaling support across Web and Android environments:
1. **Socket.io Server (SRV-SOCKET):** Manages dynamic room joins mapped to session UUIDs, logging statistics.
2. **Dynamic Rates (SRV-SOCKET):** Senders automatically scale display intervals between 200ms and 2000ms based on missing-index percentages.
3. **Android Socket lifecycle:** Uses the official `socket.io-client` Java library, binding listeners inside background threads and dispatching status updates back to the UI.

---

## Technical Options and Decisions

### 1. Backend Server Setup
- **Express + Socket.io:**
  - Create `server/` with `index.js`, `package.json`, installing `express` and `socket.io`.
  - Listen on port 3000.
  - Setup room message routing:
    ```javascript
    io.on('connection', (socket) => {
        socket.on('join-room', ({ room }) => {
            socket.join(room);
            console.log(`Socket ${socket.id} joined room: ${room}`);
        });
        socket.on('bitmap-update', (data) => {
            socket.to(data.room).emit('bitmap-update', data);
        });
        socket.on('transfer-completed', (data) => {
            socket.to(data.room).emit('transfer-completed');
        });
    });
    ```

### 2. Android Socket Client Integration
- **Dependency:** `io.socket:socket.io-client:2.1.0`.
- **Initialization:**
  ```kotlin
  val options = IO.Options().apply {
      transports = arrayOf(WebSocket.NAME) // Force WebSocket to bypass polling delay
  }
  val socket = IO.socket("http://10.0.2.2:3000", options) // 10.0.2.2 points to host machine from emulator
  ```
- **Thread Safety:**
  Socket.io listeners invoke callbacks on dedicated background threads. Updates modifying ViewModel `MutableStateFlow` or compose states must be dispatched using `viewModelScope.launch` or wrapped in `withContext(Dispatchers.Main)` to prevent UI thread execution exceptions.

### 3. Adaptive Rate Tuning Algorithm
- Let `delayMs` be the current cycle delay (initially 666ms / 1.5 fps).
- When receiving a `bitmap-update` packet containing a list of `missing` indices:
  - Calculate `lossFraction = missing.size.toFloat() / totalExpected.toFloat()`.
  - If `lossFraction > 0.10f`: increase delay (slower display): `delayMs = (delayMs * 1.3f).toLong().coerceAtMost(2000L)`.
  - If `lossFraction < 0.02f`: decrease delay (faster display): `delayMs = (delayMs * 0.85f).toLong().coerceAtLeast(200L)`.

---

## Verification Plan

### Automated Tests
- Server side unit tests using `socket.io-client` in Node.js to verify clients receive room signals and acknowledge events.

### Manual Verification
- Launch local server, run Android Sender and Web Receiver (or vice-versa), join the same room session, scan QR codes, block camera slightly to induce packet loss, and verify the sender steps down its display speed automatically.
