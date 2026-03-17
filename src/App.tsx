/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Trophy, RotateCcw, Zap, Flame, Target } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

// --- Constants & Types ---
const GRAVITY = 0.4;
const FRICTION = 0.98;
const ROTATIONAL_FRICTION = 0.99;
const BOTTLE_WIDTH = 40;
const BOTTLE_HEIGHT = 100;
const LANDING_TOLERANCE = 0.2; // Radians
const MIN_STABLE_TIME = 60; // Frames (approx 1s)

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

interface GameState {
  score: number;
  highScore: number;
  streak: number;
  isFlipping: boolean;
  isGameOver: boolean;
  message: string | null;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [gameState, setGameState] = useState<GameState>({
    score: 0,
    highScore: parseInt(localStorage.getItem('bottleFlipHighScore') || '0'),
    streak: 0,
    isFlipping: false,
    isGameOver: false,
    message: null,
  });

  // Physics State
  const bottle = useRef({
    x: 0,
    y: 0,
    rotation: 0,
    vx: 0,
    vy: 0,
    vr: 0, // angular velocity
    width: BOTTLE_WIDTH,
    height: BOTTLE_HEIGHT,
    stableFrames: 0,
    isLanded: false,
  });

  const dragStart = useRef<{ x: number; y: number } | null>(null);
  const currentDrag = useRef<{ x: number; y: number } | null>(null);
  const particles = useRef<Particle[]>([]);
  const screenShake = useRef(0);
  const bgColor = useRef('#0f172a'); // slate-900

  // --- Initialization ---
  const resetBottle = useCallback((canvasWidth: number, canvasHeight: number) => {
    bottle.current = {
      x: canvasWidth / 2,
      y: canvasHeight - 100,
      rotation: 0,
      vx: 0,
      vy: 0,
      vr: 0,
      width: BOTTLE_WIDTH,
      height: BOTTLE_HEIGHT,
      stableFrames: 0,
      isLanded: true,
    };
    setGameState(prev => ({ ...prev, isFlipping: false }));
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const resize = () => {
      canvas.width = container.clientWidth;
      canvas.height = container.clientHeight;
      resetBottle(canvas.width, canvas.height);
    };

    window.addEventListener('resize', resize);
    resize();

    return () => window.removeEventListener('resize', resize);
  }, [resetBottle]);

  // --- Game Loop ---
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;

    const update = () => {
      if (!gameState.isGameOver) {
        if (gameState.isFlipping) {
          // Physics update
          bottle.current.vy += GRAVITY;
          bottle.current.x += bottle.current.vx;
          bottle.current.y += bottle.current.vy;
          bottle.current.rotation += bottle.current.vr;

          // Air friction
          bottle.current.vx *= FRICTION;
          bottle.current.vr *= ROTATIONAL_FRICTION;

          // Floor collision
          const floorY = canvas.height - 50;
          const bottleBottomY = bottle.current.y + (Math.abs(Math.cos(bottle.current.rotation)) * BOTTLE_HEIGHT / 2) + (Math.abs(Math.sin(bottle.current.rotation)) * BOTTLE_WIDTH / 2);

          if (bottle.current.y > floorY - BOTTLE_HEIGHT / 2) {
            // Check landing
            const normalizedRotation = ((bottle.current.rotation % (Math.PI * 2)) + (Math.PI * 2)) % (Math.PI * 2);
            const isUpright = normalizedRotation < LANDING_TOLERANCE || normalizedRotation > (Math.PI * 2 - LANDING_TOLERANCE);

            if (isUpright && Math.abs(bottle.current.vy) < 5 && Math.abs(bottle.current.vr) < 0.1) {
              // Successful landing potentially
              bottle.current.y = floorY - BOTTLE_HEIGHT / 2;
              bottle.current.vy = 0;
              bottle.current.vx = 0;
              bottle.current.vr = 0;
              bottle.current.rotation = 0;
              bottle.current.stableFrames++;

              if (bottle.current.stableFrames === 1) {
                createParticles(bottle.current.x, floorY, '#10b981'); // emerald-500
                screenShake.current = 5;
              }

              if (bottle.current.stableFrames >= MIN_STABLE_TIME) {
                handleSuccess();
              }
            } else {
              // Failed landing / bounce
              if (bottle.current.y > floorY) {
                handleFailure();
              }
            }
          }
        }
      }

      // Update particles
      particles.current = particles.current.filter(p => {
        p.x += p.vx;
        p.y += p.vy;
        p.life -= 0.02;
        return p.life > 0;
      });

      // Update screen shake
      if (screenShake.current > 0) screenShake.current *= 0.9;
    };

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      ctx.save();
      if (screenShake.current > 0.1) {
        ctx.translate((Math.random() - 0.5) * screenShake.current, (Math.random() - 0.5) * screenShake.current);
      }

