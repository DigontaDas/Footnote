import React, { useEffect, useRef, useState } from 'react';
import { formatPercent, formatPrice } from '../lib/api';

const TABS = [
  { id: 'overview', label: 'Overview', icon: 'monitoring' },
  { id: 'copilot', label: 'Filing Copilot', icon: 'auto_awesome' },
  { id: 'compare', label: 'Peer Compare', icon: 'compare_arrows' },
  { id: 'dcf', label: 'DCF Lab', icon: 'calculate' },
];

const LANDING_TICKERS = ['NVDA', 'AAPL', 'MSFT', 'TSLA', 'AMD'];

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
  autoSyncEnabled = true,
  onToggleAutoSync,
  priceFlashDirection = null, // 'up' | 'down' | null
}) {
  const [searchInput, setSearchInput] = useState('');
  const [spotlight, setSpotlight] = useState({ x: 50, y: 50, tiltX: 0, tiltY: 0, active: false });
  const inputRef = useRef(null);
  const navRef = useRef(null);

  // Support ⌘K / Ctrl+K shortcut to focus ticker search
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
    const rect = navRef.current?.getBoundingClientRect();
    if (!rect) return;
    const xPct = ((e.clientX - rect.left) / rect.width) * 100;
    const yPct = ((e.clientY - rect.top) / rect.height) * 100;
    const tiltY = ((xPct - 50) / 50) * 1.4;
    const tiltX = -((yPct - 50) / 50) * 1.2;
    setSpotlight({ x: xPct, y: yPct, tiltX, tiltY, active: true });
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

  const isPositive = (overview?.price_change_pct ?? 0) >= 0;
  const flashClass =
    priceFlashDirection === 'up'
      ? 'price-flash-up'
      : priceFlashDirection === 'down'
      ? 'price-flash-down'
      : '';

  return (
    <header
      ref={navRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="sticky top-0 z-40 border-b border-white/10 bg-[#0A0C11]/82 backdrop-blur-xl shadow-[0_12px_36px_rgba(0,0,0,0.68)]"
      style={{
        backgroundImage: spotlight.active
          ? `radial-gradient(420px circle at ${spotlight.x}% ${spotlight.y}%, rgba(212, 175, 55, 0.10), transparent 70%)`
          : undefined,
      }}
    >
      {/* Specular top hairline catchlight */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-warm-gold/45 to-transparent"
        aria-hidden="true"
      />

      <div
        className="max-w-[1360px] mx-auto px-4 sm:px-gutter-xl min-h-16 flex flex-wrap lg:flex-nowrap items-center justify-between gap-gutter-md lg:gap-gutter-lg py-2 lg:py-0 transition-transform duration-200 ease-out"
        style={{
          transform: `perspective(1200px) rotateX(${spotlight.tiltX}deg) rotateY(${spotlight.tiltY}deg)`,
        }}
      >
        {/* Left: 3D Gyroscopic Gold Monolith Emblem + Wordmark + Live Price Pill */}
        <div className="flex items-center gap-gutter-md shrink-0">
          <button
            type="button"
            onClick={onGoHome}
            aria-label="Footnote Home"
            className="group flex items-center gap-3 focus-visible:outline-none cursor-pointer"
          >
            <div className="scene-3d flex h-8 w-8 items-center justify-center rounded-md border border-warm-gold/35 bg-gold-tint/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]">
              <div className="prism-cube" aria-hidden="true">
                <span className="prism-face prism-front" />
                <span className="prism-face prism-back" />
                <span className="prism-face prism-right" />
                <span className="prism-face prism-left" />
                <span className="prism-face prism-top" />
                <span className="prism-face prism-bottom" />
              </div>
            </div>
            <div className="flex flex-col text-left">
              <span className="font-headline text-headline-sm tracking-[0.2em] text-crisp-off-white uppercase group-hover:text-warm-gold transition-colors">
                FOOTNOTE
              </span>
              <span className="font-mono text-[9px] tracking-widest text-muted-slate uppercase hidden sm:block">
                SEC 10-K · DCF TERMINAL
              </span>
            </div>
          </button>

          {activeTicker && (
            <>
              <div className="h-5 w-px bg-hairline-border" aria-hidden="true" />

              {/* Live Price Pill + Auto-Sync Indicator */}
              {loadingOverview ? (
                <div className="inline-flex items-center gap-gutter-sm px-gutter-sm py-gutter-xs rounded-sm glass-well">
                  <span className="w-1.5 h-1.5 rounded-full bg-warm-gold animate-ping" />
                  <span className="font-mono text-mono-sm text-muted-slate tabular-nums">
                    Loading {activeTicker}...
                  </span>
                </div>
              ) : overview ? (
                <div className="flex items-center gap-1.5">
                  <div
                    className={`inline-flex items-center gap-gutter-sm px-2.5 py-1 rounded-sm border border-white/10 shadow-inner transition-all ${
                      isPositive ? 'bg-emerald-tint/90' : 'bg-crimson-tint/90'
                    } ${flashClass}`}
                  >
                    <span className="font-mono text-mono-sm text-crisp-off-white font-semibold tabular-nums">
                      {overview.ticker}
                    </span>
                    <span className="font-mono text-mono-sm text-crisp-off-white tabular-nums">
                      {formatPrice(overview.price)}
                    </span>
                    <span
                      className={`font-mono text-mono-sm tabular-nums ${
                        isPositive ? 'text-emerald' : 'text-crimson'
                      }`}
                    >
                      {formatPercent(overview.price_change_pct, true, 1)}
                    </span>
                  </div>

                  {onToggleAutoSync && (
                    <button
                      type="button"
                      onClick={onToggleAutoSync}
                      title={
                        autoSyncEnabled
                          ? 'Live 15s quote auto-update active (click to pause)'
                          : 'Live quote auto-update paused (click to resume)'
                      }
                      className={`hidden xl:inline-flex items-center gap-1.5 px-2 py-1 rounded-sm border font-mono text-[10px] uppercase tracking-wider transition-colors cursor-pointer ${
                        autoSyncEnabled
                          ? 'border-emerald/40 bg-emerald-tint/60 text-emerald'
                          : 'border-hairline-border bg-elevated-charcoal text-muted-slate'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          autoSyncEnabled ? 'bg-emerald animate-pulse' : 'bg-muted-slate'
                        }`}
                      />
                      <span>{autoSyncEnabled ? 'LIVE' : 'PAUSED'}</span>
                    </button>
                  )}
                </div>
              ) : null}
            </>
          )}
        </div>

        {/* Center: Glossy Glass Command-Style Ticker Search Bar */}
        <form onSubmit={handleSubmit} className="flex-1 max-w-md min-w-[200px]">
          <label htmlFor="ticker-search" className="sr-only">
            Search ticker or company
          </label>
          <div className="relative flex items-center glass-well rounded-[6px] px-gutter-md py-1 focus-within:border-warm-gold/80 focus-within:shadow-[0_0_18px_rgba(212,175,55,0.18)] transition-all duration-150">
            <span
              className="material-symbols-outlined text-[16px] text-muted-slate mr-gutter-sm"
              aria-hidden="true"
            >
              search
            </span>
            <input
              ref={inputRef}
              id="ticker-search"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value.toUpperCase())}
              placeholder="Search ticker (NVDA, AAPL, MSFT, AMD)..."
              className="w-full bg-transparent border-0 py-1 text-body-sm text-crisp-off-white placeholder:text-muted-slate focus:outline-none font-body"
            />
            <kbd className="ml-gutter-sm px-1.5 py-0.5 rounded-sm bg-surface-subtle/90 border border-white/10 font-mono text-mono-sm text-muted-slate shrink-0">
              ⌘K
            </kbd>
          </div>
        </form>

        {/* Right: Workspace 3D Depth Tabs (or Quick Ticker Chips on Landing) + Analyst Session */}
        <nav
          aria-label="Primary terminal navigation"
          className="shrink-0 self-stretch flex items-center overflow-x-auto"
        >
          {activeTicker ? (
            <div role="tablist" aria-label="Terminal sections" className="flex items-stretch gap-5 h-full">
              {TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() => onTabChange(tab.id)}
                    className={`group relative inline-flex items-center gap-1.5 h-12 lg:h-16 border-b-2 font-body text-label-lg whitespace-nowrap transition-all duration-150 focus-visible:outline-none cursor-pointer ${
                      active
                        ? 'border-warm-gold text-crisp-off-white'
                        : 'border-transparent text-muted-slate hover:text-crisp-off-white'
                    }`}
                  >
                    <span
                      className={`material-symbols-outlined text-[15px] transition-transform duration-200 ${
                        active ? 'text-warm-gold scale-110' : 'text-muted-slate group-hover:text-warm-gold/80'
                      }`}
                      aria-hidden="true"
                    >
                      {tab.icon}
                    </span>
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="hidden md:flex items-center gap-1.5">
              <span className="font-mono text-[10px] uppercase tracking-wider text-muted-slate mr-1">
                Hot:
              </span>
              {LANDING_TICKERS.slice(0, 4).map((sym) => (
                <button
                  key={sym}
                  type="button"
                  onClick={() => onSelectTicker(sym)}
                  className="px-2 py-1 rounded-sm glass-card font-mono text-mono-sm text-warm-gold hover:border-warm-gold cursor-pointer"
                >
                  {sym}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center pl-gutter-md ml-gutter-md border-l border-white/10">
            <button
              type="button"
              onClick={onOpenAuth}
              title={authUser ? `Signed in as ${authUser.email}` : 'Optional Analyst Session'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border font-mono text-mono-sm transition-all cursor-pointer ${
                authUser
                  ? 'bg-gold-tint/90 border-warm-gold text-warm-gold shadow-[0_0_14px_rgba(212,175,55,0.22)]'
                  : 'glass-card text-crisp-off-white hover:border-warm-gold hover:text-warm-gold'
              }`}
            >
              <span className="material-symbols-outlined text-[14px] text-warm-gold" aria-hidden="true">
                {authUser ? 'verified_user' : 'person'}
              </span>
              <span>
                {authUser
                  ? authUser.display_name.split(' ')[0]
                  : activeTicker
                  ? 'Analyst'
                  : 'Analyst Sign In'}
              </span>
            </button>
          </div>
        </nav>
      </div>
    </header>
  );
}
