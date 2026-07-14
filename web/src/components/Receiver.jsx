import React, { useState, useEffect, useRef } from 'react';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import { io } from 'socket.io-client';
import { gunzipSync } from 'fflate';
import { parseChunk } from '../core/chunker.js';

// Helper to compute SHA-256 hash using the Web Crypto API
async function computeSha256(arrayBuffer) {
  const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

export default function Receiver() {
  const [hasCameraAccess, setHasCameraAccess] = useState(false);
  const [requestingCamera, setRequestingCamera] = useState(true);
  const [scannerActive, setScannerActive] = useState(false);
  
  // Reassembly Session State
  const [_session, setSession] = useState(null);
  const [receivedCount, setReceivedCount] = useState(0);
  const [chunks, setChunks] = useState([]);
  const [meta, setMeta] = useState(null);
  
  const [completeFile, setCompleteFile] = useState(null);
  const [downloadUrl, setDownloadUrl] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [statusText, setStatusText] = useState('Position camera over the sender screen...');

  // Phase 3 States
  const [showRequestQR, setShowRequestQR] = useState(false);
  const [isFocusLocked, setIsFocusLocked] = useState(false);
  const [transferStats, setTransferStats] = useState({ speed: '0.0', eta: 0, elapsed: 0 });
  const [socketConnected, setSocketConnected] = useState(false);

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const feedbackCanvasRef = useRef(null);
  const streamRef = useRef(null);
  const scanTimerRef = useRef(null);

  // Phase 3 Refs for ROI & Stats
  const lastQRBoxRef = useRef(null);
  const failCountRef = useRef(0);
  const startTimeRef = useRef(null);
  const socketRef = useRef(null);

  // Loss-based rate variables
  const lastScannedIndexRef = useRef(-1);
  const scanLogsRef = useRef([]); // tracks { time, isDuplicate }

  // Initialize camera access and socket connection on mount
  useEffect(() => {
    startCamera();
    initSocketConnection();

    return () => {
      stopCamera();
      if (scanTimerRef.current) {
        clearTimeout(scanTimerRef.current);
      }
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Set up socket connection to local backend
  const initSocketConnection = () => {
    try {
      const socketUrl = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';
      const socket = io(socketUrl, {
        transports: ['websocket'],
        timeout: 3000,
        reconnectionAttempts: 2
      });

      socketRef.current = socket;

      socket.on('connect', () => {
        setSocketConnected(true);
        console.log('Receiver Socket connected.');
        if (meta) {
          socket.emit('join-room', meta.sessionId);
        }
      });

      socket.on('connect_error', () => {
        setSocketConnected(false);
        console.warn('Socket connection failed. Offline visual-only mode active.');
      });

      socket.on('disconnect', () => {
        setSocketConnected(false);
      });
    } catch (err) {
      console.warn('Socket client initialization skipped:', err);
    }
  };

  const startCamera = async () => {
    setRequestingCamera(true);
    setErrorMsg('');
    try {
      const constraints = {
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: 'environment'
        },
        audio: false
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;
      
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setHasCameraAccess(true);
      setScannerActive(true);
      triggerScanLoop();
    } catch (err) {
      console.warn('Strict constraints failed, retrying standard camera query:', err);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setHasCameraAccess(true);
        setScannerActive(true);
        triggerScanLoop();
      } catch (fallbackErr) {
        console.error('Camera Access Error:', fallbackErr);
        setErrorMsg('Webcam permission denied or camera hardware unavailable.');
        setHasCameraAccess(false);
      }
    } finally {
      setRequestingCamera(false);
    }
  };

  const stopCamera = () => {
    setScannerActive(false);
    unlockFocus();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  const attemptFocusLock = async () => {
    if (isFocusLocked || !streamRef.current) return;
    const track = streamRef.current.getVideoTracks()[0];
    if (!track) return;
    
    try {
      const capabilities = track.getCapabilities();
      if (capabilities.focusMode && capabilities.focusMode.includes('manual')) {
        await track.applyConstraints({
          advanced: [{ focusMode: 'manual' }]
        });
        setIsFocusLocked(true);
      }
    } catch (err) {
      console.warn('Autofocus locking constraint rejected:', err);
    }
  };

  const unlockFocus = async () => {
    if (!streamRef.current) return;
    const track = streamRef.current.getVideoTracks()[0];
    if (track) {
      try {
        const capabilities = track.getCapabilities();
        if (capabilities.focusMode && capabilities.focusMode.includes('continuous')) {
          await track.applyConstraints({
            advanced: [{ focusMode: 'continuous' }]
          });
        }
        setIsFocusLocked(false);
      } catch (err) {
        console.warn('Autofocus unlock rejected:', err);
      }
    }
  };

  const triggerScanLoop = () => {
    if (scanTimerRef.current) {
      clearTimeout(scanTimerRef.current);
    }

    const scan = () => {
      if (!videoRef.current || !canvasRef.current || streamRef.current === null) {
        scanTimerRef.current = setTimeout(scan, 150);
        return;
      }

      const video = videoRef.current;
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');

      if (video.readyState === video.HAVE_ENOUGH_DATA) {
        const vWidth = video.videoWidth;
        const vHeight = video.videoHeight;

        let sx = 0, sy = 0, sw = vWidth, sh = vHeight;
        const lastBox = lastQRBoxRef.current;

        if (lastBox && failCountRef.current < 3) {
          const padX = lastBox.w * 0.25;
          const padY = lastBox.h * 0.25;
          sx = Math.max(0, lastBox.minX - padX);
          sy = Math.max(0, lastBox.minY - padY);
          sw = Math.min(vWidth - sx, lastBox.w + 2 * padX);
          sh = Math.min(vHeight - sy, lastBox.h + 2 * padY);
        }

        canvas.width = sw;
        canvas.height = sh;
        ctx.drawImage(video, sx, sy, sw, sh, 0, 0, sw, sh);

        const imgData = ctx.getImageData(0, 0, sw, sh);
        const code = jsQR(imgData.data, sw, sh);

        if (code && code.data) {
          const loc = code.location;
          const ox = sx;
          const oy = sy;
          const minX = Math.min(loc.topLeftCorner.x, loc.topRightCorner.x, loc.bottomLeftCorner.x, loc.bottomRightCorner.x) + ox;
          const maxX = Math.max(loc.topLeftCorner.x, loc.topRightCorner.x, loc.bottomLeftCorner.x, loc.bottomRightCorner.x) + ox;
          const minY = Math.min(loc.topLeftCorner.y, loc.topRightCorner.y, loc.bottomLeftCorner.y, loc.bottomRightCorner.y) + oy;
          const maxY = Math.max(loc.topLeftCorner.y, loc.topRightCorner.y, loc.bottomLeftCorner.y, loc.bottomRightCorner.y) + oy;

          lastQRBoxRef.current = {
            minX,
            minY,
            w: maxX - minX,
            h: maxY - minY
          };
          failCountRef.current = 0;

          attemptFocusLock();
          processScannedQR(code.data);
        } else {
          if (lastBox) {
            failCountRef.current += 1;
            if (failCountRef.current >= 3) {
              lastQRBoxRef.current = null;
              unlockFocus();
            }
          }
        }
      }

      scanTimerRef.current = setTimeout(scan, 150);
    };

    scanTimerRef.current = setTimeout(scan, 150);
  };

  const processScannedQR = (qrData) => {
    try {
      const parsed = parseChunk(qrData);
      const { index, total, payloadStr } = parsed;

      const now = performance.now();
      const isDuplicate = index === lastScannedIndexRef.current;
      lastScannedIndexRef.current = index;

      scanLogsRef.current.push({ time: now, isDuplicate });
      pruneScanLogs(now);

      runAdaptiveThrottlingFeedback();

      if (startTimeRef.current === null) {
        startTimeRef.current = performance.now();
      }

      // Handle chunk 0: Manifest frame
      if (index === 0) {
        const manifestData = JSON.parse(atob(payloadStr));
        
        setSession((prevSession) => {
          if (prevSession && prevSession.sessionId === manifestData.session) {
            return prevSession; // same session, skip reset
          }
          
          setStatusText(`Manifest received. Booting session: ${manifestData.name}`);
          const newChunksArray = new Array(total).fill(null);
          newChunksArray[0] = payloadStr;

          setChunks(newChunksArray);
          setReceivedCount(1);
          setMeta({
            name: manifestData.name,
            size: manifestData.size,
            total: manifestData.total,
            sha256: manifestData.sha256,
            compressed: manifestData.compressed,
            sessionId: manifestData.session
          });

          if (socketConnected && socketRef.current) {
            socketRef.current.emit('join-room', manifestData.session);
          }

          return {
            sessionId: manifestData.session,
            total: total
          };
        });
        return;
      }

      // Handle data chunks (index > 0)
      setChunks((prevChunks) => {
        if (prevChunks.length === 0) {
          setStatusText('Waiting for Manifest (Frame 0)...');
          return prevChunks;
        }

        if (prevChunks[index] !== null) {
          return prevChunks;
        }

        const updatedChunks = [...prevChunks];
        updatedChunks[index] = payloadStr;

        setReceivedCount((prevCount) => {
          const newCount = prevCount + 1;
          setStatusText(`Syncing stream packets: ${newCount} / ${updatedChunks.length}`);

          const elapsedSec = (performance.now() - startTimeRef.current) / 1000;
          const bytesReceivedSoFar = newCount * (meta.size / meta.total);
          const currentSpeed = elapsedSec > 0 ? (bytesReceivedSoFar / 1024) / elapsedSec : 0;
          const remainingChunks = meta.total - newCount;
          
          const averageMsPerChunk = newCount > 1 ? (elapsedSec * 1000) / (newCount - 1) : 150;
          const remainingEta = Math.ceil((remainingChunks * averageMsPerChunk) / 1000);

          setTransferStats({
            speed: currentSpeed.toFixed(1),
            eta: Math.max(0, remainingEta),
            elapsed: Math.round(elapsedSec)
          });

          if (socketConnected && socketRef.current) {
            const missing = [];
            for (let i = 0; i < updatedChunks.length; i++) {
              if (updatedChunks[i] === null) {
                missing.push(i);
              }
            }
            socketRef.current.emit('chunks_needed', {
              session: meta.sessionId,
              missing
            });
          }

          if (newCount === updatedChunks.length) {
            triggerFileReassembly(updatedChunks);
          }

          return newCount;
        });

        return updatedChunks;
      });
    } catch (err) {
      console.warn('Scan parity check validation failed:', err.message);
    }
  };

  const pruneScanLogs = (now) => {
    scanLogsRef.current = scanLogsRef.current.filter((log) => now - log.time < 2000);
  };

  const runAdaptiveThrottlingFeedback = () => {
    const logs = scanLogsRef.current;
    if (logs.length < 5) return;

    const duplicates = logs.filter((log) => log.isDuplicate).length;
    const duplicateRate = duplicates / logs.length;

    if (duplicateRate > 0.20) {
      if (socketConnected && socketRef.current && meta) {
        socketRef.current.emit('fps_adjust', {
          session: meta.sessionId,
          adjust: 'decrease'
        });
      }
    } else if (duplicateRate < 0.05) {
      if (socketConnected && socketRef.current && meta) {
        socketRef.current.emit('fps_adjust', {
          session: meta.sessionId,
          adjust: 'increase'
        });
      }
    }
  };

  const triggerFileReassembly = async (finalChunksList) => {
    setStatusText('All frames scanned. Verifying file...');
    stopCamera();

    try {
      const manifestData = JSON.parse(atob(finalChunksList[0]));
      const dataSlices = finalChunksList.slice(1);
      const concatenatedBase64 = dataSlices.join('');

      const compressedBytes = new Uint8Array(
        Array.from(atob(concatenatedBase64), (c) => c.charCodeAt(0))
      );

      let finalBytes = compressedBytes;
      if (manifestData.compressed) {
        finalBytes = gunzipSync(compressedBytes);
      }

      const computedHash = await computeSha256(finalBytes.buffer);

      if (computedHash !== manifestData.sha256) {
        throw new Error('Integrity check failed! SHA-256 checksum mismatch.');
      }

      const blob = new Blob([finalBytes], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      setDownloadUrl(url);
      setCompleteFile({
        name: manifestData.name,
        size: finalBytes.length,
        blob: blob
      });

      setStatusText('Transfer complete! File verified.');

      const tempLink = document.createElement('a');
      tempLink.href = url;
      tempLink.download = manifestData.name;
      document.body.appendChild(tempLink);
      tempLink.click();
      document.body.removeChild(tempLink);
    } catch (err) {
      console.error(err);
      setErrorMsg('Reassembly Failed: ' + err.message);
      setStatusText('Error occurred during verification.');
    }
  };

  useEffect(() => {
    if (!showRequestQR || !meta || !feedbackCanvasRef.current) return;

    const missingIndices = [];
    for (let i = 0; i < chunks.length; i++) {
      if (chunks[i] === null) {
        missingIndices.push(i);
      }
    }

    const payload = JSON.stringify({
      session: meta.sessionId,
      missing: missingIndices
    });

    QRCode.toCanvas(
      feedbackCanvasRef.current,
      payload,
      {
        version: 5,
        errorCorrectionLevel: 'M',
        margin: 2,
        width: 250
      },
      (err) => {
        if (err) console.error('Feedback QR generation failure:', err);
      }
    );
  }, [showRequestQR, chunks, meta]);

  const handleResetScanner = () => {
    lastQRBoxRef.current = null;
    failCountRef.current = 0;
    startTimeRef.current = null;
    scanLogsRef.current = [];
    lastScannedIndexRef.current = -1;

    setSession(null);
    setReceivedCount(0);
    setChunks([]);
    setMeta(null);
    setCompleteFile(null);
    setDownloadUrl('');
    setErrorMsg('');
    setShowRequestQR(false);
    setStatusText('Position camera over the sender screen...');
    setTransferStats({ speed: '0.0', eta: 0, elapsed: 0 });
    startCamera();
  };

  return (
    <div className="panel receiver active">
      {/* Decorative tech texture strip */}
      <div style={{ height: '60px', overflow: 'hidden', position: 'relative', flexShrink: 0 }}>
        <img 
          src="https://images.unsplash.com/photo-1635070041078-e363dbe005cb?w=600&q=60&auto=format&fit=crop" 
          style={{ width: '100%', height: '120px', objectFit: 'cover', objectPosition: 'center', opacity: 0.25, filter: 'hue-rotate(140deg) saturate(1.5) brightness(0.7)' }} 
          alt=""
        />
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg,transparent 0%,rgba(12,16,32,0.95) 100%)' }}></div>
        <div style={{ position: 'absolute', bottom: '8px', left: '20px', right: '20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div className="panel-label"><div className="dot"></div>RECEIVER</div>
          <div className="panel-badge">RX-01</div>
        </div>
      </div>

      <div className="panel-body">
        {/* Hidden processing canvas */}
        <canvas ref={canvasRef} className="hidden" />

        {/* Camera View Box */}
        <div className="camera-view">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: scannerActive ? 'block' : 'none' }}
          />
          
          {/* Idle Camera Overlay */}
          {!scannerActive && (
            <div className="camera-overlay" style={{ backgroundImage: `url('https://images.unsplash.com/photo-1487058792275-0ad4aaf24ca7?w=400&q=60&auto=format&fit=crop')`, backgroundSize: 'cover', backgroundPosition: 'center' }}>
              <div style={{ position: 'absolute', inset: 0, background: 'rgba(5,7,15,0.85)' }} />
              <svg viewBox="0 0 24 24" strokeWidth="1.5" style={{ position: 'relative', zIndex: 1 }}><path d="M6.827 6.175A2.31 2.31 0 015.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 00-1.134-.175 2.31 2.31 0 01-1.64-1.055l-.822-1.316a2.192 2.192 0 00-1.736-1.039 48.774 48.774 0 00-5.232 0 2.192 2.192 0 00-1.736 1.039l-.821 1.316z"/><circle cx="12" cy="13" r="4"/></svg>
              <p style={{ position: 'relative', zIndex: 1 }}>CAMERA INACTIVE</p>
            </div>
          )}

          {/* Scanning reticle overlay */}
          {scannerActive && (
            <div className="scan-reticle">
              <div className="reticle-box">
                <div className="reticle-corner rc-tl"></div>
                <div className="reticle-corner rc-tr"></div>
                <div className="reticle-corner rc-bl"></div>
                <div className="reticle-corner rc-br"></div>
                <div className="reticle-scan"></div>
              </div>
            </div>
          )}
        </div>

        {/* Stats Grid */}
        {meta && !completeFile && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div className="stat-row">
              <span className="stat-label">RECEIVED</span>
              <span className="stat-val">{receivedCount} CHUNKS</span>
            </div>
            <div className="stat-row">
              <span className="stat-label">MISSING</span>
              <span className="stat-val" style={{ color: 'var(--amber)' }}>
                {meta.total - 1 - receivedCount} CHUNKS
              </span>
            </div>
          </div>
        )}

        {/* Chunk Grid Map */}
        {meta && !completeFile && chunks.length > 0 && (
          <div className="chunk-grid">
            {chunks.slice(1).map((chunk, idx) => (
              <div 
                key={idx} 
                className={`chunk-cell ${chunk !== null ? 'received' : ''}`}
                id={`cell-${idx}`}
                title={`Chunk ${idx + 1}`}
              />
            ))}
          </div>
        )}

        {/* Progress Track */}
        {meta && !completeFile && (
          <div className="progress-track">
            <div 
              className="progress-fill" 
              style={{ width: `${(receivedCount / (meta.total - 1)) * 100}%` }}
            />
          </div>
        )}

        {/* Download Ready Card */}
        {completeFile && (
          <div className="download-ready visible">
            <div className="check">
              <svg viewBox="0 0 24 24" strokeWidth="2.5"><path d="M20 6L9 17l-5-5"/></svg>
            </div>
            <h3>Transfer Complete</h3>
            <p id="dl-info">{completeFile.name} · {completeFile.size} B</p>
            <button className="btn-download" onClick={() => {
              const a = document.createElement('a');
              a.href = downloadUrl;
              a.download = completeFile.name;
              a.click();
            }}>
              SAVE TO DOWNLOADS
            </button>
          </div>
        )}

        {/* Toggle Activate camera button */}
        <button 
          className="btn-receive" 
          onClick={async () => {
            if (scannerActive) {
              stopCamera();
              setScannerActive(false);
              return;
            }
            startCamera();
            setScannerActive(true);
          }}
          style={scannerActive ? { borderColor: 'rgba(255,51,102,0.4)', color: 'var(--red)' } : {}}
        >
          {scannerActive ? '■ STOP RECEIVER' : 'ACTIVATE RECEIVER'}
        </button>
      </div>

      {/* Request QR Code Modal Overlay */}
      {showRequestQR && meta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm animate-fadeIn">
          <div className="bg-[#04040a] border border-violet-500/20 p-6 rounded-2xl max-w-sm w-full flex flex-col items-center shadow-2xl relative">
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-rose-500 to-transparent" />
            <h3 className="text-xs font-extrabold tracking-widest font-mono text-rose-400 mb-2 uppercase">Request packets</h3>
            <p className="text-[10px] text-slate-400 text-center mb-4 max-w-[260px] leading-relaxed">
              Show this QR code to the Sender camera. The sender will focus its stream loops.
            </p>
            
            <div className="p-3 bg-white rounded-xl mb-4 border border-slate-700 shadow-[0_0_20px_rgba(255,0,127,0.15)]">
              <canvas ref={feedbackCanvasRef} className="w-[200px] h-[200px]" />
            </div>

            <span className="text-[10px] font-mono text-rose-400 mb-6 uppercase tracking-wider font-bold">
              {chunks.filter(c => c === null).length} chunks requested
            </span>

            <button
              onClick={() => setShowRequestQR(false)}
              className="w-full py-2.5 bg-slate-950 hover:bg-slate-950/80 border border-slate-800 text-xs font-bold rounded-xl transition text-slate-350 font-mono uppercase"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* File Completion Card Display */}
      {completeFile && (
        <div className="flex flex-col items-center w-full space-y-6 animate-fadeIn py-4">
          <div className="w-16 h-16 rounded-full bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shadow-[0_0_20px_rgba(0,243,255,0.15)]">
            <svg className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>

          <div className="text-center">
            <h3 className="text-lg font-bold text-glow-cyan text-cyan-300 mb-1 font-mono uppercase">Reassembly Verified</h3>
            <p className="text-[11px] text-slate-400 font-mono">SHA-256 signature verified. Integrity guaranteed.</p>
          </div>

          <div className="w-full p-4 bg-slate-950/60 border border-slate-800/40 rounded-xl space-y-2 text-xs font-mono">
            <div className="flex justify-between">
              <span className="text-slate-500 font-bold uppercase">Filename:</span>
              <span className="font-medium text-slate-200 truncate max-w-[200px]">{completeFile.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 font-bold uppercase">Filesize:</span>
              <span className="font-medium text-slate-200">{completeFile.size} Bytes</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 font-bold uppercase">Duration:</span>
              <span className="font-medium text-slate-200">{transferStats.elapsed}s</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 font-bold uppercase">Throughput:</span>
              <span className="font-bold text-cyan-400">{transferStats.speed} KB/s</span>
            </div>
          </div>

          <div className="flex gap-3 w-full">
            <a
              href={downloadUrl}
              download={completeFile.name}
              className="cyber-btn flex-1 flex justify-center items-center gap-2 px-6 py-3 bg-gradient-to-r from-rose-600 to-indigo-600 hover:from-rose-500 hover:to-indigo-500 text-white font-semibold rounded-xl transition duration-300 shadow-lg shadow-rose-600/10 text-xs font-mono uppercase tracking-wider"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
              </svg>
              Download
            </a>
            <button
              onClick={handleResetScanner}
              className="px-6 py-3 font-semibold bg-slate-950/45 border border-slate-800 hover:bg-slate-950 rounded-xl transition text-slate-350 font-mono text-xs uppercase"
            >
              Scan Again
            </button>
          </div>
        </div>
      )}

      {/* Inactive camera actions */}
      {!scannerActive && !completeFile && !requestingCamera && (
        <button
          onClick={startCamera}
          className="w-full flex items-center justify-center gap-2 py-3 bg-cyan-600/10 text-cyan-400 border border-cyan-500/30 hover:bg-cyan-600/20 font-semibold rounded-xl transition duration-300 font-mono text-xs uppercase shadow-[0_0_15px_rgba(0,243,255,0.05)]"
        >
          Initialize Camera Access
        </button>
      )}
    </div>
  );
}
