import React, { useState, useEffect, useRef } from 'react';
import jsQR from 'jsqr';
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

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const scanTimerRef = useRef(null);

  // Initialize camera access on mount
  useEffect(() => {
    startCamera();
    return () => {
      stopCamera();
      if (scanTimerRef.current) {
        clearTimeout(scanTimerRef.current);
      }
    };
  }, []);

  const startCamera = async () => {
    setRequestingCamera(true);
    setErrorMsg('');
    try {
      // Ideal constraints for 720p environment camera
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
        // Fallback constraint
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
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  // Throttled scan loop (executes scanning calculation every 150ms to save CPU cycles)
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
        // Setup canvas to match video source layout dimensions
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imgData.data, imgData.width, imgData.height);

        if (code && code.data) {
          processScannedQR(code.data);
        }
      }

      scanTimerRef.current = setTimeout(scan, 150);
    };

    scanTimerRef.current = setTimeout(scan, 150);
  };

  // Progressive parsing and duplicate suppression logic
  const processScannedQR = (qrData) => {
    try {
      // parseChunk handles syndrom evaluation and Reed-Solomon correction internally
      const parsed = parseChunk(qrData);
      
      const { index, total, payloadStr } = parsed;

      // Handle chunk 0: Manifest frame
      if (index === 0) {
        const manifestData = JSON.parse(atob(payloadStr));
        
        // If we don't have a session, or it's a new session, initialize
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
          // If we haven't received the manifest yet, we cannot allocate the array.
          // Wait for the manifest to set the bounds first.
          setStatusText('Waiting for Manifest (Frame 0)...');
          return prevChunks;
        }

        if (prevChunks[index] !== null) {
          return prevChunks; // Duplicate packet, skip
        }

        const updatedChunks = [...prevChunks];
        updatedChunks[index] = payloadStr;

        setReceivedCount((prevCount) => {
          const newCount = prevCount + 1;
          setStatusText(`Receiving chunks: ${newCount} of ${updatedChunks.length}`);

          // Trigger file reassembly check on last chunk received
          if (newCount === updatedChunks.length) {
            triggerFileReassembly(updatedChunks);
          }

          return newCount;
        });

        return updatedChunks;
      });
    } catch (err) {
      // Syundromes calculation failed, or Reed-Solomon reported uncorrectable errors
      console.warn('Scan rejected due to data corruption/invalid frame:', err.message);
    }
  };

  // Reassemble, decompress, and verify file integrity
  const triggerFileReassembly = async (finalChunksList) => {
    setStatusText('All frames scanned. Verifying file...');
    stopCamera();

    try {
      // 1. Re-read manifest from chunk 0
      const manifestData = JSON.parse(atob(finalChunksList[0]));
      
      // 2. Concatenate data slices (ignoring index 0)
      const dataSlices = finalChunksList.slice(1);
      const concatenatedBase64 = dataSlices.join('');

      // 3. Convert back to binary compressed bytes
      const compressedBytes = new Uint8Array(
        Array.from(atob(concatenatedBase64), (c) => c.charCodeAt(0))
      );

      // 4. Decompress using fflate gunzipSync if necessary
      let finalBytes = compressedBytes;
      if (manifestData.compressed) {
        finalBytes = gunzipSync(compressedBytes);
      }

      // 5. Verify SHA-256
      const computedHash = await computeSha256(finalBytes.buffer);
      console.log(`Computed SHA-256: ${computedHash}`);
      console.log(`Expected SHA-256: ${manifestData.sha256}`);

      if (computedHash !== manifestData.sha256) {
        throw new Error('Integrity check failed! SHA-256 checksum mismatch.');
      }

      // 6. Generate Blob and Trigger Download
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

  // Reset scanner session to start fresh
  const handleResetScanner = () => {
    setSession(null);
    setReceivedCount(0);
    setChunks([]);
    setMeta(null);
    setCompleteFile(null);
    setDownloadUrl('');
    setErrorMsg('');
    setStatusText('Position camera over the sender screen...');
    startCamera();
  };

  return (
    <div className="flex flex-col items-center w-full max-w-lg p-6 mx-auto bg-slate-900/60 backdrop-blur-md rounded-2xl border border-slate-800 shadow-2xl text-slate-100">
      <h2 className="text-xl font-bold tracking-tight bg-gradient-to-r from-violet-400 to-indigo-300 bg-clip-text text-transparent mb-4">
        Visual Receiver Link
      </h2>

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
          {/* Overlay target guide */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="w-48 h-48 border-2 border-dashed border-indigo-400/65 rounded-xl animate-pulse" />
          </div>
          <div className="absolute bottom-2 left-2 right-2 py-1 px-3 bg-black/60 rounded-md backdrop-blur-sm text-[10px] text-slate-300 flex justify-between items-center pointer-events-none">
            <span>Resolving constraints: 720p ideal</span>
            <span>jsQR Decoder Throttled (150ms)</span>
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
          
          {/* Box Grid Layout */}
          <div className="grid grid-cols-10 gap-1.5 p-3 bg-slate-950/50 rounded-xl border border-slate-800/80 max-h-[140px] overflow-y-auto">
            {chunks.map((chunk, idx) => {
              let colorClass = 'bg-slate-800/40 border-slate-850';
              if (chunk !== null) {
                colorClass = 'bg-emerald-500/80 border-emerald-400/40 animate-pulse';
              } else if (meta) {
                // If manifest is received, pending indices turn amber/gray border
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
