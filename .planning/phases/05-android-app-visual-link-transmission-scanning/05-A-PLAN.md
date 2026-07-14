---
phase: 5
wave: 1
plan_id: "05-A"
name: "Android App: Sender UI & Animated QR Generation"
requirements: "AND-GEN"
depends_on: []
files_modified:
  - "android/app/build.gradle.kts"
  - "android/app/src/main/java/com/aircode/ui/MainActivity.kt"
  - "android/app/src/main/java/com/aircode/core/QrGenerator.kt"
  - "android/app/src/main/java/com/aircode/ui/SenderScreen.kt"
autonomous: true
---

# Plan: Sender UI & ZXing QR Generation

Implement the animated QR code generator using ZXing and Jetpack Compose screens for file selection and QR animation playback.

---

## Tasks

<task>
<name>Update build.gradle.kts with Compose and ZXing</name>
<read_first>
- [build.gradle.kts](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/android/app/build.gradle.kts)
</read_first>
<action>
Add Jetpack Compose features and standard dependencies to the android application gradle config.
Add `buildFeatures { compose = true }` and `composeOptions { kotlinCompilerExtensionVersion = "1.5.8" }`.
Add dependencies for activity-compose, compose-bom, compose-ui, compose-material3, and ZXing core.
</action>
<acceptance_criteria>
- `build.gradle.kts` compiles successfully when synced.
- `build.gradle.kts` contains the ZXing dependency `com.google.zxing:core:3.5.3`.
- `build.gradle.kts` contains Compose UI implementation dependencies.
</acceptance_criteria>
</task>

<task>
<name>Create QrGenerator helper</name>
<read_first>
- [Chunker.kt](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/android/app/src/main/java/com/aircode/core/Chunker.kt)
</read_first>
<action>
Create `QrGenerator.kt` in `com.aircode.core`.
Implement a helper function `generateQrBitmap(content: String, size: Int): Bitmap` that uses ZXing's `MultiFormatWriter` to encode the payload text string.
Force error correction level to `M` (Medium) and character set to `UTF-8`.
Map the resulting bit matrix to black/white pixels and construct a `Bitmap` of config `ARGB_8888`.
</action>
<acceptance_criteria>
- `QrGenerator.kt` compiles successfully.
- Contains function `generateQrBitmap(content: String, size: Int): Bitmap`.
- Uses `ErrorCorrectionLevel.M` and character set `UTF-8`.
</acceptance_criteria>
</task>

<task>
<name>Implement Selector and Sender Screen Compose UI</name>
<read_first>
- [SenderViewModel.kt](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/android/app/src/main/java/com/aircode/ui/SenderViewModel.kt)
- [05-UI-SPEC.md](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/.planning/phases/05-android-app-visual-link-transmission-scanning/05-UI-SPEC.md)
</read_first>
<action>
Create `SenderScreen.kt` in `com.aircode.ui`.
Define Compose screens:
1. `MainSelectionScreen` - Two large card buttons: "Send File" and "Receive File".
2. `SenderScreen` - Displays selected file details, a center QR display container holding the Canvas drawing the current QR bitmap, progress indicator (e.g., "Chunk index / total"), and controls (Play/Pause, Stop/Reset).
Setup standard timing loops using Coroutines in the Compose side or ViewModel to cycle indices at 1.5 fps (666ms) when playing is active.
</action>
<acceptance_criteria>
- `SenderScreen.kt` compiles successfully.
- Contains `MainSelectionScreen` and `SenderScreen` composables.
- QR bitmap drawing uses Compose Canvas.
- Loop cycles chunk frames sequentially and halts on completion.
</acceptance_criteria>
</task>

<task>
<name>Wire MainActivity to Jetpack Compose</name>
<read_first>
- [MainActivity.kt](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/android/app/src/main/java/com/aircode/ui/MainActivity.kt)
</read_first>
<action>
Update `MainActivity.kt` to extend `ComponentActivity` instead of `AppCompatActivity`.
Initialize the Compose UI inside `onCreate` using `setContent { ... }`.
Manage screen navigation routing between Selection Screen, Sender Screen, and Receiver Screen (stubbed out for now).
Configure the file picker launcher to feed the picked Uri directly to `SenderViewModel.onFilePicked`.
</action>
<acceptance_criteria>
- `MainActivity.kt` compiles and extends `ComponentActivity`.
- Sets Compose content with appropriate navigation/screen states.
</acceptance_criteria>
</task>

---

## Verification Plan

### Automated Tests
- Build verification to ensure Compose + ZXing modules compile cleanly.
- Unit tests in `QrGeneratorTest.kt` verifying QR generation outputs non-null Bitmaps.

### Manual Verification
- Compile and run app, click "Send File", pick a small file, press "Start", and observe QR animation cycling on screen at 1.5 fps.
