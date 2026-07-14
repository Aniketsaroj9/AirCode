# Phase 4: Android App Foundation & Ingestion — Research

**Phase:** 4 — Android App: Foundation & Ingestion  
**Requirements:** AND-INGEST, AND-CHUNK  
**Researched:** 2026-07-14

## Summary

Phase 4 implements the pure byte-pipeline layer of the Android AirCode app: file ingestion via Android ContentResolver, conditional GZIP compression, fixed-size chunk framing with 13-byte big-endian headers, and Reed-Solomon parity encoding. The web client's three core modules — `compression.js`, `chunker.js`, and `reedSolomon.js` — serve as the exact specification for the Kotlin port. The most critical risk is the **signed-byte gotcha** in Kotlin's `ByteArray` (range -128 to 127 vs JavaScript's `Uint8Array` range 0–255); all GF(256) arithmetic must apply `.toInt() and 0xFF` to unsigned-treat every byte. The second critical constraint is `ByteOrder.BIG_ENDIAN` on every `ByteBuffer` header write to exactly match the web's `DataView.setUint16(offset, value, false)` calls.

---

## 1. ByteBuffer Big-Endian Header Packing

### Web Reference (chunker.js)
```js
view.setUint16(0, 0, false);          // Index 0 (false = big-endian)
view.setUint16(2, totalChunks, false); // Total (big-endian)
packet[4] = flags;
packet.set(parity, 5);     // bytes 5-12
packet.set(payload, 13);   // bytes 13+
```

### Kotlin Equivalent
```kotlin
val packet = ByteBuffer.allocate(13 + payloadBytes.size)
    .order(ByteOrder.BIG_ENDIAN)
packet.putShort(chunkIndex.toShort())   // bytes 0-1
packet.putShort(totalChunks.toShort())  // bytes 2-3
packet.put(flags)                        // byte 4
packet.put(parity)                       // bytes 5-12 (8 bytes)
packet.put(payloadBytes)                 // bytes 13+
val result: ByteArray = packet.array()
```

**Key gotcha:** Kotlin's `Short` is signed. Use `.toShort()` for `chunkIndex` and `totalChunks` (values 0–65535 fit). For parsing, use `ByteBuffer.wrap(bytes).order(BIG_ENDIAN).short.toInt() and 0xFFFF` to recover unsigned uint16.

**Exact header layout (locked from Phase 1):**
```
[0-1]  : chunkIndex   uint16 big-endian
[2-3]  : totalChunks  uint16 big-endian
[4]    : flags        uint8
           Bit 7 (0x80): is_compressed
           Bit 6 (0x40): is_encrypted  (always 0 in Phase 4)
           Bit 5 (0x20): is_last_chunk
           Bit 4 (0x10): is_manifest
[5-12] : RS parity    8 bytes (output of rsEncode)
[13+]  : payload      variable length
```

---

## 2. Android ContentResolver File Reading

### Size Check BEFORE Full Load
Use `openFileDescriptor` to get size without reading bytes into memory:
```kotlin
val pfd = contentResolver.openFileDescriptor(uri, "r")
    ?: throw IOException("Cannot open file")
val fileSizeBytes = pfd.statSize
pfd.close()
if (fileSizeBytes > 500 * 1024) {
    throw FileTooLargeException("File exceeds 500KB limit ($fileSizeBytes bytes)")
}
```

### Full Byte Read
```kotlin
val bytes: ByteArray = contentResolver.openInputStream(uri)?.use { stream ->
    stream.readBytes()  // Kotlin stdlib — reads entire stream to ByteArray
} ?: throw IOException("Cannot read file stream")
```

### Coroutines Pattern
All file I/O must run on `Dispatchers.IO` to avoid blocking the main thread:
```kotlin
// In ViewModel
viewModelScope.launch {
    val result = withContext(Dispatchers.IO) {
        fileIngester.ingest(uri)
    }
    // Update UI state from result
}
```

### File Picker Setup
```kotlin
// Launch picker
val pickFileLauncher = registerForActivityResult(
    ActivityResultContracts.OpenDocument()
) { uri: Uri? ->
    uri?.let { viewModel.onFilePicked(it) }
}
pickFileLauncher.launch(arrayOf("*/*"))
```

`ActivityResultContracts.OpenDocument()` corresponds to `ACTION_OPEN_DOCUMENT`. Passing `"*/*"` allows any file type — consistent with CONTEXT.md D-02.

---

## 3. GZIPOutputStream Compression

### Web Reference (compression.js)
```js
const compressed = gzipSync(bytes);  // fflate
if (compressed.length < bytes.length) {
    return { bytes: compressed, compressed: true };
}
return { bytes, compressed: false };
```

### Kotlin Equivalent (Java built-in — no extra dependency)
```kotlin
fun compress(input: ByteArray): ByteArray {
    val bos = ByteArrayOutputStream()
    GZIPOutputStream(bos).use { gzip -> gzip.write(input) }
    return bos.toByteArray()
}

fun shouldCompress(input: ByteArray): Boolean {
    val compressed = compress(input)
    return compressed.size < input.size
}
```

### Compressor.kt Logic
```kotlin
fun compressIfBeneficial(bytes: ByteArray, magicHex: String): CompressResult {
    val alreadyCompressed = isAlreadyCompressed(magicHex)
    if (alreadyCompressed) return CompressResult(bytes, false)

    return try {
        val compressed = compress(bytes)
        if (compressed.size < bytes.size) {
            CompressResult(compressed, true)
        } else {
            CompressResult(bytes, false)
        }
    } catch (e: IOException) {
        CompressResult(bytes, false)  // Fallback to raw
    }
}
```

---

## 4. Magic Byte Detection

### Web Reference (compression.js)
```js
if (magicHex.startsWith('ffd8ff'))     return 'jpeg';
if (magicHex.startsWith('89504e47'))   return 'png';
if (magicHex.startsWith('47494638'))   return 'gif';
if (magicHex.startsWith('52494646'))   return 'webp';
if (magicHex.startsWith('1a45dfa3'))   return 'mkv';
// MP4 variants checked by 3 different 4-byte BOX sizes
```

### Magic Byte Table
| Type | Magic Hex | Skip Compression |
|------|-----------|-----------------|
| JPEG | `FF D8 FF` (first 3 bytes) | ✅ |
| PNG | `89 50 4E 47` | ✅ |
| GIF | `47 49 46 38` | ✅ |
| WebP | `52 49 46 46` (first 4) | ✅ |
| MP4 | `00 00 00 18` / `14` / `20` at bytes 0-3 | ✅ |
| MKV | `1A 45 DF A3` | ✅ |
| PDF | `25 50 44 46` | ❌ (compress) |
| ZIP/DOCX/XLSX | `50 4B 03 04` | ❌ (compress) |
| Unknown | — | try-and-pick-smaller |

### Kotlin Implementation
```kotlin
fun getMagicHex(bytes: ByteArray): String =
    bytes.take(8).joinToString("") { "%02x".format(it.toInt() and 0xFF) }

fun isAlreadyCompressed(magicHex: String): Boolean {
    return magicHex.startsWith("ffd8ff")    ||  // JPEG
           magicHex.startsWith("89504e47")  ||  // PNG
           magicHex.startsWith("47494638")  ||  // GIF
           magicHex.startsWith("52494646")  ||  // WebP
           magicHex.startsWith("1a45dfa3")  ||  // MKV
           // MP4 variants
           magicHex.startsWith("00000018") ||
           magicHex.startsWith("00000014") ||
           magicHex.startsWith("00000020")
}
```

**Key gotcha:** Kotlin bytes are **signed** (-128 to 127). Use `.toInt() and 0xFF` when converting to hex string. Without this, byte `0xFF` becomes `-1` and `"%02x".format(-1)` produces `"ffffffff"` (wrong). The `.format(it.toInt() and 0xFF)` approach is mandatory.

---

## 5. GF(256) Reed-Solomon Kotlin Port

### Algorithm Overview (from reedSolomon.js)
The web client uses:
- **Primitive polynomial:** x^8 + x^4 + x^3 + x^2 + 1 = decimal **285** = `0x11d`
- **GF tables:** 512-entry `expTable`, 256-entry `logTable` (built at initialization)
- **Encoder:** Polynomial long-division producing `nParity=8` remainder bytes
- **Decoder:** Berlekamp-Massey → Chien search → Forney algorithm

### The Critical Signed-Byte Gotcha

JavaScript `Uint8Array` stores values 0–255. Kotlin `ByteArray` stores values -128–127. This is the **#1 porting risk**:

```kotlin
// WRONG — Kotlin byte 0xFF = -1, but GF(256) needs 255
val a: Byte = -1
logTable[a.toInt()] // IndexOutOfBoundsException! Index = -1

// CORRECT — mask to 0-255 range
val a: Byte = -1
logTable[a.toInt() and 0xFF] // logTable[255] — correct
```

**Every array index using a byte value must apply `.toInt() and 0xFF`.**

### GF Table Initialization (Kotlin)
```kotlin
private val expTable = IntArray(512)
private val logTable = IntArray(256)

init {
    var temp = 1
    for (i in 0 until 255) {
        expTable[i] = temp
        logTable[temp] = i
        temp = temp shl 1
        if (temp and 0x100 != 0) {
            temp = temp xor 0x11d  // primitive polynomial
        }
    }
    for (i in 255 until 512) {
        expTable[i] = expTable[i - 255]
    }
}
```

### GF Multiplication (Kotlin)
```kotlin
private fun gfMul(a: Int, b: Int): Int {
    if (a == 0 || b == 0) return 0
    return expTable[logTable[a] + logTable[b]]
}
```

Note: Use `Int` throughout — not `Byte` — to avoid signed overflow in intermediate calculations.

### RS Encode (Kotlin) — mirrors rsEncode in reedSolomon.js
```kotlin
fun rsEncode(data: ByteArray, nParity: Int = 8): ByteArray {
    val gen = getGeneratorPolynomial(nParity)
    val rem = IntArray(nParity)

    for (byte in data) {
        val feedback = (byte.toInt() and 0xFF) xor rem[0]
        for (j in 0 until nParity - 1) {
            rem[j] = rem[j + 1] xor gfMul(feedback, gen[j + 1])
        }
        rem[nParity - 1] = gfMul(feedback, gen[nParity])
    }
    return ByteArray(nParity) { rem[it].toByte() }
}
```

### Generator Polynomial (Kotlin)
```kotlin
private fun getGeneratorPolynomial(nParity: Int): IntArray {
    var g = intArrayOf(1)
    for (i in 0 until nParity) {
        val root = expTable[i]
        val term = intArrayOf(1, root)
        g = polyMul(g, term)
    }
    return g
}
```

### Cross-Platform Compatibility Test
To verify the Kotlin RS port is byte-for-byte compatible with the JS encoder:
```kotlin
@Test fun `rsEncode matches js reference output`() {
    // Use a known input and expected parity bytes derived from running the JS encoder
    val input = byteArrayOf(1, 2, 3, 4, 5, 6, 7, 8)
    val expectedParity = byteArrayOf(/* values from JS reedSolomon.js */...)
    val actual = ReedSolomon.rsEncode(input)
    assertArrayEquals(expectedParity, actual)
}
```
Reference parity must be computed by running `rsEncode(new Uint8Array([1,2,3,4,5,6,7,8]))` in Node.js and recording output.

---

## 6. Android Project Structure

### Minimal build.gradle.kts for Phase 4
```kotlin
android {
    compileSdk = 34
    defaultConfig {
        applicationId = "com.aircode"
        minSdk = 26  // Android 8.0+ for CameraX (deferred) and modern APIs
        targetSdk = 34
        versionCode = 1
        versionName = "0.1.0"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    // Phase 4 only needs:
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.7.3")
    // JSON serialization for manifest frame
    implementation("com.google.code.gson:gson:2.10.1")
    // Test
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.7.3")
}
```

**No CameraX, ML Kit, ZXing, or Compose needed in Phase 4** — those are Phase 5+ concerns.

### Package Layout
```
com.aircode/
├── core/
│   ├── ReedSolomon.kt     (GF(256) encoder/decoder port from reedSolomon.js)
│   ├── Chunker.kt         (createChunks / parseChunk port from chunker.js)
│   ├── Compressor.kt      (compressIfBeneficial port from compression.js)
│   └── FileIngester.kt    (ContentResolver + magic bytes + orchestrates pipeline)
├── ui/
│   ├── SenderScreen.kt    (Compose screen — stub in Phase 4, full in Phase 5)
│   ├── SenderViewModel.kt (holds file pick state, triggers Ingester)
│   └── ReceiverScreen.kt  (stub)
└── data/
    └── TransferSession.kt  (session UUID, filename, sha256, chunk list)
```

---

## 7. JSON Serialization & Manifest Frame

### Manifest JSON Structure (locked from Phase 1)
```json
{
  "name": "filename.ext",
  "size": 102400,
  "total": 120,
  "sha256": "abc123...",
  "session": "uuid-v4",
  "ts": 1720000000000,
  "compressed": true,
  "encrypted": false
}
```

### Kotlin Implementation (Gson)
```kotlin
data class ManifestFrame(
    val name: String,
    val size: Int,
    val total: Int,
    val sha256: String,
    val session: String,
    val ts: Long,
    val compressed: Boolean,
    val encrypted: Boolean = false
)

val manifest = ManifestFrame(
    name = fileName,
    size = fileBytes.size,
    total = totalChunks,
    sha256 = sha256Hex(originalBytes),
    session = UUID.randomUUID().toString(),
    ts = System.currentTimeMillis(),
    compressed = isCompressed
)
val manifestJson = Gson().toJson(manifest)
```

### SHA-256 (Java built-in)
```kotlin
fun sha256Hex(bytes: ByteArray): String {
    val digest = MessageDigest.getInstance("SHA-256")
    return digest.digest(bytes).joinToString("") { "%02x".format(it.toInt() and 0xFF) }
}
```

### Payload Encoding
The web client encodes the manifest as: `btoa(JSON.stringify(manifest))` then UTF-8 encodes the base64 string into bytes for the packet payload. Kotlin equivalent:
```kotlin
val manifestJson = Gson().toJson(manifest)
val manifestBase64 = Base64.encodeToString(manifestJson.toByteArray(Charsets.UTF_8), Base64.NO_WRAP)
val payloadBytes = manifestBase64.toByteArray(Charsets.UTF_8)
```

---

## 8. Testing Strategy

### Unit Test Matrix

| Class | Test | Assertion |
|-------|------|-----------|
| `ReedSolomon` | `rsEncode(knownInput)` == known parity | Byte-for-byte match vs JS output |
| `ReedSolomon` | `rsDecode` corrects 1-4 bit errors | Restored original bytes |
| `Compressor` | JPEG magic → skip compression | `CompressResult.compressed == false` |
| `Compressor` | Text bytes → compress if beneficial | `CompressResult.compressed == true` |
| `Chunker` | Header bytes 0-1 == big-endian chunkIndex | `ByteBuffer.wrap(chunk).order(BIG_ENDIAN).short == 0` |
| `Chunker` | Header bytes 2-3 == big-endian totalChunks | Correct uint16 |
| `Chunker` | Flags byte bit 7 set when compressed | `(flags and 0x80) != 0` |
| `FileIngester` | 501KB file rejected | `FileTooLargeException` thrown |
| `FileIngester` | JPEG bytes skip compression | `isCompressed == false` |
| Integration | Full pipeline: file → chunks → parse back | Reassembled bytes match original |

### Cross-Platform RS Test Procedure
1. Run `node -e "const {rsEncode}=await import('./web/src/core/reedSolomon.js'); console.log(JSON.stringify(Array.from(rsEncode(new Uint8Array([1,2,3,4,5,6,7,8])))))"` to get JS reference parity output.
2. Hard-code reference parity as expected values in `ReedSolomonTest.kt`.
3. Assert `ReedSolomon.rsEncode(byteArrayOf(1,2,3,4,5,6,7,8))` == reference parity.

---

## Key Risks

1. **Signed-Byte Gotcha (HIGH):** Kotlin `ByteArray` values -128–127 vs JS `Uint8Array` 0–255. Every GF array lookup and hex format call requires `.toInt() and 0xFF`. Missed occurrences silently produce wrong parity and corrupt cross-platform decoding.

2. **Generator Polynomial Drift (HIGH):** If `getGeneratorPolynomial` uses a different start index or different root formula than the JS version, parity bytes will diverge. The cross-platform unit test is mandatory — run it immediately after porting.

3. **Base64 Encoding Variant (MEDIUM):** The web uses `btoa()` (no line breaks, no padding stripping) and `Base64.NO_WRAP` in Android matches this. If `Base64.DEFAULT` (which adds `\n`) is used, the packet payload will mismatch. **Always use `Base64.NO_WRAP`.**

4. **ByteBuffer Endianness Default (MEDIUM):** `ByteBuffer.allocate(n)` uses **little-endian by default**. Forgetting `.order(ByteOrder.BIG_ENDIAN)` will silently produce reversed header bytes that parse correctly on Android but fail on the web receiver.

5. **MP4 Magic Byte Variants (LOW):** The web checks 3 different 4-byte box size values for MP4 (`00000018`, `00000014`, `00000020`). The Kotlin port must include all three — otherwise some MP4 files will be (harmlessly) gzip-attempted.

---

## Implementation Order

1. **`ReedSolomon.kt`** — Port the GF(256) encoder first. Validate immediately with cross-platform unit test against JS reference output. Nothing works if RS is wrong.
2. **`Compressor.kt`** — Port magic byte detection and `compressIfBeneficial`. Simple Kotlin extension on `ByteArray`.
3. **`Chunker.kt`** — Port `createChunks` and `parseChunk`. Depends on `ReedSolomon` and `Compressor`. Test header byte layout with `ByteBuffer.wrap` parsing.
4. **`FileIngester.kt`** — Orchestrate: ContentResolver → size check → magic hex → compress → chunk. Coroutine-wrapped.
5. **`SenderViewModel.kt`** — Wire file picker ActivityResult → `FileIngester.ingest()` → expose chunk list as `StateFlow`.
6. **Integration test** — Full pipeline test using a sample file: verify chunk count, header format, RS parity, and manifest JSON content.

---

## RESEARCH COMPLETE
