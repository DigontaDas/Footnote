import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Menu,
  Moon,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { formatPercent, formatPrice, prefetchTickerOverview, searchGlobalStocks } from '../lib/api';
import { searchStockDirectory } from '../lib/stocks';

const TABS = [
  { id: 'home', label: 'Home' },
  { id: 'overview', label: 'Financials' },
  { id: 'copilot', label: 'Filings' },
  { id: 'compare', label: 'Compare' },
  { id: 'dcf', label: 'Valuation' },
];

/** Static bracket mark (used in favicon). */
export function FootnoteMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
      <rect width="24" height="24" rx="5" fill="var(--btn-primary-bg)" />
      <path
        d="M8.5 7.5H6.75V16.5H8.5M15.5 7.5H17.25V16.5H15.5"
        stroke="var(--btn-primary-fg)"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12.35 9.25V14.75M10.85 10.4L12.35 9.25"
        stroke="var(--btn-primary-fg)"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CubeFaceGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-3.5 w-3.5" aria-hidden="true">
      <path
        d="M8 6.5H6V17.5H8M16 6.5H18V17.5H16"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12.4 8.5V15.5M10.4 10L12.4 8.5M10.4 15.5H14.4"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Unified 3D Footnote Cube emblem (matches the [1] cube favicon). */
export function PrismEmblem({ size = 'h-8 w-8' }) {
  return (
    <div
      className={`scene-3d flex ${size} items-center justify-center rounded-md border shrink-0`}
      style={{
        borderColor: 'var(--accent-border)',
        background: 'var(--accent-soft)',
        boxShadow: 'inset 0 1px 0 var(--glass-highlight)',
      }}
    >
      <div className="prism-cube" aria-hidden="true">
        <span className="prism-face prism-front"><CubeFaceGlyph /></span>
        <span className="prism-face prism-back"><CubeFaceGlyph /></span>
        <span className="prism-face prism-right"><CubeFaceGlyph /></span>
        <span className="prism-face prism-left"><CubeFaceGlyph /></span>
        <span className="prism-face prism-top"><CubeFaceGlyph /></span>
        <span className="prism-face prism-bottom"><CubeFaceGlyph /></span>
      </div>
    </div>
  );
}

