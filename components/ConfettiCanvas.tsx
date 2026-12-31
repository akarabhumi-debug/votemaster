'use client';

import { useEffect, useRef } from 'react';

interface ConfettiCanvasProps {
  active: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  rotationSpeed: number;
  tilt: number;
  tiltSpeed: number;
  shape: 'rect' | 'circle' | 'ribbon';
  alpha: number;
}

const COLORS = [
  '#fbbf24', // gold
  '#f59e0b', // amber
  '#fde68a', // light gold
  '#fb7185', // rose
  '#34d399', // emerald
  '#38bdf8', // sky
  '#ffffff', // white
];

export default function ConfettiCanvas({ active }: ConfettiCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!active) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationId = 0;
    let burstTimer1 = 0;
    let burstTimer2 = 0;
    const particles: Particle[] = [];

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const spawnBurst = (
      originX: number,
      originY: number,
      angleDeg: number,
      spreadDeg: number,
      count: number,
      speedBase: number
    ) => {
      for (let i = 0; i < count; i++) {
        const angle =
          ((angleDeg + (Math.random() - 0.5) * spreadDeg) * Math.PI) / 180;
        const speed = speedBase * (0.55 + Math.random() * 0.85);
        const shapeRoll = Math.random();
        particles.push({
          x: originX,
          y: originY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 6 + Math.random() * 7,
          color: COLORS[Math.floor(Math.random() * COLORS.length)],
          rotation: Math.random() * Math.PI * 2,
          rotationSpeed: (Math.random() - 0.5) * 0.25,
          tilt: Math.random() * Math.PI,
          tiltSpeed: 0.08 + Math.random() * 0.12,
          shape:
            shapeRoll < 0.55 ? 'rect' : shapeRoll < 0.8 ? 'ribbon' : 'circle',
          alpha: 1,
        });
      }
    };

    const fireSalvo = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      spawnBurst(w * 0.12, h * 0.85, -65, 42, 55, 16);
      spawnBurst(w * 0.88, h * 0.85, -115, 42, 55, 16);
      spawnBurst(w * 0.5, h * 0.22, 90, 140, 45, 9);
    };

    fireSalvo();
    burstTimer1 = window.setTimeout(fireSalvo, 900);
    burstTimer2 = window.setTimeout(fireSalvo, 2000);

    const render = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.vx *= 0.985;
        p.vy = p.vy * 0.985 + 0.26;
        p.x += p.vx;
        p.y += p.vy;
        p.rotation += p.rotationSpeed;
        p.tilt += p.tiltSpeed;

        if (p.y > h * 0.85) {
          p.alpha -= 0.025;
        }

        if (p.alpha <= 0 || p.y > h + 40) {
          particles.splice(i, 1);
          continue;
        }

        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;

        const scaleY = Math.cos(p.tilt);
        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.45, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'ribbon') {
          ctx.scale(1, Math.max(0.2, Math.abs(scaleY)));
          ctx.fillRect(-p.size * 0.8, -p.size * 0.22, p.size * 1.6, p.size * 0.44);
        } else {
          ctx.scale(1, Math.max(0.2, Math.abs(scaleY)));
          ctx.fillRect(-p.size * 0.5, -p.size * 0.35, p.size, p.size * 0.7);
        }

        ctx.restore();
      }

      animationId = window.requestAnimationFrame(render);
    };

    animationId = window.requestAnimationFrame(render);

    return () => {
      window.removeEventListener('resize', resize);
      window.cancelAnimationFrame(animationId);
      window.clearTimeout(burstTimer1);
      window.clearTimeout(burstTimer2);
    };
  }, [active]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 h-full w-full"
    />
  );
}
