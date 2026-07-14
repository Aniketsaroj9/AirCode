---
plan: 04-A
phase: 4
wave: 1
title: "Android Core: ReedSolomon.kt & Compressor.kt"
requirements_addressed: [AND-CHUNK, AND-INGEST]
depends_on: []
files_modified:
  - android/app/build.gradle.kts
  - android/app/src/main/java/com/aircode/core/ReedSolomon.kt
  - android/app/src/main/java/com/aircode/core/Compressor.kt
  - android/app/src/test/java/com/aircode/core/ReedSolomonTest.kt
  - android/app/src/test/java/com/aircode/core/CompressorTest.kt
autonomous: true
---

<objective>
Port the web client's GF(256) Reed-Solomon encoder (reedSolomon.js) and the GZIP compression logic (compression.js) to Kotlin as standalone, dependency-free classes. These are the two foundational building blocks for all subsequent Phase 4 work. The RS encoder must produce byte-for-byte identical parity output to the JavaScript implementation for the same input — this is a hard requirement for cross-platform decoding.
</objective>

<must_haves>
- ReedSolomon.rsEncode(data, 8) produces the same 8 parity bytes as rsEncode(data, 8) in reedSolomon.js for the same input
- Compressor.getMagicHex() correctly returns 16-char hex string for first 8 bytes of a file
- Compressor.isAlreadyCompressed() returns true for JPEG, PNG, GIF, WebP, MP4, MKV magic bytes
- Compressor.compressIfBeneficial() uses GZIPOutputStream (no 3rd-party dependency)
- All unit tests pass
</must_haves>

---

## Task A1: Set Up Android Project Structure & build.gradle.kts

<read_first>
- .planning/phases/04-android-app-foundation-ingestion/04-CONTEXT.md
- .planning/phases/04-android-app-foundation-ingestion/04-RESEARCH.md
</read_first>

<action>
Create the Android app skeleton under `android/` with this exact structure:

```
android/
├── app/
│   ├── build.gradle.kts
│   ├── src/
│   │   ├── main/
│   │   │   ├── AndroidManifest.xml
│   │   │   └── java/com/aircode/core/   (empty, source added in A2/A3)
│   │   └── test/
│   │       └── java/com/aircode/core/   (empty, tests added in A4/A5)
├── build.gradle.kts
└── settings.gradle.kts
```

**`android/settings.gradle.kts`:**
```kotlin
rootProject.name = "AirCode"
include(":app")
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
```

**`android/build.gradle.kts`:**
```kotlin
plugins {
    id("com.android.application") version "8.2.0" apply false
    id("org.jetbrains.kotlin.android") version "1.9.22" apply false
}
```

**`android/app/build.gradle.kts`:**
```kotlin
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.aircode"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.aircode"
        minSdk = 26
        targetSdk = 34
        versionCode = 1
        versionName = "0.1.0"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.7.3")
    implementation("com.google.code.gson:gson:2.10.1")
    implementation("androidx.lifecycle:lifecycle-viewmodel-ktx:2.7.0")
    implementation("androidx.core:core-ktx:1.12.0")
    implementation("androidx.appcompat:appcompat:1.6.1")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.7.3")
}
```

**`android/app/src/main/AndroidManifest.xml`:**
```xml
<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE"
        android:maxSdkVersion="32" />
    <application
        android:allowBackup="true"
        android:label="AirCode"
        android:theme="@style/Theme.AppCompat.DayNight.NoActionBar">
        <activity
            android:name=".ui.MainActivity"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
```
</action>

<acceptance_criteria>
- `android/app/build.gradle.kts` exists and contains `compileSdk = 34`, `minSdk = 26`, `namespace = "com.aircode"`
- `android/settings.gradle.kts` exists and contains `include(":app")`
- `android/app/src/main/AndroidManifest.xml` exists and contains `android.permission.READ_EXTERNAL_STORAGE`
- Directory `android/app/src/main/java/com/aircode/core/` exists
- Directory `android/app/src/test/java/com/aircode/core/` exists
</acceptance_criteria>

---

## Task A2: Implement ReedSolomon.kt

<read_first>
- web/src/core/reedSolomon.js  ← SOURCE OF TRUTH to port — read every line
- .planning/phases/04-android-app-foundation-ingestion/04-RESEARCH.md  ← Section 5 (signed-byte gotcha)
</read_first>

<action>
Create `android/app/src/main/java/com/aircode/core/ReedSolomon.kt` as a direct Kotlin port of `web/src/core/reedSolomon.js`.

