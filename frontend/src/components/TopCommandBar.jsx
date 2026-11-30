import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Calculator,
  FileText,
  Moon,
  Search,
  SlidersHorizontal,
  Sun,
  User,
  UserCheck,
} from 'lucide-react';
import { formatPercent, formatPrice, prefetchTickerOverview } from '../lib/api';

const TABS = [
  { id: 'overview', label: 'Overview', Icon: BarChart3 },
  { id: 'copilot', label: 'Filings', Icon: FileText },
  { id: 'compare', label: 'Compare', Icon: ArrowLeftRight },
  { id: 'dcf', label: 'Valuation', Icon: Calculator },
  { id: 'admin', label: 'Admin', Icon: SlidersHorizontal },
];

const LANDING_TICKERS = ['NVDA', 'AAPL', 'MSFT', 'AMD'];

/** Static bracket mark (used in footer + favicon). */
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

/** Rotating 3D prism emblem. */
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
        <span className="prism-face prism-front" />
        <span className="prism-face prism-back" />
        <span className="prism-face prism-right" />
        <span className="prism-face prism-left" />
        <span className="prism-face prism-top" />
        <span className="prism-face prism-bottom" />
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
  authUser,
  onOpenAuth,
  onOpenGuide,
  theme,
  onToggleTheme,
  autoSyncEnabled = true,
  onToggleAutoSync,
  priceFlashDirection = null,
}) {
  const [searchInput, setSearchInput] = useState('');
  const [spotlight, setSpotlight] = useState({ x: 50, y: 50, tiltX: 0, tiltY: 0, active: false });
  const inputRef = useRef(null);
  const navRef = useRef(null);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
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
      tiltY: ((xPct - 50) / 50) * 1.2,
      tiltX: -((yPct - 50) / 50) * 1.0,
      active: true,
    });
  };

  const handleMouseLeave = () => {
    setSpotlight((prev) => ({ ...prev, tiltX: 0, tiltY: 0, active: false }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const sym = searchInput.trim().toUpperCase();
    if (sym) {
      onSelectTicker(sym);
      setSearchInput('');
      inputRef.current?.blur();
    }
  };

  const goToTab = (tabId) => {
    if (!activeTicker && tabId !== 'admin') onSelectTicker('NVDA');
    onTabChange(tabId);
  };

  const isPositive = (overview?.price_change_pct ?? 0) >= 0;
  const flashClass =
    priceFlashDirection === 'up' ? 'price-flash-up' : priceFlashDirection === 'down' ? 'price-flash-down' : '';
  const showWorkspaceTabs = Boolean(activeTicker) || activeTab === 'admin';

  return (
    <header
      ref={navRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="sticky top-0 z-40 border-b border-[var(--border-subtle)] backdrop-blur-xl"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 86%, transparent)',
        boxShadow: 'var(--shadow-header)',
        backgroundImage: spotlight.active
          ? `radial-gradient(420px circle at ${spotlight.x}% ${spotlight.y}%, var(--accent-glow), transparent 70%)`
          : undefined,
      }}
    >
      <div className="fn-horizon-line pointer-events-none absolute inset-x-0 top-0 h-px" aria-hidden="true" />

      <div
        className="max-w-[1320px] mx-auto px-3 sm:px-6 transition-transform duration-200 ease-out"
        style={{
          transform: spotlight.active
            ? `perspective(1200px) rotateX(${spotlight.tiltX}deg) rotateY(${spotlight.tiltY}deg)`
            : undefined,
        }}
      >
        {/* Row 1 */}
        <div className="min-h-14 lg:min-h-16 flex items-center justify-between gap-2 sm:gap-4 py-1.5 lg:py-0">
          {/* Brand + live quote */}
          <div className="flex items-center gap-2 sm:gap-4 min-w-0">
            <button
              type="button"
              onClick={onGoHome}
              aria-label="Footnote home"
              className="group flex items-center gap-2.5 focus-visible:outline-none cursor-pointer shrink-0"
            >
              <PrismEmblem />
              <div className="flex flex-col text-left leading-none">
                <span className="text-[13.5px] sm:text-[14.5px] font-semibold tracking-[0.18em] uppercase text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
                  Footnote
                </span>
                <span className="mt-1 font-mono-num text-[9.5px] tracking-[0.14em] uppercase text-[var(--text-muted)] hidden md:block">
                  Filings · Financials · Valuation
                </span>
              </div>
            </button>

            {activeTicker && (
              <div className="hidden sm:flex items-center gap-3 min-w-0">
                <div className="h-5 w-px bg-[var(--border-subtle)]" aria-hidden="true" />
                {loadingOverview ? (
                  <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded fn-inset">
                    <span className="w-1.5 h-1.5 rounded-full animate-ping" style={{ backgroundColor: 'var(--accent)' }} />
                    <span className="font-mono-num text-[12px] text-[var(--text-muted)]">{activeTicker}...</span>
                  </div>
                ) : overview ? (
                  <div className="flex items-center gap-1.5 min-w-0">
                    <div
                      className={`inline-flex items-center gap-2 px-2.5 py-1 rounded border ${flashClass}`}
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
                    </div>

                    {onToggleAutoSync && (
                      <button
                        type="button"
                        onClick={onToggleAutoSync}
                        title={autoSyncEnabled ? 'Quote refreshes every 15s (click to pause)' : 'Quote refresh paused (click to resume)'}
                        className="hidden 2xl:inline-flex items-center gap-1.5 px-2 py-1 rounded fn-btn-secondary font-mono-num text-[10.5px] uppercase tracking-wider cursor-pointer"
                        style={{ color: autoSyncEnabled ? 'var(--pos)' : 'var(--text-muted)' }}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${autoSyncEnabled ? 'animate-pulse' : ''}`}
                          style={{ backgroundColor: autoSyncEnabled ? 'var(--pos)' : 'var(--text-muted)' }}
                        />
                        <span>{autoSyncEnabled ? 'Live' : 'Paused'}</span>
                      </button>
                    )}
                  </div>
                ) : null}
              </div>
            )}
          </div>

          {/* Search (md+) */}
          <form onSubmit={handleSubmit} className="hidden md:block flex-1 max-w-xs lg:max-w-sm">
            <label htmlFor="ticker-search" className="sr-only">
              Search ticker
            </label>
            <div className="flex items-center fn-inset px-3 py-1.5 focus-within:border-[var(--accent-border)] transition-colors">
              <Search className="h-3.5 w-3.5 text-[var(--text-muted)] mr-2 shrink-0" strokeWidth={1.6} />
              <input
                ref={inputRef}
                id="ticker-search"
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value.toUpperCase())}
                placeholder="Search ticker (NVDA, AAPL, COST)..."
                className="w-full bg-transparent border-0 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              <kbd className="hidden lg:inline ml-2 px-1.5 py-0.5 rounded text-[11px] font-mono-num text-[var(--text-muted)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] shrink-0">
                ⌘K
              </kbd>
            </div>
          </form>

          {/* Tabs + actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {showWorkspaceTabs ? (
              <nav aria-label="Workspace navigation" className="hidden xl:flex items-stretch h-16 mr-2">
                <div role="tablist" className="flex items-stretch gap-4">
                  {TABS.map(({ id, label, Icon }) => {
                    const active = activeTab === id;
                    return (
                      <button
                        key={id}
                        role="tab"
                        type="button"
                        aria-selected={active}
                        onClick={() => goToTab(id)}
                        className={`group inline-flex items-center gap-1.5 border-b-2 text-[13px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                          active
                            ? 'border-[var(--accent)] text-[var(--text-primary)]'
                            : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <Icon
                          className="h-3.5 w-3.5"
                          strokeWidth={1.6}
                          style={{ color: active ? 'var(--accent)' : undefined }}
                        />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </nav>
            ) : (
              <div className="hidden lg:flex items-center gap-1.5 mr-1">
                {LANDING_TICKERS.map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    onMouseEnter={() => prefetchTickerOverview(sym)}
                    onClick={() => onSelectTicker(sym)}
                    className="fn-btn-secondary px-2 py-1 font-mono-num text-[12px] cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                  >
                    {sym}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={onOpenGuide}
              title="How to use Footnote"
              className="fn-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12.5px] cursor-pointer"
            >
              <BookOpen className="h-3.5 w-3.5" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
              <span className="hidden sm:inline">Guide</span>
            </button>

            {!showWorkspaceTabs && (
              <button
                type="button"
                onClick={() => onTabChange('admin')}
                title="Admin console"
                className="fn-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12.5px] cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
                <span className="hidden sm:inline">Admin</span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
              className="fn-btn-secondary inline-flex items-center justify-center h-8 w-8 cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="h-3.5 w-3.5" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
              ) : (
                <Moon className="h-3.5 w-3.5" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenAuth}
              title={authUser ? `Signed in as ${authUser.email}` : 'Sign in (optional)'}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-[12.5px] cursor-pointer ${
                authUser ? 'fn-btn-secondary' : 'fn-btn-primary'
              }`}
            >
              {authUser ? (
                <UserCheck className="h-3.5 w-3.5" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
              ) : (
                <User className="h-3.5 w-3.5" strokeWidth={1.6} />
              )}
              <span className="truncate max-w-[84px]">
                {authUser ? authUser.display_name.split(' ')[0] : 'Sign in'}
              </span>
            </button>
          </div>
        </div>

        {/* Row 2: mobile quote + search */}
        <div className="md:hidden pb-2 space-y-1.5">
          {activeTicker && overview && (
            <div className="sm:hidden flex items-center justify-between px-2.5 py-1 rounded fn-inset">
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
          <form onSubmit={handleSubmit}>
            <div className="flex items-center fn-inset px-3 py-1.5 focus-within:border-[var(--accent-border)]">
              <Search className="h-3.5 w-3.5 text-[var(--text-muted)] mr-2 shrink-0" strokeWidth={1.6} />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value.toUpperCase())}
                placeholder="Search US ticker (NVDA, AAPL, AMD)..."
                className="w-full bg-transparent border-0 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              <button
                type="submit"
                className="px-2 py-0.5 rounded font-mono-num text-[11px] border"
                style={{ color: 'var(--accent)', borderColor: 'var(--accent-border)', background: 'var(--accent-soft)' }}
              >
                Go
              </button>
            </div>
          </form>
        </div>

        {/* Row 3: mobile/tablet tab strip */}
        {showWorkspaceTabs && (
          <nav
            aria-label="Mobile workspace navigation"
            className="xl:hidden flex items-center gap-1 overflow-x-auto no-scrollbar border-t border-[var(--border-subtle)] pt-1"
          >
            {TABS.map(({ id, label, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => goToTab(id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2.5 border-b-2 text-[12.5px] font-medium whitespace-nowrap transition-colors shrink-0 cursor-pointer ${
                    active
                      ? 'border-[var(--accent)] text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={1.6} style={{ color: active ? 'var(--accent)' : undefined }} />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
        )}
      </div>
    </header>
  );
}
