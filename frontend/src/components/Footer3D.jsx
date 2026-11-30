import React, { useState } from 'react';
import { ArrowUp, BookOpen, ChevronDown, Moon, Sun } from 'lucide-react';
import ScrollReveal from './ScrollReveal';
import { PrismEmblem } from './TopCommandBar';

const COVERAGE_TICKERS = [
  { sym: 'NVDA', sector: 'Semiconductors' },
  { sym: 'AAPL', sector: 'Consumer Hardware' },
  { sym: 'MSFT', sector: 'Cloud & Software' },
  { sym: 'AMD', sector: 'Semiconductors' },
  { sym: 'TSLA', sector: 'Autos & Energy' },
  { sym: 'GOOGL', sector: 'Internet & Cloud' },
];

const FAQ_ITEMS = [
  {
    q: 'Where does the financial and filing data come from?',
    a: 'Form 10-K text (Item 1 Business, Item 1A Risk Factors, Item 7 MD&A) and standardized XBRL statements are pulled from SEC EDGAR using edgartools. Share prices and price history come from Yahoo Finance.',
  },
  {
    q: 'How are filing answers kept accurate?',
    a: 'Each 10-K section is split into numbered paragraphs and stored in ChromaDB. The model may only answer from retrieved paragraphs and must tag each claim with its source, e.g. [Item 1A · ¶14]. Clicking a tag shows the verbatim paragraph and its SHA-256 hash.',
  },
  {
    q: 'Does the DCF model use AI?',
    a: 'No. The valuation tab is plain Python arithmetic: a 5-year unlevered free cash flow projection discounted at WACC, a Gordon Growth terminal value (blocked when WACC ≤ g), and a 5×5 sensitivity table.',
  },
  {
    q: 'Why does Compare load quickly?',
    a: 'The metrics table and the risk-factor analysis load in two stages. Metrics render first from cache; the Item 1A comparison runs in parallel across both filings and is cached for repeat visits.',
  },
  {
    q: 'Do I need an account or login?',
    a: 'No. Footnote is a completely open public equity research platform—no sign-in, no paywall, and no personal data collection. Your watchlist bookmarks are stored locally in your own browser.',
  },
  {
    q: 'Does it work on phones and tablets?',
    a: 'Yes. Layouts adapt from 360px phones to wide desktop monitors, with a chat/source toggle on Filings, touch-sized sliders on Valuation, and horizontally scrolling tables with a pinned first column.',
  },
];

function TiltCard3D({ children, className = '' }) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, hover: false });

  const onMove = (e) => {
    if (window.matchMedia && window.matchMedia('(hover: none)').matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({ rx: -(py - 0.5) * 8, ry: (px - 0.5) * 8, gx: px * 100, gy: py * 100, hover: true });
  };

  return (
    <div
      onMouseMove={onMove}
      onMouseLeave={() => setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, hover: false })}
      className={`fn-surface p-5 transition-transform duration-200 ease-out ${className}`}
      style={{
        transform: tilt.hover
          ? `perspective(850px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translateZ(6px)`
          : undefined,
        backgroundImage: tilt.hover
          ? `radial-gradient(280px circle at ${tilt.gx}% ${tilt.gy}%, var(--accent-glow), transparent 70%), linear-gradient(145deg, var(--glass-a), var(--glass-c))`
          : undefined,
      }}
    >
      {children}
    </div>
  );
}