**Critical implementation rules:**
1. Use `IntArray` (not `ByteArray`) for internal GF tables and polynomial arithmetic to avoid signed-byte overflow
2. Apply `.toInt() and 0xFF` on every `ByteArray` value before using it as a GF table index
3. Return type of `rsEncode` is `ByteArray` (values converted back from Int via `.toByte()` at the end)
4. The primitive polynomial is `0x11d` (285) — must match exactly

```kotlin
package com.aircode.core

/**
 * Reed-Solomon Error Correction over GF(256).
 *
 * Ported from web/src/core/reedSolomon.js — byte-for-byte compatible encoder.
 * Primitive polynomial: x^8 + x^4 + x^3 + x^2 + 1 = 0x11d (285)
 *
 * CRITICAL: Kotlin bytes are signed (-128..127). All GF table lookups
 * must use `.toInt() and 0xFF` to treat bytes as unsigned (0..255).
 */
object ReedSolomon {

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

    private fun gfMul(a: Int, b: Int): Int {
        if (a == 0 || b == 0) return 0
        return expTable[logTable[a] + logTable[b]]
    }

    private fun gfDiv(a: Int, b: Int): Int {
        if (a == 0) return 0
        require(b != 0) { "Division by zero in GF(256)" }
        var diff = logTable[a] - logTable[b]
        if (diff < 0) diff += 255
        return expTable[diff]
    }

    private fun polyEval(poly: IntArray, x: Int): Int {
        var result = 0
        for (coeff in poly) {
            result = gfMul(result, x) xor coeff
        }
        return result
    }

    private fun polyEvalLowest(poly: IntArray, x: Int): Int {
        var result = 0
        for (i in poly.indices.reversed()) {
            result = gfMul(result, x) xor poly[i]
        }
        return result
    }

    private fun polyMul(a: IntArray, b: IntArray): IntArray {
        val result = IntArray(a.size + b.size - 1)
        for (i in a.indices) {
            for (j in b.indices) {
                result[i + j] = result[i + j] xor gfMul(a[i], b[j])
            }
        }
        return result
    }

    private fun getGeneratorPolynomial(nParity: Int): IntArray {
        var g = intArrayOf(1)
        for (i in 0 until nParity) {
            val root = expTable[i]
            val term = intArrayOf(1, root)
            g = polyMul(g, term)
        }
        return g
    }

    /**
     * Encodes [data] and returns [nParity] Reed-Solomon parity bytes.
     * Produces byte-for-byte identical output to rsEncode() in reedSolomon.js
     * for the same input data.
     */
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

    /**
     * Applies Reed-Solomon error correction to [data] using [parity] bytes.
     * Returns corrected data bytes. Throws if errors are uncorrectable.
     */
    fun rsDecode(data: ByteArray, parity: ByteArray): ByteArray {
        val nParity = parity.size
        val msg = IntArray(data.size + nParity) { i ->
            if (i < data.size) data[i].toInt() and 0xFF
            else parity[i - data.size].toInt() and 0xFF
        }

        // Calculate syndromes
        val syndromes = IntArray(nParity) { i -> polyEval(msg, expTable[i]) }
        if (syndromes.all { it == 0 }) {
            return data  // No errors
        }

        // Berlekamp-Massey
        var lambda = intArrayOf(1)
        var bPoly = intArrayOf(1)
        var l = 0
        var m = 1
        var b = 1

        for (r in 0 until nParity) {
            var d = syndromes[r]
            for (j in 1..l) {
                if (lambda.size > j) d = d xor gfMul(lambda[j], syndromes[r - j])
            }
            if (d == 0) {
                m++
            } else {
                val t = lambda.copyOf()
                val factor = gfDiv(d, b)
                val shiftedB = IntArray(bPoly.size + m).also { arr ->
                    for (j in bPoly.indices) arr[j + m] = gfMul(bPoly[j], factor)
                }
                val newLambda = IntArray(maxOf(lambda.size, shiftedB.size))
                for (j in lambda.indices) newLambda[j] = newLambda[j] xor lambda[j]
                for (j in shiftedB.indices) newLambda[j] = newLambda[j] xor shiftedB[j]
                lambda = newLambda
                if (2 * l <= r) { l = r + 1 - l; bPoly = t; b = d; m = 1 } else m++
            }
        }

        // Chien search — find error positions
        val errorPositions = (0 until msg.size).filter { i ->
            val rootInverse = expTable[255 - (msg.size - 1 - i)]
            polyEvalLowest(lambda, rootInverse) == 0
        }

        var deg = lambda.size - 1
        while (deg >= 0 && lambda[deg] == 0) deg--
        check(errorPositions.size == deg) { "Uncorrectable errors: root count mismatch" }

        // Omega (error evaluator polynomial)
        val omega = polyMul(syndromes, lambda).take(nParity).toIntArray()

        // Formal derivative of lambda
        val lambdaDeriv = IntArray(lambda.size - 1) { i ->
            if ((i + 1) % 2 == 1) lambda[i + 1] else 0
        }

        // Forney — correct error magnitudes
        for (pos in errorPositions) {
            val xi = expTable[msg.size - 1 - pos]
            val xiInverse = expTable[255 - (msg.size - 1 - pos)]
            val num = polyEvalLowest(omega, xiInverse)
            val den = polyEvalLowest(lambdaDeriv, xiInverse)
            check(den != 0) { "Uncorrectable errors: Forney denominator zero" }
            val errVal = gfDiv(num, den)
            msg[pos] = msg[pos] xor gfMul(errVal, xi)
        }

        // Final syndrome verification
        for (i in 0 until nParity) {
            check(polyEval(msg, expTable[i]) == 0) { "Syndrome verification failed after correction" }
        }

        return ByteArray(data.size) { msg[it].toByte() }
    }
}
```
</action>

