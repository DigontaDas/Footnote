import React from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  Calculator,
  FileText,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';

const GUIDE_SECTIONS = [
  {
    step: '01',
    Icon: Search,
    title: 'Ticker Search & Permalinks',
    shortcut: '⌘K / Ctrl+K',
    body: 'Press ⌘K anywhere or select a company from the coverage table to load market data and SEC XBRL financials. Each view updates the URL (?ticker=NVDA&tab=dcf) for direct sharing.',
    actionTab: 'overview',
    actionLabel: 'Open NVDA Overview',
  },
  {
    step: '02',
    Icon: BarChart3,
    title: 'Overview & Financial Statements',
    shortcut: '15s Live Quote',
    body: 'Review Market Cap, TTM Revenue, Gross Margin, and Free Cash Flow alongside 1M–5Y price charts and standardized Income Statement, Balance Sheet, and Cash Flow tables.',
    actionTab: 'overview',
    actionLabel: 'View Financials',
  },
  {
    step: '03',
    Icon: FileText,
    title: 'Form 10-K Q&A & Source Reader',
    shortcut: 'Inline Citations',
    body: 'Ask questions across Item 1 (Business), Item 1A (Risk Factors), and Item 7 (MD&A). Click any inline footnote tag such as [Item 1A · ¶14] to inspect the verbatim filing paragraph and SHA-256 hash.',
    actionTab: 'copilot',
    actionLabel: 'Open Filings Q&A',
  },
  {
    step: '04',
    Icon: ArrowLeftRight,
    title: 'Side-by-Side Peer Comparison',
    shortcut: 'Normalized TTM',
    body: 'Benchmark any two public companies across eight operating and valuation metrics, swap companies in one click, and compare Item 1A risk disclosures side by side.',
    actionTab: 'compare',
    actionLabel: 'Open Compare',
  },
  {
    step: '05',
    Icon: Calculator,
    title: '5-Year DCF Valuation Model',
    shortcut: 'Deterministic Math',
    body: 'Adjust Revenue Growth, Operating Margin, WACC, Terminal Growth, and Tax Rate to calculate implied share value, 5-year Unlevered FCF, and a 5×5 sensitivity matrix.',
    actionTab: 'dcf',
    actionLabel: 'Open Valuation',
  },
  {
    step: '06',
    Icon: BarChart3,
    title: 'Analyst Signals, EPS & SEC Feed',
    shortcut: 'Targets · RSI · 10-Q/8-K',
    body: 'Track Wall Street 12-month price targets, 52-week range position, RSI-14, moving averages, financial health ratios, quarterly EPS beats/misses, and direct links to official SEC EDGAR filings.',
    actionTab: 'signals',
    actionLabel: 'Open Signals',
  },
];

export default function UserGuideModal({ isOpen, onClose, onJumpToModule }) {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto"
    >
      <div
        className="w-full max-w-4xl fn-surface p-5 sm:p-7 my-auto max-h-[90vh] flex flex-col"
        style={{ boxShadow: 'var(--shadow-pop)' }}
      >
        <header className="flex items-center justify-between gap-4 pb-4 border-b border-[var(--border-subtle)] shrink-0">
          <div>
            <span className="font-mono-num text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
              Documentation
            </span>
            <h2
              id="guide-modal-title"
              className="mt-0.5 font-editorial text-[24px] sm:text-[28px] text-[var(--text-primary)]"
            >
              Using Footnote
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close documentation"
            className="fn-btn-secondary p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.6} />
          </button>
        </header>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-3.5 overflow-y-auto pr-1">
          {GUIDE_SECTIONS.map((sec) => {
            const IconComp = sec.Icon;
            return (
              <article
                key={sec.step}
                className="fn-inset p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="inline-flex items-center gap-1.5 font-mono-num text-[11.5px] font-medium text-[var(--text-secondary)]">
                      <IconComp className="h-3.5 w-3.5" strokeWidth={1.6} />
                      <span>{sec.step}</span>
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-mono-num text-[10.5px] text-[var(--text-muted)]">
                      {sec.shortcut}
                    </span>
                  </div>
                  <h3 className="text-[14.5px] font-semibold text-[var(--text-primary)]">
                    {sec.title}
                  </h3>
                  <p className="mt-1 text-[13px] text-[var(--text-secondary)] leading-relaxed">
                    {sec.body}
                  </p>
                </div>

                <div className="pt-2.5 border-t border-[var(--border-subtle)] flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToModule && onJumpToModule(sec.actionTab);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[var(--text-primary)] hover:underline cursor-pointer"
                  >
                    <span>{sec.actionLabel}</span>
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.6} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        <footer className="mt-5 pt-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <span className="text-[12px] text-[var(--text-muted)]">
            Use the sun/moon icon in the header or footer to switch between Light and Dark themes.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="fn-btn-primary px-4 py-1.5 text-[12.5px] cursor-pointer"
          >
            Done
          </button>
        </footer>
      </div>
    </div>
  );
}
