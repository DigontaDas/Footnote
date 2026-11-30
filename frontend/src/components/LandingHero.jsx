import React, { useState } from 'react';
import { prefetchTickerOverview } from '../lib/api';
import ParticleField from './ParticleField';
import ScrollReveal from './ScrollReveal';

const QUICK_LAUNCH_TICKERS = [
  { ticker: 'NVDA', name: 'NVIDIA Corp', tag: 'Semiconductors' },
  { ticker: 'AAPL', name: 'Apple Inc.', tag: 'Consumer Hardware' },
  { ticker: 'MSFT', name: 'Microsoft Corp', tag: 'Cloud & AI' },
  { ticker: 'TSLA', name: 'Tesla, Inc.', tag: 'Automotive & Energy' },
  { ticker: 'AMD', name: 'Advanced Micro Devices', tag: 'Semiconductors' },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Direct SEC EDGAR XBRL & 10-K Extraction',
    desc: 'Footnote pulls standardized multi-year financial statements and clean Item 1, Item 1A, and Item 7 disclosures directly from primary SEC EDGAR filings.',
    badge: 'PRIMARY SOURCE',
  },
  {
    step: '02',
    title: 'Paragraph-Preserving Vector Indexing & Gemini RAG',
    desc: 'Disclosures are split into verifiable paragraphs in ChromaDB. Every AI insight cites inline [Item 1A · ¶14] pills with SHA-256 paragraph verification.',
    badge: 'ZERO HALLUCINATION',
  },
  {
    step: '03',
    title: 'Deterministic 5-Year Gordon Growth DCF Modeling',
    desc: 'Pure-Python financial math computes Unlevered Free Cash Flow, Terminal Value, and a live 5×5 WACC vs. Terminal Growth sensitivity matrix.',
    badge: 'PURE MATH ENGINE',
  },
];

