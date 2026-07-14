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

  // Lock camera autofocus to manual Focus once tracking locks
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
        console.log('Autofocus locked successfully to manual.');
      }
    } catch (err) {
      console.warn('Autofocus locking constraint rejected:', err);
    }
  };

  // Re-establish continuous focus settings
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

  // Throttled scan loop supporting Region of Interest (ROI) cropped canvas extraction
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

        // ROI dynamic cropping: crop video source onto canvas if box is cached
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
          // Offset decoded canvas coordinates to capture global original video frame coordinates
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

          // Stable scan locked, attempt focusing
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

  // Progressive parsing and duplicate suppression logic
  const processScannedQR = (qrData) => {
    try {
      const parsed = parseChunk(qrData);
      const { index, total, payloadStr } = parsed;

      // Track scan counts for adaptive timing checks
      const now = performance.now();
      const isDuplicate = index === lastScannedIndexRef.current;
      lastScannedIndexRef.current = index;

      scanLogsRef.current.push({ time: now, isDuplicate });
      pruneScanLogs(now);

      // Perform loss check feedback every 2 seconds
      runAdaptiveThrottlingFeedback();

      // Start elapsed timer on first data packet received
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
          
          setStatusText(`Manifest received. Starting session for: ${manifestData.name}`);
          const newChunksArray = new Array(total).fill(null);
          newChunksArray[0] = payloadStr; // store manifest payload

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

          // Join Socket room if connected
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
          return prevChunks; // Duplicate chunk
        }

        const updatedChunks = [...prevChunks];
        updatedChunks[index] = payloadStr;

        setReceivedCount((prevCount) => {
          const newCount = prevCount + 1;
          setStatusText(`Receiving chunks: ${newCount} of ${updatedChunks.length}`);

          // Update elapsed throughput and remaining ETA stats
          const elapsedSec = (performance.now() - startTimeRef.current) / 1000;
          const bytesReceivedSoFar = newCount * (meta.size / meta.total);
          const currentSpeed = elapsedSec > 0 ? (bytesReceivedSoFar / 1024) / elapsedSec : 0;
          const remainingChunks = meta.total - newCount;
          
          // Estimate ETA in seconds
          const averageMsPerChunk = newCount > 1 ? (elapsedSec * 1000) / (newCount - 1) : 150;
          const remainingEta = Math.ceil((remainingChunks * averageMsPerChunk) / 1000);

          setTransferStats({
            speed: currentSpeed.toFixed(1),
            eta: Math.max(0, remainingEta),
            elapsed: Math.round(elapsedSec)
          });

          // Broadcast chunks needed list on same-WiFi connection if active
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

          // Trigger file reassembly check on last chunk received
          if (newCount === updatedChunks.length) {
            triggerFileReassembly(updatedChunks);
          }

          return newCount;
        });

        return updatedChunks;
      });
    } catch (err) {
      console.warn('Scan rejected due to corruption or invalid checksum parity:', err.message);
    }
  };

  const pruneScanLogs = (now) => {
    // Keep logs within a 2-second window
    scanLogsRef.current = scanLogsRef.current.filter((log) => now - log.time < 2000);
  };

  // Adaptive framerate loss checker
  const runAdaptiveThrottlingFeedback = () => {
    const logs = scanLogsRef.current;
    if (logs.length < 5) return; // Need minimal frames size to make estimate

    const duplicates = logs.filter((log) => log.isDuplicate).length;
    const duplicateRate = duplicates / logs.length;

    if (duplicateRate > 0.20) {
      // Receiver dropping frames. Request lower sender FPS.
      if (socketConnected && socketRef.current && meta) {
        socketRef.current.emit('fps_adjust', {
          session: meta.sessionId,
          adjust: 'decrease'
        });
      }
    } else if (duplicateRate < 0.05) {
      // Safe margins, recommend speed increase.
      if (socketConnected && socketRef.current && meta) {
        socketRef.current.emit('fps_adjust', {
          session: meta.sessionId,
          adjust: 'increase'
        });
      }
    }
  };

  // Reassemble, decompress, and verify file integrity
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

      // Auto trigger link download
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

  // Generate Visual Feedback Request QR in a canvas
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
        version: 5, // smaller version for speed requests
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
    <div className="flex flex-col items-center w-full max-w-lg p-6 mx-auto bg-slate-900/60 backdrop-blur-md rounded-2xl border border-slate-800 shadow-2xl text-slate-100">
      <div className="flex items-center justify-between w-full mb-4">
        <h2 className="text-xl font-bold tracking-tight bg-gradient-to-r from-violet-400 to-indigo-300 bg-clip-text text-transparent">
          Visual Receiver Link
        </h2>
        {/* Network status indicator */}
        <div
          className={`flex items-center gap-1.5 px-2 py-1 rounded text-[10px] font-semibold border ${
            socketConnected
              ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400'
              : 'bg-amber-500/10 border-amber-500/20 text-amber-400'
          }`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${socketConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
          {socketConnected ? 'WiFi Sync Link' : 'Fully Offline'}
        </div>
      </div>

      {/* Error Message */}
      {errorMsg && (
        <div className="w-full p-3 mb-4 text-xs font-semibold text-rose-400 bg-rose-950/40 border border-rose-900/60 rounded-lg">
          {errorMsg}
        </div>
      )}

      {/* Hidden processing canvas */}
      <canvas ref={canvasRef} className="hidden" />

      {/* Active Camera Viewfinder */}
      {scannerActive && hasCameraAccess && !completeFile && (
        <div className="relative w-full aspect-video rounded-xl overflow-hidden border border-slate-700 bg-black shadow-inner mb-6">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover"
          />
          {/* Overlay target guide & ROI indicator */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            {lastQRBoxRef.current ? (
              <div className="absolute border-2 border-emerald-400/80 bg-emerald-500/5 rounded-md animate-pulse pointer-events-none" 
                   style={{
                     left: `${(lastQRBoxRef.current.minX / videoRef.current?.videoWidth) * 100}%`,
                     top: `${(lastQRBoxRef.current.minY / videoRef.current?.videoHeight) * 100}%`,
                     width: `${(lastQRBoxRef.current.w / videoRef.current?.videoWidth) * 100}%`,
                     height: `${(lastQRBoxRef.current.h / videoRef.current?.videoHeight) * 100}%`
                   }}
              />
            ) : (
              <div className="w-48 h-48 border-2 border-dashed border-indigo-400/65 rounded-xl animate-pulse" />
            )}
          </div>
          <div className="absolute bottom-2 left-2 right-2 py-1 px-3 bg-black/60 rounded-md backdrop-blur-sm text-[10px] text-slate-300 flex justify-between items-center pointer-events-none">
            <span>ROI Bounding crop active</span>
            <span className="flex items-center gap-1">
              <span className={`w-1.5 h-1.5 rounded-full ${isFocusLocked ? 'bg-indigo-400' : 'bg-slate-500'}`} />
              {isFocusLocked ? 'Autofocus Locked' : 'Searching Target'}
            </span>
          </div>
        </div>
      )}

      {/* Requesting camera permissions loaders */}
      {requestingCamera && (
        <div className="flex flex-col items-center justify-center p-12 space-y-3">
          <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
          <span className="text-xs text-indigo-400 font-semibold">Requesting camera permissions...</span>
        </div>
      )}

      {/* Status Indicators */}
      {!completeFile && (
        <div className="w-full text-center text-xs font-semibold px-4 py-2 bg-slate-950/40 border border-slate-800 rounded-lg mb-6 text-slate-300 font-mono">
          {statusText}
        </div>
      )}

      {/* Chunk Progressive Grid visualization */}
      {meta && !completeFile && chunks.length > 0 && (
        <div className="w-full space-y-4 mb-6">
          <div className="flex justify-between items-center text-xs font-semibold text-slate-400">
            <span>Progress: {Math.round((receivedCount / meta.total) * 100)}%</span>
            <span>
              {receivedCount} of {meta.total} chunks verified
            </span>
          </div>

          {/* Real-time stats panel */}
          <div className="flex justify-between items-center text-[10px] font-mono font-semibold text-slate-400 bg-slate-950/40 px-3 py-2 rounded-lg border border-slate-800/60 shadow-inner">
            <span>Speed: <strong className="text-indigo-400">{transferStats.speed} KB/s</strong></span>
            <span>Elapsed: <strong className="text-slate-300">{transferStats.elapsed}s</strong></span>
            <span>ETA: <strong className="text-indigo-400">{transferStats.eta}s</strong></span>
          </div>
          
          {/* Box Grid Layout */}
          <div className="grid grid-cols-10 gap-1.5 p-3 bg-slate-950/50 rounded-xl border border-slate-800/80 max-h-[120px] overflow-y-auto">
            {chunks.map((chunk, idx) => {
              let colorClass = 'bg-slate-800/40 border-slate-850';
              if (chunk !== null) {
                colorClass = 'bg-emerald-500/80 border-emerald-400/40 animate-pulse';
              } else if (meta) {
                colorClass = 'bg-amber-600/10 border-amber-600/30 text-amber-500/50';
              }
              return (
                <div
                  key={idx}
                  className={`aspect-square rounded border flex items-center justify-center text-[8px] font-mono font-bold transition duration-300 ${colorClass}`}
                  title={`Chunk ${idx}`}
                >
                  {idx}
                </div>
              );
            })}
          </div>

          {/* Visual Offline Recovery triggers */}
          {receivedCount < meta.total && (
            <div className="w-full flex justify-center">
              <button
                onClick={() => setShowRequestQR(!showRequestQR)}
                className="px-4 py-2 text-xs font-semibold text-indigo-400 bg-indigo-950/20 border border-indigo-900/40 rounded-xl transition hover:bg-indigo-950/40 hover:text-indigo-300"
              >
                {showRequestQR ? 'Hide Request QR' : 'Show Request QR (Offline ACK)'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Request QR Code Modal Overlay */}
      {showRequestQR && meta && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl max-w-sm w-full flex flex-col items-center shadow-2xl relative">
            <h3 className="text-sm font-bold text-slate-200 mb-2">Request Missing Chunks</h3>
            <p className="text-[11px] text-slate-400 text-center mb-4 max-w-[260px]">
              Show this QR code to the Sender camera. The sender will immediately isolate its loop sequence.
            </p>
            
            <div className="p-3 bg-white rounded-xl mb-4 border border-slate-700">
              <canvas ref={feedbackCanvasRef} className="w-[200px] h-[200px]" />
            </div>

            <span className="text-[10px] font-mono text-indigo-400 mb-6 uppercase tracking-wider font-bold">
              {chunks.filter(c => c === null).length} chunks requested
            </span>

            <button
              onClick={() => setShowRequestQR(false)}
              className="w-full py-2.5 bg-slate-950 hover:bg-slate-950/80 text-xs font-bold rounded-xl transition text-slate-300"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* File Completion Card Display */}
      {completeFile && (
        <div className="flex flex-col items-center w-full space-y-6 animate-fadeIn py-4">
          <div className="w-16 h-16 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
            <svg className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>

          <div className="text-center">
            <h3 className="text-lg font-bold text-slate-100 mb-1">Transfer Complete</h3>
            <p className="text-xs text-slate-400">SHA-256 signature verified. Integrity guaranteed.</p>
          </div>

          <div className="w-full p-4 bg-slate-950/50 border border-slate-800 rounded-xl space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="font-semibold text-slate-400">File Name:</span>
              <span className="font-medium text-slate-200 truncate max-w-[200px]">{completeFile.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="font-semibold text-slate-400">File Size:</span>
              <span className="font-medium text-slate-200">{completeFile.size} bytes</span>
            </div>
            <div className="flex justify-between">
              <span className="font-semibold text-slate-400">Elapsed Time:</span>
              <span className="font-medium text-slate-200">{transferStats.elapsed}s</span>
            </div>
            <div className="flex justify-between">
              <span className="font-semibold text-slate-400">Average Speed:</span>
              <span className="font-medium text-indigo-400 font-bold">{transferStats.speed} KB/s</span>
            </div>
          </div>

          <div className="flex gap-3 w-full">
            <a
              href={downloadUrl}
              download={completeFile.name}
              className="flex-1 flex justify-center items-center gap-2 px-6 py-3 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-semibold rounded-xl transition duration-300 shadow-lg shadow-emerald-600/10"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3" />
              </svg>
              Download
            </a>
            <button
              onClick={handleResetScanner}
              className="px-6 py-3 font-semibold bg-slate-950/40 border border-slate-800 hover:bg-slate-950 rounded-xl transition text-slate-300"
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
          className="w-full flex items-center justify-center gap-2 py-3 bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 hover:bg-indigo-600/30 font-semibold rounded-xl transition duration-300"
        >
          Initialize Camera Access
        </button>
      )}
    </div>
  );
}
