import React, { useEffect, useRef } from 'react';

/**
 * Interactive particle scatter canvas for the home page.
 * - Motes drift and link into faint constellations.
 * - Cursor / touch pushes nearby motes away; click or tap sends a radial burst.
 * - Palette follows the active theme (brass on obsidian, ochre/ink on paper).
 * - Fewer motes on mobile; paused when the tab is hidden; off for reduced-motion users.
 */
const PALETTES = {
  dark: {
    dots: [
      'rgba(212, 175, 55, 0.78)',
      'rgba(245, 220, 130, 0.62)',
      'rgba(139, 146, 165, 0.42)',
      'rgba(16, 185, 129, 0.34)',
    ],
    link: [212, 175, 55],
    linkAlpha: 0.14,
  },
  light: {
    dots: [
      'rgba(148, 98, 16, 0.55)',
      'rgba(212, 175, 55, 0.6)',
      'rgba(17, 19, 23, 0.28)',
      'rgba(6, 118, 71, 0.28)',
    ],
    link: [148, 98, 16],
    linkAlpha: 0.12,
  },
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
    let linkDist = 112;
    let particles = [];
    const pointer = { x: -9999, y: -9999, active: false };

    const currentPalette = () =>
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
      linkDist = isMobile ? 82 : 112;
      const count = isMobile ? 38 : Math.min(92, Math.floor((width * height) / 14500));

      particles = Array.from({ length: count }, (_, idx) => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.42,
        vy: (Math.random() - 0.5) * 0.42,
        baseVx: (Math.random() - 0.5) * 0.38,
        baseVy: (Math.random() - 0.5) * 0.38,
        size: idx % 5 === 0 ? 2.3 : 1.3 + Math.random() * 1.1,
        colorIdx: idx % 4,
      }));
    };

    initParticles();

    const updatePointer = (clientX, clientY) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = clientX - rect.left;
      pointer.y = clientY - rect.top;
      pointer.active =
        pointer.x >= -40 && pointer.x <= rect.width + 40 && pointer.y >= -40 && pointer.y <= rect.height + 40;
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
      const radius = 240;
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        const dx = p.x - bx;
        const dy = p.y - by;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist < radius) {
          const force = ((radius - dist) / radius) * 8.5;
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

    const scatterRadius = 135;

    const renderFrame = () => {
      animId = requestAnimationFrame(renderFrame);
      if (document.visibilityState === 'hidden') return;

      const palette = currentPalette();
      const [lr, lg, lb] = palette.link;
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];

        if (pointer.active) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < scatterRadius * scatterRadius && distSq > 0.1) {
            const dist = Math.sqrt(distSq);
            const force = ((scatterRadius - dist) / scatterRadius) * 1.35;
            p.vx += (dx / dist) * force;
            p.vy += (dy / dist) * force;
          }
        }

        p.vx += (p.baseVx - p.vx) * 0.045;
        p.vy += (p.baseVy - p.vy) * 0.045;
        p.x += p.vx;
        p.y += p.vy;

        if (p.x < -10) p.x = width + 10;
        else if (p.x > width + 10) p.x = -10;
        if (p.y < -10) p.y = height + 10;
        else if (p.y > height + 10) p.y = -10;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = palette.dots[p.colorIdx];
        ctx.fill();

        for (let j = i + 1; j < particles.length; j += 1) {
          const p2 = particles[j];
          const ldx = p.x - p2.x;
          const ldy = p.y - p2.y;
          const lDistSq = ldx * ldx + ldy * ldy;
          if (lDistSq < linkDist * linkDist) {
            const alpha = (1 - Math.sqrt(lDistSq) / linkDist) * palette.linkAlpha;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.strokeStyle = `rgba(${lr}, ${lg}, ${lb}, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 0.65;
            ctx.stroke();
          }
        }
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
      className="pointer-events-none absolute inset-0 z-0 h-full w-full opacity-90"
    />
  );
}