export default function LandingHero({
  onSelectTicker,
  loadingTicker,
  errorMsg,
  onOpenGuide,
}) {
  const [query, setQuery] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleaned = query.trim().toUpperCase();
    if (cleaned) {
      onSelectTicker(cleaned);
    }
  };

  return (
    <div className="relative overflow-hidden flex-1 flex flex-col">
      {/* Interactive 60fps Gold & Obsidian Dust Particle Scatter Canvas */}
      <ParticleField />

      <main className="relative z-10 w-full max-w-[1160px] mx-auto px-4 sm:px-gutter-xl pt-12 sm:pt-16 pb-10 flex-1 flex flex-col">
      {/* Above-the-Fold Command Hero */}
      <ScrollReveal className="max-w-[920px] mx-auto w-full">
        <div className="flex flex-wrap items-center gap-2.5 mb-gutter-md">
          <div className="inline-flex w-fit items-center gap-gutter-sm px-3 py-1 rounded-sm bg-gold-tint/85 border border-warm-gold/40 shadow-[0_0_20px_rgba(212,175,55,0.15)]">
            <span className="material-symbols-outlined text-[14px] text-warm-gold" aria-hidden="true">
              auto_awesome
            </span>
            <span className="font-mono text-mono-sm text-warm-gold uppercase tracking-wider">
              AI Equity Research &amp; Earnings Intelligence Copilot
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenGuide}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-sm glass-card font-mono text-mono-sm text-crisp-off-white hover:border-warm-gold hover:text-warm-gold transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[14px] text-warm-gold">menu_book</span>
            <span>How to Use Guide</span>
          </button>
        </div>

        <h1 className="font-display text-4xl sm:text-6xl md:text-[64px] leading-[1.06] tracking-[-0.6px] text-crisp-off-white text-balance">
          Interrogate any SEC filing{' '}
          <span className="italic text-warm-gold">in seconds.</span>
        </h1>

        <p className="mt-gutter-md max-w-2xl font-body text-body-md sm:text-base text-muted-slate leading-relaxed">
          Enter any public US equity ticker to audit primary Form 10-K disclosures with inline
          paragraph verification, benchmark peers head-to-head, and run deterministic 5-year DCF
          valuations—with zero login friction.
        </p>

        {/* Glossy Smoked-Glass Command-Bar Search Input */}
        <form onSubmit={handleSubmit} className="mt-gutter-xl">
          <div className="glass-card flex flex-col sm:flex-row items-stretch sm:items-center gap-gutter-sm rounded-[8px] p-2 sm:pl-gutter-md focus-within:border-warm-gold/80 focus-within:shadow-[0_0_32px_rgba(212,175,55,0.18)]">
            <div className="flex items-center flex-1 gap-gutter-sm px-2 sm:px-0">
              <span
                className="material-symbols-outlined text-[18px] text-warm-gold"
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value.toUpperCase())}
                placeholder="Search ticker (e.g., NVDA, AAPL, MSFT, TSLA, AMD)..."
                disabled={Boolean(loadingTicker)}
                autoFocus
                className="flex-1 bg-transparent border-0 py-2.5 font-mono text-mono-md text-crisp-off-white placeholder:text-muted-slate focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={!query.trim() || Boolean(loadingTicker)}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2.5 rounded-[6px] border border-warm-gold bg-gold-tint/90 text-warm-gold font-body text-label-lg hover:bg-warm-gold hover:text-on-warm-gold shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] transition-all duration-150 disabled:opacity-50 cursor-pointer shrink-0"
            >
              <span>{loadingTicker ? `Loading ${loadingTicker}...` : 'Interrogate Filing'}</span>
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                arrow_forward
              </span>
            </button>
          </div>
        </form>

        {errorMsg && (
          <div className="mt-gutter-md rounded border border-crimson bg-crimson-tint/90 px-gutter-md py-gutter-sm font-body text-body-sm text-crimson">
            {errorMsg}
          </div>
        )}

        {/* Quick-Launch Ticker Chips with Hover Prefetching */}
        <div className="mt-gutter-lg">
          <p className="font-body text-label-sm uppercase tracking-wider text-muted-slate mb-gutter-sm">
            Quick-Launch Institutional Coverage (Hover to Prefetch)
          </p>
          <div className="flex flex-wrap items-center gap-gutter-sm">
            {QUICK_LAUNCH_TICKERS.map((item) => (
              <a
                key={item.ticker}
                href={`/?ticker=${item.ticker}`}
                onMouseEnter={() => prefetchTickerOverview(item.ticker)}
                onClick={(e) => {
                  e.preventDefault();
                  if (!loadingTicker) onSelectTicker(item.ticker);
                }}
                className="glass-card glass-card-interactive inline-flex items-center gap-gutter-sm px-gutter-md py-2 rounded-[6px] cursor-pointer"
              >
                <span className="font-mono text-mono-sm text-warm-gold font-semibold tabular-nums">
                  {item.ticker}
                </span>
                <span className="font-body text-body-sm text-crisp-off-white">{item.name}</span>
                <span className="hidden md:inline font-mono text-mono-sm text-muted-slate">
                  · {item.tag}
                </span>
              </a>
            ))}
          </div>
        </div>
      </ScrollReveal>

      {/* Scroll-Revealed 3-Pillar Feature Strip */}
      <section aria-label="Core Platform Capabilities" className="mt-20 pt-12 border-t border-white/10">
        <ScrollReveal className="mb-gutter-lg flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <span className="font-mono text-mono-sm uppercase tracking-widest text-warm-gold">
              Institutional Capabilities
            </span>
            <h2 className="mt-1 font-display text-3xl text-crisp-off-white">
              Built for Audit-Grade Equity Research
            </h2>
          </div>
          <span className="font-mono text-mono-sm text-muted-slate">
            15-SECOND AUTO-SYNC · SUB-MILLISECOND L1 CACHE
          </span>
        </ScrollReveal>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
          <ScrollReveal delay={40}>
            <article className="glass-card glass-card-interactive h-full rounded-[6px] p-gutter-lg flex flex-col gap-gutter-sm">
              <div className="flex items-center gap-gutter-sm">
                <span
                  className="material-symbols-outlined text-[18px] text-warm-gold"
                  aria-hidden="true"
                >
                  verified
                </span>
                <h3 className="font-headline text-headline-sm text-crisp-off-white">
                  Verbatim 10-K Copilot
                </h3>
              </div>
              <p className="font-body text-body-sm text-muted-slate leading-relaxed">
                Every claim links inline via{' '}
                <span className="font-mono text-warm-gold">[Item 1A · ¶14]</span> pills to the
                exact SEC filing paragraph, surrounding context, and SHA-256 digest.
              </p>
            </article>
          </ScrollReveal>

          <ScrollReveal delay={120}>
            <article className="glass-card glass-card-interactive h-full rounded-[6px] p-gutter-lg flex flex-col gap-gutter-sm">
              <div className="flex items-center gap-gutter-sm">
                <span
                  className="material-symbols-outlined text-[18px] text-warm-gold"
                  aria-hidden="true"
                >
                  swap_horiz
                </span>
                <h3 className="font-headline text-headline-sm text-crisp-off-white">
                  Peer Compare &amp; Risk Diff
                </h3>
              </div>
              <p className="font-body text-body-sm text-muted-slate leading-relaxed">
                Normalized TTM financial spread bars paired with dual Item 1A Risk Factor comparison
                cards across any two US public equities.
              </p>
            </article>
          </ScrollReveal>

          <ScrollReveal delay={200}>
            <article className="glass-card glass-card-interactive h-full rounded-[6px] p-gutter-lg flex flex-col gap-gutter-sm">
              <div className="flex items-center gap-gutter-sm">
                <span
                  className="material-symbols-outlined text-[18px] text-warm-gold"
                  aria-hidden="true"
                >
                  calculate
                </span>
                <h3 className="font-headline text-headline-sm text-crisp-off-white">
                  Deterministic DCF Lab
                </h3>
              </div>
              <p className="font-body text-body-sm text-muted-slate leading-relaxed">
                Pure-math 5-year UFCF &amp; Gordon Growth engine with live 5×5 WACC vs. Terminal
                Growth sensitivity heatmaps.
              </p>
            </article>
          </ScrollReveal>
        </div>
      </section>

      {/* Scroll-Revealed Research Pipeline Section */}
      <section aria-label="Research Architecture Pipeline" className="mt-16 pt-12 border-t border-white/10">
        <ScrollReveal className="mb-gutter-lg">
          <span className="font-mono text-mono-sm uppercase tracking-widest text-warm-gold">
            Research Methodology
          </span>
          <h2 className="mt-1 font-display text-3xl text-crisp-off-white">
            From Raw SEC Filing to Intrinsic Valuation
          </h2>
        </ScrollReveal>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
          {WORKFLOW_STEPS.map((item, idx) => (
            <ScrollReveal key={item.step} delay={idx * 90}>
              <article className="glass-card glass-card-interactive h-full rounded-[6px] p-gutter-lg flex flex-col justify-between gap-gutter-md">
                <div>
                  <div className="flex items-center justify-between mb-gutter-sm">
                    <span className="font-mono text-mono-lg text-warm-gold">{item.step}</span>
                    <span className="px-2 py-0.5 rounded-sm bg-gold-tint border border-warm-gold/40 font-mono text-[10px] text-warm-gold">
                      {item.badge}
                    </span>
                  </div>
                  <h3 className="font-headline text-headline-sm text-crisp-off-white">
                    {item.title}
                  </h3>
                  <p className="mt-2 font-body text-body-sm text-muted-slate leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </article>
            </ScrollReveal>
          ))}
        </div>
      </section>
      </main>
    </div>
  );
}
