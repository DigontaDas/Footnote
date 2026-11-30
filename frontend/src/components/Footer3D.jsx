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

const FAQ_ITEMS = [
  {
    q: 'Where does Footnote source its financial statements and Form 10-K filings?',
    a: 'All primary filing text (Item 1 Business, Item 1A Risk Factors, and Item 7 MD&A) and standardized XBRL statements are fetched directly from official SEC EDGAR filings via edgartools, paired with live market quotes and historical series via Yahoo Finance.',
  },
  {
    q: 'How does Footnote prevent AI hallucinations in the Filing Copilot?',
    a: 'Every 10-K section is split into paragraph-preserving chunks indexed in ChromaDB. The AI is strictly constrained to retrieved excerpts and required to cite every factual claim inline (e.g. [Item 1A · ¶14]). Clicking any citation pill reveals the exact verbatim filing paragraph, adjacent context, and a SHA-256 verification digest.',
  },
  {
    q: 'Does the DCF Valuation Lab use AI or deterministic financial math?',
    a: '100% deterministic pure-Python math—zero LLM involvement. It projects 5-year Unlevered Free Cash Flow (UFCF), discounts cash flows at WACC, computes Terminal Value via the Gordon Growth Model (guarding WACC > g), and builds a live 5×5 WACC vs. Terminal Growth sensitivity matrix.',
  },
  {
    q: 'Why is Peer Compare so fast even when comparing large 10-K filings?',
    a: 'Footnote uses a two-stage parallel architecture: Stage 1 renders the 8-metric normalized table in <150ms concurrently, while Stage 2 runs a 4-way parallel fan-out with lexical Item 1A fast-scoring, L1/L2 caching, and sub-second Gemini Flash JSON synthesis.',
  },
  {
    q: 'Do I need an account, login, or API key to use Footnote?',
    a: 'Zero login is required for public equity research. Optional Analyst accounts unlock 3× rate-limit quotas, while the Admin Control Center lets operators manage caches, ChromaDB indices, LLM models, and rate limits live.',
  },
  {
    q: 'Is Footnote compatible across mobile phones, tablets, and desktop monitors?',
    a: 'Yes. Every view adapts fluidly from 360px mobile viewports (with mobile drawer toggles for Copilot citations, touch-optimized DCF sliders, and sticky-column scrollable tables) up to ultrawide 1440px+ institutional displays.',
  },
];

function TiltCard3D({ children, className = '' }) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, hover: false });

  const onMove = (e) => {
    if (window.matchMedia && window.matchMedia('(hover: none)').matches) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const ry = (px - 0.5) * 8;
    const rx = -(py - 0.5) * 8;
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
        transform: tilt.hover
          ? `perspective(850px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translateZ(6px)`
          : undefined,
        backgroundImage: tilt.hover
          ? `radial-gradient(280px circle at ${tilt.gx}% ${tilt.gy}%, rgba(212, 175, 55, 0.13), transparent 70%)`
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
}) {
  const [openFaqIdx, setOpenFaqIdx] = useState(0);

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
        {/* Interactive Institutional FAQ Accordion Section */}
        <ScrollReveal className="mb-12 pb-12 border-b border-white/10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-gutter-lg">
            <div>
              <span className="font-mono text-mono-sm uppercase tracking-widest text-warm-gold">
                Knowledge Base &amp; FAQ
              </span>
              <h2 className="mt-1 font-display text-2xl sm:text-3xl text-crisp-off-white">
                Frequently Asked Questions
              </h2>
            </div>
            <button
              type="button"
              onClick={onOpenGuide}
              className="w-fit inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-sm border border-warm-gold/50 bg-gold-tint/75 font-mono text-mono-sm text-warm-gold hover:bg-warm-gold hover:text-on-warm-gold transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px]">menu_book</span>
              <span>Open Full Terminal Guide</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div
                  key={idx}
                  className={`glass-card rounded-[6px] transition-colors ${
                    isOpen ? 'border-warm-gold/50' : ''
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                    className="w-full px-gutter-lg py-4 flex items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <span className="font-headline text-headline-sm text-crisp-off-white">
                      {item.q}
                    </span>
                    <span
                      className={`material-symbols-outlined text-[18px] text-warm-gold shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    >
                      expand_more
                    </span>
                  </button>
                  {isOpen && (
                    <div className="px-gutter-lg pb-4 pt-1 border-t border-white/[0.06] font-body text-body-sm text-muted-slate leading-relaxed">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </ScrollReveal>

        {/* 3D Tilt Cards Row */}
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

            {/* Column 2: Instant Coverage Matrix */}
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

            {/* Column 3: Research Modules, Admin Control & Top Button */}
            <TiltCard3D className="flex flex-col justify-between gap-gutter-md">
              <div>
                <h3 className="font-mono text-mono-sm uppercase tracking-wider text-warm-gold">
                  Terminal Modules &amp; Control
                </h3>
                <ul className="mt-3 space-y-2 font-body text-body-sm text-muted-slate">
                  {[
                    { id: 'overview', name: 'Company XBRL Overview', key: '01' },
                    { id: 'copilot', name: '10-K Verbatim Filing Copilot', key: '02' },
                    { id: 'compare', name: 'Head-to-Head Peer Compare', key: '03' },
                    { id: 'dcf', name: 'Deterministic 5Y DCF Lab', key: '04' },
                    { id: 'admin', name: 'Admin Control Center', key: '05' },
                  ].map((mod) => (
                    <li key={mod.id} className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          if (!activeTicker && mod.id !== 'admin' && onSelectTicker) {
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
                  Quick Search:{' '}
                  <kbd className="px-1.5 py-0.5 rounded-sm glass-well text-warm-gold">⌘K</kbd>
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
        <div className="mt-8 pt-5 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 font-mono text-[11px] text-muted-slate text-center sm:text-left">
          <div>
            © {new Date().getFullYear()} FOOTNOTE RESEARCH TERMINAL · SEC EDGAR FAIR-ACCESS COMPLIANT
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <span>ZERO-HALLUCINATION INLINE CITATIONS</span>
            <span className="hidden sm:inline text-hairline-border">·</span>
            <span>NOT INVESTMENT ADVICE</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
