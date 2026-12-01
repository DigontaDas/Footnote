import React, { useEffect, useRef } from 'react';

/**
 * Interactive Currency Symbol Particle Field (`ParticleField.jsx`).
 * - Renders individual floating currency glyphs ($, €, £, ¥, ₹, ₣, ₩, ¢) at varied depths.
 * - Cursor / touch scatters nearby currency glyphs; clicking / tapping triggers a radial burst.
 * - Automatically adapts colors to Dark Mode (brass / gold / emerald / slate) & Light Mode.
 */

// Weighted toward '$' for US equities alongside global reserve & major currency symbols
const CURRENCY_GLYPHS = ['$', '$', '$', '€', '£', '¥', '₹', '₣', '₩', '¢'];

const PALETTES = {
  dark: [
    'rgba(212, 175, 55, 0.52)',  // warm brass
    'rgba(245, 220, 130, 0.40)', // champagne gold
    'rgba(139, 146, 165, 0.30)', // muted slate
    'rgba(16, 185, 129, 0.32)',  // subtle emerald
  ],
  light: [
    'rgba(148, 98, 16, 0.42)',   // archival ochre
    'rgba(180, 130, 35, 0.34)',  // warm bronze
    'rgba(17, 19, 23, 0.20)',    // muted ink
    'rgba(6, 118, 71, 0.24)',    // subtle forest emerald
  ],
};

export default function ParticleField() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return undefined;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let animId = null;
    let width = 0;
    let height = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let particles = [];
    const pointer = { x: -9999, y: -9999, active: false };

    const getPalette = () =>
      document.documentElement.getAttribute('data-theme') === 'light'
        ? PALETTES.light
        : PALETTES.dark;

    const initParticles = () => {
      const rect = canvas.parentElement?.getBoundingClientRect();
      width = rect ? rect.width : window.innerWidth;
      height = rect ? Math.max(rect.height, 640) : 800;
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const isMobile = width < 768;
      // Keep mobile ultra-light (14 glyphs) while desktop stays rich & crisp
      const count = isMobile ? 14 : Math.min(56, Math.floor((width * height) / 22000));

      particles = Array.from({ length: count }, (_, idx) => {
        const fontSize = idx % 6 === 0 ? 19 : 12 + (idx % 5) * 1.6;
        return {
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.36,
          vy: -0.12 - Math.random() * 0.28, // gentle upward ticker-like float
          baseVx: (Math.random() - 0.5) * 0.32,
          baseVy: -0.10 - Math.random() * 0.24,
          glyph: CURRENCY_GLYPHS[idx % CURRENCY_GLYPHS.length],
          fontSize,
          angle: (Math.random() - 0.5) * 0.35,
          spin: (Math.random() - 0.5) * 0.003,
          colorIdx: idx % 4,
        };
      });
    };

    initParticles();

    const updatePointer = (clientX, clientY) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = clientX - rect.left;
      pointer.y = clientY - rect.top;
      pointer.active =
        pointer.x >= -40 &&
        pointer.x <= rect.width + 40 &&
        pointer.y >= -40 &&
        pointer.y <= rect.height + 40;
    };

    const onMouseMove = (e) => updatePointer(e.clientX, e.clientY);
    const onTouchMove = (e) => {
      if (e.touches && e.touches[0]) updatePointer(e.touches[0].clientX, e.touches[0].clientY);
    };
    const onPointerLeave = () => {
      pointer.active = false;
      pointer.x = -9999;
      pointer.y = -9999;
    };
    const onBurst = (e) => {
      const clientX = e.touches?.[0]?.clientX ?? e.clientX;
      const clientY = e.touches?.[0]?.clientY ?? e.clientY;
      if (clientX === undefined || clientY === undefined) return;
      const rect = canvas.getBoundingClientRect();
      const bx = clientX - rect.left;
      const by = clientY - rect.top;
      const radius = 250;
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        const dx = p.x - bx;
        const dy = p.y - by;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist < radius) {
          const force = ((radius - dist) / radius) * 9.0;
          p.vx += (dx / dist) * force;
          p.vy += (dy / dist) * force;
        }
      }
    };

    window.addEventListener('resize', initParticles, { passive: true });
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('mouseout', onPointerLeave, { passive: true });
    window.addEventListener('click', onBurst, { passive: true });

    const scatterRadius = 140;
    let lastFrameTs = 0;

    const renderFrame = (ts) => {
      animId = requestAnimationFrame(renderFrame);
      if (document.visibilityState === 'hidden') return;

      // Throttle to ~30fps on mobile to save battery & keep scrolling silky smooth
      const minDelta = width < 768 ? 32 : 16;
      if (ts - lastFrameTs < minDelta) return;
      lastFrameTs = ts;

      const palette = getPalette();
      ctx.clearRect(0, 0, width, height);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];

        if (pointer.active) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < scatterRadius * scatterRadius && distSq > 0.1) {
            const dist = Math.sqrt(distSq);
            const force = ((scatterRadius - dist) / scatterRadius) * 1.45;
            p.vx += (dx / dist) * force;
            p.vy += (dy / dist) * force;
          }
        }

        p.vx += (p.baseVx - p.vx) * 0.045;
        p.vy += (p.baseVy - p.vy) * 0.045;
        p.x += p.vx;
        p.y += p.vy;
        p.angle += p.spin;

        if (p.x < -24) p.x = width + 24;
        else if (p.x > width + 24) p.x = -24;
        if (p.y < -24) p.y = height + 24;
        else if (p.y > height + 24) p.y = -24;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.font = `500 ${p.fontSize}px "Geist Mono", ui-monospace, monospace`;
        ctx.fillStyle = palette[p.colorIdx];
        ctx.fillText(p.glyph, 0, 0);
        ctx.restore();
      }
    };

    animId = requestAnimationFrame(renderFrame);

    return () => {
      if (animId) cancelAnimationFrame(animId);
      window.removeEventListener('resize', initParticles);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('mouseout', onPointerLeave);
      window.removeEventListener('click', onBurst);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 h-full w-full"
    />
  );
}
