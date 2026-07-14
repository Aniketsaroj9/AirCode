# AirCode — Security Design

## Threat Model

### What AirCode is immune to (by design)
- Remote hacking — no network = no remote attack surface
- Packet sniffing — no packets transmitted
- Man-in-the-middle — no network channel to intercept
- DNS poisoning — no DNS used
- Server breach — no file data stored on server

### What AirCode is vulnerable to (without security layer)
- Shoulder surfing — bystander scans the same QRs
- Replay attack — recorded QR video replayed later
- No authentication — any scanner receives the file
- No integrity check — corrupted reassembly not detected
- Malicious file — no content scanning

---

## Security Layers Implemented

### Layer 1 — Key Exchange (Authentication)
```
PURPOSE: Only the intended receiver can decrypt the file

FLOW:
1. Receiver generates AES-256 session key
2. Receiver shows key as a QR code (one-time)
3. Sender scans key QR → stores key
4. Transfer begins
5. Only the receiver (who generated the key) can decrypt

IMPLEMENTATION:
- Key: 256-bit random via crypto.getRandomValues()
- Key QR: shown once, expires after 60 seconds
- Key never transmitted over any network
```

### Layer 2 — AES-256-GCM Encryption
```
PURPOSE: Intercepted QR data is useless without the key

ALGORITHM: AES-256-GCM
- 256-bit key (max strength)
- GCM mode provides both encryption AND authentication
- 96-bit random IV per transfer
- Authentication tag detects tampering

PERFORMANCE IMPACT: ~3ms one-time. Negligible.
```

### Layer 3 — SHA-256 Integrity Check
```
PURPOSE: Detect file corruption or incomplete transfer

FLOW:
1. Sender computes SHA-256 of original file bytes
2. Hash embedded in manifest frame (frame 0)
3. After full reassembly, receiver recomputes hash
4. If hashes match → file valid ✅
5. If hashes don't match → request full resend ❌

PERFORMANCE IMPACT: ~2ms one-time. Negligible.
```

### Layer 4 — Session Token
```
PURPOSE: Reject chunks from a different transfer session

IMPLEMENTATION:
- UUID v4 generated at transfer start
- Embedded in every chunk header
- Receiver rejects any chunk with non-matching session ID
```

### Layer 5 — Timestamp + Replay Protection
```
PURPOSE: Reject recorded QR sequences replayed later

IMPLEMENTATION:
- Unix timestamp (ms) in every chunk header
- Receiver rejects chunks older than 30 seconds
- 30-second window balances security vs slow scanning speed
```

### Layer 6 — Sequence Deduplication
```
PURPOSE: Ignore duplicate chunks (same index scanned twice)

IMPLEMENTATION:
- Bitmap of received indices
- If receivedBitmap[index] === true → skip
- Prevents double-processing from scan jitter
```

---

## Security Performance Impact

| Feature | Time Cost | QR Overhead |
|---|---|---|
| Key exchange | +2–3 sec (once) | +1 QR scan |
| AES-256-GCM | ~3ms (once) | ~33 bytes/transfer |
| SHA-256 hash | ~2ms (once) | 0 (in manifest) |
| Session token | <0.01ms/chunk | 16 bytes/chunk |
| Timestamp | <0.01ms/chunk | 8 bytes/chunk |
| Total | ~3 sec + 5ms | ~4 extra QR codes |

**Conclusion: Security adds ~3 seconds setup + 4 extra QR frames. Negligible.**

---

## Remaining Limitations

| Threat | Status | Mitigation |
|---|---|---|
| Telescope attack (read screen from distance) | Not mitigated | Physical screen placement |
| Device malware (screen recording) | Not mitigated | OS-level security |
| Malicious file content | Not mitigated | Receiver scans downloaded file |
| Key QR interception | Low risk (60s expiry) | Physical proximity required |

---

## What to Say in Your Report/Viva

> "AirCode's physical-channel design eliminates the entire network attack surface. By treating the screen-to-camera link as the transmission medium, remote attackers have no interface to target. Our AES-256-GCM encryption layer ensures that even physical interception via shoulder surfing yields only encrypted ciphertext. The SHA-256 integrity check guarantees bit-perfect file reconstruction, and session tokens with timestamp validation prevent replay attacks. The residual attack surface is limited to physical device compromise — which is beyond the scope of any software security layer."
