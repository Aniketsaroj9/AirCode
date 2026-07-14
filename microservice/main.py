import os
import time
from fastapi import FastAPI, Request
from pydantic import BaseModel

app = FastAPI(title="AirCode Optimization Microservice")

# List of media/archive MIMEs to skip compression (D-06)
MEDIA_AND_ARCHIVE_MIMES = {
    "image/jpeg",
    "image/png",
    "image/gif",
    "image/webp",
    "video/mp4",
    "video/x-matroska",
    "video/webm",
    "audio/mpeg",
    "audio/ogg",
    "audio/wav",
    "application/zip",
    "application/x-gzip",
    "application/x-tar",
    "application/x-rar-compressed",
    "application/x-7z-compressed"
}

class ParityLog(BaseModel):
    session: str
    status: str
    corrected_bytes: int

def get_mime_fallback(header: bytes) -> str:
    """
    Pure-python signature matching fallback if libmagic C binaries fail (D-05).
    """
    if header.startswith(b'\xff\xd8\xff'):
        return 'image/jpeg'
    elif header.startswith(b'\x89PNG\r\n\x1a\n'):
        return 'image/png'
    elif header.startswith(b'GIF87a') or header.startswith(b'GIF89a'):
        return 'image/gif'
    elif header.startswith(b'PK\x03\x04'):
        return 'application/zip'
    elif header.startswith(b'\x1f\x8b'):
        return 'application/x-gzip'
    elif header.startswith(b'%PDF'):
        return 'application/pdf'
    return 'text/plain'

@app.post("/analyze")
async def analyze_file(request: Request):
    """
    Analyzes raw binary files uploaded in request body (D-04).
    Determines MIME type and suggests compression logic (D-06).
    """
    body = await request.body()
    header_bytes = body[:2048]  # read first 2KB for magic check

    mime_type = "text/plain"
    try:
        import magic
        mime_type = magic.from_buffer(header_bytes, mime=True)
    except Exception as e:
        # Fall back to pure-python checks if DLL or imports fail (D-05)
        mime_type = get_mime_fallback(header_bytes)

    # Suggestion logic
    is_compressible = mime_type not in MEDIA_AND_ARCHIVE_MIMES
    suggestion = "COMPRESS" if is_compressible else "SKIP"

    return {
        "mime": mime_type,
        "compressible": is_compressible,
        "suggestion": suggestion
    }

@app.post("/parity")
async def log_parity(log: ParityLog):
    """
    Logs Reed-Solomon correction stats to local txt file (D-07).
    """
    log_file = "parity_logs.txt"
    timestamp = time.strftime("%Y-%m-%d %H:%M:%S")
    log_line = f"{timestamp} | Session: {log.session} | Status: {log.status} | Corrected: {log.corrected_bytes} bytes\n"

    try:
        with open(log_file, "a") as f:
            f.write(log_line)
    except Exception as e:
        return {"status": "error", "message": str(e)}

    return {"status": "success", "logged": log_line.strip()}
