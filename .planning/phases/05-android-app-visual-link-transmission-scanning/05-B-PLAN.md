---
phase: 5
wave: 2
plan_id: "05-B"
name: "Android App: Receiver Viewfinder & ML Kit Scanning"
requirements: "AND-SCAN"
depends_on: ["05-A"]
files_modified:
  - "android/app/build.gradle.kts"
  - "android/app/src/main/AndroidManifest.xml"
  - "android/app/src/main/java/com/aircode/core/QrImageAnalyzer.kt"
  - "android/app/src/main/java/com/aircode/ui/ReceiverScreen.kt"
  - "android/app/src/main/java/com/aircode/ui/MainActivity.kt"
autonomous: true
---

# Plan: Receiver Viewfinder & ML Kit Scanning

Configure CameraX 720p preview rendering and setup the ML Kit Barcode Analyzer running asynchronously on a background Executor thread.

---

## Tasks

<task>
<name>Add CameraX and ML Kit Dependencies</name>
<read_first>
- [build.gradle.kts](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/android/app/build.gradle.kts)
</read_first>
<action>
Add CameraX core, camera2, lifecycle, and view dependencies to `build.gradle.kts`.
Add Google ML Kit Barcode Scanning dependency `com.google.mlkit:barcode-scanning:17.2.0`.
</action>
<acceptance_criteria>
- `build.gradle.kts` successfully compiles.
- Contains CameraX dependencies.
- Contains ML Kit Barcode Scanning dependency.
</acceptance_criteria>
</task>

<task>
<name>Declare Camera Permissions in AndroidManifest</name>
<read_first>
- [AndroidManifest.xml](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/android/app/src/main/AndroidManifest.xml)
</read_first>
<action>
Add `<uses-permission android:name="android.permission.CAMERA" />` and `<uses-feature android:name="android.hardware.camera" />` to `AndroidManifest.xml`.
</action>
<acceptance_criteria>
- `AndroidManifest.xml` contains the `android.permission.CAMERA` permission declaration.
</acceptance_criteria>
</task>

<task>
<name>Create QrImageAnalyzer</name>
<read_first>
- [Chunker.kt](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/android/app/src/main/java/com/aircode/core/Chunker.kt)
</read_first>
<action>
Create `QrImageAnalyzer.kt` in `com.aircode.core` extending `ImageAnalysis.Analyzer`.
Set up `BarcodeScanner` using `BarcodeScanning.getClient()`.
In `analyze(imageProxy: ImageProxy)`, extract `InputImage` from `imageProxy`.
Process the image asynchronously using `BarcodeScanner.process()`.
On success, filter QR codes, extract string payloads, parse them via `Chunker.parseChunk()`, correct parity errors using `ReedSolomon.rsDecode()`, and forward results back to the receiver UI context.
Release the frame buffer by calling `imageProxy.close()` inside the ML Kit completion listeners.
</action>
<acceptance_criteria>
- `QrImageAnalyzer.kt` compiles successfully.
- Implements `ImageAnalysis.Analyzer`.
- Invokes `imageProxy.close()` on all completion paths to prevent frame freeze.
- Filters out non-QR barcodes.
</acceptance_criteria>
</task>

<task>
<name>Build Receiver Viewfinder Compose UI</name>
<read_first>
- [05-UI-SPEC.md](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/.planning/phases/05-android-app-visual-link-transmission-scanning/05-UI-SPEC.md)
</read_first>
<action>
Create `ReceiverScreen.kt` in `com.aircode.ui`.
Define `ReceiverScreen` composable containing a `AndroidView` wrapping a CameraX `PreviewView`.
Overlay a cyan viewfinder bounding box on top of the preview container.
Render a status HUD overlay representing the current transmission statistics (scanned chunks, total manifest length, error corrections).
Ask for camera permissions dynamically before launching the viewfinder.
</action>
<acceptance_criteria>
- `ReceiverScreen.kt` compiles successfully.
- Contains a CameraX `PreviewView` layout in `AndroidView`.
- Triggers dynamic runtime permission request for Camera access.
</acceptance_criteria>
</task>

<task>
<name>Integrate ReceiverScreen in MainActivity navigation</name>
<read_first>
- [MainActivity.kt](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/android/app/src/main/java/com/aircode/ui/MainActivity.kt)
</read_first>
<action>
Update navigation routing in `MainActivity.kt` to allow navigating to `ReceiverScreen` when the user selects "Receive File" from the selection screen.
</action>
<acceptance_criteria>
- Selector screen launches `ReceiverScreen` correctly.
- Navigating back from `ReceiverScreen` returns to the selection screen.
</acceptance_criteria>
</task>

---

## Verification Plan

### Automated Tests
- Build verification to ensure all CameraX and ML Kit libraries compile cleanly.
- Unit tests verifying scanned packets can be correctly parsed and corrected by the receiver-side integration pipeline.

### Manual Verification
- Deploy app to a device, grant camera permissions, point the camera at a QR code, and verify that ML Kit detects the QR code and logs its parsed content in the HUD.
