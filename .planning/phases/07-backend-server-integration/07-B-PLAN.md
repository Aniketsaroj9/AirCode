---
phase: 7
wave: 2
plan_id: "07-B"
name: "Android App: Socket.io Client Integration & Adaptive FPS"
requirements: "SRV-SOCKET"
depends_on: ["07-A"]
files_modified:
  - "android/app/build.gradle.kts"
  - "android/app/src/main/java/com/aircode/ui/SenderViewModel.kt"
  - "android/app/src/main/java/com/aircode/ui/ReceiverViewModel.kt"
  - "android/app/src/main/java/com/aircode/ui/SenderScreen.kt"
autonomous: true
---

# Plan: Android Client Socket.io & Adaptive FPS

Add the Socket.io client dependency to Android app, setup connection callbacks in ViewModels, and implement the adaptive frame rate tuning algorithm on the sender.

---

## Tasks

<task>
<name>Add Android Socket.io Dependencies</name>
<read_first>
- [build.gradle.kts](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/android/app/build.gradle.kts)
</read_first>
<action>
Add `implementation("io.socket:socket.io-client:2.1.0")` dependency to `android/app/build.gradle.kts`.
</action>
<acceptance_criteria>
- `build.gradle.kts` successfully compiles.
- Contains the official Socket.io dependency.
</acceptance_criteria>
</task>

<task>
<name>Integrate Socket Client in ViewModels</name>
<read_first>
- [SenderViewModel.kt](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/android/app/src/main/java/com/aircode/ui/SenderViewModel.kt)
- [ReceiverViewModel.kt](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/android/app/src/main/java/com/aircode/ui/ReceiverViewModel.kt)
</read_first>
<action>
Modify `SenderViewModel.kt` and `ReceiverViewModel.kt`.
Initialize the `Socket` instance pointing to the backend IP (e.g., `http://10.0.2.2:3000` for emulators, default config port 3000).
Establish socket connection and emit `join-room` when starting a session.
Disconnect sockets when reset methods are called.
Coordinate UI updates by switching background socket listener callbacks to `Dispatchers.Main`.
</action>
<acceptance_criteria>
- Both ViewModels compile successfully.
- Correctly open socket connections, join room IDs, and clean up.
- Updates are thread-safe.
</acceptance_criteria>
</task>

<task>
<name>Implement Adaptive FPS Tuning on Android Sender</name>
<read_first>
- [SenderScreen.kt](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/android/app/src/main/java/com/aircode/ui/SenderScreen.kt)
- [07-CONTEXT.md](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/.planning/phases/07-backend-server-integration/07-CONTEXT.md)
</read_first>
<action>
Modify `SenderScreen.kt` and `SenderViewModel.kt`.
Make the loop interval delay mutable in the animation loops (defaulting to 666ms / 1.5 fps).
Listen to `bitmap-update` updates over Socket.io.
If missing chunk ratio > 10%, multiply delay by 1.3x (slowing down, max 2000ms).
If loss ratio < 2%, multiply delay by 0.85x (speeding up, min 200ms).
Update HUD to display current active FPS speed.
</action>
<acceptance_criteria>
- Timing loop dynamically scales delay intervals.
- Handles adaptive tuning bounds [200ms, 2000ms].
- HUD renders the current cycle speed dynamically.
</acceptance_criteria>
</task>

---

## Verification Plan

### Automated Tests
- Build check to ensure compile matches.

### Manual Verification
- Start Node server, open Android Sender and Web Receiver (or vice-versa), join the same room session, scan QR codes, block camera slightly to induce packet loss, and verify the sender steps down its display speed automatically.
