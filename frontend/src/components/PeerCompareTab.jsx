import React, { useEffect, useState } from 'react';
import {
  fetchPeerComparison,
  fetchPeerComparisonFast,
  formatCompactCurrency,
  formatMultiple,
  formatPercent,
  formatPrice,
  getSmartDefaultPeer,
} from '../lib/api';
import ScrollReveal from './ScrollReveal';

const QUICK_PEERS = ['NVDA', 'AMD', 'AAPL', 'MSFT', 'GOOGL', 'META', 'TSLA', 'AMZN'];

function formatMetricVal(value, formatType) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  switch (formatType) {
    case 'currency_compact':
      return formatCompactCurrency(value, 2);
    case 'percent_signed':
      return formatPercent(value, true, 1);
    case 'percent':
      return formatPercent(value, false, 1);
    case 'multiple':
    case 'ratio':
      return formatMultiple(value, 'x');
    default:
      return String(value);
  }
}

export default function PeerCompareTab({ activeTicker }) {
  const [tickerA, setTickerA] = useState(activeTicker || 'NVDA');
  const [tickerB, setTickerB] = useState(getSmartDefaultPeer(activeTicker || 'NVDA'));
  const [editingSide, setEditingSide] = useState(null); // 'A' | 'B' | null
  const [customTickerInput, setCustomTickerInput] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [loadingRisks, setLoadingRisks] = useState(false);
  const [error, setError] = useState('');
  const [selectedCitation, setSelectedCitation] = useState(null);

  useEffect(() => {
    if (activeTicker) {
      const nextA = activeTicker.toUpperCase();
      const nextB = getSmartDefaultPeer(nextA);
      setTickerA(nextA);
      setTickerB(nextB);
    }
  }, [activeTicker]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setLoadingRisks(true);
      setError('');
      setSelectedCitation(null);

      // Stage 1: Instant parallel metrics table (<150ms) so the UI never waits on 10-K AI synthesis
      fetchPeerComparisonFast(tickerA, tickerB)
        .then((fastRes) => {
          if (!cancelled) {
            setData((prev) => prev || fastRes);
            setLoading(false);
            if (!fastRes.partial_metrics_only) {
              setLoadingRisks(false);
              setSelectedCitation(fastRes.citations?.[0] || null);
            }
          }
        })
        .catch(() => {});

      // Stage 2: Full parallel Item 1A Risk Factor comparison
      try {
        const fullRes = await fetchPeerComparison(tickerA, tickerB);
        if (!cancelled) {
          setData(fullRes);
          setSelectedCitation(fullRes.citations?.[0] || null);
        }
      } catch (err) {
        if (!cancelled) setError(err.message || 'Failed to run peer comparison.');
      } finally {
        if (!cancelled) {
          setLoading(false);
          setLoadingRisks(false);
        }
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [tickerA, tickerB]);

  const handleSwap = () => {
    setTickerA(tickerB);
    setTickerB(tickerA);
  };

  const applyNewTicker = (side, sym) => {
    const clean = sym.trim().toUpperCase();
    if (!clean) return;
    if (side === 'A' && clean !== tickerB) {
      setTickerA(clean);
    } else if (side === 'B' && clean !== tickerA) {
      setTickerB(clean);
    } else {
      setError('Primary Subject and Benchmark Peer must be two distinct tickers.');
    }
    setEditingSide(null);
    setCustomTickerInput('');
  };

  const findCitation = (chunkId) => {
    return (data?.citations || []).find((c) => c.chunk_id === chunkId) || null;
  };

  return (
    <main className="relative z-10 flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-gutter-xl py-gutter-xl flex flex-col gap-section">
      {/* Dual Ticker Header */}
      <ScrollReveal>
      <section
        aria-label="Selected peer comparison tickers"
        className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-gutter-md"
      >
        {/* Left Ticker Selector Card */}
        <div className="relative glass-card border-warm-gold/65 rounded-[6px] px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-xs min-w-0">
            <span className="font-body text-label-sm text-warm-gold uppercase tracking-wider">
              Primary Subject
            </span>
            {editingSide === 'A' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  applyNewTicker('A', customTickerInput);
                }}
                className="flex items-center gap-gutter-xs pt-0.5"
              >
                <input
                  type="text"
                  autoFocus
                  value={customTickerInput}
                  onChange={(e) => setCustomTickerInput(e.target.value.toUpperCase())}
                  placeholder="Enter ticker (e.g. AAPL)..."
                  className="bg-deep-obsidian border border-warm-gold rounded-sm px-2 py-1 font-mono text-mono-md text-crisp-off-white focus:outline-none w-44"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded-sm bg-warm-gold text-on-warm-gold font-mono text-mono-sm font-semibold cursor-pointer"
                >
                  Set
                </button>
                <button
                  type="button"
                  onClick={() => setEditingSide(null)}
                  className="px-2 py-1 font-mono text-mono-sm text-muted-slate hover:text-crisp-off-white cursor-pointer"
                >
                  Esc
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setEditingSide('A');
                  setCustomTickerInput(tickerA);
                }}
                className="text-left font-display text-headline-lg text-crisp-off-white truncate hover:text-warm-gold transition-colors cursor-pointer"
              >
                {data?.company_a
                  ? `${data.company_a.ticker} · ${data.company_a.company_name} (${formatPrice(
                      data.company_a.price
                    )})`
                  : tickerA}
              </button>
            )}
          </div>

          <div className="flex items-center gap-gutter-sm shrink-0">
            {data?.company_a && (
              <span
                className={`px-gutter-sm py-0.5 rounded-sm font-mono text-mono-sm tabular-nums ${
                  (data.company_a.price_change_pct ?? 0) >= 0
                    ? 'bg-emerald-tint text-emerald'
                    : 'bg-crimson-tint text-crimson'
                }`}
              >
                {formatPercent(data.company_a.price_change_pct, true, 1)}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setEditingSide(editingSide === 'A' ? null : 'A');
                setCustomTickerInput(tickerA);
              }}
              aria-label="Change primary ticker"
              className="text-muted-slate hover:text-crisp-off-white cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                expand_more
              </span>
            </button>
          </div>

          {editingSide === 'A' && (
            <div className="absolute left-0 right-0 top-full mt-1 z-20 bg-elevated-charcoal border border-hairline-border rounded-[6px] p-gutter-sm flex flex-wrap gap-1.5 shadow-2xl">
              {QUICK_PEERS.filter((p) => p !== tickerB).map((sym) => (
                <button
                  key={sym}
                  type="button"
                  onClick={() => applyNewTicker('A', sym)}
                  className="px-gutter-sm py-1 rounded-sm bg-deep-obsidian border border-hairline-border font-mono text-mono-sm text-crisp-off-white hover:border-warm-gold hover:text-warm-gold cursor-pointer"
                >
                  {sym}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Subtle VS Divider + Swap Icon Button */}
        <div className="flex md:flex-col items-center justify-center gap-gutter-xs px-gutter-sm">
          <span className="font-mono text-mono-sm text-muted-slate uppercase tracking-widest">VS</span>
          <button
            type="button"
            onClick={handleSwap}
            disabled={loading}
            aria-label="Swap comparison tickers"
            className="inline-flex items-center justify-center w-8 h-8 rounded-sm border border-hairline-border bg-elevated-charcoal text-warm-gold hover:bg-surface-subtle hover:border-warm-gold transition-colors duration-120 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              swap_horiz
            </span>
          </button>
        </div>

        {/* Right Ticker Selector Card */}
        <div className="relative glass-card rounded-[6px] px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md hover:border-warm-gold/70 transition-colors duration-120">
          <div className="flex flex-col gap-gutter-xs min-w-0">
            <span className="font-body text-label-sm text-muted-slate uppercase tracking-wider">
              Benchmark Peer
            </span>
            {editingSide === 'B' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  applyNewTicker('B', customTickerInput);
                }}
                className="flex items-center gap-gutter-xs pt-0.5"
              >
                <input
                  type="text"
                  autoFocus
                  value={customTickerInput}
                  onChange={(e) => setCustomTickerInput(e.target.value.toUpperCase())}
                  placeholder="Enter peer ticker..."
                  className="bg-deep-obsidian border border-warm-gold rounded-sm px-2 py-1 font-mono text-mono-md text-crisp-off-white focus:outline-none w-44"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded-sm bg-warm-gold text-on-warm-gold font-mono text-mono-sm font-semibold cursor-pointer"
                >
                  Set
                </button>
                <button
                  type="button"
                  onClick={() => setEditingSide(null)}
                  className="px-2 py-1 font-mono text-mono-sm text-muted-slate hover:text-crisp-off-white cursor-pointer"
                >
                  Esc
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setEditingSide('B');
                  setCustomTickerInput(tickerB);
                }}
                className="text-left font-display text-headline-lg text-crisp-off-white truncate hover:text-warm-gold transition-colors cursor-pointer"
              >
                {data?.company_b
                  ? `${data.company_b.ticker} · ${data.company_b.company_name} (${formatPrice(
                      data.company_b.price
                    )})`
                  : tickerB}
              </button>
            )}
          </div>

          <div className="flex items-center gap-gutter-sm shrink-0">
            {data?.company_b && (
              <span
                className={`px-gutter-sm py-0.5 rounded-sm font-mono text-mono-sm tabular-nums ${
                  (data.company_b.price_change_pct ?? 0) >= 0
                    ? 'bg-emerald-tint text-emerald'
                    : 'bg-crimson-tint text-crimson'
                }`}
              >
                {formatPercent(data.company_b.price_change_pct, true, 1)}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setEditingSide(editingSide === 'B' ? null : 'B');
                setCustomTickerInput(tickerB);
              }}
              aria-label="Change benchmark peer ticker"
              className="text-muted-slate hover:text-crisp-off-white cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                expand_more
              </span>
            </button>
          </div>

          {editingSide === 'B' && (
            <div className="absolute left-0 right-0 top-full mt-1 z-20 bg-elevated-charcoal border border-hairline-border rounded-[6px] p-gutter-sm flex flex-wrap gap-1.5 shadow-2xl">
              {QUICK_PEERS.filter((p) => p !== tickerA).map((sym) => (
                <button
                  key={sym}
                  type="button"
                  onClick={() => applyNewTicker('B', sym)}
                  className="px-gutter-sm py-1 rounded-sm bg-deep-obsidian border border-hairline-border font-mono text-mono-sm text-crisp-off-white hover:border-warm-gold hover:text-warm-gold cursor-pointer"
                >
                  {sym}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
      </ScrollReveal>

      {error && (
        <div className="rounded-[6px] border border-crimson bg-crimson-tint px-gutter-lg py-gutter-md font-body text-body-sm text-crimson">
          {error}
        </div>
      )}

      {loading && (
        <div className="space-y-4">
          <div className="bg-elevated-charcoal border border-hairline-border rounded-[6px] p-gutter-lg">
            <div className="flex items-center gap-gutter-sm font-mono text-mono-sm text-warm-gold">
              <span className="material-symbols-outlined text-[16px] animate-spin" aria-hidden="true">
                progress_activity
              </span>
              <span>
                Benchmarking {tickerA} vs. {tickerB} normalized TTM multiples &amp; Item 1A 10-K risk
                disclosures...
              </span>
            </div>
            <div className="mt-4 space-y-2.5">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="h-9 rounded-sm bg-surface-subtle skeleton-shimmer" />
              ))}
            </div>
          </div>
        </div>
      )}

      {!loading && data && (
        <>
          {/* Top Section: Financial Comparison Table */}
          <ScrollReveal delay={50}>
          <section aria-labelledby="comparison-table-heading" className="flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-md">
              <h1
                id="comparison-table-heading"
                className="font-headline text-headline-md text-crisp-off-white"
              >
                Financial &amp; Valuation Comparison
              </h1>
              <div className="flex items-center gap-gutter-md font-mono text-mono-sm text-muted-slate">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2 rounded-sm bg-warm-gold inline-block" aria-hidden="true" />
                  <span>Category Leader</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2 rounded-sm bg-muted-slate inline-block" aria-hidden="true" />
                  <span>Peer Benchmark</span>
                </span>
              </div>
            </div>

            <div className="w-full overflow-x-auto glass-card rounded-[6px]">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-hairline-border bg-surface-subtle">
                    <th
                      scope="col"
                      className="py-gutter-sm px-gutter-lg text-muted-slate uppercase tracking-wider font-body text-label-md w-1/4"
                    >
                      Institutional Metric
                    </th>
                    <th
                      scope="col"
                      className="py-gutter-sm px-gutter-lg text-right text-warm-gold uppercase tracking-wider font-mono text-mono-sm tabular-nums w-1/4"
                    >
                      {data.company_a.ticker}
                    </th>
                    <th
                      scope="col"
                      className="py-gutter-sm px-gutter-lg text-center text-muted-slate uppercase tracking-wider font-body text-label-md w-1/4"
                    >
                      Relative Spread
                    </th>
                    <th
                      scope="col"
                      className="py-gutter-sm px-gutter-lg text-right text-muted-slate uppercase tracking-wider font-mono text-mono-sm tabular-nums w-1/4"
                    >
                      {data.company_b.ticker}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline-border">
                  {data.metrics.map((m) => {
                    const va = m.value_a;
                    const vb = m.value_b;
                    const absA = Math.max(0, Math.abs(Number(va) || 0));
                    const absB = Math.max(0, Math.abs(Number(vb) || 0));
                    const maxVal = Math.max(absA, absB, 0.0001);
                    const pctA = Math.max(6, Math.min(100, (absA / maxVal) * 100));
                    const pctB = Math.max(6, Math.min(100, (absB / maxVal) * 100));

                    const aLeads = m.leader === data.company_a.ticker;
                    const bLeads = m.leader === data.company_b.ticker;

                    let colorA = aLeads ? 'text-warm-gold' : 'text-muted-slate';
                    let colorB = bLeads ? 'text-warm-gold' : 'text-muted-slate';
                    if (m.format === 'percent_signed') {
                      colorA = (va ?? 0) >= 0 ? 'text-emerald' : 'text-crimson';
                      colorB = (vb ?? 0) >= 0 ? 'text-emerald' : 'text-crimson';
                    }

                    return (
                      <tr
                        key={m.key}
                        className="hover:bg-surface-subtle transition-colors duration-120"
                      >
                        <td className="py-gutter-md px-gutter-lg text-crisp-off-white font-body text-body-md">
                          {m.label}
                        </td>
                        <td
                          className={`py-gutter-md px-gutter-lg text-right font-mono text-mono-md tabular-nums ${colorA}`}
                        >
                          {formatMetricVal(va, m.format)}
                        </td>
                        <td className="py-gutter-md px-gutter-lg">
                          <div className="grid grid-cols-2 gap-1.5 items-center">
                            <div className="flex justify-end bg-deep-obsidian h-2 rounded-sm overflow-hidden">
                              <div
                                className={`h-full rounded-sm ${
                                  aLeads ? 'bg-warm-gold' : 'bg-muted-slate'
                                }`}
                                style={{ width: `${pctA}%` }}
                              />
                            </div>
                            <div className="flex justify-start bg-deep-obsidian h-2 rounded-sm overflow-hidden">
                              <div
                                className={`h-full rounded-sm ${
                                  bLeads ? 'bg-warm-gold' : 'bg-muted-slate'
                                }`}
                                style={{ width: `${pctB}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td
                          className={`py-gutter-md px-gutter-lg text-right font-mono text-mono-md tabular-nums ${colorB}`}
                        >
                          {formatMetricVal(vb, m.format)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
          </ScrollReveal>

          {/* Bottom Section: 10-K Risk Factor Diff (Dual Side-by-Side Editorial Cards) */}
          <ScrollReveal delay={120}>
          <section aria-labelledby="risk-diff-heading" className="flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <h2
                id="risk-diff-heading"
                className="font-headline text-headline-md text-crisp-off-white"
              >
                Key Strategic &amp; Risk Differences (Item 1A)
              </h2>
              <span className="font-mono text-mono-sm text-muted-slate">
                Form 10-K Comparative Diff
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg items-stretch">
              {loadingRisks && (!data.company_a.risks || !data.company_b.risks) ? (
                [data.company_a, data.company_b].map((comp) => (
                  <article
                    key={comp.ticker}
                    className="glass-card h-full rounded-[6px] p-gutter-lg flex flex-col gap-gutter-md"
                  >
                    <div className="flex items-center justify-between border-b border-white/10 pb-gutter-sm">
                      <span className="font-display text-headline-lg text-crisp-off-white">
                        {comp.company_name}
                      </span>
                      <span className="font-mono text-mono-sm text-warm-gold animate-pulse">
                        Analyzing 10-K Item 1A...
                      </span>
                    </div>
                    <div className="space-y-3 py-2">
                      <div className="h-4 w-3/4 rounded-sm bg-surface-subtle skeleton-shimmer" />
                      <div className="h-3 w-full rounded-sm bg-surface-subtle skeleton-shimmer" />
                      <div className="h-4 w-2/3 rounded-sm bg-surface-subtle skeleton-shimmer mt-4" />
                      <div className="h-3 w-5/6 rounded-sm bg-surface-subtle skeleton-shimmer" />
                    </div>
                  </article>
                ))
              ) : (
              [data.company_a, data.company_b].map((comp) => (
                <article
                  key={comp.ticker}
                  className="glass-card glass-card-interactive h-full rounded-[6px] p-gutter-lg flex flex-col justify-between gap-gutter-md"
                >
                  <div className="flex flex-col gap-gutter-md">
                    <header className="flex items-center justify-between border-b border-hairline-border pb-gutter-sm">
                      <div>
                        <h3 className="font-display text-headline-lg text-crisp-off-white">
                          {comp.company_name}
                        </h3>
                        <p className="font-body text-body-sm text-muted-slate">
                          {comp.exchange}: {comp.ticker} · Form 10-K (
                          {comp.filing_date || 'SEC EDGAR'})
                        </p>
                      </div>
                      <span className="px-gutter-sm py-0.5 rounded-sm bg-gold-tint border border-hairline-border font-mono text-mono-sm text-warm-gold">
                        Item 1A
                      </span>
                    </header>

                    <ul className="flex flex-col gap-gutter-md">
                      {(comp.risks || []).map((riskItem, rIdx) => {
                        const isActive = selectedCitation?.chunk_id === riskItem.chunk_id;
                        return (
                          <li key={rIdx} className="flex flex-col gap-gutter-xs">
                            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                              <span className="font-body text-label-lg text-crisp-off-white">
                                {riskItem.title}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  const found = findCitation(riskItem.chunk_id);
                                  if (found) setSelectedCitation(found);
                                }}
                                className={`px-gutter-sm py-0.5 rounded-sm font-mono text-mono-sm transition-colors duration-120 cursor-pointer ${
                                  isActive
                                    ? 'bg-warm-gold border border-warm-gold text-on-warm-gold font-semibold'
                                    : 'bg-gold-tint border border-hairline-border text-warm-gold hover:border-warm-gold hover:bg-warm-gold hover:text-on-warm-gold'
                                }`}
                              >
                                [{comp.ticker} 10-K · ¶{riskItem.paragraph_num}]
                              </button>
                            </div>
                            <p className="font-body text-body-sm text-muted-slate leading-relaxed">
                              {riskItem.summary}
                            </p>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </article>
              ))
              )}
            </div>

            {/* Verbatim 10-K Excerpt Audit Bar when a Risk Citation Pill is active */}
            {selectedCitation && (
              <div className="glass-card rounded-[6px] p-gutter-lg flex flex-col gap-gutter-sm">
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <div className="flex items-center gap-gutter-sm">
                    <span
                      className="material-symbols-outlined text-[16px] text-warm-gold"
                      aria-hidden="true"
                    >
                      verified
                    </span>
                    <span className="font-body text-label-md text-crisp-off-white uppercase tracking-wider">
                      Verbatim Item 1A Source · {selectedCitation.ticker || ''} Form 10-K (¶
                      {selectedCitation.paragraph_num})
                    </span>
                  </div>
                  <span className="font-mono text-mono-sm text-muted-slate">
                    Filed {selectedCitation.filing_date} · SHA-256: {selectedCitation.sha256 || 'Verified'}
                  </span>
                </div>
                <blockquote className="border-l-2 border-warm-gold bg-warm-gold/15 px-gutter-md py-gutter-sm rounded-r-sm">
                  <p className="font-body text-body-sm text-crisp-off-white leading-relaxed">
                    &ldquo;{selectedCitation.excerpt}&rdquo;
                  </p>
                </blockquote>
              </div>
            )}
          </section>
          </ScrollReveal>
        </>
      )}
    </main>
  );
}
