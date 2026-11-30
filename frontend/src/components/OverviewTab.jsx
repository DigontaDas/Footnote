import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatCompactCurrency,
  formatPercent,
  formatPrice,
} from '../lib/api';

function OverviewSkeleton() {
  return (
    <div className="w-full max-w-[1360px] mx-auto px-4 sm:px-gutter-xl py-gutter-xl flex flex-col gap-section">
      <div className="h-20 rounded bg-elevated-charcoal border border-hairline-border skeleton-shimmer" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-28 rounded bg-elevated-charcoal border border-hairline-border skeleton-shimmer"
          />
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-[65fr_35fr] gap-gutter-md">
        <div className="h-80 rounded bg-elevated-charcoal border border-hairline-border skeleton-shimmer" />
        <div className="h-80 rounded bg-elevated-charcoal border border-hairline-border skeleton-shimmer" />
      </div>
      <div className="h-72 rounded bg-elevated-charcoal border border-hairline-border skeleton-shimmer" />
    </div>
  );
}

function PriceTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="rounded-sm border border-warm-gold bg-deep-obsidian px-3 py-2 shadow-xl">
      <div className="font-mono text-mono-sm text-muted-slate tabular-nums">{label}</div>
      <div className="mt-0.5 font-mono text-mono-md text-crisp-off-white font-semibold tabular-nums">
        {formatPrice(payload[0].value)}
      </div>
    </div>
  );
}

function RevenueTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="rounded-sm border border-warm-gold bg-deep-obsidian px-3 py-2 shadow-xl">
      <div className="mb-1 font-mono text-mono-sm text-warm-gold tabular-nums">{label}</div>
      {payload.map((entry) => (
        <div
          key={entry.dataKey}
          className="flex items-center justify-between gap-4 font-mono text-mono-sm tabular-nums"
        >
          <span className="text-muted-slate">{entry.name}:</span>
          <span className="text-crisp-off-white font-semibold">${Number(entry.value).toFixed(1)}B</span>
        </div>
      ))}
    </div>
  );
}

function formatMillions(val, isNegativeOutflow = false) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  const millions = Math.round(Math.abs(Number(val)) / 1e6);
  const formatted = `$${millions.toLocaleString('en-US')}`;
  if (isNegativeOutflow && millions > 0) {
    return `(${formatted})`;
  }
  if (Number(val) < 0) {
    return `($${millions.toLocaleString('en-US')})`;
  }
  return formatted;
}

