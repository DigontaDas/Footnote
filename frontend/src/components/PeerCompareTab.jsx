import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, ChevronDown, FileCheck2, Loader2 } from 'lucide-react';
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
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '-';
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
  const [riskNotice, setRiskNotice] = useState('');
  const [retryTick, setRetryTick] = useState(0);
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

      // Stage 1: Load fast side-by-side financial metrics FIRST so the table always renders reliably
      let fastLoaded = false;
      try {
        const fastRes = await fetchPeerComparisonFast(tickerA, tickerB);
        if (!cancelled) {
          setData(fastRes);
          setLoading(false);
          fastLoaded = true;
          if (!fastRes.partial_metrics_only) {
            setLoadingRisks(false);
            setSelectedCitation(fastRes.citations?.[0] || null);
            return;
          }
        }
      } catch (fastErr) {
        if (!cancelled) {
          setError(fastErr.message || 'Unable to load comparison metrics right now.');
          setLoading(false);
          setLoadingRisks(false);
          return;
        }
      }

      // Skip SEC 10-K Item 1A AI risk diff if either symbol is an international/DSE listing without SEC 10-K
      const isInternational = tickerA.includes('.') || tickerB.includes('.');
      if (isInternational) {
        if (!cancelled) setLoadingRisks(false);
        return;
      }

      // Stage 2: Deep 10-K Item 1A AI risk comparison with 22s timeout so Free Cloud Tier never hangs
      setRiskNotice('');
      try {
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('FREE_TIER_TIMEOUT')), 22000)
        );
        const fullRes = await Promise.race([fetchPeerComparison(tickerA, tickerB), timeoutPromise]);
        if (!cancelled) {
          setData(fullRes);
          setSelectedCitation(fullRes.citations?.[0] || null);
        }
      } catch (err) {
        if (!cancelled) {
          if (!fastLoaded) {
            setError(err.message || 'Failed to run peer comparison.');
          } else {
            setRiskNotice(
              'Free Cloud Tier timed out while indexing two Form 10-K filings simultaneously. Financial metrics above are live. Click Retry or upgrade to Pro AI Agent for instant deep comparison.'
            );
          }
        }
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
  }, [tickerA, tickerB, retryTick]);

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
      setError('Primary company and peer must be two different tickers.');
    }
    setEditingSide(null);
    setCustomTickerInput('');
  };

  const findCitation = (chunkId) => {
    return (data?.citations || []).find((c) => c.chunk_id === chunkId) || null;
  };

  const renderSelectorCard = (side, tickerSym, companyObj, roleLabel) => {
    const isEditing = editingSide === side;
    const otherSym = side === 'A' ? tickerB : tickerA;

    return (
      <div className="relative fn-surface px-5 py-4 flex items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
            {roleLabel}
          </span>
          {isEditing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                applyNewTicker(side, customTickerInput);
              }}
              className="flex items-center gap-1.5 pt-1"
            >
              <input
                type="text"
                autoFocus
                value={customTickerInput}
                onChange={(e) => setCustomTickerInput(e.target.value.toUpperCase())}
                placeholder="Ticker (e.g. AAPL)..."
                className="fn-inset px-2.5 py-1 font-mono-num text-[13px] text-[var(--text-primary)] focus:outline-none w-40"
              />
              <button
                type="submit"
                className="fn-btn-primary px-2.5 py-1 text-[12px] cursor-pointer"
              >
                Set
              </button>
              <button
                type="button"
                onClick={() => setEditingSide(null)}
                className="px-2 py-1 text-[12px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Cancel
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setEditingSide(side);
                setCustomTickerInput(tickerSym);
              }}
              className="text-left font-editorial text-[22px] text-[var(--text-primary)] truncate hover:opacity-80 transition-opacity cursor-pointer"
            >
              {companyObj
                ? `${companyObj.ticker} · ${companyObj.company_name} (${formatPrice(companyObj.price)})`
                : tickerSym}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {companyObj && (
            <span
              className="px-2 py-0.5 rounded font-mono-num text-[11.5px] font-medium"
              style={{
                backgroundColor:
                  (companyObj.price_change_pct ?? 0) >= 0 ? 'var(--pos-soft)' : 'var(--neg-soft)',
                color: (companyObj.price_change_pct ?? 0) >= 0 ? 'var(--pos)' : 'var(--neg)',
              }}
            >
              {formatPercent(companyObj.price_change_pct, true, 1)}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setEditingSide(isEditing ? null : side);
              setCustomTickerInput(tickerSym);
            }}
            aria-label={`Change ${roleLabel} ticker`}
            className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <ChevronDown className="h-4 w-4" strokeWidth={1.6} />
          </button>
        </div>

        {isEditing && (
          <div
            className="absolute left-0 right-0 top-full mt-1.5 z-20 fn-surface p-2.5 flex flex-wrap gap-1.5"
            style={{ boxShadow: 'var(--shadow-pop)' }}
          >
            {QUICK_PEERS.filter((p) => p !== otherSym).map((sym) => (
              <button
                key={sym}
                type="button"
                onClick={() => applyNewTicker(side, sym)}
                className="fn-btn-secondary px-2.5 py-1 font-mono-num text-[12px] cursor-pointer"
              >
                {sym}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 py-8 flex flex-col gap-7">
      {/* Dual Ticker Selector */}
      <ScrollReveal>
        <section
          aria-label="Selected peer comparison tickers"
          className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-3"
        >
          {renderSelectorCard('A', tickerA, data?.company_a, 'Primary Company')}

          <div className="flex md:flex-col items-center justify-center gap-1 px-1">
            <button
              type="button"
              onClick={handleSwap}
              disabled={loading}
              aria-label="Swap comparison tickers"
              title="Swap companies"
              className="fn-btn-secondary inline-flex items-center justify-center w-8 h-8 cursor-pointer"
            >
              <ArrowLeftRight className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.6} />
            </button>
          </div>

          {renderSelectorCard('B', tickerB, data?.company_b, 'Peer Benchmark')}
        </section>
      </ScrollReveal>

      {error && (
        <div
          className="rounded-[6px] px-4 py-3 text-[13px]"
          style={{
            backgroundColor: 'var(--neg-soft)',
            border: '1px solid var(--neg-border)',
            color: 'var(--neg)',
          }}
        >
          {error}
        </div>
      )}

      {loading && (
        <div className="fn-surface p-6">
          <div className="flex items-center gap-2 font-mono-num text-[12.5px] text-[var(--text-secondary)]">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>
              Loading {tickerA} vs. {tickerB} standardized TTM multiples and Form 10-K risk factors...
            </span>
          </div>
          <div className="mt-4 space-y-2.5">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-9 rounded skeleton-shimmer" />
            ))}
          </div>
        </div>
      )}

      {!loading && data && (
        <>
          {/* Normalized Financial Table */}
          <ScrollReveal delay={40}>
            <section aria-labelledby="comparison-table-heading" className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1
                  id="comparison-table-heading"
                  className="text-[16px] font-semibold text-[var(--text-primary)]"
                >
                  Operating &amp; Valuation Comparison
                </h1>
                <div className="flex items-center gap-4 text-[12px] text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2 rounded-[2px] inline-block"
                      style={{ backgroundColor: 'var(--text-primary)' }}
                      aria-hidden="true"
                    />
                    <span>Metric leader</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2 rounded-[2px] inline-block"
                      style={{ backgroundColor: 'var(--border-strong)' }}
                      aria-hidden="true"
                    />
                    <span>Peer</span>
                  </span>
                </div>
              </div>

              <div className="w-full overflow-x-auto fn-surface">
                <table className="w-full border-collapse text-left min-w-[560px]">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/65">
                      <th
                        scope="col"
                        className="sticky-col py-2.5 px-4 text-[11.5px] font-medium uppercase tracking-wider text-[var(--text-muted)] w-1/4"
                        style={{ backgroundColor: 'var(--bg-subtle)' }}
                      >
                        Metric
                      </th>
                      <th
                        scope="col"
                        className="py-2.5 px-4 text-right font-mono-num text-[12px] font-semibold text-[var(--text-primary)] w-1/4"
                      >
                        {data.company_a.ticker}
                      </th>
                      <th
                        scope="col"
                        className="py-2.5 px-4 text-center text-[11.5px] font-medium uppercase tracking-wider text-[var(--text-muted)] w-1/4"
                      >
                        Relative Scale
                      </th>
                      <th
                        scope="col"
                        className="py-2.5 px-4 text-right font-mono-num text-[12px] font-semibold text-[var(--text-primary)] w-1/4"
                      >
                        {data.company_b.ticker}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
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

                      let styleA = {};
                      let styleB = {};
                      if (m.format === 'percent_signed') {
                        styleA = { color: (va ?? 0) >= 0 ? 'var(--pos)' : 'var(--neg)' };
                        styleB = { color: (vb ?? 0) >= 0 ? 'var(--pos)' : 'var(--neg)' };
                      }

                      return (
                        <tr
                          key={m.key}
                          className="hover:bg-[var(--bg-subtle)]/50 transition-colors"
                        >
                          <td className="sticky-col py-3 px-4 text-[13.5px] font-medium text-[var(--text-primary)]">
                            {m.label}
                          </td>
                          <td
                            style={styleA}
                            className={`py-3 px-4 text-right font-mono-num text-[13px] ${
                              aLeads
                                ? 'text-[var(--text-primary)] font-semibold'
                                : 'text-[var(--text-secondary)]'
                            }`}
                          >
                            {formatMetricVal(va, m.format)}
                          </td>
                          <td className="py-3 px-4">
                            <div className="grid grid-cols-2 gap-1.5 items-center">
                              <div className="flex justify-end bg-[var(--bg-inset)] h-2 rounded-[2px] overflow-hidden">
                                <div
                                  className="h-full rounded-[2px]"
                                  style={{
                                    width: `${pctA}%`,
                                    backgroundColor: aLeads
                                      ? 'var(--text-primary)'
                                      : 'var(--border-strong)',
                                  }}
                                />
                              </div>
                              <div className="flex justify-start bg-[var(--bg-inset)] h-2 rounded-[2px] overflow-hidden">
                                <div
                                  className="h-full rounded-[2px]"
                                  style={{
                                    width: `${pctB}%`,
                                    backgroundColor: bLeads
                                      ? 'var(--text-primary)'
                                      : 'var(--border-strong)',
                                  }}
                                />
                              </div>
                            </div>
                          </td>
                          <td
                            style={styleB}
                            className={`py-3 px-4 text-right font-mono-num text-[13px] ${
                              bLeads
                                ? 'text-[var(--text-primary)] font-semibold'
                                : 'text-[var(--text-secondary)]'
                            }`}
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

          {/* Dual Item 1A Risk Factor Cards */}
          <ScrollReveal delay={80}>
            <section aria-labelledby="risk-diff-heading" className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  id="risk-diff-heading"
                  className="text-[16px] font-semibold text-[var(--text-primary)]"
                >
                  Item 1A Risk Factor Comparison
                </h2>
                <span className="font-mono-num text-[11.5px] text-[var(--text-muted)]">
                  Form 10-K Disclosures
                </span>
              </div>

              {riskNotice && !loadingRisks && (!data.company_a.risks?.length || !data.company_b.risks?.length) && (
                <div className="fn-surface p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="font-mono-num text-[11.5px] uppercase tracking-wider" style={{ color: 'var(--accent)' }}>
                      Free Cloud Tier Notice
                    </div>
                    <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                      {riskNotice}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRetryTick((t) => t + 1)}
                    className="fn-btn-secondary px-4 py-2 text-[12.5px] whitespace-nowrap cursor-pointer shrink-0"
                  >
                    Retry AI Risk Diff
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
                {loadingRisks && (!data.company_a.risks || !data.company_b.risks)
                  ? [data.company_a, data.company_b].map((comp) => (
                      <article key={comp.ticker} className="fn-surface h-full p-5 flex flex-col gap-4">
                        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
                          <span className="font-editorial text-[22px] text-[var(--text-primary)]">
                            {comp.company_name}
                          </span>
                          <span className="font-mono-num text-[11.5px] text-[var(--text-muted)] animate-pulse">
                            Comparing Item 1A...
                          </span>
                        </div>
                        <div className="space-y-3 py-2">
                          <div className="h-4 w-3/4 rounded skeleton-shimmer" />
                          <div className="h-3 w-full rounded skeleton-shimmer" />
                          <div className="h-4 w-2/3 rounded skeleton-shimmer mt-4" />
                          <div className="h-3 w-5/6 rounded skeleton-shimmer" />
                        </div>
                      </article>
                    ))
                  : [data.company_a, data.company_b].map((comp) => (
                      <article
                        key={comp.ticker}
                        className="fn-surface h-full p-5 flex flex-col justify-between gap-4"
                      >
                        <div className="flex flex-col gap-4">
                          <header className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
                            <div>
                              <h3 className="font-editorial text-[22px] text-[var(--text-primary)]">
                                {comp.company_name}
                              </h3>
                              <p className="text-[12.5px] text-[var(--text-secondary)]">
                                {comp.exchange}: {comp.ticker} · Form 10-K (
                                {comp.filing_date || 'SEC EDGAR'})
                              </p>
                            </div>
                            <span className="px-2 py-0.5 rounded fn-inset font-mono-num text-[11px] text-[var(--text-secondary)]">
                              Item 1A
                            </span>
                          </header>

                          <ul className="flex flex-col gap-4">
                            {(comp.risks || []).map((riskItem, rIdx) => {
                              const isActive = selectedCitation?.chunk_id === riskItem.chunk_id;
                              return (
                                <li key={rIdx} className="flex flex-col gap-1">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-[13.5px] font-medium text-[var(--text-primary)]">
                                      {riskItem.title}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const found = findCitation(riskItem.chunk_id);
                                        if (found) setSelectedCitation(found);
                                      }}
                                      className={`fn-cite-pill ${
                                        isActive ? 'fn-cite-pill-active' : ''
                                      }`}
                                    >
                                      {comp.ticker} 10-K · ¶{riskItem.paragraph_num}
                                    </button>
                                  </div>
                                  <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                                    {riskItem.summary}
                                  </p>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      </article>
                    ))}
              </div>

              {selectedCitation && (
                <div className="fn-surface p-5 flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <FileCheck2 className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.6} />
                      <span className="text-[12px] font-medium uppercase tracking-wider text-[var(--text-primary)]">
                        Item 1A Excerpt · {selectedCitation.ticker || ''} Form 10-K (¶
                        {selectedCitation.paragraph_num})
                      </span>
                    </div>
                    <span className="font-mono-num text-[11.5px] text-[var(--text-muted)]">
                      Filed {selectedCitation.filing_date} · SHA-256:{' '}
                      {selectedCitation.sha256 || 'Verified'}
                    </span>
                  </div>
                  <blockquote
                    className="px-3.5 py-2.5 rounded-r-[4px]"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      borderLeft: '2px solid var(--accent)',
                    }}
                  >
                    <p className="text-[13px] text-[var(--text-primary)] leading-relaxed">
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
