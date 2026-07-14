import os
from fastapi.testclient import TestClient
from main import app, get_mime_fallback

client = TestClient(app)

def test_analyze_png_fallback():
    # PNG Magic header signature
    png_header = b'\x89PNG\r\n\x1a\n' + b'\x00' * 10
    response = client.post("/analyze", content=png_header)
    assert response.status_code == 200
    data = response.json()
    assert data["mime"] == "image/png"
    assert data["compressible"] is False
    assert data["suggestion"] == "SKIP"

def test_analyze_jpeg_fallback():
    # JPEG Magic header signature
    jpeg_header = b'\xff\xd8\xff\xe0' + b'\x00' * 10
    response = client.post("/analyze", content=jpeg_header)
    assert response.status_code == 200
    data = response.json()
    assert data["mime"] == "image/jpeg"
    assert data["compressible"] is False
    assert data["suggestion"] == "SKIP"

def test_analyze_text_fallback():
    # Standard text
    text_header = b"This is a standard text file header signature."
    response = client.post("/analyze", content=text_header)
    assert response.status_code == 200
    data = response.json()
    assert data["mime"] == "text/plain"
    assert data["compressible"] is True
    assert data["suggestion"] == "COMPRESS"

def test_log_parity_success():
    log_file = "parity_logs.txt"
    if os.path.exists(log_file):
        os.remove(log_file)

    payload = {
        "session": "test-session-uuid-12345",
        "status": "success",
        "corrected_bytes": 12
    }
    response = client.post("/parity", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "success"
    assert "test-session-uuid-12345" in data["logged"]

    # Verify file was written
    assert os.path.exists(log_file)
    with open(log_file, "r") as f:
        content = f.read()
        assert "test-session-uuid-12345" in content
        assert "Corrected: 12 bytes" in content

    # Clean up
    os.remove(log_file)
