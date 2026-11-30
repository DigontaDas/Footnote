import React from 'react';

const GUIDE_SECTIONS = [
  {
    step: '01',
    icon: 'search',
    title: 'Instant Ticker Search & Deep Linking',
    shortcut: '⌘K / Ctrl+K',
    body: 'Press ⌘K anywhere or click a Quick-Launch chip (NVDA, AAPL, MSFT, AMD, TSLA) to load live quotes and SEC XBRL statements. Every view updates the URL (?ticker=NVDA&tab=dcf) so you can bookmark or share exact analyses.',
    actionTab: 'overview',
    actionLabel: 'Launch NVDA Overview',
  },
  {
    step: '02',
    icon: 'monitoring',
    title: 'Overview, Multi-Timeframe Charts & XBRL Tables',
    shortcut: 'LIVE 15s Sync',
    body: 'Inspect Market Cap, Revenue TTM, Gross Margin, and Free Cash Flow. Switch chart horizons (1M · 6M · 1Y · 5Y) with overlaid volume bars, and toggle between standardized Income Statement, Balance Sheet, and Cash Flow tables.',
    actionTab: 'overview',
    actionLabel: 'Explore Overview',
  },
  {
    step: '03',
    icon: 'auto_awesome',
    title: '10-K Filing Copilot & Verbatim Source Drawer',
    shortcut: 'Zero Hallucination',
    body: 'Ask questions about Item 1 (Business), Item 1A (Risk Factors), or Item 7 (MD&A). Click any warm-gold [Item 1A · ¶14] pill to open the exact verbatim SEC paragraph, adjacent context, and SHA-256 verification hash.',
    actionTab: 'copilot',
    actionLabel: 'Open Filing Copilot',
  },
  {
    step: '04',
    icon: 'compare_arrows',
    title: 'High-Speed Head-to-Head Peer Compare',
    shortcut: '2-Stage Parallel',
    body: 'Compare any two public companies across 8 institutional metrics with Relative Spread bars, swap Primary/Benchmark roles in 1 click, and audit side-by-side Item 1A Risk Factor divergence cards.',
    actionTab: 'compare',
    actionLabel: 'Open Peer Compare',
  },
  {
    step: '05',
    icon: 'calculate',
    title: 'Deterministic 5-Year DCF Valuation Lab',
    shortcut: 'Pure Python Math',
    body: 'Drag 5 precision sliders (Revenue Growth, Operating Margin, WACC, Terminal Growth, Tax Rate) to stress-test Implied Share Price, 5-year UFCF schedules, and the 5×5 WACC vs. Terminal Growth sensitivity matrix.',
    actionTab: 'dcf',
    actionLabel: 'Open DCF Lab',
  },
  {
    step: '06',
    icon: 'admin_panel_settings',
    title: 'Admin Control Center & Analyst Sessions',
    shortcut: 'Passcode: footnote-admin-2026',
    body: 'Open the Admin tab to monitor live cache hit ratios & latency, switch LLM providers/models on the fly, tune guest/analyst rate limits, evict SQLite cache namespaces, or force-reindex ChromaDB tickers.',
    actionTab: 'admin',
    actionLabel: 'Open Admin Center',
  },
];

export default function UserGuideModal({
  isOpen,
  onClose,
  onJumpToModule,
}) {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-6 overflow-y-auto"
    >
      <div className="w-full max-w-4xl glass-card rounded-[8px] p-5 sm:p-gutter-xl shadow-2xl my-auto max-h-[90vh] flex flex-col">
        <header className="flex items-center justify-between gap-4 pb-gutter-md border-b border-white/10 shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-warm-gold">
                menu_book
              </span>
              <span className="font-mono text-mono-sm uppercase tracking-widest text-warm-gold">
                Interactive Operator Manual
              </span>
            </div>
            <h2
              id="guide-modal-title"
              className="mt-1 font-display text-2xl sm:text-3xl text-crisp-off-white"
            >
              How to Use the Footnote Terminal
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close User Guide"
            className="p-1.5 rounded-sm glass-well text-muted-slate hover:text-crisp-off-white cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </header>

        <div className="mt-gutter-lg grid grid-cols-1 md:grid-cols-2 gap-gutter-md overflow-y-auto pr-1">
          {GUIDE_SECTIONS.map((sec) => (
            <article
              key={sec.step}
              className="glass-well rounded-[6px] p-gutter-md flex flex-col justify-between gap-3 border border-white/10 hover:border-warm-gold/45 transition-colors"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-mono-sm text-warm-gold font-semibold">
                    <span className="material-symbols-outlined text-[15px]">{sec.icon}</span>
                    STEP {sec.step}
                  </span>
                  <span className="px-2 py-0.5 rounded-sm bg-gold-tint/80 border border-warm-gold/30 font-mono text-[10px] text-warm-gold">
                    {sec.shortcut}
                  </span>
                </div>
                <h3 className="font-headline text-headline-sm text-crisp-off-white">{sec.title}</h3>
                <p className="mt-1.5 font-body text-body-sm text-muted-slate leading-relaxed">
                  {sec.body}
                </p>
              </div>

              <div className="pt-2 border-t border-white/[0.06] flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    onJumpToModule && onJumpToModule(sec.actionTab);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1 font-mono text-mono-sm text-warm-gold hover:underline cursor-pointer"
                >
                  <span>{sec.actionLabel}</span>
                  <span className="material-symbols-outlined text-[14px]">arrow_forward</span>
                </button>
              </div>
            </article>
          ))}
        </div>

        <footer className="mt-gutter-lg pt-gutter-md border-t border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <span className="font-mono text-mono-sm text-muted-slate">
            Tip: Hover over any ticker chip to pre-warm its SEC &amp; market cache before clicking.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-gutter-lg py-2 rounded-[6px] border border-warm-gold bg-gold-tint text-warm-gold font-body text-label-lg hover:bg-warm-gold hover:text-on-warm-gold transition-colors cursor-pointer"
          >
            Got It
          </button>
        </footer>
      </div>
    </div>
  );
}
