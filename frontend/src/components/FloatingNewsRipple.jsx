import React, { useEffect, useMemo, useState } from 'react';
import { TrendingDown, TrendingUp, Waves, X } from 'lucide-react';
import { fetchBatchQuotes, formatPercent, formatPrice } from '../lib/api';
import { STOCK_DIRECTORY } from '../lib/stocks';

const DISMISS_KEY = 'footnote_ripple_dismissed_v1';

/**
 * Calm "Floating on Water" Live Market & Drop-Alert Pill (`FloatingNewsRipple.jsx`).
 * - Gently bobs at the bottom-right edge without blocking page content.
 * - Surfaces live drops & big movers from the 24-equity feed (auto-rotates every 5.5s, pauses on hover).
 * - 1-click dismissable for the session so it never bothers the user.
 */
export default function FloatingNewsRipple({ onSelectTicker }) {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return window.sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [quotes, setQuotes] = useState([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (dismissed) return undefined;
    let alive = true;

    const load = async () => {
      try {
        const syms = STOCK_DIRECTORY.slice(0, 16).map((s) => s.ticker);
        const res = await fetchBatchQuotes(syms);
        if (!alive) return;
        const list = (res?.quotes || []).filter(
          (q) => q && typeof q.change_pct === 'number' && typeof q.price === 'number'
        );
        // Prioritize notable drops first, then largest absolute movers
        list.sort((a, b) => {
          const aDrop = a.change_pct <= -1.0 ? 1 : 0;
          const bDrop = b.change_pct <= -1.0 ? 1 : 0;
          if (aDrop !== bDrop) return bDrop - aDrop;
          return Math.abs(b.change_pct) - Math.abs(a.change_pct);
        });
        setQuotes(list.slice(0, 8));
      } catch {
        // Silent fail — never interrupt user experience
      }
    };

    const initTimer = setTimeout(load, 1400);
    const interval = setInterval(load, 90_000);
    return () => {
      alive = false;
      clearTimeout(initTimer);
      clearInterval(interval);
    };
  }, [dismissed]);

  useEffect(() => {
    if (dismissed || paused || quotes.length <= 1) return undefined;
    const t = setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % quotes.length);
    }, 5200);
    return () => clearInterval(t);
  }, [dismissed, paused, quotes.length]);

  const current = useMemo(() => {
    if (!quotes.length) return null;
    return quotes[activeIdx % quotes.length];
  }, [quotes, activeIdx]);

  const handleDismiss = (e) => {
    e.stopPropagation();
    setDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore storage errors
    }
  };

  if (dismissed || !current) return null;

  const isDown = current.change_pct < 0;
  const isDropAlert = current.change_pct <= -1.5;
  const accentColor = isDown ? 'var(--neg)' : 'var(--pos)';

  return (
    <div
      className="fixed bottom-4 right-4 z-30 pointer-events-none max-w-[calc(100vw-2rem)]"
      aria-live="polite"
    >
      <div
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        className="fn-water-float pointer-events-auto flex items-center gap-2.5 pl-3 pr-2 py-2 rounded-full border shadow-lg transition-colors"
        style={{
          background:
            'linear-gradient(135deg, var(--glass-a) 0%, var(--glass-c) 100%)',
          borderColor: isDropAlert ? 'var(--neg-border)' : 'var(--border-strong)',
          boxShadow: 'var(--shadow-pop)',
        }}
      >
        {/* Subtle water-ripple pulse dot */}
        <span className="relative flex h-2.5 w-2.5 shrink-0 items-center justify-center">
          <span
            className="fn-water-ripple absolute inline-flex h-full w-full rounded-full"
            style={{ backgroundColor: accentColor }}
          />
          <span
            className="relative inline-flex h-2 w-2 rounded-full"
            style={{ backgroundColor: accentColor }}
          />
        </span>

        {/* Clickable ticker info */}
        <button
          type="button"
          onClick={() => onSelectTicker?.(current.ticker)}
          className="flex items-center gap-2 text-left cursor-pointer group min-w-0"
          title={`Open ${current.ticker} Overview & 24h News Signal`}
        >
          <Waves className="h-3.5 w-3.5 shrink-0 hidden sm:block text-[var(--accent)] opacity-80" strokeWidth={1.6} />
          <span className="font-mono-num text-[11.5px] font-semibold tracking-wide text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
            {current.ticker}
          </span>
          <span className="font-mono-num text-[11.5px] text-[var(--text-secondary)]">
            {formatPrice(current.price)}
          </span>
          <span
            className="inline-flex items-center gap-0.5 font-mono-num text-[11.5px] font-semibold"
            style={{ color: accentColor }}
          >
            {isDown ? (
              <TrendingDown className="h-3 w-3 shrink-0" strokeWidth={2} />
            ) : (
              <TrendingUp className="h-3 w-3 shrink-0" strokeWidth={2} />
            )}
            {formatPercent(current.change_pct, true)}
          </span>
          <span className="hidden md:inline text-[11px] text-[var(--text-muted)] truncate max-w-[135px]">
            {isDropAlert ? '· Intraday Dip' : isDown ? '· Soft' : '· Moving Up'}
          </span>
        </button>

        {/* Dismiss button */}
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Hide floating market ripple"
          title="Hide for this session"
          className="ml-0.5 p-1 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
        >
          <X className="h-3.5 w-3.5" strokeWidth={1.8} />
        </button>
      </div>
    </div>
  );
}