export default function Footer3D({
  onSelectTicker,
  onNavigateTab,
  onOpenGuide,
  activeTicker,
  theme,
  onToggleTheme,
}) {
  const [openFaqIdx, setOpenFaqIdx] = useState(0);

  const scrollToTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });

  return (
    <footer
      aria-label="Site footer"
      className="relative mt-16 overflow-hidden border-t border-[var(--border-subtle)]"
      style={{ backgroundColor: 'var(--footer-bg)' }}
    >
      <div className="fn-horizon-line pointer-events-none absolute inset-x-0 top-0 h-px" aria-hidden="true" />
      <div className="footer-perspective-plane" aria-hidden="true" />

      <div className="relative z-10 max-w-[1320px] mx-auto px-4 sm:px-6 pt-12 pb-8">
        {/* FAQ */}
        <ScrollReveal className="mb-12 pb-12 border-b border-[var(--border-subtle)]">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-5">
            <div>
              <span className="font-mono-num text-[11.5px] uppercase tracking-[0.14em]" style={{ color: 'var(--accent)' }}>
                FAQ
              </span>
              <h2 className="mt-1 font-editorial text-[26px] sm:text-[30px] text-[var(--text-primary)]">
                Frequently asked questions
              </h2>
            </div>
            <button
              type="button"
              onClick={onOpenGuide}
              className="w-fit fn-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12.5px] cursor-pointer"
            >
              <BookOpen className="h-3.5 w-3.5" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
              <span>Read the guide</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div
                  key={idx}
                  className="fn-surface"
                  style={isOpen ? { borderColor: 'var(--accent-border)' } : undefined}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <span className="text-[14px] font-medium text-[var(--text-primary)]">{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                      strokeWidth={1.6}
                      style={{ color: 'var(--accent)' }}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 pt-2 border-t border-[var(--border-subtle)] text-[13px] text-[var(--text-secondary)] leading-relaxed">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </ScrollReveal>

        {/* 3D tilt cards */}
        <ScrollReveal>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Brand */}
            <TiltCard3D className="flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="text-[13.5px] font-semibold tracking-[0.18em] uppercase text-[var(--text-primary)]">
                    Footnote
                  </span>
                  <p className="mt-2 font-editorial text-[21px] leading-snug text-[var(--text-primary)]">
                    Research from the primary source.
                  </p>
                </div>

                <div className="scene-3d relative h-12 w-12 shrink-0 flex items-center justify-center">
                  <div
                    className="orbital-ring-3d absolute inset-0 rounded-full border"
                    style={{ borderColor: 'var(--accent-border)', boxShadow: '0 0 15px var(--accent-glow)' }}
                  />
                  <div className="prism-cube">
                    <span className="prism-face prism-front" />
                    <span className="prism-face prism-back" />
                    <span className="prism-face prism-right" />
                    <span className="prism-face prism-left" />
                    <span className="prism-face prism-top" />
                    <span className="prism-face prism-bottom" />
                  </div>
                </div>
              </div>

              <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                Metrics, peer spreads, and filing citations trace back to SEC EDGAR XBRL data and
                Form 10-K text. Valuations are deterministic.
              </p>

              <div className="flex flex-wrap items-center gap-2 font-mono-num text-[11px]">
                <span
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border"
                  style={{ color: 'var(--pos)', background: 'var(--pos-soft)', borderColor: 'var(--pos-border)' }}
                >
                  <span className="h-1.5 w-1.5 rounded-full animate-pulse" style={{ backgroundColor: 'var(--pos)' }} />
                  Systems operational
                </span>
                <span className="px-2 py-0.5 rounded fn-inset text-[var(--text-secondary)]">SEC EDGAR</span>
              </div>
            </TiltCard3D>

            {/* Coverage */}
            <TiltCard3D className="flex flex-col justify-between gap-4">
              <div>
                <h3 className="font-mono-num text-[11.5px] uppercase tracking-[0.12em]" style={{ color: 'var(--accent)' }}>
                  Coverage
                </h3>
                <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
                  Open a company, or search any US-listed ticker.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {COVERAGE_TICKERS.map((item) => (
                  <a
                    key={item.sym}
                    href={`/?ticker=${item.sym}`}
                    onClick={(e) => {
                      e.preventDefault();
                      onSelectTicker && onSelectTicker(item.sym);
                      scrollToTop();
                    }}
                    className="group flex items-center justify-between px-2.5 py-1.5 rounded fn-inset hover:border-[var(--accent-border)] transition-colors"
                    style={activeTicker === item.sym ? { borderColor: 'var(--accent-border)' } : undefined}
                  >
                    <span className="font-mono-num text-[12px] font-semibold" style={{ color: 'var(--accent)' }}>
                      {item.sym}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)] group-hover:text-[var(--text-primary)] truncate ml-2">
                      {item.sector}
                    </span>
                  </a>
                ))}
              </div>
            </TiltCard3D>

            {/* Modules */}
            <TiltCard3D className="flex flex-col justify-between gap-4">
              <div>
                <h3 className="font-mono-num text-[11.5px] uppercase tracking-[0.12em]" style={{ color: 'var(--accent)' }}>
                  Workspace
                </h3>
                <ul className="mt-3 space-y-2 text-[13px] text-[var(--text-secondary)]">
                  {[
                    { id: 'overview', name: 'Company overview', key: '01' },
                    { id: 'copilot', name: 'Form 10-K Q&A', key: '02' },
                    { id: 'compare', name: 'Peer comparison', key: '03' },
                    { id: 'dcf', name: 'DCF valuation', key: '04' },
                    { id: 'signals', name: 'Signals & earnings', key: '05' },
                    { id: 'admin', name: 'Admin console', key: '06' },
                  ].map((mod) => (
                    <li key={mod.id} className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          if (!activeTicker && mod.id !== 'admin' && onSelectTicker) onSelectTicker('NVDA');
                          onNavigateTab && onNavigateTab(mod.id);
                          scrollToTop();
                        }}
                        className="hover:text-[var(--text-primary)] transition-colors text-left cursor-pointer"
                      >
                        {mod.name}
                      </button>
                      <span className="font-mono-num text-[11px] text-[var(--text-muted)]">{mod.key}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[var(--border-subtle)]">
                {onToggleTheme ? (
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    className="inline-flex items-center gap-1.5 font-mono-num text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {theme === 'dark' ? (
                      <Sun className="h-3.5 w-3.5" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
                    ) : (
                      <Moon className="h-3.5 w-3.5" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
                    )}
                    <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={scrollToTop}
                  className="fn-btn-secondary inline-flex items-center gap-1 px-3 py-1 font-mono-num text-[12px] cursor-pointer"
                >
                  <span>Top</span>
                  <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
                </button>
              </div>
            </TiltCard3D>
          </div>
        </ScrollReveal>

        {/* Legal bar */}
        <div className="mt-8 pt-5 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row items-center justify-between gap-3 text-[11.5px] text-[var(--text-muted)] text-center sm:text-left">
          <div className="flex items-center gap-2">
            <PrismEmblem size="h-6 w-6" />
            <span>© {new Date().getFullYear()} Footnote. Data from SEC EDGAR and Yahoo Finance.</span>
          </div>
          <span>For research and informational purposes only. Not investment advice.</span>
        </div>
      </div>
    </footer>
  );
}
