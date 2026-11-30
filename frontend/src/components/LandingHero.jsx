import React, { useEffect, useState } from 'react';
import { ArrowRight, ArrowUpRight, BookOpen, Search } from 'lucide-react';
import {
  fetchLiveQuote,
  formatPercent,
  formatPrice,
  prefetchTickerOverview,
} from '../lib/api';
import ParticleField from './ParticleField';
import ScrollReveal from './ScrollReveal';

const WATCHLIST = [
  { ticker: 'NVDA', name: 'NVIDIA Corporation', sector: 'Semiconductors', filing: '10-K · FY26' },
  { ticker: 'AAPL', name: 'Apple Inc.', sector: 'Consumer Hardware', filing: '10-K · FY26' },
  { ticker: 'MSFT', name: 'Microsoft Corporation', sector: 'Cloud & Software', filing: '10-K · FY26' },
  { ticker: 'AMD', name: 'Advanced Micro Devices', sector: 'Semiconductors', filing: '10-K · FY25' },
  { ticker: 'TSLA', name: 'Tesla, Inc.', sector: 'Automotive & Energy', filing: '10-K · FY25' },
  { ticker: 'GOOGL', name: 'Alphabet Inc.', sector: 'Internet & Cloud', filing: '10-K · FY25' },
];

export default function LandingHero({
  onSelectTicker,
  loadingTicker,
  errorMsg,
  onOpenGuide,
}) {
  const [query, setQuery] = useState('');
  const [quotes, setQuotes] = useState({});

  useEffect(() => {
    let cancelled = false;
    WATCHLIST.forEach((item) => {
      fetchLiveQuote(item.ticker)
        .then((q) => {
          if (!cancelled && q) {
            setQuotes((prev) => ({ ...prev, [item.ticker]: q }));
          }
        })
        .catch(() => {});
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleaned = query.trim().toUpperCase();
    if (cleaned) {
      onSelectTicker(cleaned);
    }
  };

  return (
    <div className="relative overflow-hidden flex-1 flex flex-col">
      {/* Interactive 60fps Particle Scatter Canvas (Theme-Aware) */}
      <ParticleField />

      <main className="relative z-10 w-full max-w-[1320px] mx-auto px-4 sm:px-6 pt-10 sm:pt-14 pb-8 flex-1">
        {/* Editorial Header + Search Desk */}
        <ScrollReveal>
          <section className="max-w-2xl">
            <div className="flex flex-wrap items-center gap-2.5 text-[12px] font-mono-num text-[var(--text-muted)] mb-3">
              <span
                className="px-2.5 py-0.5 rounded border"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  borderColor: 'var(--accent-border)',
                  color: 'var(--accent)',
                }}
              >
                SEC EDGAR XBRL &amp; Form 10-K
              </span>
              <button
                type="button"
                onClick={onOpenGuide}
                className="fn-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11.5px] cursor-pointer"
              >
                <BookOpen className="h-3 w-3" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
                <span>How it works</span>
              </button>
            </div>

            <h1 className="font-editorial text-[36px] sm:text-[48px] leading-[1.1] tracking-[-0.02em] font-normal text-[var(--text-primary)]">
              Public equity filings, financials, and{' '}
              <span className="italic" style={{ color: 'var(--accent)' }}>
                valuation.
              </span>
            </h1>

            <p className="mt-3 text-[15px] text-[var(--text-secondary)] leading-relaxed max-w-xl">
              Read primary Form 10-K disclosures with paragraph-level citations, compare peer
              multiples side by side, and run deterministic 5-year cash flow models.
            </p>

            {/* Specular Glass Search Bar */}
            <form onSubmit={handleSubmit} className="mt-6">
              <div className="flex items-center gap-2 fn-surface p-1.5 pl-3.5 focus-within:border-[var(--accent-border)] transition-colors">
                <Search
                  className="h-4 w-4 shrink-0"
                  strokeWidth={1.6}
                  style={{ color: 'var(--accent)' }}
                />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value.toUpperCase())}
                  placeholder="Enter a US ticker — NVDA, AAPL, MSFT, COST, JPM..."
                  disabled={Boolean(loadingTicker)}
                  autoFocus
                  className="flex-1 bg-transparent border-0 py-2 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!query.trim() || Boolean(loadingTicker)}
                  className="fn-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-[13px] disabled:opacity-45 cursor-pointer shrink-0"
                >
                  <span>{loadingTicker ? 'Loading...' : 'Open'}</span>
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
            </form>

            {errorMsg && (
              <div
                className="mt-3 rounded-[6px] px-3.5 py-2.5 text-[13px] border"
                style={{
                  backgroundColor: 'var(--neg-soft)',
                  borderColor: 'var(--neg-border)',
                  color: 'var(--neg)',
                }}
              >
                {errorMsg}
              </div>
            )}

            {/* Quick-Launch Ticker Strip */}
            <div className="mt-4 flex flex-wrap items-center gap-2 text-[12.5px]">
              <span className="text-[var(--text-muted)] mr-1">Coverage:</span>
              {WATCHLIST.map((item) => (
                <a
                  key={item.ticker}
                  href={`/?ticker=${item.ticker}`}
                  onMouseEnter={() => prefetchTickerOverview(item.ticker)}
                  onClick={(e) => {
                    e.preventDefault();
                    if (!loadingTicker) onSelectTicker(item.ticker);
                  }}
                  className="fn-surface fn-surface-interactive px-2.5 py-1 font-mono-num text-[12px] font-medium cursor-pointer"
                  style={{ color: 'var(--accent)' }}
                >
                  {item.ticker}
                </a>
              ))}
            </div>
          </section>
        </ScrollReveal>

        {/* Two-Column Research Desk: Live Coverage Table (Left) + Form 10-K Citation Specimen (Right) */}
        <section className="mt-12 pt-8 border-t border-[var(--border-subtle)] grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left (7 cols): Live Coverage Watchlist */}
          <ScrollReveal delay={40} className="lg:col-span-7">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[13px] font-medium text-[var(--text-secondary)]">
                Coverage Index
              </h2>
              <span className="font-mono-num text-[11.5px] text-[var(--text-muted)]">
                Select any company to open filings &amp; XBRL
              </span>
            </div>

            <div className="fn-surface overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11.5px] text-[var(--text-muted)]">
                    <th className="py-2.5 pl-4 pr-3 font-medium">Ticker</th>
                    <th className="py-2.5 px-3 font-medium">Company</th>
                    <th className="py-2.5 px-3 font-medium hidden sm:table-cell">Filing</th>
                    <th className="py-2.5 px-3 text-right font-medium">Last</th>
                    <th className="py-2.5 pl-3 pr-4 text-right font-medium">1D</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {WATCHLIST.map((row) => {
                    const q = quotes[row.ticker];
                    const isPos = (q?.price_change_pct ?? 0) >= 0;
                    return (
                      <tr
                        key={row.ticker}
                        onMouseEnter={() => prefetchTickerOverview(row.ticker)}
                        onClick={() => !loadingTicker && onSelectTicker(row.ticker)}
                        className="group hover:bg-[var(--bg-subtle)]/75 transition-colors cursor-pointer"
                      >
                        <td
                          className="py-3 pl-4 pr-3 font-mono-num text-[13px] font-semibold"
                          style={{ color: 'var(--accent)' }}
                        >
                          {row.ticker}
                        </td>
                        <td className="py-3 px-3">
                          <div className="text-[13.5px] font-medium text-[var(--text-primary)] flex items-center gap-1">
                            <span>{row.name}</span>
                            <ArrowUpRight
                              className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 text-[var(--text-muted)] transition-opacity"
                              strokeWidth={1.6}
                            />
                          </div>
                          <div className="text-[12px] text-[var(--text-muted)]">{row.sector}</div>
                        </td>
                        <td className="py-3 px-3 font-mono-num text-[12px] text-[var(--text-secondary)] hidden sm:table-cell">
                          {row.filing}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-num text-[13px] text-[var(--text-primary)]">
                          {q ? formatPrice(q.price) : '—'}
                        </td>
                        <td
                          className="py-3 pl-3 pr-4 text-right font-mono-num text-[12.5px] font-medium"
                          style={{
                            color: q ? (isPos ? 'var(--pos)' : 'var(--neg)') : 'var(--text-muted)',
                          }}
                        >
                          {q ? formatPercent(q.price_change_pct, true, 2) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </ScrollReveal>

          {/* Right (5 cols): Editorial Specimen showing Verbatim Footnote Verification */}
          <ScrollReveal delay={100} className="lg:col-span-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[13px] font-medium text-[var(--text-secondary)]">
                Citation Format
              </h2>
              <span className="font-mono-num text-[11.5px] text-[var(--text-muted)]">
                Form 10-K · Verbatim Excerpt
              </span>
            </div>

            <div className="fn-surface fn-surface-interactive p-5 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
                <div>
                  <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                    Supply &amp; Foundry Commitments
                  </div>
                  <div className="text-[12px] text-[var(--text-muted)]">
                    Every claim links to the exact filing paragraph
                  </div>
                </div>
                <span className="fn-cite-pill">Item 1A · ¶14</span>
              </div>

              <p className="text-[13.5px] text-[var(--text-secondary)] leading-relaxed">
                Wafer fabrication and advanced interposer packaging depend on third-party foundries
                with multi-quarter purchase obligations, exposing gross margins to capacity lead times.
              </p>

              <blockquote
                className="rounded-r px-3.5 py-3 text-[12.5px] leading-relaxed border-l-2"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  borderLeftColor: 'var(--accent)',
                  color: 'var(--text-primary)',
                }}
              >
                &ldquo;Long manufacturing lead times and uncertain supply and capacity availability,
                combined with a failure to estimate customer demand accurately, could lead to
                mismatches between supply and demand.&rdquo;
              </blockquote>

              <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11.5px] font-mono-num text-[var(--text-muted)]">
                <span>SEC EDGAR XBRL + 10-K</span>
                <button
                  type="button"
                  onClick={() => onSelectTicker('NVDA')}
                  className="hover:underline cursor-pointer"
                  style={{ color: 'var(--accent)' }}
                >
                  Open NVDA 10-K →
                </button>
              </div>
            </div>
          </ScrollReveal>
        </section>
      </main>
    </div>
  );
}
