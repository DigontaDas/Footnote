import React, { useEffect, useRef, useState } from 'react';
import { formatPercent, formatPrice, prefetchTickerOverview } from '../lib/api';

const TABS = [
  { id: 'overview', label: 'Overview', icon: 'monitoring' },
  { id: 'copilot', label: 'Filing Copilot', icon: 'auto_awesome' },
  { id: 'compare', label: 'Peer Compare', icon: 'compare_arrows' },
  { id: 'dcf', label: 'DCF Lab', icon: 'calculate' },
  { id: 'admin', label: 'Admin', icon: 'admin_panel_settings' },
];

const LANDING_TICKERS = ['NVDA', 'AAPL', 'MSFT', 'AMD'];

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
    const tiltY = ((xPct - 50) / 50) * 1.3;
    const tiltX = -((yPct - 50) / 50) * 1.1;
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

  const showWorkspaceTabs = Boolean(activeTicker) || activeTab === 'admin';

  return (
    <header
      ref={navRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="sticky top-0 z-40 border-b border-white/10 bg-[#0A0C11]/85 backdrop-blur-xl shadow-[0_12px_36px_rgba(0,0,0,0.68)]"
      style={{
        backgroundImage: spotlight.active
          ? `radial-gradient(420px circle at ${spotlight.x}% ${spotlight.y}%, rgba(212, 175, 55, 0.10), transparent 70%)`
          : undefined,
      }}
    >
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-warm-gold/45 to-transparent"
        aria-hidden="true"
      />

      <div
        className="max-w-[1360px] mx-auto px-3 sm:px-gutter-xl transition-transform duration-200 ease-out"
        style={{
          transform: spotlight.active
            ? `perspective(1200px) rotateX(${spotlight.tiltX}deg) rotateY(${spotlight.tiltY}deg)`
            : undefined,
        }}
      >
        {/* Row 1: Brand + Live Price Pill + Search (Desktop) + Actions */}
        <div className="min-h-14 lg:min-h-16 flex items-center justify-between gap-2 sm:gap-gutter-md py-1.5 lg:py-0">
          {/* Left: 3D Gyroscopic Gold Monolith Emblem + Live Price Pill */}
          <div className="flex items-center gap-2 sm:gap-gutter-md min-w-0">
            <button
              type="button"
              onClick={onGoHome}
              aria-label="Footnote Home"
              className="group flex items-center gap-2.5 focus-visible:outline-none cursor-pointer shrink-0"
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
                <span className="font-headline text-sm sm:text-headline-sm tracking-[0.18em] text-crisp-off-white uppercase group-hover:text-warm-gold transition-colors">
                  FOOTNOTE
                </span>
                <span className="font-mono text-[9px] tracking-widest text-muted-slate uppercase hidden md:block">
                  SEC 10-K · DCF TERMINAL
                </span>
              </div>
            </button>

            {activeTicker && (
              <div className="hidden sm:flex items-center gap-gutter-md min-w-0">
                <div className="h-5 w-px bg-hairline-border" aria-hidden="true" />
                {loadingOverview ? (
                  <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-sm glass-well">
                    <span className="w-1.5 h-1.5 rounded-full bg-warm-gold animate-ping" />
                    <span className="font-mono text-mono-sm text-muted-slate tabular-nums">
                      {activeTicker}...
                    </span>
                  </div>
                ) : overview ? (
                  <div className="flex items-center gap-1.5 min-w-0">
                    <div
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm border border-white/10 shadow-inner transition-all ${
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
                        className={`hidden 2xl:inline-flex items-center gap-1.5 px-2 py-1 rounded-sm border font-mono text-[10px] uppercase tracking-wider transition-colors cursor-pointer ${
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
              </div>
            )}
          </div>

          {/* Center Search Bar (Desktop & Tablet >= md) */}
          <form onSubmit={handleSubmit} className="hidden md:block flex-1 max-w-xs lg:max-w-sm">
            <label htmlFor="ticker-search" className="sr-only">
              Search ticker or company
            </label>
            <div className="relative flex items-center glass-well rounded-[6px] px-3 py-1 focus-within:border-warm-gold/80 focus-within:shadow-[0_0_18px_rgba(212,175,55,0.18)] transition-all duration-150">
              <span
                className="material-symbols-outlined text-[16px] text-muted-slate mr-2"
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
                placeholder="Search ticker (NVDA, AAPL, MSFT)..."
                className="w-full bg-transparent border-0 py-1 text-body-sm text-crisp-off-white placeholder:text-muted-slate focus:outline-none font-body"
              />
              <kbd className="hidden lg:inline ml-2 px-1.5 py-0.5 rounded-sm bg-surface-subtle/90 border border-white/10 font-mono text-mono-sm text-muted-slate shrink-0">
                ⌘K
              </kbd>
            </div>
          </form>

          {/* Right: Desktop Tabs + Utility Buttons (Guide, Admin, Analyst) */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {showWorkspaceTabs ? (
              <nav
                aria-label="Primary terminal navigation"
                className="hidden xl:flex items-stretch h-16 mr-2"
              >
                <div role="tablist" aria-label="Terminal sections" className="flex items-stretch gap-4">
                  {TABS.map((tab) => {
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        role="tab"
                        type="button"
                        aria-selected={active}
                        onClick={() => {
                          if (!activeTicker && tab.id !== 'admin') {
                            onSelectTicker('NVDA');
                          }
                          onTabChange(tab.id);
                        }}
                        className={`group inline-flex items-center gap-1.5 border-b-2 font-body text-label-lg whitespace-nowrap transition-all duration-150 focus-visible:outline-none cursor-pointer ${
                          active
                            ? 'border-warm-gold text-crisp-off-white'
                            : 'border-transparent text-muted-slate hover:text-crisp-off-white'
                        }`}
                      >
                        <span
                          className={`material-symbols-outlined text-[15px] ${
                            active ? 'text-warm-gold' : 'text-muted-slate group-hover:text-warm-gold/80'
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
              </nav>
            ) : (
              <div className="hidden lg:flex items-center gap-1.5 mr-1">
                {LANDING_TICKERS.map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    onMouseEnter={() => prefetchTickerOverview(sym)}
                    onClick={() => onSelectTicker(sym)}
                    className="px-2 py-1 rounded-sm glass-card font-mono text-mono-sm text-warm-gold hover:border-warm-gold cursor-pointer"
                  >
                    {sym}
                  </button>
                ))}
              </div>
            )}

            {/* Guide Button */}
            <button
              type="button"
              onClick={onOpenGuide}
              title="Open Operator Guide"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-sm glass-card font-mono text-mono-sm text-muted-slate hover:text-warm-gold hover:border-warm-gold cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px] text-warm-gold">
                menu_book
              </span>
              <span className="hidden sm:inline">Guide</span>
            </button>

            {/* Quick Admin Shortcut when on Landing */}
            {!showWorkspaceTabs && (
              <button
                type="button"
                onClick={() => onTabChange('admin')}
                title="Open Admin Control Center"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-sm glass-card font-mono text-mono-sm text-muted-slate hover:text-warm-gold hover:border-warm-gold cursor-pointer"
              >
                <span className="material-symbols-outlined text-[15px] text-warm-gold">
                  admin_panel_settings
                </span>
                <span className="hidden sm:inline">Admin</span>
              </button>
            )}

            {/* Analyst Session Button */}
            <button
              type="button"
              onClick={onOpenAuth}
              title={authUser ? `Signed in as ${authUser.email}` : 'Optional Analyst Session'}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-sm border font-mono text-mono-sm transition-all cursor-pointer ${
                authUser
                  ? 'bg-gold-tint/90 border-warm-gold text-warm-gold shadow-[0_0_14px_rgba(212,175,55,0.22)]'
                  : 'glass-card text-crisp-off-white hover:border-warm-gold hover:text-warm-gold'
              }`}
            >
              <span className="material-symbols-outlined text-[14px] text-warm-gold" aria-hidden="true">
                {authUser ? 'verified_user' : 'person'}
              </span>
              <span className="truncate max-w-[90px]">
                {authUser
                  ? authUser.display_name.split(' ')[0]
                  : showWorkspaceTabs
                  ? 'Analyst'
                  : 'Sign In'}
              </span>
            </button>
          </div>
        </div>

        {/* Row 2 (Mobile Live Price Strip + Search Bar < md) */}
        <div className="md:hidden pb-2 space-y-1.5">
          {activeTicker && overview && (
            <div className="sm:hidden flex items-center justify-between px-2.5 py-1 rounded-sm border border-white/10 bg-[#0D1017]">
              <div className="flex items-center gap-2 font-mono text-mono-sm tabular-nums">
                <span className="font-semibold text-warm-gold">{overview.ticker}</span>
                <span className="text-crisp-off-white">{formatPrice(overview.price)}</span>
                <span className={isPositive ? 'text-emerald' : 'text-crimson'}>
                  {formatPercent(overview.price_change_pct, true, 1)}
                </span>
              </div>
              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald animate-pulse" />
                LIVE
              </span>
            </div>
          )}
          <form onSubmit={handleSubmit}>
            <div className="flex items-center glass-well rounded-[6px] px-3 py-1.5 focus-within:border-warm-gold/80">
              <span className="material-symbols-outlined text-[16px] text-muted-slate mr-2">
                search
              </span>
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value.toUpperCase())}
                placeholder="Search US stock ticker (NVDA, AAPL, AMD)..."
                className="w-full bg-transparent border-0 text-body-sm text-crisp-off-white placeholder:text-muted-slate focus:outline-none"
              />
              <button
                type="submit"
                className="px-2 py-0.5 rounded-sm bg-gold-tint border border-warm-gold/40 font-mono text-[11px] text-warm-gold"
              >
                GO
              </button>
            </div>
          </form>
        </div>

        {/* Row 3 (Mobile & Tablet Scrollable Tab Bar < xl when Workspace/Admin active) */}
        {showWorkspaceTabs && (
          <nav
            aria-label="Mobile and tablet terminal sections"
            className="xl:hidden flex items-center gap-1 overflow-x-auto no-scrollbar border-t border-white/10 pt-1"
          >
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => {
                    if (!activeTicker && tab.id !== 'admin') {
                      onSelectTicker('NVDA');
                    }
                    onTabChange(tab.id);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-2.5 border-b-2 font-body text-label-md whitespace-nowrap transition-colors shrink-0 cursor-pointer ${
                    active
                      ? 'border-warm-gold text-warm-gold font-semibold'
                      : 'border-transparent text-muted-slate hover:text-crisp-off-white'
                  }`}
                >
                  <span className="material-symbols-outlined text-[15px]">{tab.icon}</span>
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        )}
      </div>
    </header>
  );
}
