import React, { useState } from 'react';
import ScrollReveal from './ScrollReveal';

const COVERAGE_TICKERS = [
  { sym: 'NVDA', sector: 'AI Semiconductors' },
  { sym: 'AAPL', sector: 'Consumer Systems' },
  { sym: 'MSFT', sector: 'Cloud & Enterprise' },
  { sym: 'AMD', sector: 'Data Center Silicon' },
  { sym: 'TSLA', sector: 'Autonomy & Energy' },
  { sym: 'GOOGL', sector: 'Search & DeepMind' },
];

function TiltCard3D({ children, className = '' }) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, hover: false });

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const ry = (px - 0.5) * 9;
    const rx = -(py - 0.5) * 9;
    setTilt({ rx, ry, gx: px * 100, gy: py * 100, hover: true });
  };

  const onLeave = () => {
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, hover: false });
  };

  return (
    <div
      onMouseMove={onMove}
      onMouseLeave={onLeave}
      className={`glass-card rounded-[6px] p-gutter-lg transition-transform duration-200 ease-out ${className}`}
      style={{
        transform: `perspective(850px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translateZ(${
          tilt.hover ? '6px' : '0px'
        })`,
        backgroundImage: tilt.hover
          ? `radial-gradient(280px circle at ${tilt.gx}% ${tilt.gy}%, rgba(212, 175, 55, 0.13), transparent 70%)`
          : undefined,
      }}
    >
      {children}
    </div>
  );
}

export default function Footer3D({ onSelectTicker, onNavigateTab, activeTicker }) {
  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer
      aria-label="Footnote Institutional Footer"
      className="relative mt-16 overflow-hidden border-t border-white/10 bg-[#07080B]"
    >
      {/* Top specular gold horizon hairline */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-warm-gold/55 to-transparent"
        aria-hidden="true"
      />

      {/* Animated 3D Perspective Horizon Floor Grid */}
      <div className="footer-perspective-plane" aria-hidden="true" />

      <div className="relative z-10 max-w-[1360px] mx-auto px-4 sm:px-gutter-xl pt-12 pb-8">
        <ScrollReveal>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg">
            {/* Column 1: 3D Orbital Sculpture + Brand Provenance */}
            <TiltCard3D className="flex flex-col justify-between gap-gutter-md">
              <div className="flex items-start justify-between gap-gutter-md">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-sm bg-warm-gold inline-block" />
                    <span className="font-headline text-headline-sm tracking-[0.2em] uppercase text-crisp-off-white">
                      FOOTNOTE
                    </span>
                  </div>
                  <p className="mt-2 font-display text-xl text-crisp-off-white">
                    Primary-Source SEC Intelligence.
                  </p>
                </div>

                {/* 3D Orbital Gyroscope Sculpture */}
                <div className="scene-3d relative h-12 w-12 shrink-0 flex items-center justify-center">
                  <div className="orbital-ring-3d absolute inset-0 rounded-full border border-warm-gold/60 shadow-[0_0_15px_rgba(212,175,55,0.25)]" />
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

              <p className="font-body text-body-sm text-muted-slate leading-relaxed">
                Every metric, peer spread, and paragraph citation is anchored directly in SEC EDGAR
                XBRL statements, Form 10-K disclosures, and deterministic DCF math.
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1 font-mono text-[11px]">
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm bg-emerald-tint/80 border border-emerald/30 text-emerald">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald animate-pulse" />
                  GEMINI RAG ACTIVE
                </span>
                <span className="px-2 py-0.5 rounded-sm glass-well text-muted-slate">
                  CHROMADB ONNX
                </span>
              </div>
            </TiltCard3D>

            {/* Column 2: Instant Coverage Matrix (Crawlable & Interactive) */}
            <TiltCard3D className="flex flex-col justify-between gap-gutter-md">
              <div>
                <h3 className="font-mono text-mono-sm uppercase tracking-wider text-warm-gold">
                  Instant SEC 10-K Coverage
                </h3>
                <p className="mt-1 font-body text-body-sm text-muted-slate">
                  Jump directly into pre-configured US public equities:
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
                    className={`group flex items-center justify-between px-2.5 py-1.5 rounded-sm glass-well hover:border-warm-gold/60 transition-colors ${
                      activeTicker === item.sym ? 'border-warm-gold/60' : ''
                    }`}
                  >
                    <span className="font-mono text-mono-sm font-semibold text-warm-gold">
                      {item.sym}
                    </span>
                    <span className="font-body text-[11px] text-muted-slate group-hover:text-crisp-off-white truncate ml-2">
                      {item.sector}
                    </span>
                  </a>
                ))}
              </div>
            </TiltCard3D>

            {/* Column 3: Research Modules, API Docs & 3D Elevation Control */}
            <TiltCard3D className="flex flex-col justify-between gap-gutter-md">
              <div>
                <h3 className="font-mono text-mono-sm uppercase tracking-wider text-warm-gold">
                  Terminal Modules &amp; Shortcuts
                </h3>
                <ul className="mt-3 space-y-2 font-body text-body-sm text-muted-slate">
                  {[
                    { id: 'overview', name: 'Company XBRL Overview', key: '01' },
                    { id: 'copilot', name: '10-K Verbatim Filing Copilot', key: '02' },
                    { id: 'compare', name: 'Head-to-Head Peer Compare', key: '03' },
                    { id: 'dcf', name: 'Deterministic 5Y DCF Lab', key: '04' },
                  ].map((mod) => (
                    <li key={mod.id} className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          if (!activeTicker && onSelectTicker) {
                            onSelectTicker('NVDA');
                          }
                          onNavigateTab && onNavigateTab(mod.id);
                          scrollToTop();
                        }}
                        className="hover:text-warm-gold transition-colors text-left cursor-pointer"
                      >
                        {mod.name}
                      </button>
                      <span className="font-mono text-[11px] text-muted-slate/70">{mod.key}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-white/10">
                <span className="font-mono text-[11px] text-muted-slate">
                  Quick Search: <kbd className="px-1.5 py-0.5 rounded-sm glass-well text-warm-gold">⌘K</kbd>
                </span>
                <button
                  type="button"
                  onClick={scrollToTop}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-sm border border-warm-gold/50 bg-gold-tint/70 font-mono text-mono-sm text-warm-gold hover:bg-warm-gold hover:text-on-warm-gold transition-all cursor-pointer"
                >
                  <span>Top</span>
                  <span className="material-symbols-outlined text-[14px]">north</span>
                </button>
              </div>
            </TiltCard3D>
          </div>
        </ScrollReveal>

        {/* Bottom Legal & Attribution Bar */}
        <div className="mt-8 pt-5 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 font-mono text-[11px] text-muted-slate">
          <div>
            © {new Date().getFullYear()} FOOTNOTE RESEARCH TERMINAL · SEC EDGAR FAIR-ACCESS COMPLIANT
          </div>
          <div className="flex items-center gap-4">
            <span>ZERO-HALLUCINATION INLINE CITATIONS</span>
            <span className="text-hairline-border">·</span>
            <span>NOT INVESTMENT ADVICE</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