<acceptance_criteria>
- `android/app/src/main/java/com/aircode/core/ReedSolomon.kt` exists
- File contains `object ReedSolomon`
- File contains `private val expTable = IntArray(512)` (NOT ByteArray)
- File contains `xor 0x11d` (primitive polynomial)
- `rsEncode` function signature: `fun rsEncode(data: ByteArray, nParity: Int = 8): ByteArray`
- File contains `.toInt() and 0xFF` (signed-byte masking applied)
- `rsDecode` function exists with Berlekamp-Massey implementation
</acceptance_criteria>

---

## Task A3: Implement Compressor.kt

<read_first>
- web/src/core/compression.js  ← SOURCE OF TRUTH to port — read every line
- .planning/phases/04-android-app-foundation-ingestion/04-RESEARCH.md  ← Section 3 (GZIPOutputStream) and Section 4 (magic bytes)
</read_first>

<action>
Create `android/app/src/main/java/com/aircode/core/Compressor.kt` as a Kotlin port of `web/src/core/compression.js`. Use Java's `GZIPOutputStream` — no third-party dependencies.

```kotlin
package com.aircode.core

import java.io.ByteArrayOutputStream
import java.util.zip.GZIPInputStream
import java.util.zip.GZIPOutputStream

data class CompressResult(val bytes: ByteArray, val compressed: Boolean)

/**
 * File type detection and conditional GZip compression.
 * Ported from web/src/core/compression.js.
 *
 * Magic byte table:
 *  JPEG  : FF D8 FF
 *  PNG   : 89 50 4E 47
 *  GIF   : 47 49 46 38
 *  WebP  : 52 49 46 46
 *  MP4   : 00 00 00 18 | 00 00 00 14 | 00 00 00 20
 *  MKV   : 1A 45 DF A3
 */
object Compressor {

    /**
     * Returns the hex string of the first 8 bytes of [bytes].
     * Uses `.toInt() and 0xFF` to treat signed Kotlin bytes as unsigned.
     */
    fun getMagicHex(bytes: ByteArray): String =
        bytes.take(8).joinToString("") { "%02x".format(it.toInt() and 0xFF) }

    /**
     * Returns true if the file type indicated by [magicHex] is already compressed.
     * Matches compression.js detectFileType() + shouldCompress() logic exactly.
     */
    fun isAlreadyCompressed(magicHex: String): Boolean {
        return magicHex.startsWith("ffd8ff")     || // JPEG
               magicHex.startsWith("89504e47")   || // PNG
               magicHex.startsWith("47494638")   || // GIF
               magicHex.startsWith("52494646")   || // WebP (RIFF header)
               magicHex.startsWith("1a45dfa3")   || // MKV
               magicHex.startsWith("00000018")   || // MP4 variant 1
               magicHex.startsWith("00000014")   || // MP4 variant 2
               magicHex.startsWith("00000020")      // MP4 variant 3
    }

    /**
     * Compresses [bytes] using GZIPOutputStream if it results in a smaller output
     * AND the file type (detected from magic bytes) is not already compressed.
     *
     * Returns CompressResult with either compressed bytes (compressed=true)
     * or original bytes (compressed=false).
     */
    fun compressIfBeneficial(bytes: ByteArray): CompressResult {
        val magicHex = getMagicHex(bytes)

        // Skip compression for already-compressed formats
        if (isAlreadyCompressed(magicHex)) {
            return CompressResult(bytes, false)
        }

        return try {
            val compressed = gzip(bytes)
            if (compressed.size < bytes.size) {
                CompressResult(compressed, true)
            } else {
                CompressResult(bytes, false)
            }
        } catch (e: Exception) {
            // Fallback to raw on compression error
            CompressResult(bytes, false)
        }
    }

    /**
     * Compresses [input] with GZIPOutputStream and returns the compressed bytes.
     */
    fun gzip(input: ByteArray): ByteArray {
        val bos = ByteArrayOutputStream()
        GZIPOutputStream(bos).use { gz -> gz.write(input) }
        return bos.toByteArray()
    }

    /**
     * Decompresses GZIP-compressed [input] and returns original bytes.
     */
    fun gunzip(input: ByteArray): ByteArray {
        val bis = input.inputStream()
        return GZIPInputStream(bis).use { gz -> gz.readBytes() }
    }
}
```
</action>

