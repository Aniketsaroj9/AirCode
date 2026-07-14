import { rsEncode, rsDecode } from './reedSolomon.js';

const FLAG_COMPRESSED = 0x80;
const _FLAG_ENCRYPTED  = 0x40;
const FLAG_LAST       = 0x20;
const FLAG_MANIFEST   = 0x10;

// Helper to convert Uint8Array to Base64 string
function bytesToBase64(bytes) {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

// Helper to convert Base64 string to Uint8Array
function base64ToBytes(base64) {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

/**
 * Splits raw/compressed file bytes into formatted binary chunks.
 * @param {Uint8Array} fileBytes - The processed file bytes.
 * @param {number} chunkSize - Character size of base64 slice per chunk.
 * @param {boolean} isCompressed - Whether the file has been GZipped.
 * @param {string} sessionId - UUID v4 for the transfer session.
 * @param {string} fileName - Original filename.
 * @param {string} sha256Hash - Hex SHA-256 checksum of the original file.
 * @returns {string[]} Array of Base64 encoded packets ready for QR display.
 */
export function createChunks(fileBytes, chunkSize, isCompressed, sessionId, fileName, sha256Hash) {
  const fileBase64 = bytesToBase64(fileBytes);
  const totalDataChunks = Math.ceil(fileBase64.length / chunkSize);
  const totalChunks = totalDataChunks + 1; // +1 for the manifest chunk

  const chunks = [];
  const encoder = new TextEncoder();

  // 1. Construct Manifest (Chunk 0)
  const manifest = {
    name: fileName,
    size: fileBytes.length,
    total: totalChunks,
    sha256: sha256Hash,
    session: sessionId,
    ts: Date.now(),
    compressed: isCompressed,
    encrypted: false
  };

  const manifestStr = JSON.stringify(manifest);
  const manifestBase64 = btoa(manifestStr);
  const manifestPayloadBytes = encoder.encode(manifestBase64);
  
  // Manifest Flags
  let manifestFlags = FLAG_MANIFEST;
  if (isCompressed) manifestFlags |= FLAG_COMPRESSED;
  if (totalChunks === 1) manifestFlags |= FLAG_LAST; // Edge case: empty file

  // Compute RS Parity
  const manifestParity = rsEncode(manifestPayloadBytes, 8);

  // Build binary packet
  const manifestPacket = new Uint8Array(13 + manifestPayloadBytes.length);
  const view = new DataView(manifestPacket.buffer);
  view.setUint16(0, 0, false); // Index 0 (big-endian)
  view.setUint16(2, totalChunks, false); // Total chunks (big-endian)
  manifestPacket[4] = manifestFlags;
  manifestPacket.set(manifestParity, 5);
  manifestPacket.set(manifestPayloadBytes, 13);

  chunks.push(bytesToBase64(manifestPacket));

  // 2. Construct Data Chunks (1 to N)
  for (let i = 1; i <= totalDataChunks; i++) {
    const startIdx = (i - 1) * chunkSize;
    const endIdx = Math.min(startIdx + chunkSize, fileBase64.length);
    const sliceStr = fileBase64.substring(startIdx, endIdx);
    const payloadBytes = encoder.encode(sliceStr);

    // Flags
    let flags = 0;
    if (isCompressed) flags |= FLAG_COMPRESSED;
    if (i === totalDataChunks) flags |= FLAG_LAST;

    // Compute RS Parity
    const parity = rsEncode(payloadBytes, 8);

    // Build binary packet
    const packet = new Uint8Array(13 + payloadBytes.length);
    const packetView = new DataView(packet.buffer);
    packetView.setUint16(0, i, false); // Index i (big-endian)
    packetView.setUint16(2, totalChunks, false); // Total chunks (big-endian)
    packet[4] = flags;
    packet.set(parity, 5);
    packet.set(payloadBytes, 13);

    chunks.push(bytesToBase64(packet));
  }

  return chunks;
}

/**
 * Parses and verifies a Base64-encoded QR packet.
 * @param {string} base64Packet - The raw Base64 packet scanned.
 * @returns {{ index: number, total: number, flags: number, payloadStr: string }} Parsed chunk information.
 * @throws {Error} If checksum/Reed-Solomon verification fails.
 */
export function parseChunk(base64Packet) {
  const packetBytes = base64ToBytes(base64Packet);
  if (packetBytes.length < 13) {
    throw new Error("Invalid packet: too short to contain header");
  }

  const view = new DataView(packetBytes.buffer, packetBytes.byteOffset, packetBytes.byteLength);
  const index = view.getUint16(0, false);
  const total = view.getUint16(2, false);
  const flags = packetBytes[4];
  const parity = packetBytes.slice(5, 13);
  const payloadBytes = packetBytes.slice(13);

  // Apply Reed-Solomon error correction
  const correctedPayloadBytes = rsDecode(payloadBytes, parity);

  // Decode corrected bytes to payload string (Base64 data or manifest JSON)
  const decoder = new TextDecoder();
  const payloadStr = decoder.decode(correctedPayloadBytes);

  return {
    index,
    total,
    flags,
    payloadStr
  };
}
