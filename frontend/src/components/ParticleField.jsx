import React, { useEffect, useRef } from 'react';

/**
 * Interactive 60fps Gold & Obsidian Dust Particle Scatter Canvas (`ParticleField.jsx`).
 * - Responds to mouse hover / touch swipe with radial scatter repulsion physics.
 * - Clicking / tapping triggers an energetic radial scatter shockwave.
 * - Automatically scales particle count for mobile viewports and pauses when hidden.
 */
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

    const pointer = {
      x: -9999,
      y: -9999,
      active: false,
    };

    let particles = [];

    const PALETTE = [
      'rgba(212, 175, 55, 0.78)',  // warm-gold
      'rgba(245, 220, 130, 0.68)', // champagne highlight
      'rgba(139, 146, 165, 0.42)', // muted slate
      'rgba(16, 185, 129, 0.35)',  // subtle emerald accent
    ];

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
      const count = isMobile ? 38 : Math.min(92, Math.floor((width * height) / 14500));

      particles = Array.from({ length: count }, (_, idx) => {
        const x = Math.random() * width;
        const y = Math.random() * height;
        return {
          x,
          y,
          vx: (Math.random() - 0.5) * 0.42,
          vy: (Math.random() - 0.5) * 0.42,
          baseVx: (Math.random() - 0.5) * 0.38,
          baseVy: (Math.random() - 0.5) * 0.38,
          size: idx % 5 === 0 ? 2.3 : 1.3 + Math.random() * 1.1,
          color: PALETTE[idx % PALETTE.length],
        };
      });
    };

    initParticles();

    const updatePointerFromEvent = (clientX, clientY) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = clientX - rect.left;
      pointer.y = clientY - rect.top;
      pointer.active =
        pointer.x >= -40 &&
        pointer.x <= rect.width + 40 &&
        pointer.y >= -40 &&
        pointer.y <= rect.height + 40;
    };

    const onMouseMove = (e) => updatePointerFromEvent(e.clientX, e.clientY);
    const onTouchMove = (e) => {
      if (e.touches && e.touches[0]) {
        updatePointerFromEvent(e.touches[0].clientX, e.touches[0].clientY);
      }
    };
    const onPointerLeave = () => {
      pointer.active = false;
      pointer.x = -9999;
      pointer.y = -9999;
    };

    const onScatterBurst = (e) => {
      const clientX = e.touches?.[0]?.clientX ?? e.clientX;
      const clientY = e.touches?.[0]?.clientY ?? e.clientY;
      if (clientX === undefined || clientY === undefined) return;
      const rect = canvas.getBoundingClientRect();
      const bx = clientX - rect.left;
      const by = clientY - rect.top;
      const burstRadius = 240;

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        const dx = p.x - bx;
        const dy = p.y - by;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist < burstRadius) {
          const force = ((burstRadius - dist) / burstRadius) * 8.5;
          p.vx += (dx / dist) * force;
          p.vy += (dy / dist) * force;
        }
      }
    };

    window.addEventListener('resize', initParticles, { passive: true });
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('mouseout', onPointerLeave, { passive: true });
    window.addEventListener('click', onScatterBurst, { passive: true });

    const scatterRadius = 135;
    const linkDist = width < 768 ? 82 : 112;

    const renderFrame = () => {
      if (document.visibilityState === 'hidden') {
        animId = requestAnimationFrame(renderFrame);
        return;
      }

      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];

        // Cursor / Touch radial scatter repulsion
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

        // Smooth velocity damping back toward ambient drift
        p.vx += (p.baseVx - p.vx) * 0.045;
        p.vy += (p.baseVy - p.vy) * 0.045;

        p.x += p.vx;
        p.y += p.vy;

        // Wrap smoothly around canvas edges
        if (p.x < -10) p.x = width + 10;
        else if (p.x > width + 10) p.x = -10;
        if (p.y < -10) p.y = height + 10;
        else if (p.y > height + 10) p.y = -10;

        // Draw particle mote
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();

        // Draw subtle gold constellation filaments between close particles
        for (let j = i + 1; j < particles.length; j += 1) {
          const p2 = particles[j];
          const ldx = p.x - p2.x;
          const ldy = p.y - p2.y;
          const lDistSq = ldx * ldx + ldy * ldy;
          if (lDistSq < linkDist * linkDist) {
            const alpha = (1 - Math.sqrt(lDistSq) / linkDist) * 0.14;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.strokeStyle = `rgba(212, 175, 55, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 0.65;
            ctx.stroke();
          }
        }
      }

      animId = requestAnimationFrame(renderFrame);
    };

    animId = requestAnimationFrame(renderFrame);

    return () => {
      if (animId) cancelAnimationFrame(animId);
      window.removeEventListener('resize', initParticles);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('mouseout', onPointerLeave);
      window.removeEventListener('click', onScatterBurst);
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