<acceptance_criteria>
- `android/app/src/main/java/com/aircode/core/Compressor.kt` exists
- File contains `object Compressor`
- File contains `import java.util.zip.GZIPOutputStream` (Java built-in, no third-party)
- `getMagicHex` uses `".toInt() and 0xFF"` for unsigned conversion
- `isAlreadyCompressed` includes all 8 magic hex checks from the table (ffd8ff, 89504e47, 47494638, 52494646, 1a45dfa3, 00000018, 00000014, 00000020)
- `compressIfBeneficial` returns `CompressResult(bytes, false)` for already-compressed types
- `data class CompressResult` is declared
</acceptance_criteria>

---

## Task A4: Write ReedSolomon Unit Tests

<read_first>
- android/app/src/main/java/com/aircode/core/ReedSolomon.kt  ← just written, test this
- web/src/core/reedSolomon.js  ← run in Node.js to get reference parity values
- .planning/phases/04-android-app-foundation-ingestion/04-RESEARCH.md  ← Section 8 (cross-platform test procedure)
</read_first>

<action>
Before writing the test, run the following Node.js command to get the JS reference parity output for the cross-platform test:

```powershell
node -e "
import('./web/src/core/reedSolomon.js').then(m => {
  const parity = m.rsEncode(new Uint8Array([1,2,3,4,5,6,7,8]));
  console.log(JSON.stringify(Array.from(parity)));
});
"
```

Record the output (an array of 8 integers). These become the `expectedParity` values below.

Create `android/app/src/test/java/com/aircode/core/ReedSolomonTest.kt`:

