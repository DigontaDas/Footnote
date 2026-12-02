import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Download,
  Monitor,
  RefreshCw,
  Search,
  Star,
} from 'lucide-react';
import {
  API_BASE,
  fetchBatchQuotes,
  formatCompactCurrency,
  formatPercent,
  formatPrice,
  prefetchTickerOverview,
  searchGlobalStocks,
} from '../lib/api';
import { SECTORS, STOCK_DIRECTORY, searchStockDirectory } from '../lib/stocks';
import ParticleField from './ParticleField';
import ScrollReveal from './ScrollReveal';
import { PrismEmblem } from './TopCommandBar';

const HERO_CHIPS = ['NVDA', 'AAPL', 'MSFT', 'GP.BD', 'SQURPHARMA.BD', 'RELIANCE.NS', '7203.T', 'ASML.AS'];

/**
 * Isolated Hero Search Desk (`HeroSearchDesk`).
 * Holds its own typing state so keystrokes on mobile NEVER re-render the 42-row stock table or canvas.
 * Uses 0ms O(1) prefix-indexed local catalog + AbortController-cancelled remote global search.
 */
const HeroSearchDesk = React.memo(function HeroSearchDesk({ quotes, loadingTicker, onPickTicker }) {
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [remoteResults, setRemoteResults] = useState([]);

  const localSuggestions = useMemo(() => searchStockDirectory(query, 6), [query]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setRemoteResults([]);
      return undefined;
    }
    if (q.length === 2 && localSuggestions.length >= 4) {
      setRemoteResults([]);
      return undefined;
    }
    const controller = new AbortController();
    const t = setTimeout(() => {
      searchGlobalStocks(q, 8, controller.signal)
        .then((res) => {
          if (controller.signal.aborted) return;
          setRemoteResults(
            (res?.results || []).map((r) => ({
              ticker: r.symbol,
              name: r.name,
              sector: r.country === 'Bangladesh' ? 'Bangladesh (DSE)' : r.exchange || r.sector,
            }))
          );
        })
        .catch(() => {});
    }, 160);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [query, localSuggestions.length]);

  const suggestions = useMemo(() => {
    const seen = new Set(localSuggestions.map((x) => x.ticker));
    const merged = [...localSuggestions];
    for (const r of remoteResults) {
      if (!seen.has(r.ticker)) {
        seen.add(r.ticker);
        merged.push(r);
      }
      if (merged.length >= 8) break;
    }
    return merged;
  }, [localSuggestions, remoteResults]);

  const handleSelect = (sym) => {
    setSearchFocused(false);
    onPickTicker(sym);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const raw = query.trim();
    if (!raw) return;
    if (suggestions.length > 0) {
      const exact = suggestions.find((s) => s.ticker.toUpperCase() === raw.toUpperCase());
      handleSelect(exact ? exact.ticker : suggestions[0].ticker);
    } else {
      handleSelect(raw);
    }
  };

  return (
    <div className="relative mt-6">
      <form onSubmit={handleSubmit}>
        <div className="flex items-center gap-2 fn-surface p-1.5 pl-3.5 focus-within:border-[var(--accent-border)] transition-colors">
          <Search
            className="h-4 w-4 shrink-0"
            strokeWidth={1.6}
            style={{ color: 'var(--accent)' }}
          />
          <input
            type="text"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={query}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search any company worldwide · NVIDIA, Grameenphone, Toyota, Reliance..."
            disabled={Boolean(loadingTicker)}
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

      {searchFocused && suggestions.length > 0 && (
        <div
          className="absolute left-0 right-0 top-full mt-1.5 z-30 fn-surface py-1 overflow-hidden max-h-72 overflow-y-auto"
          style={{ boxShadow: 'var(--shadow-pop)' }}
        >
          {suggestions.map((item) => {
            const q = quotes[item.ticker];
            return (
              <button
                key={item.ticker}
                type="button"
                onMouseEnter={() => prefetchTickerOverview(item.ticker)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelect(item.ticker);
                }}
                onClick={() => handleSelect(item.ticker)}
                className="w-full px-3.5 sm:px-4 py-2.5 flex items-center justify-between text-left hover:bg-[var(--bg-subtle)] active:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="font-mono-num text-[12px] font-semibold px-2 py-0.5 rounded fn-inset shrink-0 whitespace-nowrap"
                    style={{ color: 'var(--accent)' }}
                  >
                    {item.ticker}
                  </span>
                  <span className="text-[13.5px] text-[var(--text-primary)] truncate">
                    {item.name}
                  </span>
                </div>
                <div className="flex items-center gap-3 font-mono-num text-[12px] shrink-0 ml-3">
                  <span className="text-[var(--text-muted)] hidden sm:inline">{item.sector}</span>
                  {q && (
                    <span className="text-[var(--text-primary)]">
                      {item.ticker.endsWith('.BD')
                        ? `৳${Number(q.price).toFixed(2)}`
                        : formatPrice(q.price)}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
});

export default function LandingHero({
  onSelectTicker,
  loadingTicker,
  errorMsg,
  onOpenGuide,
  watchlist = [],
  onToggleWatchlist,
}) {
  const [sector, setSector] = useState('All');
  const [sortBy, setSortBy] = useState('default'); // 'default' | 'price' | 'change' | 'mcap'
  const [sortDir, setSortDir] = useState('desc');
  const [quotes, setQuotes] = useState({});
  const [flashMap, setFlashMap] = useState({});
  const [lastUpdated, setLastUpdated] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const prevPricesRef = useRef({});

  const loadQuotes = useCallback(async () => {
    setRefreshing(true);
    try {
      const syms = STOCK_DIRECTORY.map((s) => s.ticker);
      const res = await fetchBatchQuotes(syms);
      const incoming = res.quotes || {};
      const nextFlash = {};
      Object.entries(incoming).forEach(([sym, q]) => {
        const prev = prevPricesRef.current[sym];
        if (prev != null && q.price !== prev) {
          nextFlash[sym] = q.price > prev ? 'up' : 'down';
        }
        prevPricesRef.current[sym] = q.price;
      });
      setQuotes((prev) => ({ ...prev, ...incoming }));
      if (Object.keys(nextFlash).length > 0) {
        setFlashMap(nextFlash);
        setTimeout(() => setFlashMap({}), 950);
      }
      setLastUpdated(
        new Date().toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        })
      );
    } catch {
      // ignore transient network blip
    } finally {
      setRefreshing(false);
    }
  }, []);

  // Load all 24 live quotes on mount + auto-refresh every 15s while tab is visible
  useEffect(() => {
    loadQuotes();
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadQuotes();
      }
    }, 15_000);
    return () => clearInterval(id);
  }, [loadQuotes]);

  const handlePickTicker = useCallback(
    (sym) => {
      const clean = (sym || '').trim().toUpperCase();
      if (!clean || loadingTicker) return;
      onSelectTicker(clean);
    },
    [loadingTicker, onSelectTicker]
  );

  const toggleSort = (col) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortDir('desc');
    }
  };

  const filteredRows = useMemo(() => {
    let rows = STOCK_DIRECTORY;
    if (sector === 'Watchlist') {
      rows = rows.filter((r) => watchlist.includes(r.ticker));
    } else if (sector !== 'All') {
      rows = rows.filter((r) => r.sector === sector);
    }

    if (sortBy === 'default') return rows;

    const mul = sortDir === 'desc' ? -1 : 1;
    return [...rows].sort((a, b) => {
      const qa = quotes[a.ticker];
      const qb = quotes[b.ticker];
      if (sortBy === 'price') return ((qa?.price ?? -1) - (qb?.price ?? -1)) * mul;
      if (sortBy === 'change') return ((qa?.price_change_pct ?? -999) - (qb?.price_change_pct ?? -999)) * mul;
      if (sortBy === 'mcap') return ((qa?.market_cap ?? -1) - (qb?.market_cap ?? -1)) * mul;
      return 0;
    });
  }, [sector, watchlist, sortBy, sortDir, quotes]);

  return (
    <div className="relative overflow-hidden flex-1 flex flex-col">
      {/* Interactive 60fps Particle Scatter Canvas */}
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
                Open Access · SEC EDGAR &amp; Live Market Data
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
              Public equity filings, financials &{' '}
              <span className="italic" style={{ color: 'var(--accent)' }}>
                valuation.
              </span>
            </h1>

            <p className="mt-3 text-[15px] text-[var(--text-secondary)] leading-relaxed max-w-xl">
              Query primary Form 10-K disclosures with paragraph citations, track analyst targets and
              EPS surprises, compare peers and run 5-year DCF models, completely open, zero login.
            </p>

            {/* Isolated Zero-Lag Hero Search Desk */}
            <HeroSearchDesk
              quotes={quotes}
              loadingTicker={loadingTicker}
              onPickTicker={handlePickTicker}
            />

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
              <span className="text-[var(--text-muted)] mr-1">Popular:</span>
              {HERO_CHIPS.map((sym) => (
                <a
                  key={sym}
                  href={`/?ticker=${sym}`}
                  onMouseEnter={() => prefetchTickerOverview(sym)}
                  onClick={(e) => {
                    e.preventDefault();
                    handlePickTicker(sym);
                  }}
                  className="fn-surface fn-surface-interactive px-2.5 py-1 font-mono-num text-[12px] font-medium cursor-pointer"
                  style={{ color: 'var(--accent)' }}
                >
                  {sym}
                </a>
              ))}
            </div>
          </section>
        </ScrollReveal>

        {/* Two-Column Research Desk: Live 24-Stock Market Screener (Left) + Citation Format Specimen (Right) */}
        <section className="mt-12 pt-8 border-t border-[var(--border-subtle)] grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left (8 cols): Live 24-Stock Market Screener */}
          <ScrollReveal delay={40} className="lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2.5">
                <h2 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                  Live Coverage Index ({STOCK_DIRECTORY.length} Equities)
                </h2>
                <span
                  className="inline-flex items-center gap-1.5 font-mono-num text-[11px]"
                  style={{ color: 'var(--pos)' }}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full animate-pulse"
                    style={{ backgroundColor: 'var(--pos)' }}
                  />
                  {lastUpdated ? `Updated ${lastUpdated}` : 'Syncing live quotes...'}
                </span>
              </div>

              <button
                type="button"
                onClick={loadQuotes}
                disabled={refreshing}
                className="fn-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1 font-mono-num text-[11px] cursor-pointer"
              >
                <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} strokeWidth={1.6} />
                <span>Refresh</span>
              </button>
            </div>

            {/* Sector Filter Pills (wraps cleanly on mobile with zero clipping) */}
            <div className="flex flex-wrap items-center gap-1.5 pb-2.5">
              {SECTORS.map((sec) => {
                const active = sector === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setSector(sec)}
                    className={`shrink-0 px-2.5 py-1 rounded text-[11.5px] sm:text-[12px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'fn-btn-primary'
                        : 'fn-btn-secondary text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {sec === 'Watchlist' ? `★ Watchlist (${watchlist.length})` : sec}
                  </button>
                );
              })}
            </div>

            <div className="fn-surface overflow-x-auto max-h-[540px] overflow-y-auto">
              <table className="w-full border-collapse text-left">
                <thead className="sticky top-0 z-10" style={{ backgroundColor: 'var(--bg-surface)' }}>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] sm:text-[11.5px] text-[var(--text-muted)]">
                    <th className="py-2.5 pl-2 sm:pl-3 pr-1 font-medium w-7 sm:w-8" aria-label="Watchlist" />
                    <th className="py-2.5 px-1.5 sm:px-2 font-medium">Symbol</th>
                    <th className="py-2.5 px-2 sm:px-3 font-medium hidden xs:table-cell sm:table-cell">Company</th>
                    <th className="py-2.5 px-3 text-right font-medium hidden md:table-cell">
                      <button
                        type="button"
                        onClick={() => toggleSort('mcap')}
                        className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <span>Mkt Cap</span>
                        <ArrowDownUp className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => toggleSort('price')}
                        className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <span>Last</span>
                        <ArrowDownUp className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="py-2.5 pl-3 pr-4 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => toggleSort('change')}
                        className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <span>1D</span>
                        <ArrowDownUp className="h-3 w-3" />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[13px] text-[var(--text-muted)]">
                        No starred companies in your watchlist yet. Click any ★ to bookmark a stock.
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((row) => {
                      const q = quotes[row.ticker];
                      const isPos = (q?.price_change_pct ?? 0) >= 0;
                      const starred = watchlist.includes(row.ticker);
                      const flash = flashMap[row.ticker];
                      return (
                        <tr
                          key={row.ticker}
                          onMouseEnter={() => prefetchTickerOverview(row.ticker)}
                          onClick={() => handlePickTicker(row.ticker)}
                          className={`group hover:bg-[var(--bg-subtle)]/75 transition-colors cursor-pointer ${
                            flash === 'up' ? 'price-flash-up' : flash === 'down' ? 'price-flash-down' : ''
                          }`}
                        >
                          <td className="py-2.5 pl-3 pr-1">
                            <button
                              type="button"
                              aria-label={starred ? `Remove ${row.ticker} from watchlist` : `Add ${row.ticker} to watchlist`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleWatchlist && onToggleWatchlist(row.ticker);
                              }}
                              className="p-1 cursor-pointer"
                            >
                              <Star
                                className="h-3.5 w-3.5 transition-colors"
                                strokeWidth={1.6}
                                fill={starred ? 'var(--accent)' : 'none'}
                                style={{ color: starred ? 'var(--accent)' : 'var(--text-muted)' }}
                              />
                            </button>
                          </td>
                          <td className="py-2.5 px-1.5 sm:px-2">
                            <div className="font-mono-num text-[12.5px] sm:text-[13px] font-semibold" style={{ color: 'var(--accent)' }}>
                              {row.ticker}
                            </div>
                            <div className="sm:hidden text-[11px] text-[var(--text-secondary)] truncate max-w-[135px]">
                              {row.name}
                            </div>
                          </td>
                          <td className="py-2.5 px-2 sm:px-3 hidden sm:table-cell">
                            <div className="text-[13.5px] font-medium text-[var(--text-primary)] flex items-center gap-1">
                              <span>{row.name}</span>
                              <ArrowUpRight
                                className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 text-[var(--text-muted)] transition-opacity"
                                strokeWidth={1.6}
                              />
                            </div>
                            <div className="text-[11.5px] text-[var(--text-muted)]">{row.sector}</div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-[12.5px] text-[var(--text-secondary)] hidden md:table-cell">
                            {q?.market_cap ? formatCompactCurrency(q.market_cap, 2) : '-'}
                          </td>
                          <td className="py-2.5 px-2 sm:px-3 text-right font-mono-num text-[12.5px] sm:text-[13px] text-[var(--text-primary)] whitespace-nowrap">
                            {q
                              ? row.ticker.endsWith('.BD')
                                ? `৳${Number(q.price).toFixed(2)}`
                                : formatPrice(q.price)
                              : '-'}
                          </td>
                          <td
                            className="py-2.5 pl-1.5 sm:pl-3 pr-3 sm:pr-4 text-right font-mono-num text-[12px] sm:text-[12.5px] font-medium whitespace-nowrap"
                            style={{
                              color: q ? (isPos ? 'var(--pos)' : 'var(--neg)') : 'var(--text-muted)',
                            }}
                          >
                            {q ? formatPercent(q.price_change_pct, true, 2) : '-'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </ScrollReveal>

          {/* Right (4 cols): Editorial Specimen showing Verbatim Footnote Verification */}
          <ScrollReveal delay={100} className="lg:col-span-4 space-y-5">
            <div>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-[13px] font-medium text-[var(--text-secondary)]">
                  Citation Format
                </h2>
                <span className="font-mono-num text-[11.5px] text-[var(--text-muted)]">
                  Form 10-K · Verbatim
                </span>
              </div>

              <div className="fn-surface fn-surface-interactive p-5 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
                  <div>
                    <div className="text-[13px] font-semibold text-[var(--text-primary)]">
                      Supply &amp; Foundry Commitments
                    </div>
                    <div className="text-[12px] text-[var(--text-muted)]">
                      Every claim links to the exact paragraph
                    </div>
                  </div>
                  <span className="fn-cite-pill">Item 1A · ¶14</span>
                </div>

                <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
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
                    onClick={() => handlePickTicker('NVDA')}
                    className="hover:underline cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                  >
                    Open NVDA →
                  </button>
                </div>
              </div>
            </div>

            {/* Platform Modules Summary Card */}
            <div className="fn-surface p-5 space-y-2.5 text-[12.5px]">
              <div className="font-mono-num text-[11px] uppercase tracking-wider" style={{ color: 'var(--accent)' }}>
                Included Per Ticker
              </div>
              <ul className="space-y-2 text-[var(--text-secondary)]">
                <li className="flex justify-between">
                  <span className="text-[var(--text-primary)] font-medium">Overview &amp; XBRL</span>
                  <span className="font-mono-num text-[11.5px]">CSV Export</span>
                </li>
                <li className="flex justify-between">
                  <span className="text-[var(--text-primary)] font-medium">Form 10-K Q&amp;A</span>
                  <span className="font-mono-num text-[11.5px]">SHA-256 Cited</span>
                </li>
                <li className="flex justify-between">
                  <span className="text-[var(--text-primary)] font-medium">Peer Compare</span>
                  <span className="font-mono-num text-[11.5px]">2-Stage Parallel</span>
                </li>
                <li className="flex justify-between">
                  <span className="text-[var(--text-primary)] font-medium">DCF Valuation</span>
                  <span className="font-mono-num text-[11.5px]">5×5 Sensitivity</span>
                </li>
              </ul>
            </div>
          </ScrollReveal>
        </section>

        {/* Dedicated Windows Desktop Companion Download Section (Desktop-only, hidden on mobile/tablet) */}
        <ScrollReveal delay={160} className="mt-10 hidden lg:block">
          <section
            id="desktop-app"
            aria-labelledby="desktop-app-heading"
            className="fn-surface fn-surface-interactive p-6 sm:p-7 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6"
          >
            <div className="flex items-start gap-4 max-w-2xl">
              <div className="mt-0.5 shrink-0">
                <PrismEmblem size="h-12 w-12" />
              </div>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded font-mono-num text-[11px] border"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'var(--accent-border)',
                      color: 'var(--accent)',
                    }}
                  >
                    <Monitor className="h-3 w-3" strokeWidth={1.7} />
                    Windows Desktop Companion
                  </span>
                  <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                    ~19 MB Standalone .exe · Zero Login
                  </span>
                </div>

                <h2
                  id="desktop-app-heading"
                  className="font-editorial text-[24px] sm:text-[28px] leading-tight text-[var(--text-primary)]"
                >
                  Footnote Desktop Watcher{' '}
                  <span className="italic" style={{ color: 'var(--accent)' }}>
                    with live graphs &amp; tray alerts.
                  </span>
                </h2>

                <p className="text-[13.5px] text-[var(--text-secondary)] leading-relaxed">
                  Track US, Global and Bangladesh (DSE) equities quietly from your Windows system
                  tray with built-in 30-day trend charts, inline sparklines, native Windows 11 drop
                  notifications and Resend email alerts.
                </p>

                <div className="flex flex-wrap gap-2 pt-1 font-mono-num text-[11px] text-[var(--text-secondary)]">
                  <span className="fn-inset px-2.5 py-1">30-Day Trend Graphs</span>
                  <span className="fn-inset px-2.5 py-1">US · Global · Bangladesh DSE</span>
                  <span className="fn-inset px-2.5 py-1">Windows 11 Toast + Email</span>
                  <span className="fn-inset px-2.5 py-1">60s Background Polling</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-2.5 shrink-0 w-full lg:w-auto">
              <a
                href="https://github.com/DigontaDas/Footnote/releases/latest/download/FootnoteWatcher.exe"
                className="fn-btn-primary inline-flex items-center justify-center gap-2 px-5 py-2.5 text-[13.5px] cursor-pointer whitespace-nowrap"
              >
                <Download className="h-4 w-4" strokeWidth={1.8} />
                <span>Download for Windows (.exe)</span>
              </a>
              <a
                href="https://github.com/DigontaDas/Footnote/releases/latest"
                target="_blank"
                rel="noopener noreferrer"
                className="fn-btn-secondary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-[12px] cursor-pointer whitespace-nowrap"
              >
                <span>GitHub Releases</span>
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.7} />
              </a>
            </div>
          </section>
        </ScrollReveal>
      </main>
    </div>
  );
}
