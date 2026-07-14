import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { io } from 'socket.io-client';
import { compressBytes, getMagicBytesHex } from '../core/compression.js';
import { createChunks } from '../core/chunker.js';

// Helper to compute SHA-256 hash using the Web Crypto API
async function computeSha256(arrayBuffer) {
  const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// Generate a random session ID (UUID v4 format fallback)
function generateSessionId() {
  return 'f81d4fae-7dec-11d0-a765-' + Math.random().toString(16).substring(2, 14);
}

export default function Sender() {
  const [file, setFile] = useState(null);
  const [ingesting, setIngesting] = useState(false);
  const [chunks, setChunks] = useState([]);
  
  // Phase 3 Subset Looping
  const [activeIndices, setActiveIndices] = useState([]);
  const [_activePointer, setActivePointer] = useState(0);
  const [currentIndex, setCurrentIndex] = useState(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [fps, setFps] = useState(5);
  const [errorMsg, setErrorMsg] = useState('');
  const [meta, setMeta] = useState(null);

  // Phase 3 Visual Feedback Scanner Modal States
  const [showFeedbackScanner, setShowFeedbackScanner] = useState(false);
  const [_feedbackCameraAccess, setFeedbackCameraAccess] = useState(false);
  const [requestingFeedbackCamera, setRequestingFeedbackCamera] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);

  const canvasRef = useRef(null);
  const animFrameId = useRef(null);
  const lastFrameTime = useRef(0);

  // Scanner modal refs
  const videoRef = useRef(null);
  const scannerCanvasRef = useRef(null);
  const streamRef = useRef(null);
  const scanTimerRef = useRef(null);
  const socketRef = useRef(null);

  // Unmount Cleanup
  useEffect(() => {
    return () => {
      if (animFrameId.current) {
        cancelAnimationFrame(animFrameId.current);
      }
      stopFeedbackCamera();
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
    };
  }, []);

  // Set up socket connection to local backend
  const initSocketConnection = (sessId) => {
    try {
      if (socketRef.current) {
        socketRef.current.disconnect();
      }

      const socketUrl = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';
      const socket = io(socketUrl, {
        transports: ['websocket'],
        timeout: 3000,
        reconnectionAttempts: 2
      });

      socketRef.current = socket;

      socket.on('connect', () => {
        setSocketConnected(true);
        console.log('Sender Socket connected.');
        socket.emit('join-room', sessId);
      });

      socket.on('connect_error', () => {
        setSocketConnected(false);
        console.warn('Socket connection failed. Offline visual-only mode active.');
      });

      // Listen for missing chunks room broadcasts
      socket.on('chunks_needed', ({ session, missing }) => {
        if (session === sessId && missing && Array.isArray(missing)) {
          if (missing.length === 0) {
            restoreFullLoop();
            return;
          }
          setActiveIndices(missing);
          setActivePointer(0);
          setCurrentIndex(missing[0] || 0);
          console.log(`Socket request: narrowing loop to ${missing.length} missing frames.`);
        }
      });

      // Listen for loss-based FPS scaling commands
      socket.on('fps_adjust', ({ session, adjust }) => {
        if (session === sessId) {
          setFps((prevFps) => {
            if (adjust === 'decrease') {
              const next = Math.max(1, prevFps - 1);
              return next;
            } else if (adjust === 'increase') {
              const next = Math.min(15, prevFps + 1);
              return next;
            }
            return prevFps;
          });
        }
      });

      socket.on('disconnect', () => {
        setSocketConnected(false);
      });
    } catch (err) {
      console.warn('Socket client initialization skipped:', err);
    }
  };

  // Handle file picker selection
  const handleFileChange = async (e) => {
    const selectedFile = e.target.files[0];
    if (!selectedFile) return;

    if (selectedFile.size > 500 * 1024) {
      setErrorMsg('File is too large! Maximum limit is 500KB.');
      setFile(null);
      setChunks([]);
      setMeta(null);
      setIsPlaying(false);
      return;
    }

    setErrorMsg('');
    setIngesting(true);
    setFile(selectedFile);

    try {
      const arrayBuffer = await selectedFile.arrayBuffer();
      const sha256 = await computeSha256(arrayBuffer);
      const magicHex = getMagicBytesHex(arrayBuffer);
      const rawBytes = new Uint8Array(arrayBuffer);

      const comp = compressBytes(rawBytes, false, magicHex);
      const sessionId = generateSessionId();

      const generatedChunks = createChunks(
        comp.bytes,
        600,
        comp.compressed,
        sessionId,
        selectedFile.name,
        sha256
      );

      const indices = Array.from({ length: generatedChunks.length }, (_, i) => i);

      setChunks(generatedChunks);
      setActiveIndices(indices);
      setActivePointer(0);
      setCurrentIndex(0);
      setIsPlaying(false);
      setMeta({
        name: selectedFile.name,
        originalSize: selectedFile.size,
        processedSize: comp.bytes.length,
        compressed: comp.compressed,
        sha256: sha256,
        totalChunks: generatedChunks.length,
        sessionId: sessionId
      });

      initSocketConnection(sessionId);
    } catch (err) {
      console.error(err);
      setErrorMsg('Error processing file: ' + err.message);
      setFile(null);
      setChunks([]);
    } finally {
      setIngesting(false);
    }
  };

  // Render loop using requestAnimationFrame restricted to activeIndices subset
  useEffect(() => {
    if (chunks.length === 0 || activeIndices.length === 0 || !isPlaying) {
      if (animFrameId.current) {
        cancelAnimationFrame(animFrameId.current);
        animFrameId.current = null;
      }
      return;
    }

    const tick = (timestamp) => {
      if (!lastFrameTime.current) lastFrameTime.current = timestamp;
      const delta = timestamp - lastFrameTime.current;
      const interval = 1000 / fps;

      if (delta >= interval) {
        lastFrameTime.current = timestamp - (delta % interval);
        
        setActivePointer((prevPointer) => {
          const nextPointer = (prevPointer + 1) % activeIndices.length;
          setCurrentIndex(activeIndices[nextPointer]);
          return nextPointer;
        });
      }

      animFrameId.current = requestAnimationFrame(tick);
    };

    animFrameId.current = requestAnimationFrame(tick);

    return () => {
      if (animFrameId.current) {
        cancelAnimationFrame(animFrameId.current);
      }
    };
  }, [chunks, activeIndices, isPlaying, fps]);

  // Render QR code to canvas when frame index changes
  useEffect(() => {
    if (chunks.length === 0 || !canvasRef.current) return;

    const data = chunks[currentIndex];
    QRCode.toCanvas(
      canvasRef.current,
      data,
      {
        version: 40,
        errorCorrectionLevel: 'M',
        margin: 2,
        width: 320,
        color: {
          dark: '#000000',
          light: '#ffffff'
        }
      },
      (err) => {
        if (err) {
          console.error('QR Render Error:', err);
        }
      }
    );
  }, [chunks, currentIndex]);

  // Phase 3 Visual Feedback webcam scanner actions
  const startFeedbackCamera = async () => {
    setRequestingFeedbackCamera(true);
    setErrorMsg('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setFeedbackCameraAccess(true);
      setShowFeedbackScanner(true);
      triggerFeedbackScanLoop();
    } catch (err) {
      console.error('Feedback camera query failure:', err);
      setErrorMsg('Webcam permissions denied or camera unavailable for visual feedback scans.');
    } finally {
      setRequestingFeedbackCamera(false);
    }
  };

  const stopFeedbackCamera = () => {
    setShowFeedbackScanner(false);
    if (scanTimerRef.current) {
      clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  const triggerFeedbackScanLoop = () => {
    const scan = () => {
      if (!videoRef.current || !scannerCanvasRef.current || streamRef.current === null) {
        scanTimerRef.current = setTimeout(scan, 150);
        return;
      }

      const video = videoRef.current;
      const canvas = scannerCanvasRef.current;
      const ctx = canvas.getContext('2d');

      if (video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imgData.data, imgData.width, imgData.height);

        if (code && code.data) {
          try {
            const feedbackData = JSON.parse(code.data);
            if (feedbackData.session === meta.sessionId && Array.isArray(feedbackData.missing)) {
              if (feedbackData.missing.length === 0) {
                restoreFullLoop();
              } else {
                setActiveIndices(feedbackData.missing);
                setActivePointer(0);
                setCurrentIndex(feedbackData.missing[0] || 0);
              }
              stopFeedbackCamera();
              return;
            }
          } catch (err) {
            console.warn('Scanned feedback QR is invalid format:', err.message);
          }
        }
      }

      scanTimerRef.current = setTimeout(scan, 150);
    };

    scanTimerRef.current = setTimeout(scan, 150);
  };

  const restoreFullLoop = () => {
    if (!meta) return;
    const fullIndices = Array.from({ length: chunks.length }, (_, i) => i);
    setActiveIndices(fullIndices);
    setActivePointer(0);
    setCurrentIndex(0);
  };

  const handlePlayPause = () => {
    setIsPlaying(!isPlaying);
  };

  const handleReset = () => {
    setActivePointer(0);
    setCurrentIndex(activeIndices[0] || 0);
    lastFrameTime.current = 0;
  };

  const handleNext = () => {
    setIsPlaying(false);
    setActivePointer((prevPointer) => {
      const nextPointer = (prevPointer + 1) % activeIndices.length;
      setCurrentIndex(activeIndices[nextPointer]);
      return nextPointer;
    });
  };

  const handlePrev = () => {
    setIsPlaying(false);
    setActivePointer((prevPointer) => {
      const nextPointer = (prevPointer - 1 + activeIndices.length) % activeIndices.length;
      setCurrentIndex(activeIndices[nextPointer]);
      return nextPointer;
    });
  };

  // Register global HUD statistics updates
  useEffect(() => {
    if (window.updateGlobalStats) {
      const bytesSent = chunks.slice(0, currentIndex).reduce((acc, curr) => acc + curr.length, 0);
      window.updateGlobalStats({
        framesTx: currentIndex,
        bytesTx: bytesSent,
        channelState: isPlaying ? 'TRANSMITTING' : (file ? 'READY' : 'STANDBY'),
        statusText: isPlaying ? 'TRANSMITTING' : 'CHANNEL OPEN',
        statusClass: isPlaying ? 'transferring' : 'active'
      });
    }
    if (window.setTunnelState) {
      window.setTunnelState(isPlaying, fps);
    }
  }, [isPlaying, currentIndex, fps, file, chunks]);

  return (
    <div className="panel sender active">
      {/* Decorative tech texture strip */}
      <div style={{ height: '60px', overflow: 'hidden', position: 'relative', flexShrink: 0 }}>
        <img 
          src="https://images.unsplash.com/photo-1518770660439-4636190af475?w=600&q=60&auto=format&fit=crop" 
          style={{ width: '100%', height: '120px', objectFit: 'cover', objectPosition: 'center', opacity: 0.25, filter: 'hue-rotate(220deg) saturate(1.5) brightness(0.7)' }} 
          alt=""
        />
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg,transparent 0%,rgba(12,16,32,0.95) 100%)' }}></div>
        <div style={{ position: 'absolute', bottom: '8px', left: '20px', right: '20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div className="panel-label"><div className="dot"></div>TRANSMITTER</div>
          <div className="panel-badge">TX-01</div>
        </div>
      </div>

      <div className="panel-body">
        {/* Drop Zone */}
        {!file && (
          <div className="drop-zone" onClick={() => document.getElementById('file-input').click()} style={{ position: 'relative', overflow: 'hidden' }}>
            <input 
              type="file" 
              id="file-input" 
              accept="*/*" 
              onChange={handleFileChange} 
              disabled={ingesting} 
              style={{ display: 'none' }}
            />
            {/* Background atmosphere */}
            <img 
              src="https://images.unsplash.com/photo-1419242902214-272b3f66ee7a?w=400&q=50&auto=format&fit=crop"
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.06, filter: 'hue-rotate(240deg) saturate(2)', pointerEvents: 'none' }} 
              alt=""
            />
            <div className="drop-icon" style={{ position: 'relative', zIndex: 1 }}>
              <svg viewBox="0 0 24 24" strokeWidth="1.5"><path d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"/></svg>
            </div>
            <div className="drop-text" style={{ position: 'relative', zIndex: 1 }}>Drop file to transmit</div>
            <div className="drop-sub" style={{ position: 'relative', zIndex: 1 }}>MAX SIZE: 500KB · ANY FORMAT</div>
          </div>
        )}

        {/* Ingestion Loader */}
        {ingesting && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', padding: '20px' }}>
            <div style={{ width: '24px', height: '24px', borderRadius: '50%', border: '2px solid var(--violet)', borderTopColor: 'transparent', animation: 'spin 0.8s linear infinite' }} />
            <div style={{ fontFamily: 'var(--mono)', fontSize: '10px', color: 'var(--muted)' }}>INGESTING BINARY PACKETS...</div>
          </div>
        )}

        {/* Error Notification */}
        {errorMsg && (
          <div style={{ padding: '10px 14px', background: 'rgba(255,51,102,0.1)', border: '1px solid rgba(255,51,102,0.25)', borderRadius: '8px', color: 'var(--red)', fontSize: '11px', fontFamily: 'var(--mono)' }}>
            {errorMsg}
          </div>
        )}

        {/* File info card */}
        {file && meta && (
          <div className="file-card visible">
            <div className="file-row">
              <span className="file-key">FILENAME</span>
              <span className="file-val">{meta.name.length > 20 ? meta.name.slice(0, 17) + '...' : meta.name}</span>
            </div>
            <div className="file-row">
              <span className="file-key">CAPACITY</span>
              <span className="file-val accent">{meta.originalSize} B</span>
            </div>
            <div className="file-row">
              <span className="file-key">COMPRESSION</span>
              <span className="file-val green">
                {meta.compressed ? `GZIP ${Math.round((1 - meta.processedSize / meta.originalSize) * 100)}%` : 'SKIPPED'}
              </span>
            </div>
            <div className="file-row">
              <span className="file-key">SEQUENCE</span>
              <span className="file-val">
                {activeIndices.length < meta.totalChunks 
                  ? `SUBSET: ${activeIndices.length} / ${meta.totalChunks} CHUNKS` 
                  : `${meta.totalChunks} CHUNKS`}
              </span>
            </div>
          </div>
        )}

        {/* FPS range control slider */}
        {file && meta && (
          <div className="fps-row" style={{ display: 'flex' }}>
            <span className="fps-label">SPEED</span>
            <input 
              type="range" 
              className="fps-slider" 
              min="0.5" 
              max="5" 
              step="0.5" 
              value={fps}
              onChange={(e) => setFps(parseFloat(e.target.value))}
            />
            <span className="fps-val">{fps} FPS</span>
          </div>
        )}

        {/* QR Display Stage */}
        {file && meta && (
          <div className="qr-stage visible">
            <div className="qr-frame">
              <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />
              <div className="qr-scan-line"></div>
              <div className="qr-corners"></div>
            </div>
            <div className="frame-counter">
              FRAME <span>{currentIndex + 1}</span> / <span>{meta.totalChunks}</span>
            </div>
            <div className="progress-track" style={{ width: '280px' }}>
              <div 
                className="progress-fill" 
                style={{ width: `${((currentIndex + 1) / meta.totalChunks) * 100}%` }}
              />
            </div>
          </div>
        )}

        {/* Bottom Playback & Eject Buttons */}
        {file && (
          <div style={{ display: 'flex', gap: '8px', marginTop: 'auto' }}>
            <button 
              className="btn-secondary" 
              onClick={() => {
                setFile(null);
                setChunks([]);
                setMeta(null);
                setIsPlaying(false);
                if (socketRef.current) {
                  socketRef.current.disconnect();
                  socketRef.current = null;
                }
              }}
            >
              EJECT
            </button>
            <button 
              className="btn-secondary" 
              onClick={() => {
                setCurrentIndex(0);
                setActivePointer(0);
              }}
            >
              RESTART
            </button>
            <button 
              className="btn-transmit" 
              onClick={handlePlayPause}
            >
              {isPlaying ? (
                <>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
                  PAUSE
                </>
              ) : (
                <>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/></svg>
                  INITIATE TRANSMIT
                </>
              )}
            </button>
          </div>
        )}
      </div>


      {/* Visual Feedback scanner overlay modal */}
      {showFeedbackScanner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm animate-fadeIn">
          <div className="bg-[#04040a] border border-violet-500/20 p-6 rounded-2xl max-w-sm w-full flex flex-col items-center shadow-2xl relative">
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-cyan-400 to-transparent" />
            <h3 className="text-xs font-extrabold tracking-widest font-mono text-cyan-400 mb-2 uppercase">Scan Feedback</h3>
            <p className="text-[10px] text-slate-400 text-center mb-4 max-w-[260px] leading-relaxed">
              Align feedback QR on receiver screen to request missing chunks list.
            </p>

            <div className="relative w-full aspect-square rounded-xl overflow-hidden border border-slate-800 bg-black shadow-inner mb-4">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <canvas ref={scannerCanvasRef} className="hidden" />
              {/* Aiming border overlay */}
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="w-36 h-36 border border-dashed border-cyan-400/80 rounded-xl animate-pulse" />
              </div>
            </div>

            {requestingFeedbackCamera && (
              <span className="text-[9px] text-cyan-400 animate-pulse font-semibold mb-4 font-mono">
                Initializing camera feed...
              </span>
            )}

            <button
              onClick={stopFeedbackCamera}
              className="w-full py-2.5 bg-slate-950 hover:bg-slate-950/80 border border-slate-800 text-xs font-bold rounded-xl transition text-slate-400 font-mono uppercase"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
