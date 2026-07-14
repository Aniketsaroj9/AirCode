import React, { useState, useEffect, useRef } from 'react';
import Sender from './components/Sender.jsx';
import Receiver from './components/Receiver.jsx';

export default function App() {
  const [activeTab, setActiveTab] = useState('send');
  const [booting, setBooting] = useState(true);
  const [bootLogs, setBootLogs] = useState([]);
  
  const canvasRef = useRef(null);
  const mousePosRef = useRef({ x: 0, y: 0, targetX: 0, targetY: 0 });

  // 1. CLI Preloader Typewriter Simulation
  useEffect(() => {
    const logs = [
      'AIRCODE BOOT SEQUENCE V1.0.42...',
      'SYSTEM: Initializing Galois Field arithmetic GF(256)... [OK]',
      'SYSTEM: Loading Reed-Solomon polynomial locator arrays... [OK]',
      'SYSTEM: Mounting GZIP binary fflate compressor... [OK]',
      'SYSTEM: Mapping camera MediaDevices user constraints... [OK]',
      'SYSTEM: Searching same-WiFi P2P signaling host links... [CONNECTING]',
      'SYSTEM: Local Socket.io client initialized on port 5000... [ACTIVE]',
      'SYSTEM: AirCode visual link boot complete. Accessing console...'
    ];

    let currentLogIdx = 0;
    const interval = setInterval(() => {
      if (currentLogIdx < logs.length) {
        setBootLogs((prev) => [...prev, logs[currentLogIdx]]);
        currentLogIdx++;
      } else {
        clearInterval(interval);
        // Delay fade-out slightly for readability
        setTimeout(() => {
          setBooting(false);
        }, 800);
      }
    }, 200);

    return () => clearInterval(interval);
  }, []);

  // 2. Interactive 3D Particle Network Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    let animationId;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    // Track mouse move for slight angular camera drift
    const handleMouseMove = (e) => {
      const centerX = window.innerWidth / 2;
      const centerY = window.innerHeight / 2;
      mousePosRef.current.targetX = (e.clientX - centerX) * 0.05;
      mousePosRef.current.targetY = (e.clientY - centerY) * 0.05;
    };

    const handleResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('resize', handleResize);

    // Initialize 3D particles
    const particleCount = 75;
    const particles = [];
    for (let i = 0; i < particleCount; i++) {
      particles.push({
        x: (Math.random() - 0.5) * 2000,
        y: (Math.random() - 0.5) * 2000,
        z: Math.random() * 2000,
        r: Math.random() * 2 + 1
      });
    }

    const speed = 1.5;
    const maxZ = 2000;

    const render = () => {
      ctx.fillStyle = '#010104';
      ctx.fillRect(0, 0, width, height);

      // Damp mouse coordinates
      mousePosRef.current.x += (mousePosRef.current.targetX - mousePosRef.current.x) * 0.08;
      mousePosRef.current.y += (mousePosRef.current.targetY - mousePosRef.current.y) * 0.08;

      const projected = [];

      // 3. Update & Draw Particles in 3D projection
      particles.forEach((p) => {
        // Move closer on Z axis
        p.z -= speed;
        if (p.z <= 0) {
          p.z = maxZ;
          p.x = (Math.random() - 0.5) * 2000;
          p.y = (Math.random() - 0.5) * 2000;
        }

        // Apply mouse camera offsets
        const rx = p.x + mousePosRef.current.x;
        const ry = p.y + mousePosRef.current.y;

        // Perspective division
        const fov = 400;
        const scale = fov / (fov + p.z);
        const sx = width / 2 + rx * scale;
        const sy = height / 2 + ry * scale;

        if (sx >= 0 && sx <= width && sy >= 0 && sy <= height) {
          projected.push({ x: sx, y: sy, z: p.z, r: p.r * scale * 2 });
          
          // Draw star node
          const depth = 1 - p.z / maxZ;
          ctx.beginPath();
          ctx.arc(sx, sy, p.r * scale * 1.5, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(0, 243, 255, ${depth * 0.8})`;
          ctx.fill();
        }
      });

      // 4. Draw constellation network connection links
      ctx.lineWidth = 0.5;
      for (let i = 0; i < projected.length; i++) {
        for (let j = i + 1; j < projected.length; j++) {
          const dx = projected[i].x - projected[j].x;
          const dy = projected[i].y - projected[j].y;
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < 110) {
            const depthI = 1 - projected[i].z / maxZ;
            const depthJ = 1 - projected[j].z / maxZ;
            const alpha = (1 - dist / 110) * Math.min(depthI, depthJ) * 0.25;

            ctx.beginPath();
            ctx.moveTo(projected[i].x, projected[i].y);
            ctx.lineTo(projected[j].x, projected[j].y);
            // Blend cyan to violet link gradient
            const grad = ctx.createLinearGradient(
              projected[i].x, projected[i].y,
              projected[j].x, projected[j].y
            );
            grad.addColorStop(0, `rgba(0, 243, 255, ${alpha})`);
            grad.addColorStop(1, `rgba(255, 0, 127, ${alpha})`);
            ctx.strokeStyle = grad;
            ctx.stroke();
          }
        }
      }

      animationId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationId);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  return (
    <div className="relative min-h-screen w-full text-slate-100 flex flex-col font-sans overflow-hidden">
      {/* 3D Constellation background */}
      <canvas ref={canvasRef} id="star-canvas" />

      {/* CLI preloader boot loader view */}
      {booting && (
        <div className="fixed inset-0 z-50 bg-[#020206] flex items-center justify-center font-mono p-6">
          <div className="max-w-md w-full p-6 border border-indigo-500/20 bg-slate-950/80 backdrop-blur rounded-xl shadow-2xl relative">
            <div className="absolute top-3 left-3 flex gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80 animate-pulse" />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
            </div>
            <div className="pt-6 space-y-2 text-xs text-indigo-400 font-bold select-none leading-relaxed">
              {bootLogs.map((log, idx) => (
                <div key={idx} className="animate-fadeIn">
                  <span className="text-cyan-400">&gt; </span>
                  {log}
                </div>
              ))}
              <div className="w-2 h-4 bg-cyan-400 inline-block animate-pulse ml-1" />
            </div>
          </div>
        </div>
      )}

      {/* Main Panel View */}
      {!booting && (
        <div className="relative z-10 flex flex-col min-h-screen">
          {/* Header Bar */}
          <header className="w-full py-5 px-6 border-b border-slate-800/40 bg-slate-950/40 backdrop-blur-md sticky top-0 z-40">
            <div className="max-w-5xl mx-auto flex items-center justify-between">
              <div className="flex items-center space-x-3 group">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-rose-600 to-indigo-600 flex items-center justify-center shadow-[0_0_15px_rgba(255,0,127,0.3)] group-hover:scale-105 transition duration-300">
                  <svg
                    className="w-5 h-5 text-white animate-pulse"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    viewBox="0 0 24 24"
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5"
                    />
                  </svg>
                </div>
                <div>
                  <h1 className="text-xl font-extrabold tracking-tight bg-gradient-to-r from-cyan-400 via-violet-300 to-rose-400 bg-clip-text text-transparent text-glow-cyan">
                    AirCode
                  </h1>
                  <p className="text-[10px] text-cyan-400/80 font-bold uppercase tracking-widest">
                    Offline Visual Sharing
                  </p>
                </div>
              </div>

              <div className="flex items-center space-x-2 text-[11px] font-semibold text-cyan-400 bg-cyan-950/20 px-3 py-1.5 rounded-lg border border-cyan-500/25 shadow-[0_0_10px_rgba(0,243,255,0.05)]">
                <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
                <span>Visual link initialized</span>
              </div>
            </div>
          </header>

          {/* Main Content Area */}
          <main className="flex-grow max-w-5xl w-full mx-auto px-4 py-8 flex flex-col items-center">
            {/* Navigation Tabs Control */}
            <div className="flex p-1 mb-8 bg-slate-950/60 border border-slate-800/80 rounded-xl max-w-sm w-full shadow-[0_0_15px_rgba(0,0,0,0.4)]">
              <button
                onClick={() => setActiveTab('send')}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 text-xs font-semibold rounded-lg transition duration-300 ${
                  activeTab === 'send'
                    ? 'bg-gradient-to-r from-rose-600 to-indigo-600 text-white shadow-[0_0_10px_rgba(255,0,127,0.2)]'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/40'
                }`}
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  viewBox="0 0 24 24"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5"
                  />
                </svg>
                Send File
              </button>
              <button
                onClick={() => setActiveTab('receive')}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 text-xs font-semibold rounded-lg transition duration-300 ${
                  activeTab === 'receive'
                    ? 'bg-gradient-to-r from-rose-600 to-indigo-600 text-white shadow-[0_0_10px_rgba(255,0,127,0.2)]'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/40'
                }`}
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  viewBox="0 0 24 24"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5M16.5 12L12 16.5m0 0L7.5 12m4.5 4.5V3"
                  />
                </svg>
                Receive File
              </button>
            </div>

            {/* Tab Components Router */}
            <div className="w-full flex justify-center">
              {activeTab === 'send' ? <Sender /> : <Receiver />}
            </div>
          </main>

          {/* Footer bar */}
          <footer className="py-6 px-4 border-t border-slate-800/40 text-center text-xs text-slate-500 bg-slate-950/10">
            <p>© 2026 AirCode. Completely Offline Visual-Channel Data Transfer.</p>
          </footer>
        </div>
      )}
    </div>
  );
}
