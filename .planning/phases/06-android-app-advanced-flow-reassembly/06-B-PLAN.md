---
phase: 6
wave: 2
plan_id: "06-B"
name: "Android App: Reassembly, Decompression, and MediaStore Saving"
requirements: "AND-REASSEMBLY"
depends_on: ["06-A"]
files_modified:
  - "android/app/src/main/java/com/aircode/core/FileReassembler.kt"
  - "android/app/src/main/java/com/aircode/core/StorageHelper.kt"
  - "android/app/src/main/java/com/aircode/ui/ReceiverViewModel.kt"
  - "android/app/src/main/java/com/aircode/ui/ReceiverScreen.kt"
autonomous: true
---

# Plan: Reassembly, Decompression, and MediaStore Saving

Implement the byte-level reassembly engine, GZIP decompression, integrity verification, and MediaStore storage saving routines.

---

## Tasks

<task>
<name>Create FileReassembler Helper</name>
<read_first>
- [Compressor.kt](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/android/app/src/main/java/com/aircode/core/Compressor.kt)
</read_first>
<action>
Create `FileReassembler.kt` in `com.aircode.core`.
Implement `reassemble(chunks: Map<Int, String>, isCompressed: Boolean, expectedHash: String): ByteArray?`.
Stitch chunks `1 until total` Base64 payloads into one block.
Decode using Base64.NO_WRAP.
If `isCompressed` is true, run bytes through `GZIPInputStream` to decompress.
Hash decompressed bytes using SHA-256 and assert it matches `expectedHash`.
</action>
<acceptance_criteria>
- `FileReassembler.kt` compiles successfully.
- Contains function `reassemble` returning ByteArray or null.
- Correctly decompresses GZIP payloads and verifies SHA-256 integrity.
</acceptance_criteria>
</task>

<task>
<name>Create StorageHelper</name>
<read_first>
- [06-CONTEXT.md](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/.planning/phases/06-android-app-advanced-flow-reassembly/06-CONTEXT.md)
</read_first>
<action>
Create `StorageHelper.kt` in `com.aircode.core`.
Implement `saveFileToDownloads(context: Context, fileName: String, fileBytes: ByteArray): Uri?`.
Query `MediaStore.Downloads` database to check if a file with the same name exists.
If duplicate exists, recursively find `name (1).ext`, `name (2).ext` incremented names.
Insert content values with `IS_PENDING` set to 1.
Write raw bytes using `ContentResolver.openOutputStream` and set `IS_PENDING` to 0.
</action>
<acceptance_criteria>
- `StorageHelper.kt` compiles successfully.
- Contains `saveFileToDownloads` function returning the URI of the saved file.
- Handles filename duplication by appending incrementing digits.
- Correctly marks files as pending while writing.
</acceptance_criteria>
</task>

<task>
<name>Create ReceiverViewModel</name>
<read_first>
- [ReceiverScreen.kt](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/android/app/src/main/java/com/aircode/ui/ReceiverScreen.kt)
</read_first>
<action>
Create `ReceiverViewModel.kt` in `com.aircode.ui`.
Define sealed UI state `ReceiverUiState` (Idle, Scanning, Reassembling, Success, Error).
Manage the temporary map of scanned chunks, tracking indices, manifest data, and completion status.
When all chunks are caught, invoke `FileReassembler` on IO coroutines.
If reassembly passes, invoke `StorageHelper` to save the file and update state to Success.
</action>
<acceptance_criteria>
- `ReceiverViewModel.kt` compiles successfully.
- Exposes `ReceiverUiState` and standard methods to add scanned chunk frames.
- Triggers reassembly and MediaStore saving automatically upon full capture.
</acceptance_criteria>
</task>

<task>
<name>Integrate ReceiverScreen with ReceiverViewModel</name>
<read_first>
- [ReceiverScreen.kt](file:///c:/Users/ANIKET%20SAROJ/Desktop/AirCode/android/app/src/main/java/com/aircode/ui/ReceiverScreen.kt)
</read_first>
<action>
Modify `ReceiverScreen.kt`.
Bind `ReceiverViewModel` to the Compose screen state.
Pass decoded packets from `QrImageAnalyzer` directly to `ReceiverViewModel.onChunkCaptured`.
Update the viewfinder and HUD to reflect state from `ReceiverUiState` (showing Success with saved file URI, or Error alerts).
</action>
<acceptance_criteria>
- `ReceiverScreen.kt` compiles successfully.
- Removes raw local states, routing data through `ReceiverViewModel`.
- Updates UI to render success/error states on screen.
</acceptance_criteria>
</task>

---

## Verification Plan

### Automated Tests
- Unit tests in `FileReassemblerTest.kt` verifying GZIP decompression and SHA-256 hashes against original bytes.

### Manual Verification
- Point receiver camera at the sender animated QR sequence. Verify the progress indicator increments, the state advances to Success, and the saved file is viewable in the system Downloads application.