export default function TopCommandBar({
  activeTicker,
  overview,
  activeTab,
  onTabChange,
  onSelectTicker,
  onGoHome,
  loadingOverview,
  theme,
  onToggleTheme,
  onOpenAlerts,
  autoSyncEnabled = true,
  onToggleAutoSync,
  priceFlashDirection = null,
}) {
  const [searchInput, setSearchInput] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [remoteResults, setRemoteResults] = useState([]);
  const [spotlight, setSpotlight] = useState({ x: 50, y: 50, tiltX: 0, tiltY: 0, active: false });
  const inputRef = useRef(null);
  const navRef = useRef(null);

  const localSuggestions = useMemo(() => searchStockDirectory(searchInput, 6), [searchInput]);

  useEffect(() => {
    const q = searchInput.trim();
    if (q.length < 2) {
      setRemoteResults([]);
      return undefined;
    }
    // Skip unnecessary network round-trip on 2-char queries when 0ms local index already has 4+ strong matches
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
  }, [searchInput, localSuggestions.length]);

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

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
      if (e.key === 'Escape') {
        setSearchFocused(false);
        inputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleMouseMove = (e) => {
    if (window.matchMedia && window.matchMedia('(hover: none)').matches) return;
    const rect = navRef.current?.getBoundingClientRect();
    if (!rect) return;
    const xPct = ((e.clientX - rect.left) / rect.width) * 100;
    const yPct = ((e.clientY - rect.top) / rect.height) * 100;
    setSpotlight({
      x: xPct,
      y: yPct,
      tiltY: ((xPct - 50) / 50) * 1.1,
      tiltX: -((yPct - 50) / 50) * 0.9,
      active: true,
    });
  };

  const handleMouseLeave = () => {
    setSpotlight((prev) => ({ ...prev, tiltX: 0, tiltY: 0, active: false }));
  };

  const pickTicker = (sym) => {
    const clean = (sym || '').trim().toUpperCase();
    if (!clean) return;
    onSelectTicker(clean);
    setSearchInput('');
    setSearchFocused(false);
    inputRef.current?.blur();
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const raw = searchInput.trim();
    if (!raw) return;
    if (suggestions.length > 0) {
      const exact = suggestions.find((s) => s.ticker.toUpperCase() === raw.toUpperCase());
      pickTicker(exact ? exact.ticker : suggestions[0].ticker);
    } else {
      pickTicker(raw);
    }
  };

  const goToTab = (tabId) => {
    if (tabId === 'home') {
      onGoHome();
      return;
    }
    if (!activeTicker && tabId !== 'admin') onSelectTicker('NVDA');
    onTabChange(tabId);
  };

  const isPositive = (overview?.price_change_pct ?? 0) >= 0;
  const flashClass =
    priceFlashDirection === 'up' ? 'price-flash-up' : priceFlashDirection === 'down' ? 'price-flash-down' : '';
  const isWorkspaceActive = Boolean(activeTicker);

  return (
    <header
      ref={navRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="sticky top-0 z-40 border-b border-[var(--border-subtle)] backdrop-blur-xl"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 88%, transparent)',
        boxShadow: 'var(--shadow-header)',
        backgroundImage: spotlight.active
          ? `radial-gradient(420px circle at ${spotlight.x}% ${spotlight.y}%, var(--accent-glow), transparent 70%)`
          : undefined,
      }}
    >
      <div className="fn-horizon-line pointer-events-none absolute inset-x-0 top-0 h-px" aria-hidden="true" />

      <div
        className="max-w-[1320px] mx-auto px-4 sm:px-6 transition-transform duration-200 ease-out"
        style={{
          transform: spotlight.active
            ? `perspective(1200px) rotateX(${spotlight.tiltX}deg) rotateY(${spotlight.tiltY}deg)`
            : undefined,
        }}
      >
        {/* Main 56px Row */}
        <div className="h-14 flex items-center justify-between gap-4">
          {/* Left: 3D Prism Brand + Active Ticker Pill */}
          <div className="flex items-center gap-3.5 min-w-0 shrink-0">
            <button
              type="button"
              onClick={onGoHome}
              aria-label="Footnote home"
              className="group flex items-center gap-2.5 focus-visible:outline-none cursor-pointer shrink-0"
            >
              <PrismEmblem size="h-7 w-7" />
              <span className="text-[14px] font-semibold tracking-[0.16em] uppercase text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
                Footnote
              </span>
            </button>

            {activeTicker && (
              <div className="hidden sm:flex items-center gap-2.5 pl-3.5 border-l border-[var(--border-subtle)]">
                {loadingOverview ? (
                  <span className="font-mono-num text-[12px] text-[var(--text-muted)]">
                    {activeTicker}...
                  </span>
                ) : overview ? (
                  <button
                    type="button"
                    onClick={onToggleAutoSync}
                    title={
                      autoSyncEnabled
                        ? 'Live 15s quote updates active (click to pause)'
                        : 'Live quote updates paused (click to resume)'
                    }
                    className={`inline-flex items-center gap-2 px-2.5 py-1 rounded border cursor-pointer ${flashClass}`}
                    style={{
                      backgroundColor: isPositive ? 'var(--pos-soft)' : 'var(--neg-soft)',
                      borderColor: isPositive ? 'var(--pos-border)' : 'var(--neg-border)',
                    }}
                  >
                    <span className="font-mono-num text-[12.5px] font-semibold text-[var(--text-primary)]">
                      {overview.ticker}
                    </span>
                    <span className="font-mono-num text-[12.5px] text-[var(--text-primary)]">
                      {formatPrice(overview.price)}
                    </span>
                    <span
                      className="font-mono-num text-[12px] font-medium"
                      style={{ color: isPositive ? 'var(--pos)' : 'var(--neg)' }}
                    >
                      {formatPercent(overview.price_change_pct, true, 2)}
                    </span>
                  </button>
                ) : null}
              </div>
            )}
          </div>

          {/* Center: Clean Search Bar with Autocomplete (md+) */}
          <div className="hidden md:block relative flex-1 max-w-sm">
            <form onSubmit={handleSubmit}>
              <label htmlFor="ticker-search" className="sr-only">
                Search any company worldwide
              </label>
              <div className="flex items-center fn-inset px-3 py-1.5 focus-within:border-[var(--accent-border)] transition-colors">
                <Search className="h-3.5 w-3.5 text-[var(--text-muted)] mr-2 shrink-0" strokeWidth={1.6} />
                <input
                  ref={inputRef}
                  id="ticker-search"
                  type="text"
                  autoComplete="off"
                  value={searchInput}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setTimeout(() => setSearchFocused(false), 160)}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search any company (NVDA, Grameenphone, Toyota)..."
                  className="w-full bg-transparent border-0 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
                <kbd className="hidden lg:inline ml-2 px-1.5 py-0.5 rounded text-[10.5px] font-mono-num text-[var(--text-muted)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] shrink-0">
                  ⌘K
                </kbd>
              </div>
            </form>

            {searchFocused && suggestions.length > 0 && (
              <div
                className="absolute left-0 right-0 top-full mt-1.5 z-50 fn-surface py-1 overflow-hidden"
                style={{ boxShadow: 'var(--shadow-pop)' }}
              >
                {suggestions.map((item) => (
                  <button
                    key={item.ticker}
                    type="button"
                    onMouseEnter={() => prefetchTickerOverview(item.ticker)}
                    onMouseDown={() => pickTicker(item.ticker)}
                    className="w-full px-3 py-2 flex items-center justify-between text-left hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="font-mono-num text-[11.5px] font-semibold px-1.5 py-0.5 rounded fn-inset shrink-0 whitespace-nowrap"
                        style={{ color: 'var(--accent)' }}
                      >
                        {item.ticker}
                      </span>
                      <span className="text-[13px] text-[var(--text-primary)] truncate">
                        {item.name}
                      </span>
                    </div>
                    <span className="text-[11px] text-[var(--text-muted)] ml-2 shrink-0">
                      {item.sector}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right: Always-Visible Clean Nav Tabs + Theme Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <nav aria-label="Workspace navigation" className="hidden lg:flex items-stretch h-14 mr-3">
              <div role="tablist" className="flex items-stretch gap-5">
                {TABS.map(({ id, label }) => {
                  const active = id === 'home' ? !isWorkspaceActive && activeTab !== 'admin' : isWorkspaceActive && activeTab === id;
                  return (
                    <button
                      key={id}
                      role="tab"
                      type="button"
                      aria-selected={active}
                      onClick={() => goToTab(id)}
                      className={`inline-flex items-center border-b-2 text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'border-[var(--accent)] text-[var(--text-primary)]'
                          : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </nav>

            {onOpenAlerts && (
              <button
                type="button"
                onClick={onOpenAlerts}
                aria-label="Watchlist & Alerts"
                title="Watchlist & Background Alerts"
                className="fn-btn-secondary relative inline-flex items-center justify-center h-8 w-8 cursor-pointer"
              >
                <Bell className="h-3.5 w-3.5" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
                <span
                  className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: 'var(--pos)' }}
                  aria-hidden="true"
                />
              </button>
            )}

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="fn-btn-secondary inline-flex items-center justify-center h-8 w-8 cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="h-3.5 w-3.5" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
              ) : (
                <Moon className="h-3.5 w-3.5" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
              )}
            </button>

            {/* Mobile / Tablet Hamburger Button (< lg) */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="lg:hidden fn-btn-secondary inline-flex items-center justify-center h-8 w-8 cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4 text-[var(--text-primary)]" strokeWidth={1.8} />
              ) : (
                <Menu className="h-4 w-4 text-[var(--text-primary)]" strokeWidth={1.8} />
              )}
            </button>
          </div>
        </div>

        {/* Sleek Collapsible Mobile Hamburger Menu (< lg) */}
        {mobileMenuOpen && (
          <div className="lg:hidden pb-4 pt-2 border-t border-[var(--border-subtle)] space-y-3 fn-section-enter">
            {activeTicker && overview && (
              <div className="sm:hidden flex items-center justify-between px-3 py-1.5 rounded fn-inset">
                <div className="flex items-center gap-2 font-mono-num text-[12px]">
                  <span className="font-semibold" style={{ color: 'var(--accent)' }}>
                    {overview.ticker}
                  </span>
                  <span className="text-[var(--text-primary)]">{formatPrice(overview.price)}</span>
                  <span style={{ color: isPositive ? 'var(--pos)' : 'var(--neg)' }}>
                    {formatPercent(overview.price_change_pct, true, 2)}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 font-mono-num text-[10.5px]" style={{ color: 'var(--pos)' }}>
                  <span className="h-1.5 w-1.5 rounded-full animate-pulse" style={{ backgroundColor: 'var(--pos)' }} />
                  Live
                </span>
              </div>
            )}

            <div className="md:hidden space-y-1.5">
              <form
                onSubmit={(e) => {
                  handleSubmit(e);
                  setMobileMenuOpen(false);
                }}
              >
                <div className="flex items-center fn-inset px-3 py-2 focus-within:border-[var(--accent-border)]">
                  <Search className="h-3.5 w-3.5 text-[var(--text-muted)] mr-2 shrink-0" strokeWidth={1.6} />
                  <input
                    type="text"
                    autoComplete="off"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search any company (NVDA, Grameenphone, Toyota)..."
                    className="w-full bg-transparent border-0 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-0.5 rounded font-mono-num text-[11px] border cursor-pointer"
                    style={{ color: 'var(--accent)', borderColor: 'var(--accent-border)', background: 'var(--accent-soft)' }}
                  >
                    Go
                  </button>
                </div>
              </form>

              {searchInput.trim().length > 0 && suggestions.length > 0 && (
                <div className="fn-surface py-1 divide-y divide-[var(--border-subtle)] max-h-60 overflow-y-auto">
                  {suggestions.slice(0, 6).map((item) => (
                    <button
                      key={item.ticker}
                      type="button"
                      onClick={() => {
                        pickTicker(item.ticker);
                        setMobileMenuOpen(false);
                      }}
                      className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left active:bg-[var(--bg-subtle)] cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="font-mono-num text-[11.5px] font-semibold px-1.5 py-0.5 rounded fn-inset shrink-0 whitespace-nowrap"
                          style={{ color: 'var(--accent)' }}
                        >
                          {item.ticker}
                        </span>
                        <span className="text-[13px] text-[var(--text-primary)] truncate">
                          {item.name}
                        </span>
                      </div>
                      <span className="text-[10.5px] text-[var(--text-muted)] shrink-0">
                        {item.sector}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <nav aria-label="Mobile workspace navigation" className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {TABS.map(({ id, label }) => {
                const active = id === 'home' ? !isWorkspaceActive && activeTab !== 'admin' : isWorkspaceActive && activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      goToTab(id);
                      setMobileMenuOpen(false);
                    }}
                    className={`px-3 py-2 rounded text-[13px] font-medium text-left sm:text-center transition-all cursor-pointer ${
                      active
                        ? 'fn-btn-primary'
                        : 'fn-btn-secondary text-[var(--text-secondary)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </nav>
          </div>
        )}
      </div>
    </header>
  );
}
