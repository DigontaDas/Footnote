import React, { useEffect, useRef, useState } from 'react';
import { formatPercent, formatPrice } from '../lib/api';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'copilot', label: 'Filing Copilot' },
  { id: 'compare', label: 'Peer Compare' },
  { id: 'dcf', label: 'DCF Lab' },
];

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
}) {
  const [searchInput, setSearchInput] = useState('');
  const inputRef = useRef(null);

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

  return (
    <header className="sticky top-0 z-30 bg-deep-obsidian border-b border-hairline-border">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-gutter-xl min-h-16 flex flex-wrap lg:flex-nowrap items-center justify-between gap-gutter-md lg:gap-gutter-lg py-2 lg:py-0">
        {/* Left: Minimalist Logo + Live Price Pill */}
        <div className="flex items-center gap-gutter-md shrink-0">
          <button
            type="button"
            onClick={onGoHome}
            className="flex items-center gap-gutter-sm focus-visible:outline-none cursor-pointer"
          >
            <span className="w-2 h-2 rounded-sm bg-warm-gold inline-block" aria-hidden="true" />
            <span className="font-headline text-headline-sm tracking-widest text-crisp-off-white uppercase">
              FOOTNOTE
            </span>
          </button>

          <div className="h-4 w-px bg-hairline-border" aria-hidden="true" />

          {/* Live Price Pill */}
          {loadingOverview ? (
            <div className="inline-flex items-center gap-gutter-sm px-gutter-sm py-gutter-xs rounded-sm bg-elevated-charcoal border border-hairline-border">
              <span className="font-mono text-mono-sm text-muted-slate tabular-nums">
                Loading {activeTicker}...
              </span>
            </div>
          ) : overview ? (
            <div
              className={`inline-flex items-center gap-gutter-sm px-gutter-sm py-gutter-xs rounded-sm border border-hairline-border ${
                isPositive ? 'bg-emerald-tint' : 'bg-crimson-tint'
              }`}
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
          ) : null}
        </div>

        {/* Center: Command-style Ticker Search Bar */}
        <form onSubmit={handleSubmit} className="flex-1 max-w-md min-w-[200px]">
          <label htmlFor="ticker-search" className="sr-only">
            Search ticker or company
          </label>
          <div className="relative flex items-center bg-elevated-charcoal border border-hairline-border rounded-[6px] px-gutter-md py-gutter-xs focus-within:border-warm-gold transition-colors duration-120">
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
            <kbd className="ml-gutter-sm px-1.5 py-0.5 rounded-sm bg-surface-subtle border border-hairline-border font-mono text-mono-sm text-muted-slate shrink-0">
              ⌘K
            </kbd>
          </div>
        </form>

        {/* Right: 4 Clean Navigation Tabs */}
        <nav
          aria-label="Primary terminal navigation"
          className="shrink-0 self-stretch flex items-stretch overflow-x-auto"
        >
          <div role="tablist" aria-label="Terminal sections" className="flex items-stretch gap-gutter-lg">
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => onTabChange(tab.id)}
                  className={`inline-flex items-center h-12 lg:h-16 border-b-2 font-body text-label-lg whitespace-nowrap transition-colors duration-120 focus-visible:outline-none cursor-pointer ${
                    active
                      ? 'border-warm-gold text-crisp-off-white'
                      : 'border-transparent text-muted-slate hover:text-crisp-off-white'
                  }`}
                >
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center pl-gutter-md ml-gutter-md border-l border-hairline-border">
            <button
              type="button"
              onClick={onOpenAuth}
              title={authUser ? `Signed in as ${authUser.email}` : 'Optional Analyst Session'}
              className={`inline-flex items-center gap-1.5 px-gutter-sm py-1 rounded-sm border font-mono text-mono-sm transition-colors cursor-pointer ${
                authUser
                  ? 'bg-gold-tint border-warm-gold text-warm-gold'
                  : 'bg-elevated-charcoal border-hairline-border text-muted-slate hover:text-crisp-off-white hover:border-warm-gold'
              }`}
            >
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                {authUser ? 'verified_user' : 'person'}
              </span>
              <span>{authUser ? authUser.display_name.split(' ')[0] : 'Analyst'}</span>
            </button>
          </div>
        </nav>
      </div>
    </header>
  );
}
