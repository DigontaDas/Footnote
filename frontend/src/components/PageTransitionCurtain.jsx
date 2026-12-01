import React from 'react';
import { PrismEmblem } from './TopCommandBar';

/**
 * GPU-composited Page-Close Transition Curtain (`PageTransitionCurtain.jsx`).
 * Smoothly closes the current view with the spinning 3D Footnote Cube [1] and
 * a sweeping luminous progress bar while the next company or page loads.
 */
export default function PageTransitionCurtain({ active, label = 'Loading market workspace...' }) {
  if (!active) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center px-6 fn-curtain-in"
      style={{
        background:
          'radial-gradient(ellipse 70% 50% at 50% 35%, rgba(56, 189, 248, 0.12) 0%, color-mix(in srgb, var(--bg-canvas) 94%, transparent) 72%)',
        backdropFilter: 'blur(14px)',
        WebkitBackdropFilter: 'blur(14px)',
      }}
    >
      {/* Top luminous sweep bar */}
      <div className="fixed top-0 inset-x-0 h-[2.5px] overflow-hidden bg-[var(--border-subtle)]">
        <div
          className="h-full w-1/2 fn-progress-sweep"
          style={{
            background: 'linear-gradient(90deg, transparent, var(--accent), #38BDF8, transparent)',
          }}
        />
      </div>

      {/* Center 3D Cube + Status */}
      <div className="flex flex-col items-center gap-4 text-center max-w-xs">
        <div
          className="p-3 rounded-xl border"
          style={{
            borderColor: 'var(--accent-border)',
            background: 'var(--bg-surface)',
            boxShadow:
              '0 0 36px -6px rgba(226, 163, 84, 0.42), 0 0 54px -10px rgba(56, 189, 248, 0.30)',
          }}
        >
          <PrismEmblem size="h-12 w-12" />
        </div>

        <div className="space-y-1.5">
          <div
            className="font-mono-num text-[11px] uppercase tracking-[0.2em]"
            style={{ color: 'var(--accent)' }}
          >
            Footnote
          </div>
          <p className="font-mono-num text-[12.5px] text-[var(--text-secondary)]">{label}</p>
        </div>

        <div className="w-44 h-1 rounded-full overflow-hidden bg-[var(--bg-subtle)]">
          <div
            className="h-full w-1/2 rounded-full fn-progress-sweep"
            style={{
              background: 'linear-gradient(90deg, transparent, var(--accent), transparent)',
            }}
          />
        </div>
      </div>
    </div>
  );
}
