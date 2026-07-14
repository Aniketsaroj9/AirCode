import { getMagicBytesHex, detectFileType, shouldCompress, compressBytes } from './compression.js';
import { rsEncode, rsDecode } from './reedSolomon.js';
import { createChunks, parseChunk } from './chunker.js';
import crypto from 'crypto';

console.log("=== AirCode Phase 1 Verification ===");

// Helper to calculate SHA-256 hash synchronously/asynchronously
function getSha256(str) {
  return crypto.createHash('sha256').update(str).digest('hex');
}

async function runTests() {
  let testsFailed = 0;
  
  // Test 1: Magic Bytes and File Type Detection
  console.log("\n--- Test 1: Magic Bytes & Type Detection ---");
  const pdfBuffer = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x31, 0x32, 0x33, 0x34]).buffer; // %PDF
  const pngBuffer = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]).buffer; // PNG
  
  const pdfHex = getMagicBytesHex(pdfBuffer);
  const pngHex = getMagicBytesHex(pngBuffer);
  
  console.log(`PDF Magic Hex: ${pdfHex} (Expected: 2550444631323334)`);
  console.log(`PNG Magic Hex: ${pngHex} (Expected: 89504e470d0a1a0a)`);
  
  if (pdfHex !== '2550444631323334') {
    console.error("FAIL: PDF magic bytes extraction");
    testsFailed++;
  } else {
    console.log("PASS: magic bytes extraction");
  }
  
  const pdfType = detectFileType(pdfHex);
  const pngType = detectFileType(pngHex);
  
  console.log(`PDF Type: ${pdfType} (Expected: pdf)`);
  console.log(`PNG Type: ${pngType} (Expected: png)`);
  
  if (pdfType !== 'pdf' || pngType !== 'png') {
    console.error("FAIL: file type detection");
    testsFailed++;
  } else {
    console.log("PASS: file type detection");
  }
  
  const pdfCompress = shouldCompress(pdfHex);
  const pngCompress = shouldCompress(pngHex);
  
  console.log(`Should Compress PDF? ${pdfCompress} (Expected: true)`);
  console.log(`Should Compress PNG? ${pngCompress} (Expected: false)`);
  
  if (!pdfCompress || pngCompress) {
    console.error("FAIL: compression checking logic");
    testsFailed++;
  } else {
    console.log("PASS: compression checking logic");
  }

  // Test 2: GZip Compression using fflate
  console.log("\n--- Test 2: GZip Compression ---");
  const encoder = new TextEncoder();
  const testText = "Hello World! ".repeat(100); // 1300 bytes of text
  const textBytes = encoder.encode(testText);
  
  const compResult = compressBytes(textBytes, true); // force compress
  console.log(`Text original length: ${textBytes.length}, compressed length: ${compResult.bytes.length}`);
  console.log(`Is compressed? ${compResult.compressed}`);
  
  if (!compResult.compressed || compResult.bytes.length >= textBytes.length) {
    console.error("FAIL: GZip compression did not shrink data or set compressed flag");
    testsFailed++;
  } else {
    console.log("PASS: GZip compression");
  }

  // Test 3: Reed-Solomon Parity and Correction
  console.log("\n--- Test 3: Reed-Solomon Parity & Error Correction ---");
  const rsPayload = encoder.encode("This is a secret message payload that we want to protect.");
  const rsParity = rsEncode(rsPayload, 8);
  console.log(`Generated Parity Bytes: ${Array.from(rsParity).join(', ')}`);
  
  // Try to decode uncorrupted
  try {
    const decUncorrupted = rsDecode(rsPayload, rsParity);
    console.log("PASS: decode uncorrupted message");
  } catch (err) {
    console.error("FAIL: decode uncorrupted message:", err);
    testsFailed++;
  }

  // Corrupt 3 bytes
  const corruptedPayload = rsPayload.slice();
  corruptedPayload[2] ^= 0xFF;
  corruptedPayload[10] ^= 0xAA;
  corruptedPayload[20] ^= 0x55;

  try {
    const corrected = rsDecode(corruptedPayload, rsParity);
    const correctedStr = new TextDecoder().decode(corrected);
    console.log(`Corrected Message: "${correctedStr}"`);
    if (correctedStr === "This is a secret message payload that we want to protect.") {
      console.log("PASS: Reed-Solomon corrected 3 corrupted bytes in-place");
    } else {
      console.error("FAIL: Reed-Solomon correction output mismatch");
      testsFailed++;
    }
  } catch (err) {
    console.error("FAIL: Reed-Solomon correction failed:", err);
    testsFailed++;
  }

  // Corrupt 5 bytes (uncorrectable)
  const heavyCorruptedPayload = rsPayload.slice();
  heavyCorruptedPayload[0] ^= 1;
  heavyCorruptedPayload[2] ^= 1;
  heavyCorruptedPayload[4] ^= 1;
  heavyCorruptedPayload[6] ^= 1;
  heavyCorruptedPayload[8] ^= 1;
  try {
    rsDecode(heavyCorruptedPayload, rsParity);
    console.error("FAIL: Reed-Solomon decoder did not throw on 5 corrupted bytes");
    testsFailed++;
  } catch (err) {
    console.log("PASS: Reed-Solomon correctly threw error on 5 corrupted bytes:", err.message);
  }

  // Test 4: Full Chunker Round-trip with Manifest and Data Chunks
  console.log("\n--- Test 4: Full Chunker Round-trip ---");
  const fileName = "lorem.txt";
  const session = "550e8400-e29b-41d4-a716-446655440000";
  const sha256 = getSha256(testText);
  
  // 400 bytes chunk size
  const chunkList = createChunks(compResult.bytes, 400, compResult.compressed, session, fileName, sha256);
  console.log(`Generated total of ${chunkList.length} chunks`);
  
  // Parse Chunk 0 (Manifest)
  console.log("Parsing Manifest Chunk...");
  const parsedManifest = parseChunk(chunkList[0]);
  console.log(`Manifest metadata payload: ${atob(parsedManifest.payloadStr)}`);
  const manifestData = JSON.parse(atob(parsedManifest.payloadStr));
  if (manifestData.name !== fileName || manifestData.sha256 !== sha256 || manifestData.total !== chunkList.length) {
    console.error("FAIL: Manifest parsing details mismatch");
    testsFailed++;
  } else {
    console.log("PASS: Manifest parsing details");
  }

  // Reassemble all data chunks
  console.log("Reassembling data chunks...");
  const dataChunks = new Array(chunkList.length);
  for (let i = 0; i < chunkList.length; i++) {
    // Let's inject 1-2 byte errors into some chunks to verify RS works in the full chain
    let rawChunk = chunkList[i];
    if (i > 0 && i % 2 === 0) {
      // Decode Base64, corrupt a byte, encode back to Base64
      const bytes = new Uint8Array(Array.from(atob(rawChunk), c => c.charCodeAt(0)));
      bytes[15] ^= 0x11; // corrupt payload byte (after 13-byte header)
      rawChunk = btoa(String.fromCharCode.apply(null, bytes));
    }
    
    const parsed = parseChunk(rawChunk);
    dataChunks[parsed.index] = parsed.payloadStr;
  }
  
  // Concatenate data strings (ignoring chunk 0 manifest)
  let reassembledBase64 = "";
  for (let i = 1; i < dataChunks.length; i++) {
    reassembledBase64 += dataChunks[i];
  }
  
  // Convert back to bytes
  const reassembledCompressedBytes = new Uint8Array(
    Array.from(atob(reassembledBase64), c => c.charCodeAt(0))
  );
  
  // Decompress
  console.log("Decompressing reassembled data...");
  const { gunzipSync } = await import('fflate');
  const finalBytes = gunzipSync(reassembledCompressedBytes);
  const finalStr = new TextDecoder().decode(finalBytes);
  
  const finalSha256 = getSha256(finalStr);
  console.log(`Original SHA-256: ${sha256}`);
  console.log(`Reassembled SHA-256: ${finalSha256}`);
  
  if (finalSha256 !== sha256) {
    console.error("FAIL: Reassembled SHA-256 does not match original file!");
    testsFailed++;
  } else {
    console.log("PASS: Full round-trip reassembly, error correction, and decompression success!");
  }

  console.log(`\n=== Verification Complete: ${testsFailed} failure(s) ===`);
  if (testsFailed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests().catch(err => {
  console.error("Execution failed:", err);
  process.exit(1);
});
