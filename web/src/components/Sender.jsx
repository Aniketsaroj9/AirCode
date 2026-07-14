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
  const [activePointer, setActivePointer] = useState(0);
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
          // If no chunks are missing (transfer is complete), restore full loop
          if (missing.length === 0) {
            restoreFullLoop();
            return;
          }
          // Sync loop to the missing subset list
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
              console.log(`Socket request: reducing FPS to ${next}`);
              return next;
            } else if (adjust === 'increase') {
              const next = Math.min(15, prevFps + 1);
              console.log(`Socket request: increasing FPS to ${next}`);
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

      // Initialize index sequence lists (default: all indices 0 to length-1)
      const indices = Array.from({ length: generatedChunks.length }, (_, i) => i);

      setChunks(generatedChunks);
      setActiveIndices(indices);
      setActivePointer(0);
      setCurrentIndex(0);
      setIsPlaying(true);
      setMeta({
        name: selectedFile.name,
        originalSize: selectedFile.size,
        processedSize: comp.bytes.length,
        compressed: comp.compressed,
        sha256: sha256,
        totalChunks: generatedChunks.length,
        sessionId: sessionId
      });

      // Connect socket syncing using session ID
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
                console.log(`Visual Scan request: narrowing loop to ${feedbackData.missing.length} missing frames.`);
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

  return (
    <div className="flex flex-col items-center w-full max-w-lg p-6 mx-auto bg-slate-900/60 backdrop-blur-md rounded-2xl border border-slate-800 shadow-2xl text-slate-100">
      <div className="flex items-center justify-between w-full mb-4">
        <h2 className="text-xl font-bold tracking-tight bg-gradient-to-r from-violet-400 to-indigo-300 bg-clip-text text-transparent">
          Visual Sender Link
        </h2>
        {/* Network status indicator */}
        {file && (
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
        )}
      </div>

      {/* Upload Zone */}
      {!file && (
        <label className="flex flex-col items-center justify-center w-full h-48 px-4 transition bg-slate-950/40 border-2 border-slate-800 border-dashed rounded-xl hover:border-indigo-500/80 hover:bg-slate-950/60 cursor-pointer group">
          <div className="flex flex-col items-center justify-center pt-5 pb-6">
            <svg
              className="w-10 h-10 mb-3 text-slate-500 group-hover:text-indigo-400 group-hover:scale-110 transition duration-300"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
              ></path>
            </svg>
            <p className="mb-2 text-sm text-slate-400 font-semibold group-hover:text-slate-200">
              Click to select a file
            </p>
            <p className="text-xs text-slate-500">Max size limit: 500KB</p>
          </div>
          <input type="file" className="hidden" onChange={handleFileChange} disabled={ingesting} />
        </label>
      )}

      {/* Error Message */}
      {errorMsg && (
        <div className="w-full p-3 mb-4 text-xs font-semibold text-rose-400 bg-rose-950/40 border border-rose-900/60 rounded-lg">
          {errorMsg}
        </div>
      )}

      {/* Processing Loader */}
      {ingesting && (
        <div className="flex flex-col items-center justify-center p-6 space-y-2">
          <div className="w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
          <span className="text-xs font-semibold text-indigo-400">Ingesting and partitioning file...</span>
        </div>
      )}

      {/* Active Transmission Display */}
      {file && meta && (
        <div className="flex flex-col items-center w-full space-y-6">
          {/* Metadata details */}
          <div className="w-full p-4 bg-slate-950/40 border border-slate-800 rounded-xl space-y-2 text-xs">
            <div className="flex justify-between items-center">
              <span className="font-semibold text-slate-400">File:</span>
              <span className="font-medium text-slate-200 truncate max-w-[240px]">{meta.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="font-semibold text-slate-400">Size:</span>
              <span>
                {meta.originalSize} B
                {meta.compressed && (
                  <span className="text-emerald-400 ml-1">
                    (GZip: {Math.round((meta.processedSize / meta.originalSize) * 100)}%)
                  </span>
                )}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="font-semibold text-slate-400">Frame Range:</span>
              <span className="font-medium text-slate-200">
                {activeIndices.length < meta.totalChunks ? (
                  <span className="text-amber-400 font-bold">
                    Subset: {activeIndices.length} / {meta.totalChunks} Chunks
                  </span>
                ) : (
                  <span>Full: {meta.totalChunks} Chunks</span>
                )}
              </span>
            </div>
          </div>

          {/* QR Display Canvas */}
          <div className="relative p-4 bg-white rounded-xl shadow-inner border border-slate-700/80">
            <canvas ref={canvasRef} className="w-[300px] h-[300px]" />
            {/* Play/Pause state splash */}
            {!isPlaying && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/40 rounded-xl backdrop-blur-[1px]">
                <span className="px-4 py-2 bg-slate-900/90 text-slate-100 rounded-full font-bold text-xs border border-slate-800 shadow">
                  Paused (Frame {currentIndex})
                </span>
              </div>
            )}
          </div>

          {/* Slider and frame counter */}
          <div className="w-full space-y-3">
            <div className="flex justify-between items-center text-xs font-semibold text-slate-400">
              <span>Frame Speed: {fps} FPS</span>
              <span className="px-2 py-0.5 bg-indigo-950 text-indigo-300 rounded border border-indigo-900/60 font-mono">
                Frame {currentIndex} (Active Pointer: {activePointer})
              </span>
            </div>
            <input
              type="range"
              min="1"
              max="15"
              value={fps}
              onChange={(e) => setFps(parseInt(e.target.value))}
              className="w-full accent-indigo-500 bg-slate-950 h-1.5 rounded-lg appearance-none cursor-pointer"
            />
          </div>

          {/* Narrow Loop Active badge overlay */}
          {activeIndices.length < meta.totalChunks && (
            <div className="flex flex-col items-center gap-1.5 p-2.5 bg-amber-600/10 border border-amber-600/30 rounded-xl w-full">
              <span className="text-[11px] font-semibold text-amber-400 font-mono">
                Narrow Loop: Retransmitting {activeIndices.length} missing segments
              </span>
              <button
                onClick={restoreFullLoop}
                className="px-3 py-1 bg-amber-600 text-white rounded text-[10px] font-bold hover:bg-amber-500 transition shadow shadow-amber-600/10"
              >
                Restore Full Loop
              </button>
            </div>
          )}

          {/* Playback Button Actions */}
          <div className="flex justify-center items-center gap-3 w-full flex-wrap">
            <button
              onClick={handlePrev}
              className="p-3 transition bg-slate-950/40 border border-slate-800 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-950"
              title="Previous Frame"
            >
              <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
                <path d="M8.445 14.832A1 1 0 0010 14v-2.793l3.555 2.625A1 1 0 0015 13V7a1 1 0 00-1.445-.894L10 8.732V6a1 1 0 00-1.555-.832l-6 4.438a1 1 0 000 1.664l6 4.564z" />
              </svg>
            </button>

            <button
              onClick={handlePlayPause}
              className={`flex items-center gap-2 px-6 py-3 font-semibold rounded-xl transition duration-300 border ${
                isPlaying
                  ? 'bg-amber-600/20 text-amber-300 border-amber-500/30 hover:bg-amber-600/30'
                  : 'bg-emerald-600/20 text-emerald-300 border-emerald-500/30 hover:bg-emerald-600/30'
              }`}
            >
              {isPlaying ? (
                <>
                  <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
                    <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zM7 8a1 1 0 012 0v4a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v4a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" />
                  </svg>
                  Pause
                </>
              ) : (
                <>
                  <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" />
                  </svg>
                  Play
                </>
              )}
            </button>

            <button
              onClick={handleNext}
              className="p-3 transition bg-slate-950/40 border border-slate-800 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-950"
              title="Next Frame"
            >
              <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg">
                <path d="M4.555 5.168A1 1 0 003 6v8a1 1 0 001.555.832L10 11.207V14a1 1 0 001.555.832l6-4.562a1 1 0 000-1.664l-6-4.437A1 1 0 0010 5v2.793L4.555 5.168z" />
              </svg>
            </button>

            <button
              onClick={handleReset}
              className="p-3 transition bg-slate-950/40 border border-slate-800 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-950"
              title="Reset Frame Loop"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 1121.21 7.89M9 11l3-3 3 3m-3-3v12" />
              </svg>
            </button>

            <button
              onClick={startFeedbackCamera}
              className="px-4 py-3 font-semibold text-indigo-400 bg-indigo-950/20 border border-indigo-900/30 rounded-xl transition hover:bg-indigo-950/40 hover:text-indigo-300 flex items-center gap-2"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 015.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 00-1.134-.175 2.31 2.31 0 01-1.64-1.055l-.822-1.316a2.192 2.192 0 00-1.736-1.039 48.774 48.774 0 00-5.232 0 2.192 2.192 0 00-1.736 1.039l-.821 1.316z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0zM18.75 10.5h.008v.008h-.008V10.5z" />
              </svg>
              Scan Feedback
            </button>

            <button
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
              className="px-4 py-3 font-semibold text-rose-400 bg-rose-950/10 border border-rose-900/30 rounded-xl transition hover:bg-rose-950/30 hover:text-rose-300"
            >
              Eject File
            </button>
          </div>
        </div>
      )}

      {/* Visual Feedback scanner overlay modal */}
      {showFeedbackScanner && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl max-w-sm w-full flex flex-col items-center shadow-2xl relative">
            <h3 className="text-sm font-bold text-slate-200 mb-2 font-mono">Scan Receiver Feedback</h3>
            <p className="text-[11px] text-slate-400 text-center mb-4 max-w-[260px]">
              Align camera with the receiver's missing chunks QR code screen.
            </p>

            <div className="relative w-full aspect-square rounded-xl overflow-hidden border border-slate-700 bg-black shadow-inner mb-4">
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
                <div className="w-36 h-36 border-2 border-dashed border-indigo-400/80 rounded-xl animate-pulse" />
              </div>
            </div>

            {requestingFeedbackCamera && (
              <span className="text-[10px] text-indigo-400 animate-pulse font-semibold mb-4">
                Initializing camera feed...
              </span>
            )}

            <button
              onClick={stopFeedbackCamera}
              className="w-full py-2.5 bg-slate-950 hover:bg-slate-950/80 text-xs font-bold rounded-xl transition text-slate-350"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