export default function OverviewTab({ overview, loading, ingestState, onNavigateTab }) {
  const [timeframe, setTimeframe] = useState('1Y');
  const [stmtTab, setStmtTab] = useState('income');

  const activePriceSeries = useMemo(() => {
    if (!overview) return [];
    const daily1Y = overview.price_history || [];
    const series5Y = overview.price_history_5y?.length ? overview.price_history_5y : daily1Y;
    if (timeframe === '1M') return daily1Y.slice(-22);
    if (timeframe === '6M') return daily1Y.slice(-126);
    if (timeframe === '5Y') return series5Y;
    return daily1Y;
  }, [overview, timeframe]);

  const annualData = overview?.financials?.annual || [];
  const displayYears = useMemo(() => annualData.slice(-4), [annualData]);

  const barChartData = useMemo(
    () =>
      displayYears.map((row) => ({
        year: `FY${String(row.year).slice(-2)}`,
        revenueB: row.revenue ? Number((row.revenue / 1e9).toFixed(1)) : 0,
        netIncomeB: row.net_income ? Number((row.net_income / 1e9).toFixed(1)) : 0,
      })),
    [displayYears]
  );

  if (loading || !overview) {
    return <OverviewSkeleton />;
  }

  const firstClose = activePriceSeries.length > 0 ? activePriceSeries[0].close : overview.price;
  const lastClose =
    activePriceSeries.length > 0
      ? activePriceSeries[activePriceSeries.length - 1].close
      : overview.price;
  const periodReturnPct = firstClose ? ((lastClose - firstClose) / firstClose) * 100 : 0;

  // Gross margin YoY bps delta if available
  let gmBpsBadge = overview.operating_margin_pct
    ? `${overview.operating_margin_pct.toFixed(1)}% OpM`
    : 'TTM';
  if (displayYears.length >= 2) {
    const currGm = displayYears[displayYears.length - 1]?.gross_margin_pct;
    const prevGm = displayYears[displayYears.length - 2]?.gross_margin_pct;
    if (currGm != null && prevGm != null) {
      const bps = Math.round((currGm - prevGm) * 100);
      gmBpsBadge = `${bps >= 0 ? '+' : ''}${bps} bps`;
    }
  }

  const filingDateLabel = ingestState?.filingDate
    ? ingestState.filingDate.slice(0, 7)
    : overview.rag_status?.filing_date?.slice(0, 7) || 'SEC EDGAR';

  const statementConfigs = {
    income: {
      header: 'Income Statement ($ Millions)',
      rows: [
        { label: 'Total Revenue', key: 'revenue', emphasis: true },
        { label: 'Gross Profit', key: 'gross_profit', emphasis: true },
        { label: 'Operating Income', key: 'operating_income', emphasis: true },
        { label: 'Net Income', key: 'net_income', emphasis: true, emeraldLast: true },
      ],
    },
    balance: {
      header: 'Balance Sheet ($ Millions)',
      rows: [
        { label: 'Cash & Marketable Securities', key: 'cash_and_equivalents', emphasis: true },
        { label: 'Total Assets', key: 'total_assets', emphasis: true },
        { label: 'Total Debt', key: 'total_debt', emphasis: false },
        { label: "Shareholders' Equity", key: 'stockholders_equity', emphasis: true, emeraldLast: true },
      ],
    },
    cashflow: {
      header: 'Cash Flow Statement ($ Millions)',
      rows: [
        { label: 'Operating Cash Flow', key: 'operating_cash_flow', emphasis: true },
        { label: 'Depreciation & Amortization', key: 'depreciation_amortization', emphasis: false },
        { label: 'Capital Expenditures', key: 'capex', emphasis: false, crimsonOutflow: true },
        { label: 'Free Cash Flow', key: 'free_cash_flow', emphasis: true, emeraldLast: true },
      ],
    },
  };

  const activeStmt = statementConfigs[stmtTab];

  return (
    <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-gutter-xl py-gutter-xl flex flex-col gap-section">
      {/* Hero Header */}
      <section
        aria-labelledby="company-heading"
        className="flex flex-col sm:flex-row sm:items-end justify-between gap-gutter-md pb-gutter-lg border-b border-hairline-border"
      >
        <div className="flex flex-col gap-gutter-xs">
          <h1 id="company-heading" className="font-display text-display-lg text-crisp-off-white">
            {overview.company_name}
          </h1>
          <p className="font-body text-body-sm text-muted-slate tracking-wide">
            {overview.exchange}: {overview.ticker} · {overview.industry || overview.sector} · Latest 10-K:{' '}
            {filingDateLabel} · P/E {overview.pe_ratio ? `${overview.pe_ratio}x` : '—'}
          </p>
        </div>

        <div className="flex items-center gap-gutter-sm shrink-0">
          <button
            type="button"
            onClick={() => onNavigateTab('copilot')}
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-[6px] border border-warm-gold bg-gold-tint text-warm-gold font-body text-label-lg hover:bg-warm-gold hover:text-on-warm-gold transition-colors duration-120 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              auto_awesome
            </span>
            <span>Interrogate 10-K</span>
          </button>
        </div>
      </section>

      {/* KPI Strip: 4 Sleek Horizontal Metric Cards */}
      <section
        aria-label="Key financial metrics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch"
      >
        {/* Card 1: Market Cap */}
        <article className="h-full bg-elevated-charcoal border border-hairline-border rounded-[6px] p-gutter-lg flex flex-col justify-between gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-body text-label-md text-muted-slate uppercase tracking-wider">
              Market Cap
            </h2>
            <span className="font-mono text-mono-sm text-muted-slate tabular-nums">
              {overview.shares_outstanding
                ? `${(overview.shares_outstanding / 1e9).toFixed(1)}B shs`
                : '—'}
            </span>
          </header>
          <div>
            <p className="font-mono text-mono-lg text-crisp-off-white tabular-nums">
              {formatCompactCurrency(overview.market_cap, 2)}
            </p>
          </div>
        </article>

        {/* Card 2: Revenue TTM */}
        <article className="h-full bg-elevated-charcoal border border-hairline-border rounded-[6px] p-gutter-lg flex flex-col justify-between gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-body text-label-md text-muted-slate uppercase tracking-wider">
              Revenue TTM
            </h2>
            <span
              className={`font-mono text-mono-sm tabular-nums ${
                (overview.yoy_revenue_growth_pct ?? 0) >= 0 ? 'text-emerald' : 'text-crimson'
              }`}
            >
              {overview.yoy_revenue_growth_pct != null
                ? `${formatPercent(overview.yoy_revenue_growth_pct, true, 1)} YoY`
                : 'TTM'}
            </span>
          </header>
          <div>
            <p className="font-mono text-mono-lg text-crisp-off-white tabular-nums">
              {formatCompactCurrency(overview.revenue_ttm, 1)}
            </p>
          </div>
        </article>

        {/* Card 3: Gross Margin */}
        <article className="h-full bg-elevated-charcoal border border-hairline-border rounded-[6px] p-gutter-lg flex flex-col justify-between gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-body text-label-md text-muted-slate uppercase tracking-wider">
              Gross Margin
            </h2>
            <span
              className={`font-mono text-mono-sm tabular-nums ${
                gmBpsBadge.startsWith('-') ? 'text-crimson' : 'text-emerald'
              }`}
            >
              {gmBpsBadge}
            </span>
          </header>
          <div>
            <p className="font-mono text-mono-lg text-crisp-off-white tabular-nums">
              {formatPercent(overview.gross_margin_pct, false, 1)}
            </p>
          </div>
        </article>

        {/* Card 4: Free Cash Flow */}
        <article className="h-full bg-elevated-charcoal border border-hairline-border rounded-[6px] p-gutter-lg flex flex-col justify-between gap-gutter-sm">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-body text-label-md text-muted-slate uppercase tracking-wider">
              Free Cash Flow
            </h2>
            <span className="font-mono text-mono-sm text-muted-slate tabular-nums">
              {overview.fcf_margin_pct != null
                ? `${overview.fcf_margin_pct.toFixed(1)}% FCF margin`
                : 'TTM'}
            </span>
          </header>
          <div>
            <p className="font-mono text-mono-lg text-crisp-off-white tabular-nums">
              {formatCompactCurrency(overview.fcf_ttm, 1)}
            </p>
          </div>
        </article>
      </section>

      {/* Main Grid: 65% Stock Price Area Chart / 35% Revenue vs Net Income Bar Chart */}
      <section
        aria-label="Price performance and fundamental growth"
        className="grid grid-cols-1 lg:grid-cols-[65fr_35fr] gap-gutter-md items-stretch"
      >
        {/* Left (65%): Stock Price Area Chart */}
        <article className="h-full bg-elevated-charcoal border border-hairline-border rounded-[6px] p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <header className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <div className="flex items-center gap-gutter-sm">
                <h2 className="font-headline text-headline-sm text-crisp-off-white">
                  Price Performance
                </h2>
                <span
                  className={`font-mono text-mono-sm tabular-nums ${
                    periodReturnPct >= 0 ? 'text-emerald' : 'text-crimson'
                  }`}
                >
                  {formatPercent(periodReturnPct, true, 1)} ({timeframe})
                </span>
              </div>
              <p className="font-body text-body-sm text-muted-slate">
                Closing share price · {overview.currency || 'USD'} · 52W Range{' '}
                {formatPrice(overview.week_52_low)} – {formatPrice(overview.week_52_high)}
              </p>
            </div>

            {/* Timeframe Toggles */}
            <div
              role="group"
              aria-label="Chart timeframe"
              className="inline-flex items-center p-gutter-xs bg-deep-obsidian border border-hairline-border rounded-[6px]"
            >
              {['1M', '6M', '1Y', '5Y'].map((tf) => {
                const active = timeframe === tf;
                return (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setTimeframe(tf)}
                    className={`px-gutter-sm py-1 rounded-sm font-mono text-mono-sm transition-colors duration-120 cursor-pointer ${
                      active
                        ? 'bg-surface-subtle text-warm-gold border border-hairline-border'
                        : 'text-muted-slate hover:text-crisp-off-white border border-transparent'
                    }`}
                  >
                    {tf}
                  </button>
                );
              })}
            </div>
          </header>

          <div className="w-full h-[260px] pt-gutter-sm">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={activePriceSeries} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="goldAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#D4AF37" stopOpacity={0.18} />
                    <stop offset="100%" stopColor="#D4AF37" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#222631" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fill: '#8B92A5', fontSize: 11, fontFamily: 'Source Code Pro' }}
                  tickFormatter={(str) => (timeframe === '5Y' ? str.slice(0, 4) : str.slice(5))}
                  minTickGap={48}
                  axisLine={{ stroke: '#222631' }}
                  tickLine={false}
                />
                <YAxis
                  domain={['auto', 'auto']}
                  tick={{ fill: '#8B92A5', fontSize: 11, fontFamily: 'Source Code Pro' }}
                  tickFormatter={(v) => `$${v}`}
                  axisLine={false}
                  tickLine={false}
                  width={52}
                />
                <Tooltip content={<PriceTooltip />} />
                <Area
                  type="monotone"
                  dataKey="close"
                  stroke="#D4AF37"
                  strokeWidth={1.75}
                  fill="url(#goldAreaGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </article>

        {/* Right (35%): 4-Year Revenue vs Net Income Bar Chart */}
        <article className="h-full bg-elevated-charcoal border border-hairline-border rounded-[6px] p-gutter-lg flex flex-col justify-between gap-gutter-md">
          <header className="flex flex-col gap-gutter-xs">
            <div className="flex items-center justify-between gap-gutter-sm">
              <h2 className="font-headline text-headline-sm text-crisp-off-white">
                Revenue vs. Net Income
              </h2>
              <span className="font-mono text-mono-sm text-muted-slate">$B</span>
            </div>
            <div className="flex items-center gap-gutter-md pt-gutter-xs">
              <span className="inline-flex items-center gap-1.5 text-label-md text-muted-slate">
                <span className="w-2.5 h-2.5 rounded-sm bg-warm-gold inline-block" aria-hidden="true" />
                <span>Revenue</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-label-md text-muted-slate">
                <span className="w-2.5 h-2.5 rounded-sm bg-muted-slate inline-block" aria-hidden="true" />
                <span>Net Income</span>
              </span>
            </div>
          </header>

          <div className="w-full h-[260px] pt-gutter-sm">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barChartData} margin={{ top: 18, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid stroke="#222631" vertical={false} />
                <XAxis
                  dataKey="year"
                  tick={{ fill: '#8B92A5', fontSize: 11, fontFamily: 'Source Code Pro' }}
                  axisLine={{ stroke: '#222631' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#8B92A5', fontSize: 11, fontFamily: 'Source Code Pro' }}
                  axisLine={false}
                  tickLine={false}
                  width={42}
                />
                <Tooltip content={<RevenueTooltip />} cursor={{ fill: 'rgba(255,255,255,0.02)' }} />
                <Bar dataKey="revenueB" name="Revenue" fill="#D4AF37" radius={[2, 2, 0, 0]} maxBarSize={24}>
                  <LabelList
                    dataKey="revenueB"
                    position="top"
                    fill="#F3F4F6"
                    fontSize={10}
                    fontFamily="Source Code Pro"
                  />
                </Bar>
                <Bar dataKey="netIncomeB" name="Net Income" fill="#8B92A5" radius={[2, 2, 0, 0]} maxBarSize={24}>
                  <LabelList
                    dataKey="netIncomeB"
                    position="top"
                    fill="#8B92A5"
                    fontSize={10}
                    fontFamily="Source Code Pro"
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>
      </section>

      {/* Bottom Section: Financial Statements Table */}
      <section aria-labelledby="statements-heading" className="flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-md">
            <h2 id="statements-heading" className="font-headline text-headline-md text-crisp-off-white">
              Financial Statements
            </h2>
            <span className="px-gutter-sm py-0.5 rounded-sm bg-gold-tint border border-hairline-border font-mono text-mono-sm text-warm-gold">
              10-K Verified
            </span>
          </div>

          {/* Pill Toggles */}
          <div
            role="tablist"
            aria-label="Financial statement type"
            className="inline-flex items-center p-gutter-xs bg-elevated-charcoal border border-hairline-border rounded-[6px]"
          >
            {[
              { id: 'income', label: 'Income Statement' },
              { id: 'balance', label: 'Balance Sheet' },
              { id: 'cashflow', label: 'Cash Flow' },
            ].map((tab) => {
              const active = stmtTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setStmtTab(tab.id)}
                  className={`px-gutter-md py-gutter-xs rounded-sm font-body text-label-md transition-colors duration-120 cursor-pointer ${
                    active
                      ? 'bg-surface-subtle text-warm-gold border border-hairline-border'
                      : 'text-muted-slate hover:text-crisp-off-white border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="w-full overflow-x-auto bg-elevated-charcoal border border-hairline-border rounded-[6px]">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-hairline-border bg-surface-subtle">
                <th
                  scope="col"
                  className="py-gutter-sm px-gutter-lg text-muted-slate uppercase tracking-wider font-body text-label-md"
                >
                  {activeStmt.header}
                </th>
                {displayYears.map((yrObj, idx) => {
                  const isLatest = idx === displayYears.length - 1;
                  return (
                    <th
                      key={yrObj.year}
                      scope="col"
                      className={`py-gutter-sm px-gutter-lg text-right uppercase tracking-wider font-mono text-mono-sm tabular-nums ${
                        isLatest ? 'text-warm-gold' : 'text-muted-slate'
                      }`}
                    >
                      FY{String(yrObj.year).slice(-2)}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline-border">
              {activeStmt.rows.map((rowSpec) => (
                <tr
                  key={rowSpec.key}
                  className="hover:bg-surface-subtle transition-colors duration-120"
                >
                  <td
                    className={`py-gutter-sm px-gutter-lg font-body text-body-md ${
                      rowSpec.emphasis
                        ? 'text-crisp-off-white font-medium'
                        : 'text-muted-slate'
                    }`}
                  >
                    {rowSpec.label}
                  </td>
                  {displayYears.map((yrObj, idx) => {
                    const isLatest = idx === displayYears.length - 1;
                    const val = yrObj[rowSpec.key];
                    let colorClass = rowSpec.emphasis
                      ? 'text-crisp-off-white'
                      : 'text-muted-slate';
                    if (rowSpec.crimsonOutflow) {
                      colorClass = 'text-crimson';
                    } else if (rowSpec.emeraldLast && isLatest && (val ?? 0) > 0) {
                      colorClass = 'text-emerald';
                    }
                    return (
                      <td
                        key={`${rowSpec.key}-${yrObj.year}`}
                        className={`py-gutter-sm px-gutter-lg text-right font-mono text-mono-md tabular-nums ${colorClass} ${
                          isLatest && rowSpec.emphasis ? 'font-semibold' : ''
                        }`}
                      >
                        {formatMillions(val, rowSpec.crimsonOutflow)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
