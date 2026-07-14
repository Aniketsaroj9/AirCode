import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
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
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [fps, setFps] = useState(5);
  const [errorMsg, setErrorMsg] = useState('');
  const [meta, setMeta] = useState(null);

  const canvasRef = useRef(null);
  const animFrameId = useRef(null);
  const lastFrameTime = useRef(0);

  // Stop animation loop on unmount
  useEffect(() => {
    return () => {
      if (animFrameId.current) {
        cancelAnimationFrame(animFrameId.current);
      }
    };
  }, []);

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

      // Perform GZip compression check
      const comp = compressBytes(rawBytes, false, magicHex);

      const sessionId = generateSessionId();
      // Partition bytes into Base64 binary frames (600 byte capacity is highly reliable for scan)
      const generatedChunks = createChunks(
        comp.bytes,
        600,
        comp.compressed,
        sessionId,
        selectedFile.name,
        sha256
      );

      setChunks(generatedChunks);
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
    } catch (err) {
      console.error(err);
      setErrorMsg('Error processing file: ' + err.message);
      setFile(null);
      setChunks([]);
    } finally {
      setIngesting(false);
    }
  };

  // Render loop using requestAnimationFrame
  useEffect(() => {
    if (chunks.length === 0 || !isPlaying) {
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
        setCurrentIndex((prevIndex) => (prevIndex + 1) % chunks.length);
      }

      animFrameId.current = requestAnimationFrame(tick);
    };

    animFrameId.current = requestAnimationFrame(tick);

    return () => {
      if (animFrameId.current) {
        cancelAnimationFrame(animFrameId.current);
      }
    };
  }, [chunks, isPlaying, fps]);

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

  const handlePlayPause = () => {
    setIsPlaying(!isPlaying);
  };

  const handleReset = () => {
    setCurrentIndex(0);
    lastFrameTime.current = 0;
  };

  const handleNext = () => {
    setIsPlaying(false);
    setCurrentIndex((prevIndex) => (prevIndex + 1) % chunks.length);
  };

  const handlePrev = () => {
    setIsPlaying(false);
    setCurrentIndex((prevIndex) => (prevIndex - 1 + chunks.length) % chunks.length);
  };

  return (
    <div className="flex flex-col items-center w-full max-w-lg p-6 mx-auto bg-slate-900/60 backdrop-blur-md rounded-2xl border border-slate-800 shadow-2xl text-slate-100">
      <h2 className="text-xl font-bold tracking-tight bg-gradient-to-r from-violet-400 to-indigo-300 bg-clip-text text-transparent mb-4">
        Visual Sender Link
      </h2>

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
              <span className="font-semibold text-slate-400">Total Frames:</span>
              <span className="font-medium text-slate-200">{meta.totalChunks} (Index 0 Manifest)</span>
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
                Frame {currentIndex} / {meta.totalChunks - 1}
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

          {/* Playback Button Actions */}
          <div className="flex justify-center items-center gap-3 w-full">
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
              onClick={() => {
                setFile(null);
                setChunks([]);
                setMeta(null);
                setIsPlaying(false);
              }}
              className="px-4 py-3 font-semibold text-rose-400 bg-rose-950/10 border border-rose-900/30 rounded-xl transition hover:bg-rose-950/30 hover:text-rose-300"
            >
              Eject File
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