```kotlin
package com.aircode.core

import org.junit.Assert.*
import org.junit.Test

class ReedSolomonTest {

    /**
     * CRITICAL CROSS-PLATFORM TEST:
     * These expected parity bytes MUST match the output of rsEncode() in
     * web/src/core/reedSolomon.js for the same input.
     * Run: node -e "import('./web/src/core/reedSolomon.js').then(m =>
     *   console.log(JSON.stringify(Array.from(m.rsEncode(new Uint8Array([1,2,3,4,5,6,7,8]))))))"
     * and paste the result as expectedParity below.
     */
    @Test
    fun `rsEncode matches js reference output for known input`() {
        val input = byteArrayOf(1, 2, 3, 4, 5, 6, 7, 8)
        // TODO: replace with actual JS reference output values
        val expectedParity = byteArrayOf(/* paste 8 values from JS here */)
        val actual = ReedSolomon.rsEncode(input)
        assertEquals("Parity length must be 8", 8, actual.size)
        assertArrayEquals("Parity must match JS reference", expectedParity, actual)
    }

    @Test
    fun `rsEncode produces 8 parity bytes by default`() {
        val input = byteArrayOf(10, 20, 30, 40, 50)
        val parity = ReedSolomon.rsEncode(input)
        assertEquals(8, parity.size)
    }

    @Test
    fun `rsEncode is deterministic for same input`() {
        val input = byteArrayOf(100, 101, 102, 103)
        val parity1 = ReedSolomon.rsEncode(input)
        val parity2 = ReedSolomon.rsEncode(input)
        assertArrayEquals(parity1, parity2)
    }

    @Test
    fun `rsDecode returns original data when no errors`() {
        val input = byteArrayOf(5, 10, 15, 20, 25, 30)
        val parity = ReedSolomon.rsEncode(input)
        val decoded = ReedSolomon.rsDecode(input, parity)
        assertArrayEquals(input, decoded)
    }

    @Test
    fun `rsDecode corrects single byte error`() {
        val original = byteArrayOf(1, 2, 3, 4, 5, 6, 7, 8, 9, 10)
        val parity = ReedSolomon.rsEncode(original)
        val corrupted = original.copyOf()
        corrupted[3] = (corrupted[3].toInt() xor 0x55).toByte()  // flip bits in byte 3
        val decoded = ReedSolomon.rsDecode(corrupted, parity)
        assertArrayEquals("Single error must be corrected", original, decoded)
    }

    @Test
    fun `rsEncode handles empty input`() {
        val parity = ReedSolomon.rsEncode(byteArrayOf())
        assertEquals(8, parity.size)
    }

    @Test
    fun `rsEncode handles all-zero input`() {
        val input = ByteArray(20) { 0 }
        val parity = ReedSolomon.rsEncode(input)
        assertEquals(8, parity.size)
    }

    @Test
    fun `rsEncode handles all-0xFF input (max unsigned byte values)`() {
        // This specifically tests the signed-byte gotcha: 0xFF = -1 in Kotlin bytes
        val input = ByteArray(8) { 0xFF.toByte() }
        val parity = ReedSolomon.rsEncode(input)
        assertEquals(8, parity.size)
        // Should not throw ArrayIndexOutOfBoundsException
    }
}
```
</action>

<acceptance_criteria>
- `android/app/src/test/java/com/aircode/core/ReedSolomonTest.kt` exists
- File contains `assertArrayEquals("Parity must match JS reference"` test
- File contains test for `ByteArray(8) { 0xFF.toByte() }` (signed-byte gotcha)
- File contains `rsDecode corrects single byte error` test
- File contains `rsDecode returns original data when no errors` test
- Node.js command was run and actual parity values were recorded/filled in (or placeholder comment documents the step)
</acceptance_criteria>

---

## Task A5: Write Compressor Unit Tests

<read_first>
- android/app/src/main/java/com/aircode/core/Compressor.kt  ← just written, test this
- web/src/core/compression.js  ← verify magic hex values match
</read_first>

<action>
Create `android/app/src/test/java/com/aircode/core/CompressorTest.kt`:

