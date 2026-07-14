## Plan Summary: 07-B — Android Client Socket.io & Adaptive FPS

**Status:** Complete  
**Commit:** 7b211aa  
**Completed:** 2026-07-14  
**Depends on:** 07-A (Node.js Socket.io Signaling & Web Integration)

### What was built

1. **Android Gradle Configuration** — Added the official Java Socket.io client dependency `implementation("io.socket:socket.io-client:2.1.0")` to `android/app/build.gradle.kts` (excluding duplicate JSON parser classes).

2. **`SenderViewModel.kt` Socket Lifecycle** —
   - Initializes Socket.io client pointing to localhost backend port 5000 (`http://10.0.2.2:5000` emulator bridge).
   - Emits `join-room` once file ingestion completes.
   - Listens to `bitmap-update` updates containing missing index arrays.
   - Triggers `transfer-completed` and cleanly disconnects on reset.

3. **Adaptive Timing Tuner** — Implemented the loss-fraction calculator inside `SenderViewModel.kt`. If the receiver reports >10% of total packets are missing, step down timing speed (multiply loop delay by 1.3x up to 2000ms max). If loss drops below 2%, step up timing speed (multiply loop delay by 0.85x down to 200ms min).

4. **`ReceiverViewModel.kt` Room Feedback** —
   - Auto-opens Socket.io room joins upon scanning manifest frame 0 (session UUID acquisition).
   - Computes diff lists between expected index counts and current `receivedChunksMap` keys.
   - Emits `bitmap-update` updates recursively as chunks are captured.
   - Emits `transfer-completed` upon successful integrity checks.

5. **`SenderScreen.kt` Integration** — Binds ViewModel `currentDelayMs` and `activeIndices` state flows. Dynamically resizes Canvas loops and shifts index cycles from sequential loops to subset indexes.

### Key decisions
- Forced transport protocol configurations to WebSockets on Java socket clients to bypass HTTP polling initialization latencies.
- Safe thread switches: ViewModel state flows are updated on the Main dispatcher (`Dispatchers.Main`) to prevent Compose state thread access exceptions.

### Key files created/modified
- `android/app/build.gradle.kts`
- `android/app/src/main/java/com/aircode/ui/SenderViewModel.kt`
- `android/app/src/main/java/com/aircode/ui/ReceiverViewModel.kt`
- `android/app/src/main/java/com/aircode/ui/SenderScreen.kt`
- `android/app/src/main/java/com/aircode/ui/MainActivity.kt`
