import React, { useState } from 'react';

const QUICK_LAUNCH_TICKERS = [
  { ticker: 'NVDA', name: 'NVIDIA Corp', tag: 'Semiconductors' },
  { ticker: 'AAPL', name: 'Apple Inc.', tag: 'Consumer Hardware' },
  { ticker: 'MSFT', name: 'Microsoft Corp', tag: 'Cloud & AI' },
  { ticker: 'TSLA', name: 'Tesla, Inc.', tag: 'Automotive & Energy' },
  { ticker: 'AMD', name: 'Advanced Micro Devices', tag: 'Semiconductors' },
];

export default function LandingHero({
  onSelectTicker,
  loadingTicker,
  errorMsg,
  authUser,
  onOpenAuth,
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
    <div className="min-h-screen flex flex-col justify-between bg-deep-obsidian text-crisp-off-white">
      {/* Top Shell Masthead matching Footnote Shell */}
      <header className="border-b border-hairline-border bg-deep-obsidian">
        <div className="max-w-[1360px] mx-auto px-gutter-xl h-16 flex items-center justify-between gap-gutter-lg">
          <div className="flex items-center gap-gutter-sm">
            <span className="w-2 h-2 rounded-sm bg-warm-gold inline-block" aria-hidden="true" />
            <span className="font-headline text-headline-sm tracking-widest text-crisp-off-white uppercase">
              FOOTNOTE
            </span>
          </div>

          <div className="flex items-center gap-gutter-md font-mono text-mono-sm text-muted-slate">
            <span className="hidden sm:inline-flex items-center gap-gutter-xs">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald inline-block" />
              <span>SEC EDGAR XBRL LIVE</span>
            </span>
            <span className="hidden sm:inline text-hairline-border">·</span>
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-gutter-xs px-gutter-sm py-1 rounded-sm bg-elevated-charcoal border border-hairline-border text-crisp-off-white hover:border-warm-gold hover:text-warm-gold transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[14px] text-warm-gold" aria-hidden="true">
                {authUser ? 'verified_user' : 'person'}
              </span>
              <span>{authUser ? authUser.display_name : 'Analyst Sign In'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Focused Editorial Command Hero */}
      <main className="w-full max-w-[920px] mx-auto px-gutter-xl py-16 flex-1 flex flex-col justify-center">
        <div className="inline-flex w-fit items-center gap-gutter-sm px-gutter-sm py-0.5 rounded-sm bg-gold-tint border border-hairline-border mb-gutter-md">
          <span className="material-symbols-outlined text-[14px] text-warm-gold" aria-hidden="true">
            auto_awesome
          </span>
          <span className="font-mono text-mono-sm text-warm-gold uppercase tracking-wider">
            AI Equity Research &amp; Earnings Intelligence Copilot
          </span>
        </div>

        <h1 className="font-display text-4xl sm:text-6xl leading-[1.08] tracking-[-0.5px] text-crisp-off-white text-balance">
          Interrogate any SEC filing in seconds.
        </h1>

        <p className="mt-gutter-md max-w-2xl font-body text-body-md sm:text-base text-muted-slate leading-relaxed">
          Enter any public US equity ticker to audit primary Form 10-K disclosures with inline
          paragraph verification, benchmark peers head-to-head, and run deterministic 5-year DCF
          valuations.
        </p>

        {/* Command-Bar Search Input */}
        <form onSubmit={handleSubmit} className="mt-gutter-xl">
          <div className="flex items-center gap-gutter-sm bg-elevated-charcoal border border-hairline-border rounded-[6px] p-gutter-sm pl-gutter-md focus-within:border-warm-gold transition-colors duration-120">
            <span className="material-symbols-outlined text-[18px] text-muted-slate" aria-hidden="true">
              search
            </span>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value.toUpperCase())}
              placeholder="Search ticker (e.g., NVDA, AAPL, MSFT, TSLA, AMD)..."
              disabled={Boolean(loadingTicker)}
              autoFocus
              className="flex-1 bg-transparent border-0 py-2 font-mono text-mono-md text-crisp-off-white placeholder:text-muted-slate focus:outline-none"
            />
            <button
              type="submit"
              disabled={!query.trim() || Boolean(loadingTicker)}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2.5 rounded-[6px] border border-warm-gold bg-gold-tint text-warm-gold font-body text-label-lg hover:bg-warm-gold hover:text-on-warm-gold transition-colors duration-120 disabled:opacity-50 cursor-pointer shrink-0"
            >
              <span>{loadingTicker ? `Loading ${loadingTicker}...` : 'Interrogate Filing'}</span>
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                arrow_forward
              </span>
            </button>
          </div>
        </form>

        {errorMsg && (
          <div className="mt-gutter-md rounded border border-crimson bg-crimson-tint px-gutter-md py-gutter-sm font-body text-body-sm text-crimson">
            {errorMsg}
          </div>
        )}

        {/* Quick-Launch Ticker Chips */}
        <div className="mt-gutter-lg">
          <p className="font-body text-label-sm uppercase tracking-wider text-muted-slate mb-gutter-sm">
            Quick-Launch Coverage
          </p>
          <div className="flex flex-wrap items-center gap-gutter-sm">
            {QUICK_LAUNCH_TICKERS.map((item) => (
              <button
                key={item.ticker}
                type="button"
                disabled={Boolean(loadingTicker)}
                onClick={() => onSelectTicker(item.ticker)}
                className="inline-flex items-center gap-gutter-sm px-gutter-md py-gutter-xs rounded-[6px] bg-elevated-charcoal border border-hairline-border hover:border-warm-gold transition-colors duration-120 disabled:opacity-50 cursor-pointer"
              >
                <span className="font-mono text-mono-sm text-warm-gold font-semibold tabular-nums">
                  {item.ticker}
                </span>
                <span className="font-body text-body-sm text-crisp-off-white">{item.name}</span>
                <span className="hidden md:inline font-mono text-mono-sm text-muted-slate">
                  · {item.tag}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* 3-Column Feature Strip */}
        <div className="mt-14 pt-gutter-xl border-t border-hairline-border grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
          <article className="bg-elevated-charcoal border border-hairline-border rounded-[6px] p-gutter-lg flex flex-col gap-gutter-xs">
            <div className="flex items-center gap-gutter-sm">
              <span className="material-symbols-outlined text-[16px] text-warm-gold" aria-hidden="true">
                verified
              </span>
              <h2 className="font-headline text-headline-sm text-crisp-off-white">
                Verbatim 10-K Copilot
              </h2>
            </div>
            <p className="font-body text-body-sm text-muted-slate leading-relaxed">
              Every claim links inline via <span className="font-mono text-warm-gold">[Item 1A · ¶14]</span> pills to the exact SEC filing paragraph.
            </p>
          </article>

          <article className="bg-elevated-charcoal border border-hairline-border rounded-[6px] p-gutter-lg flex flex-col gap-gutter-xs">
            <div className="flex items-center gap-gutter-sm">
              <span className="material-symbols-outlined text-[16px] text-warm-gold" aria-hidden="true">
                swap_horiz
              </span>
              <h2 className="font-headline text-headline-sm text-crisp-off-white">
                Peer Compare &amp; Risk Diff
              </h2>
            </div>
            <p className="font-body text-body-sm text-muted-slate leading-relaxed">
              Normalized TTM financial spread bars paired with dual Item 1A Risk Factor comparison cards.
            </p>
          </article>

          <article className="bg-elevated-charcoal border border-hairline-border rounded-[6px] p-gutter-lg flex flex-col gap-gutter-xs">
            <div className="flex items-center gap-gutter-sm">
              <span className="material-symbols-outlined text-[16px] text-warm-gold" aria-hidden="true">
                calculate
              </span>
              <h2 className="font-headline text-headline-sm text-crisp-off-white">
                Deterministic DCF Lab
              </h2>
            </div>
            <p className="font-body text-body-sm text-muted-slate leading-relaxed">
              Pure-math 5-year UFCF &amp; Gordon Growth engine with live 5×5 WACC vs. Terminal Growth heatmaps.
            </p>
          </article>
        </div>
      </main>

      <footer className="border-t border-hairline-border">
        <div className="max-w-[1360px] mx-auto px-gutter-xl py-gutter-md flex flex-wrap items-center justify-between gap-gutter-sm font-mono text-mono-sm text-muted-slate">
          <span>FOOTNOTE · SEC EDGAR 10-K / XBRL &amp; YAHOO FINANCE</span>
          <span>INSTITUTIONAL EQUITY RESEARCH TERMINAL</span>
        </div>
      </footer>
    </div>
  );
}