```kotlin
package com.aircode.core

import org.junit.Assert.*
import org.junit.Test

class CompressorTest {

    // ── Magic Hex Detection ──────────────────────────────────────────────────

    @Test
    fun `getMagicHex returns 16 char hex for first 8 bytes`() {
        val bytes = byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 0xE0.toByte(),
                                0x00, 0x10, 0x4A, 0x46)
        val hex = Compressor.getMagicHex(bytes)
        assertEquals("16 chars expected", 16, hex.length)
        assertEquals("ffd8ffe000104a46", hex)
    }

    @Test
    fun `getMagicHex handles signed bytes correctly (0xFF must be ff not ffffffff)`() {
        val bytes = byteArrayOf(0xFF.toByte(), 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00)
        val hex = Compressor.getMagicHex(bytes)
        assertTrue("Must start with 'ff' not 'ffffff'", hex.startsWith("ff"))
        assertEquals("ff should be 2 chars", 2, hex.substring(0, 2).length)
    }

    // ── Already Compressed Detection ─────────────────────────────────────────

    @Test
    fun `JPEG magic bytes are detected as already compressed`() {
        assertTrue(Compressor.isAlreadyCompressed("ffd8ffe000104a46"))
    }

    @Test
    fun `PNG magic bytes are detected as already compressed`() {
        assertTrue(Compressor.isAlreadyCompressed("89504e470d0a1a0a"))
    }

    @Test
    fun `GIF magic bytes are detected as already compressed`() {
        assertTrue(Compressor.isAlreadyCompressed("47494638396100c8"))
    }

    @Test
    fun `WebP magic bytes are detected as already compressed`() {
        assertTrue(Compressor.isAlreadyCompressed("52494646ae820000"))
    }

    @Test
    fun `MKV magic bytes are detected as already compressed`() {
        assertTrue(Compressor.isAlreadyCompressed("1a45dfa3010000002"))
    }

    @Test
    fun `MP4 variants are detected as already compressed`() {
        assertTrue(Compressor.isAlreadyCompressed("0000001866747970"))
        assertTrue(Compressor.isAlreadyCompressed("0000001466747970"))
        assertTrue(Compressor.isAlreadyCompressed("0000002066747970"))
    }

    @Test
    fun `text file magic is NOT detected as already compressed`() {
        assertFalse(Compressor.isAlreadyCompressed("48656c6c6f20576f"))  // "Hello Wo"
    }

    @Test
    fun `PDF magic is NOT detected as already compressed`() {
        assertFalse(Compressor.isAlreadyCompressed("255044462d312e34"))  // "%PDF-1.4"
    }

    // ── Compression Behaviour ────────────────────────────────────────────────

    @Test
    fun `JPEG bytes skip compression entirely`() {
        // Fake JPEG magic header
        val jpegBytes = ByteArray(1000).also { arr ->
            arr[0] = 0xFF.toByte(); arr[1] = 0xD8.toByte(); arr[2] = 0xFF.toByte()
        }
        val result = Compressor.compressIfBeneficial(jpegBytes)
        assertFalse("JPEG should not be compressed", result.compressed)
        assertSame("Same byte array reference returned", jpegBytes, result.bytes)
    }

    @Test
    fun `repetitive text bytes are compressed and result is smaller`() {
        // Highly repetitive content compresses well
        val textBytes = "AirCode AirCode AirCode ".repeat(50).toByteArray()
        val result = Compressor.compressIfBeneficial(textBytes)
        assertTrue("Repetitive text should be compressed", result.compressed)
        assertTrue("Compressed size should be smaller", result.bytes.size < textBytes.size)
    }

    @Test
    fun `gzip and gunzip roundtrip preserves bytes`() {
        val original = "Hello, AirCode!".toByteArray()
        val compressed = Compressor.gzip(original)
        val restored = Compressor.gunzip(compressed)
        assertArrayEquals("Roundtrip must produce identical bytes", original, restored)
    }

    @Test
    fun `compressIfBeneficial returns original bytes if compression inflates size`() {
        // Random-like bytes don't compress well
        val random = ByteArray(100) { (it * 37 + 91).toByte() }
        // We can't guarantee inflation, but we can test it doesn't crash
        val result = Compressor.compressIfBeneficial(random)
        assertNotNull(result.bytes)
        // If not beneficial, original bytes returned
        if (!result.compressed) {
            assertArrayEquals(random, result.bytes)
        }
    }
}
```
</action>

<acceptance_criteria>
- `android/app/src/test/java/com/aircode/core/CompressorTest.kt` exists
- File contains `getMagicHex handles signed bytes correctly` test
- File contains JPEG skip test (`assertFalse("JPEG should not be compressed"`)
- File contains gzip roundtrip test (`assertArrayEquals("Roundtrip must produce identical bytes"`)
- File contains all 6 compressed format detection tests (JPEG, PNG, GIF, WebP, MKV, MP4)
</acceptance_criteria>

---

<verification>
## Verification

After completing all tasks in this plan:

1. **Project structure check:**
   ```powershell
   Test-Path android/app/build.gradle.kts
   Test-Path android/app/src/main/java/com/aircode/core/ReedSolomon.kt
   Test-Path android/app/src/main/java/com/aircode/core/Compressor.kt
   Test-Path android/app/src/test/java/com/aircode/core/ReedSolomonTest.kt
   Test-Path android/app/src/test/java/com/aircode/core/CompressorTest.kt
   ```

2. **Signed-byte check (manual):** Grep for `and 0xFF` in ReedSolomon.kt — must appear at every GF table lookup and hex format call:
   ```powershell
   Select-String -Pattern "and 0xFF" android/app/src/main/java/com/aircode/core/ReedSolomon.kt
   ```

3. **Magic hex completeness check:**
   ```powershell
   Select-String -Pattern "ffd8ff|89504e47|47494638|52494646|1a45dfa3|00000018|00000014|00000020" android/app/src/main/java/com/aircode/core/Compressor.kt
   ```
   All 8 patterns must appear.

4. **Primitive polynomial check:**
   ```powershell
   Select-String -Pattern "0x11d" android/app/src/main/java/com/aircode/core/ReedSolomon.kt
   ```

5. **Cross-platform RS test:** Run Node.js reference command from Task A4 and verify parity values are recorded in `ReedSolomonTest.kt`.
</verification>
