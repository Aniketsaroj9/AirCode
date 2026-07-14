# AirCode — Data Flow Reference

## Chunk Packet Format

Every chunk sent over the visual channel has this exact binary structure:

```
┌──────────┬──────────┬────────┬──────────────────────┬─────────────────┐
│ Byte 0–1 │ Byte 2–3 │ Byte 4 │ Byte 5–(5+RS_SIZE-1) │ Byte RS_SIZE+5… │
│  Index   │  Total   │ Flags  │   Reed-Solomon parity │    Data bytes   │
│ (uint16) │ (uint16) │ (bits) │      (8 bytes)        │  (up to 800B)   │
└──────────┴──────────┴────────┴──────────────────────┴─────────────────┘
```

### Flags Byte Breakdown
```
Bit 7: is_compressed (1 = GZip was applied)
Bit 6: is_encrypted  (1 = AES-256-GCM applied)
Bit 5: is_last_chunk (1 = final chunk in sequence)
Bit 4: is_manifest   (1 = this is frame 0 / metadata frame)
Bits 0–3: reserved (set to 0)
```

### Manifest Frame (Frame 0)
Frame 0 is always the manifest. It contains:
```json
{
  "name": "original_filename.jpg",
  "size": 102400,
  "total": 120,
  "sha256": "a3f1c2d4...",
  "session": "uuid-v4",
  "ts": 1720000000000,
  "compressed": true,
  "encrypted": true
}
```
Receiver parses this first before accepting any data chunks.

---

## Adaptive Chunk Sizing Algorithm

```javascript
function getChunkSize(lightLevel) {
  // lightLevel: 0–255 from camera lux sensor or image brightness
  if (lightLevel > 180) return 1800  // bright room
  if (lightLevel > 100) return 1200  // normal indoor
  if (lightLevel > 50)  return 900   // dim room
  return 800                          // low light / worst case
}
```

---

## Frame Rate Adaptation

```
Start: fps = 1

Every 5 chunks:
  if (missed_chunks_last_5 === 0) fps = min(fps + 0.5, 3)
  if (missed_chunks_last_5 > 2)   fps = max(fps - 0.5, 0.5)

Display interval = 1000 / fps (milliseconds)
```

---

## File Type Detection via Magic Bytes

```javascript
const MAGIC_BYTES = {
  // Images — already compressed, skip GZip
  'ffd8ff': 'jpeg',
  '89504e47': 'png',
  '47494638': 'gif',
  '52494646': 'webp',

  // Video — already compressed, skip GZip
  '00000018': 'mp4',
  '1a45dfa3': 'mkv',

  // Documents — GZip these
  '25504446': 'pdf',
  '504b0304': 'docx/xlsx/zip',
  'd0cf11e0': 'doc/xls',

  // Text — GZip these (best compression ratio)
  // (no magic bytes — detected by UTF-8 check)
}

function shouldCompress(magicHex) {
  const alreadyCompressed = ['jpeg','png','gif','webp','mp4','mkv']
  const type = MAGIC_BYTES[magicHex.substring(0,8)]
  return !alreadyCompressed.includes(type)
}
```

---

## Reed-Solomon Implementation

```javascript
// Using @ronomon/reed-solomon
// 8 parity bytes per chunk (can recover 4 byte errors)
const RS_PARITY_BYTES = 8

function encodeChunk(data) {
  const message = Buffer.from(data)
  const parity = Buffer.alloc(RS_PARITY_BYTES)
  ReedSolomon.encode(message, message.length, parity, RS_PARITY_BYTES)
  return Buffer.concat([parity, message])
}

function decodeChunk(encoded) {
  const parity = encoded.slice(0, RS_PARITY_BYTES)
  const message = encoded.slice(RS_PARITY_BYTES)
  const errors = Buffer.alloc(1)
  ReedSolomon.decode(message, message.length, parity, RS_PARITY_BYTES, errors)
  return message  // corrected in place
}
```

---

## AES-256-GCM Encryption Flow

```javascript
// Key exchange: receiver generates, shows as QR, sender scans
async function generateSessionKey() {
  return await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  )
}

// Encrypt before chunking
async function encryptFile(bytes, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12)) // 96-bit IV
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    bytes
  )
  // Prepend IV to encrypted bytes
  return new Uint8Array([...iv, ...new Uint8Array(encrypted)])
}

// Decrypt after reassembly
async function decryptFile(encryptedBytes, key) {
  const iv = encryptedBytes.slice(0, 12)
  const data = encryptedBytes.slice(12)
  return await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    data
  )
}
```

---

## SHA-256 Integrity Verification

```javascript
async function hashFile(bytes) {
  const hashBuffer = await crypto.subtle.digest('SHA-256', bytes)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('')
}

// Sender: embed hash in manifest frame (frame 0)
// Receiver: recompute after full reassembly
// If hashes don't match → request full resend
```

---

## Session Token & Replay Protection

```javascript
// Each chunk header includes:
const chunkMeta = {
  session_id: 'uuid-v4',       // same for all chunks in transfer
  timestamp: Date.now(),        // ms since epoch
  sequence: chunkIndex,         // 0-based
}

// Receiver rejects chunk if:
function isValid(chunk) {
  if (chunk.session_id !== currentSession) return false
  if (Date.now() - chunk.timestamp > 30000) return false  // 30s window
  if (receivedIndices.has(chunk.sequence)) return false   // duplicate
  return true
}
```

---

## Missing Chunk Recovery

### Online Mode (same WiFi — Socket.io)
```
Receiver → emit('missing_chunks', { session, indices: [3,7,12] })
Sender   → receives event → jumps display to index 3, then 7, then 12
Receiver → ACKs each → emit('chunk_ok', { index: 3 })
```

### Offline Mode (camera-to-camera)
```
Receiver screen shows QR encoding:
  "MISSING:3,7,12:SESSION_ID"

Sender camera scans this QR
Sender jumps display to show only frames 3, 7, 12 in sequence
```

---

## Progress Calculation

```javascript
function getProgress(receivedBitmap, total) {
  const received = receivedBitmap.filter(Boolean).length
  const percent = Math.round((received / total) * 100)
  
  // Estimate remaining time
  const elapsed = Date.now() - transferStartTime
  const rate = received / elapsed  // chunks per ms
  const remaining = (total - received) / rate  // ms
  
  return {
    percent,
    received,
    total,
    estimatedSecondsLeft: Math.round(remaining / 1000),
    throughputKBps: (received * avgChunkSize) / elapsed  // KB/s
  }
}
```
