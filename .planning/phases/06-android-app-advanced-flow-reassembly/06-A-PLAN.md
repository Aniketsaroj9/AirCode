---
phase: 6
wave: 1
plan_id: "06-A"
name: "Android App: Viewfinder ROI Crop & Tap-to-Focus"
requirements: "AND-ROI"
depends_on: []
files_modified:
  - "android/app/src/main/java/com/aircode/core/QrImageAnalyzer.kt"
  - "android/app/src/main/java/com/aircode/ui/ReceiverScreen.kt"
autonomous: true
---

# Plan: Viewfinder ROI Crop & Tap-to-Focus

Enhance the CameraX viewfinder behavior with touch-metering focus locks and calculate dynamic Region of Interest (ROI) bounding frames from scanned barcodes.

---

## Tasks

<task>
<name>Implement Viewfinder Tap-to-Focus and Lock</name>
<read_first>
- [ReceiverScreen.kt](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/android/app/src/main/java/com/aircode/ui/ReceiverScreen.kt)
</read_first>
<action>
Modify `ReceiverScreen.kt`.
Configure the CameraX `PreviewView` binding setup to access the bound `Camera` object.
Intercept tap coordinates on the viewfinder layout and call `camera.cameraControl.startFocusAndMetering` using `MeteringPointFactory` coordinates.
Configure the `FocusMeteringAction` to auto-cancel and revert to continuous autofocus after 5 seconds.
</action>
<acceptance_criteria>
- `ReceiverScreen.kt` compiles successfully.
- Implements touch listener to coordinate CameraX metering point creation.
- Metering action configures a 5-second lock duration.
</acceptance_criteria>
</task>

<task>
<name>Implement Dynamic ROI Bounding Crop</name>
<read_first>
- [QrImageAnalyzer.kt](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/android/app/src/main/java/com/aircode/core/QrImageAnalyzer.kt)
</read_first>
<action>
Modify `QrImageAnalyzer.kt`.
Extract the bounding box `Rect` from the decoded ML Kit `Barcode` object.
Expand the `Rect` by a 20% margin to compensate for motion.
Store the crop bounds and set `imageProxy.setCropRect(cropRect)` on subsequent analysis frames.
If scanning fails or yields zero barcodes for 3 consecutive frames, reset crop bounds to null (full screen) to regain tracking.
</action>
<acceptance_criteria>
- `QrImageAnalyzer.kt` compiles successfully.
- Dynamically sets `imageProxy.setCropRect` based on previous barcode bounding boxes.
- Resets crop bounds on successive missed frames.
</acceptance_criteria>
</task>

---

## Verification Plan

### Automated Tests
- Build verification ensuring no CameraX binding issues.

### Manual Verification
- Deploy app, launch Receiver Screen, tap viewfinder to see focus adjust, point at animated QR, and observe that tracking speeds up once barcode is caught.