      // Draw Floor
      ctx.fillStyle = '#1e293b'; // slate-800
      ctx.fillRect(0, canvas.height - 50, canvas.width, 50);
      ctx.strokeStyle = '#334155'; // slate-700
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, canvas.height - 50);
      ctx.lineTo(canvas.width, canvas.height - 50);
      ctx.stroke();

      // Draw Drag Trajectory
      if (dragStart.current && currentDrag.current && !gameState.isFlipping) {
        const dx = dragStart.current.x - currentDrag.current.x;
        const dy = dragStart.current.y - currentDrag.current.y;
        
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
        ctx.beginPath();
        ctx.moveTo(bottle.current.x, bottle.current.y);
        ctx.lineTo(bottle.current.x + dx * 0.5, bottle.current.y + dy * 0.5);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Draw Particles
      particles.current.forEach(p => {
        ctx.globalAlpha = p.life;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;

      // Draw Bottle
      ctx.save();
      ctx.translate(bottle.current.x, bottle.current.y);
      ctx.rotate(bottle.current.rotation);

      // Bottle Body
      ctx.fillStyle = 'rgba(186, 230, 253, 0.8)'; // sky-200
      ctx.strokeStyle = '#f0f9ff'; // sky-50
      ctx.lineWidth = 2;
      roundRect(ctx, -BOTTLE_WIDTH / 2, -BOTTLE_HEIGHT / 2, BOTTLE_WIDTH, BOTTLE_HEIGHT, 8);
      ctx.fill();
      ctx.stroke();

      // Water Level (Slosh)
      ctx.save();
      ctx.clip();
      const waterHeight = BOTTLE_HEIGHT * 0.4;
      ctx.fillStyle = '#0ea5e9'; // sky-500
      // Simple slosh based on rotation
      const sloshOffset = Math.sin(bottle.current.rotation) * 10;
      ctx.fillRect(-BOTTLE_WIDTH, BOTTLE_HEIGHT / 2 - waterHeight + sloshOffset, BOTTLE_WIDTH * 2, waterHeight * 2);
      ctx.restore();

      // Bottle Cap
      ctx.fillStyle = '#0369a1'; // sky-700
      ctx.fillRect(-BOTTLE_WIDTH / 4, -BOTTLE_HEIGHT / 2 - 10, BOTTLE_WIDTH / 2, 10);

      ctx.restore();

      ctx.restore();

      animationFrameId = requestAnimationFrame(() => {
        update();
        draw();
      });
    };

    draw();
    return () => cancelAnimationFrame(animationFrameId);
  }, [gameState.isFlipping, gameState.isGameOver]);

  // --- Helpers ---
  const createParticles = (x: number, y: number, color: string) => {
    for (let i = 0; i < 15; i++) {
      particles.current.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 10,
        vy: (Math.random() - 1) * 5,
        life: 1,
        color,
      });
    }
  };

  const handleSuccess = () => {
    setGameState(prev => {
      const newScore = prev.score + 1;
      const newStreak = prev.streak + 1;
      const newHighScore = Math.max(newScore, prev.highScore);
      localStorage.setItem('bottleFlipHighScore', newHighScore.toString());

      // Change background color every 5 flips
      if (newStreak % 5 === 0) {
        const colors = ['#0f172a', '#1e1b4b', '#312e81', '#1e293b'];
        bgColor.current = colors[Math.floor(Math.random() * colors.length)];
      }

      return {
        ...prev,
        score: newScore,
        streak: newStreak,
        highScore: newHighScore,
        isFlipping: false,
        message: 'PERFECT!',
      };
    });
    
    setTimeout(() => {
      setGameState(prev => ({ ...prev, message: null }));
      if (canvasRef.current) resetBottle(canvasRef.current.width, canvasRef.current.height);
    }, 1500);
  };

  const handleFailure = () => {
    screenShake.current = 10;
    createParticles(bottle.current.x, bottle.current.y, '#ef4444'); // red-500
    setGameState(prev => ({
      ...prev,
      isFlipping: false,
      streak: 0,
      message: 'FAILED!',
    }));

    setTimeout(() => {
      setGameState(prev => ({ ...prev, message: null }));
      if (canvasRef.current) resetBottle(canvasRef.current.width, canvasRef.current.height);
    }, 1500);
  };

  const handleMouseDown = (e: React.MouseEvent | React.TouchEvent) => {
    if (gameState.isFlipping || gameState.isGameOver || gameState.message) return;
    const pos = getPos(e);
    dragStart.current = pos;
    currentDrag.current = pos;
  };

  const handleMouseMove = (e: React.MouseEvent | React.TouchEvent) => {
    if (!dragStart.current) return;
    currentDrag.current = getPos(e);
  };

  const handleMouseUp = () => {
    if (!dragStart.current || !currentDrag.current) return;

    const dx = dragStart.current.x - currentDrag.current.x;
    const dy = dragStart.current.y - currentDrag.current.y;

    // Launch bottle
    bottle.current.vx = dx * 0.1;
    bottle.current.vy = dy * 0.15;
    bottle.current.vr = (dx * 0.01) + (Math.random() - 0.5) * 0.1; // Add some spin
    bottle.current.isLanded = false;
    bottle.current.stableFrames = 0;

    setGameState(prev => ({ ...prev, isFlipping: true }));
    dragStart.current = null;
    currentDrag.current = null;
  };

  const getPos = (e: React.MouseEvent | React.TouchEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  };

  const roundRect = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
    if (w < 2 * r) r = w / 2;
    if (h < 2 * r) r = h / 2;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  return (
    <div 
      ref={containerRef}
      className="relative w-full h-screen overflow-hidden transition-colors duration-1000"
      style={{ backgroundColor: bgColor.current }}
    >
      {/* UI Overlay */}
      <div className="absolute inset-0 pointer-events-none p-6 flex flex-col justify-between">
        {/* Top Bar */}
        <div className="flex justify-between items-start">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sky-400 font-mono text-sm uppercase tracking-widest">
              <Trophy size={14} />
              Best: {gameState.highScore}
            </div>
            <div className="text-white text-6xl font-black tracking-tighter">
              {gameState.score}
            </div>
          </div>

          <div className="flex flex-col items-end gap-2">
            <AnimatePresence>
              {gameState.streak > 0 && (
                <motion.div 
                  initial={{ scale: 0, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0, opacity: 0 }}
                  className="flex items-center gap-2 bg-orange-500 text-white px-4 py-2 rounded-full font-bold shadow-lg shadow-orange-500/20"
                >
                  <Flame size={20} className="animate-pulse" />
                  {gameState.streak} STREAK
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Center Message */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <AnimatePresence>
            {gameState.message && (
              <motion.div
                initial={{ scale: 0.5, opacity: 0, y: 20 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 1.5, opacity: 0 }}
                className={`text-8xl font-black italic tracking-tighter ${
                  gameState.message === 'PERFECT!' ? 'text-emerald-400' : 'text-red-500'
                }`}
                style={{ textShadow: '0 0 40px rgba(0,0,0,0.5)' }}
              >
                {gameState.message}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Bottom Instructions */}
        <div className="flex justify-center">
          {!gameState.isFlipping && !gameState.message && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.5 }}
              className="flex items-center gap-3 text-white/50 font-mono text-xs uppercase tracking-[0.3em]"
            >
              <Target size={16} />
              Drag back and release to flip
            </motion.div>
          )}
        </div>
      </div>

      {/* Game Canvas */}
      <canvas
        ref={canvasRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onTouchStart={handleMouseDown}
        onTouchMove={handleMouseMove}
        onTouchEnd={handleMouseUp}
        className="w-full h-full cursor-crosshair touch-none"
      />

      {/* Decorative Elements */}
      <div className="absolute top-0 left-0 w-full h-32 bg-gradient-to-b from-black/20 to-transparent pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-full h-32 bg-gradient-to-t from-black/40 to-transparent pointer-events-none" />
    </div>
  );
}
