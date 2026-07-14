import React, { useState, useEffect, useRef } from 'react';
import Sender from './components/Sender.jsx';
import Receiver from './components/Receiver.jsx';

export default function App() {
  const bgCanvasRef = useRef(null);
  const tunnelCanvasRef = useRef(null);

  // Stats shared state for HUD indicators (D-04)
  const [throughput, setThroughput] = useState('0.0');
  const [channelState, setChannelState] = useState('STANDBY');
  const [statusText, setStatusText] = useState('CHANNEL OPEN');
  const [statusClass, setStatusClass] = useState('active');

  const [framesTx, setFramesTx] = useState(0);
  const [bytesTx, setBytesTx] = useState(0);
  const [elapsedTime, setElapsedTime] = useState('00:00');
  const [successRate, setSuccessRate] = useState('100%');

  // Three.js and Tunnel State Refs
  const isTransferringRef = useRef(false);
  const fpsRef = useRef(2);

  // Register global status hook setters so child panels can write directly to them
  useEffect(() => {
    window.updateGlobalStats = (stats) => {
      if (stats.throughput !== undefined) setThroughput(stats.throughput);
      if (stats.channelState !== undefined) setChannelState(stats.channelState);
      if (stats.statusText !== undefined) setStatusText(stats.statusText);
      if (stats.statusClass !== undefined) setStatusClass(stats.statusClass);
      
      if (stats.framesTx !== undefined) setFramesTx(stats.framesTx);
      if (stats.bytesTx !== undefined) setBytesTx(stats.bytesTx);
      if (stats.elapsedTime !== undefined) setElapsedTime(stats.elapsedTime);
      if (stats.successRate !== undefined) setSuccessRate(stats.successRate);
    };

    window.setTunnelState = (active, speed) => {
      isTransferringRef.current = active;
      fpsRef.current = speed || 2;
    };
    window.setTransferState = window.setTunnelState;

    return () => {
      delete window.updateGlobalStats;
      delete window.setTunnelState;
      delete window.setTransferState;
    };
  }, []);

  // 1. Three.js Background Tunnel Scene
  useEffect(() => {
    const canvas = bgCanvasRef.current;
    if (!canvas) return;

    let scene, camera, renderer;
    let ringsGroup = new THREE.Group();
    let starField;
    let centralSphere;
    let animationId;

    try {
      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
      camera.position.z = 5;

      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
      renderer.setSize(window.innerWidth, window.innerHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

      scene.add(ringsGroup);

      // Create 30 Torus rings moving towards camera (Three.js SPEC)
      const ringGeom = new THREE.TorusGeometry(2, 0.015, 8, 48);
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x7b2fff, transparent: true, opacity: 0.1 });

      for (let i = 0; i < 30; i++) {
        const ring = new THREE.Mesh(ringGeom, ringMat.clone());
        ring.position.z = -((i * 1.5) % 45); // distribute
        ringsGroup.add(ring);
      }

      // 800 Starfield particles (Three.js SPEC)
      const starGeom = new THREE.BufferGeometry();
      const starsCount = 800;
      const starPositions = new Float32Array(starsCount * 3);
      const starColors = new Float32Array(starsCount * 3);

      for (let i = 0; i < starsCount; i++) {
        // Toroidal distribution
        const theta = Math.random() * Math.PI * 2;
        const r = 2.5 + Math.random() * 5;
        starPositions[i * 3] = Math.cos(theta) * r;
        starPositions[i * 3 + 1] = Math.sin(theta) * r;
        starPositions[i * 3 + 2] = (Math.random() - 0.5) * 50;

        // Colors in violet and cyan shades
        if (Math.random() > 0.5) {
          starColors[i * 3] = 0.48; // violet
          starColors[i * 3 + 1] = 0.18;
          starColors[i * 3 + 2] = 1.0;
        } else {
          starColors[i * 3] = 0.0; // cyan
          starColors[i * 3 + 1] = 0.96;
          starColors[i * 3 + 2] = 1.0;
        }
      }

      starGeom.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
      starGeom.setAttribute('color', new THREE.BufferAttribute(starColors, 3));

      const starMat = new THREE.PointsMaterial({
        size: 0.05,
        vertexColors: true,
        transparent: true,
        opacity: 0.8
      });

      starField = new THREE.Points(starGeom, starMat);
      scene.add(starField);

      // Central core sphere (Three.js SPEC)
      const sphereGeom = new THREE.SphereGeometry(0.3, 16, 16);
      const sphereMat = new THREE.MeshBasicMaterial({ color: 0x7b2fff, transparent: true, opacity: 0.5 });
      centralSphere = new THREE.Mesh(sphereGeom, sphereMat);
      scene.add(centralSphere);

      // Handle Resize
      const handleResize = () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
      };
      window.addEventListener('resize', handleResize);

      // Animation Loop
      let t = 0;
      const animate = () => {
        animationId = requestAnimationFrame(animate);
        t += 0.01;

        const isTransferring = isTransferringRef.current;
        const fps = fpsRef.current;

        // Scale speeds based on transfer state
        const speed = isTransferring ? fps * 0.15 : 0.02;
        const rotationSpeed = isTransferring ? 0.4 * (fps / 5) : 0.08;

        // Move rings toward camera
        ringsGroup.children.forEach((ring, idx) => {
          ring.position.z += speed;
          // Rotate rings
          ring.rotation.z += rotationSpeed * 0.01;

          // Fade out as it gets close
          const distance = 5 - ring.position.z;
          if (distance <= 0) {
            ring.position.z = -45;
          }

          // Sine opacity variation
          ring.material.opacity = isTransferring 
            ? (0.2 + 0.2 * Math.sin(t * 5 + idx)) 
            : 0.08;
          ring.material.color.setHex(isTransferring ? 0x00f5ff : 0x7b2fff);
        });

        // Drift star particles closer
        const positions = starField.geometry.attributes.position.array;
        for (let i = 0; i < starsCount; i++) {
          positions[i * 3 + 2] += speed;
          if (positions[i * 3 + 2] > 5) {
            positions[i * 3 + 2] = -45;
          }
        }
        starField.geometry.attributes.position.needsUpdate = true;
        starField.rotation.z += 0.001;

        // Pulse core sphere
        const pulse = 1.0 + 0.12 * Math.sin(t * (isTransferring ? 12 : 3));
        centralSphere.scale.set(pulse, pulse, pulse);
        centralSphere.material.color.setHex(isTransferring ? 0x00f5ff : 0x7b2fff);

        renderer.render(scene, camera);
      };

      animate();

      return () => {
        cancelAnimationFrame(animationId);
        window.removeEventListener('resize', handleResize);
        renderer.dispose();
      };
    } catch (e) {
      console.warn("Three.js setup skipped:", e);
    }
  }, []);

  // 2. 2D Center Tunnel Canvas Animation
  useEffect(() => {
    const canvas = tunnelCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const cx = W / 2, cy = H / 2;
    let t = 0;
    let animId;

    const draw = () => {
      animId = requestAnimationFrame(draw);
      ctx.clearRect(0, 0, W, H);

      const isTransferring = isTransferringRef.current;
      const fps = fpsRef.current;

      // Concentric background glow
      const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 130);
      bg.addColorStop(0, 'rgba(123,47,255,0.08)');
      bg.addColorStop(0.5, 'rgba(0,245,255,0.04)');
      bg.addColorStop(1, 'rgba(5,7,15,0)');
      ctx.beginPath();
      ctx.arc(cx, cy, 130, 0, Math.PI * 2);
      ctx.fillStyle = bg;
      ctx.fill();

      // concentric ripples (Tunnel Ring SPEC)
      const ringCount = 8;
      for (let i = 0; i < ringCount; i++) {
        const phase = (t * (isTransferring ? fps * 0.15 : 0.2) + i / ringCount) % 1;
        const r = phase * 120;
        const alpha = isTransferring ? (1 - phase) * 0.7 : (1 - phase) * 0.2;
        const color = isTransferring ? `rgba(0,245,255,${alpha})` : `rgba(123,47,255,${alpha})`;

        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = color;
        ctx.lineWidth = isTransferring ? 1.5 : 0.8;
        ctx.stroke();
      }

      // Orbiting particles (Torus Dot SPEC)
      const dotCount = isTransferring ? 6 : 3;
      for (let i = 0; i < dotCount; i++) {
        const angle = (t * (isTransferring ? 1.5 : 0.5)) + (i / dotCount) * Math.PI * 2;
        const orbitR = 80 + 20 * Math.sin(t * 2 + i);
        const dx = cx + Math.cos(angle) * orbitR;
        const dy = cy + Math.sin(angle) * orbitR;

        const dotColor = i % 2 === 0 ? '0,245,255' : '123,47,255';
        const g = ctx.createRadialGradient(dx, dy, 0, dx, dy, 6);
        g.addColorStop(0, `rgba(${dotColor},0.9)`);
        g.addColorStop(1, `rgba(${dotColor},0)`);
        ctx.beginPath();
        ctx.arc(dx, dy, 4, 0, Math.PI * 2);
        ctx.fillStyle = g;
        ctx.fill();
      }

      // Core pulse
      const coreR = isTransferring ? 14 + 4 * Math.sin(t * 8) : 10;
      const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR);
      core.addColorStop(0, isTransferring ? 'rgba(0,245,255,1)' : 'rgba(123,47,255,1)');
      core.addColorStop(0.5, isTransferring ? 'rgba(0,245,255,0.4)' : 'rgba(123,47,255,0.3)');
      core.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.beginPath();
      ctx.arc(cx, cy, coreR * 2.5, 0, Math.PI * 2);
      ctx.fillStyle = core;
      ctx.fill();

      // 12 flow streams
      if (isTransferring) {
        for (let i = 0; i < 12; i++) {
          const progress = ((t * 0.8 + i / 12) % 1);
          const angle = (i / 12) * Math.PI * 2 + t * 0.3;
          const r = progress * 120;
          const px = cx + Math.cos(angle) * r * 0.3;
          const py = cy + Math.sin(angle) * r * 0.3 - r * progress;
          const alpha = (1 - progress) * 0.8;
          ctx.beginPath();
          ctx.arc(px, py, 1.5, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(0,245,255,${alpha})`;
          ctx.fill();
        }
      }

      t += 0.016;
    };

    draw();

    return () => {
      cancelAnimationFrame(animId);
    };
  }, []);

  // Arrow flow animation loop helper
  const [arrowLitIdx, setArrowLitIdx] = useState(-1);
  useEffect(() => {
    let timer;
    const animateArrows = () => {
      const isTransferring = isTransferringRef.current;
      if (isTransferring) {
        setArrowLitIdx((prev) => (prev + 1) % 5);
      } else {
        setArrowLitIdx(-1);
      }
    };

    timer = setInterval(animateArrows, 120);
    return () => clearInterval(timer);
  }, []);

  // Format statistics numbers
  const formatBytes = (b) => {
    if (b < 1024) return b + ' B';
    if (b < 1048576) return (b / 1024).toFixed(1) + ' KB';
    return (b / 1048576).toFixed(2) + ' MB';
  };

  return (
    <div id="app-shell">
      {/* Background Ambience Layers */}
      <div id="nebula-bg" />
      <canvas ref={bgCanvasRef} id="bg-canvas" />
      <div className="grid-overlay" />
      <div className="scanline" />

      {/* Header Panel */}
      <header>
        <div className="logo-group">
          <div className="logo-icon">
            <img 
              src="https://images.unsplash.com/photo-1518770660439-4636190af475?w=80&q=80&auto=format&fit=crop" 
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.35, filter: 'hue-rotate(200deg) saturate(2)' }} 
              alt=""
            />
            <svg viewBox="0 0 24 24" style={{ position: 'relative', zIndex: 1 }}>
              <path d="M4 4h4v4H4zm12 0h4v4h-4zM4 16h4v4H4zM14 14h2v2h-2zm2 2h2v2h-2zm2-2h2v2h-2zm-4 4h2v2h-2zm2 0h2v2h-2zm2-4h2v2h-2V14z" />
            </svg>
          </div>
          <div>
            <div className="logo-text">AirCode</div>
            <div className="logo-sub">Visual Channel Transfer</div>
          </div>
        </div>
        <div className="header-right">
          <div className="channel-info">
            PROTOCOL: <span>QR-VISUAL</span><br />
            CHANNEL: <span>OPTICAL</span>
          </div>
          <div className={`status-pill ${statusClass}`}>
            <div className="status-dot" />
            <span>{statusText}</span>
          </div>
        </div>
      </header>

      {/* 3-Column Terminal Panel View */}
      <main>
        {/* Left Column: SENDER */}
        <Sender />

        {/* Center Column: DYNAMIC TUNNEL */}
        <div className="center-visual">
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyCenter: 'center', pointerEvents: 'none', zIndex: 0 }}>
            <img 
              src="https://images.unsplash.com/photo-1462331940025-496dfbfc7564?w=400&q=60&auto=format&fit=crop" 
              style={{ width: '340px', height: '340px', objectFit: 'cover', borderRadius: '50%', opacity: 0.12, filter: 'saturate(2) hue-rotate(220deg)', mixBlendMode: 'screen' }} 
              alt=""
            />
          </div>

          <div className="channel-label" style={{ position: 'relative', zIndex: 1 }}>VISUAL CHANNEL</div>
          
          <canvas ref={tunnelCanvasRef} id="tunnel-canvas" width={280} height={280} />

          <div style={{ position: 'relative', zIndex: 1 }}>
            <div className="channel-bw">{throughput}</div>
            <div className="channel-bw-sub">KB/S THROUGHPUT</div>
          </div>

          {/* Device Row Graphic */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '20px', margin: '10px 0', position: 'relative', zIndex: 1 }}>
            <div style={{ textAlign: 'center' }}>
              <img 
                src="https://images.unsplash.com/photo-1496181133206-80ce9b88a853?w=60&q=70&auto=format&fit=crop" 
                style={{ width: '48px', height: '32px', borderRadius: '4px', objectFit: 'cover', border: '1px solid var(--border)', filter: 'hue-rotate(200deg)' }} 
                alt=""
              />
              <div style={{ fontFamily: 'var(--mono)', fontSize: '8px', color: 'var(--muted)', marginTop: '4px' }}>SENDER</div>
            </div>
            
            <div className="transfer-arrows">
              <span>TX</span>
              <div className="arrow-flow">
                {[0, 1, 2, 3, 4].map((idx) => (
                  <span key={idx} className={`arr ${arrowLitIdx === idx ? 'lit' : ''}`}>&gt;</span>
                ))}
              </div>
              <span>RX</span>
            </div>

            <div style={{ textAlign: 'center' }}>
              <img 
                src="https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?w=60&q=70&auto=format&fit=crop" 
                style={{ width: '48px', height: '32px', borderRadius: '4px', objectFit: 'cover', border: '1px solid var(--border)', filter: 'hue-rotate(120deg)' }} 
                alt=""
              />
              <div style={{ fontFamily: 'var(--mono)', fontSize: '8px', color: 'var(--muted)', marginTop: '4px' }}>RECEIVER</div>
            </div>
          </div>

          <div style={{ fontFamily: 'var(--mono)', fontSize: '10px', color: 'var(--cyan)', textShadow: '0 0 10px rgba(0,245,255,0.3)', position: 'relative', zIndex: 1 }}>
            {channelState}
          </div>
        </div>

        {/* Right Column: RECEIVER */}
        <Receiver />
      </main>

      {/* Footer bar */}
      <footer>
        <div className="footer-left">
          © 2026 AirCode. Completely Offline Visual-Channel Data Transfer.
        </div>
        <div className="footer-right">
          <div className="footer-stat">
            <span className="footer-stat-val">{framesTx}</span>
            <span className="footer-stat-key">FRAMES TX</span>
          </div>
          <div className="footer-stat">
            <span className="footer-stat-val">{formatBytes(bytesTx)}</span>
            <span className="footer-stat-key">DATA TX</span>
          </div>
          <div className="footer-stat">
            <span className="footer-stat-val">{elapsedTime}</span>
            <span className="footer-stat-key">ELAPSED</span>
          </div>
          <div className="footer-stat">
            <span className="footer-stat-val">{successRate}</span>
            <span className="footer-stat-key">SUCCESS RATE</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
