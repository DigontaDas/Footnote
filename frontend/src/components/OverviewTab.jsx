import React, { useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  LabelList,
  ReferenceLine,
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
import ScrollReveal from './ScrollReveal';

function OverviewSkeleton() {
  return (
    <div className="w-full max-w-[1360px] mx-auto px-4 sm:px-gutter-xl py-gutter-xl flex flex-col gap-section">
      <div className="h-20 rounded glass-card skeleton-shimmer" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 rounded glass-card skeleton-shimmer" />
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-[65fr_35fr] gap-gutter-md">
        <div className="h-84 rounded glass-card skeleton-shimmer" />
        <div className="h-84 rounded glass-card skeleton-shimmer" />
      </div>
      <div className="h-72 rounded glass-card skeleton-shimmer" />
    </div>
  );
}

function PriceVolumeTooltip({ active, payload, label, baseClose }) {
  if (!active || !payload || !payload.length) return null;
  const closeEntry = payload.find((p) => p.dataKey === 'close') || payload[0];
  const closeVal = Number(closeEntry?.value || 0);
  const rawRow = closeEntry?.payload || {};
  const volMillions = rawRow.volume ? (Number(rawRow.volume) / 1e6).toFixed(1) : null;
  const pctVsStart = baseClose ? ((closeVal - baseClose) / baseClose) * 100 : 0;

  return (
    <div className="glass-card rounded-[6px] border border-warm-gold/55 px-3.5 py-2.5 shadow-2xl min-w-[175px]">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-1">
        <span className="font-mono text-[11px] text-muted-slate tabular-nums">{label}</span>
        <span
          className={`font-mono text-[11px] font-semibold tabular-nums ${
            pctVsStart >= 0 ? 'text-emerald' : 'text-crimson'
          }`}
        >
          {formatPercent(pctVsStart, true, 1)}
        </span>
      </div>
      <div className="mt-1.5 flex items-baseline justify-between gap-4">
        <span className="font-body text-label-sm text-muted-slate uppercase">Close</span>
        <span className="font-mono text-mono-md text-crisp-off-white font-semibold tabular-nums">
          {formatPrice(closeVal)}
        </span>
      </div>
      {volMillions && (
        <div className="mt-0.5 flex items-baseline justify-between gap-4">
          <span className="font-body text-label-sm text-muted-slate uppercase">Volume</span>
          <span className="font-mono text-mono-sm text-warm-gold tabular-nums">{volMillions}M</span>
        </div>
      )}
    </div>
  );
}

function RevenueNetIncomeTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null;
  const rev = Number(payload.find((p) => p.dataKey === 'revenueB')?.value || 0);
  const ni = Number(payload.find((p) => p.dataKey === 'netIncomeB')?.value || 0);
  const netMargin = rev > 0 ? ((ni / rev) * 100).toFixed(1) : null;

  return (
    <div className="glass-card rounded-[6px] border border-warm-gold/55 px-3.5 py-2.5 shadow-2xl min-w-[180px]">
      <div className="mb-1.5 flex items-center justify-between border-b border-white/10 pb-1">
        <span className="font-mono text-mono-sm text-warm-gold font-semibold tabular-nums">
          {label}
        </span>
        {netMargin && (
          <span className="font-mono text-[11px] text-emerald tabular-nums">
            {netMargin}% Net Margin
          </span>
        )}
      </div>
      {payload.map((entry) => (
        <div
          key={entry.dataKey}
          className="flex items-center justify-between gap-4 py-0.5 font-mono text-mono-sm tabular-nums"
        >
          <span className="text-muted-slate">{entry.name}:</span>
          <span className="text-crisp-off-white font-semibold">
            ${Number(entry.value).toFixed(1)}B
          </span>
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

  const periodStats = useMemo(() => {
    if (!activePriceSeries.length) {
      return { first: 0, last: 0, min: 0, max: 0, mean: 0, retPct: 0 };
    }
    const closes = activePriceSeries.map((d) => d.close);
    const first = closes[0];
    const last = closes[closes.length - 1];
    const min = Math.min(...closes);
    const max = Math.max(...closes);
    const mean = closes.reduce((a, b) => a + b, 0) / closes.length;
    const retPct = first ? ((last - first) / first) * 100 : 0;
    return { first, last, min, max, mean, retPct };
  }, [activePriceSeries]);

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
    <main className="relative z-10 flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-gutter-xl py-gutter-xl flex flex-col gap-section">
      {/* Hero Header */}
      <ScrollReveal>
        <section
          aria-labelledby="company-heading"
          className="flex flex-col sm:flex-row sm:items-end justify-between gap-gutter-md pb-gutter-lg border-b border-white/10"
        >
          <div className="flex flex-col gap-gutter-xs">
            <h1 id="company-heading" className="font-display text-display-lg text-crisp-off-white">
              {overview.company_name}
            </h1>
            <p className="font-body text-body-sm text-muted-slate tracking-wide">
              {overview.exchange}: {overview.ticker} · {overview.industry || overview.sector} ·
              Latest 10-K: {filingDateLabel} · P/E{' '}
              {overview.pe_ratio ? `${overview.pe_ratio}x` : '—'} · EV/EBITDA{' '}
              {overview.ev_ebitda ? `${overview.ev_ebitda}x` : '—'}
            </p>
          </div>

          <div className="flex items-center gap-gutter-sm shrink-0">
            <button
              type="button"
              onClick={() => onNavigateTab('copilot')}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-[6px] border border-warm-gold bg-gold-tint/90 text-warm-gold font-body text-label-lg hover:bg-warm-gold hover:text-on-warm-gold shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_0_20px_rgba(212,175,55,0.16)] transition-all duration-150 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                auto_awesome
              </span>
              <span>Interrogate 10-K</span>
            </button>
          </div>
        </section>
      </ScrollReveal>

      {/* KPI Strip: 4 Specular Glass Metric Cards */}
      <section
        aria-label="Key financial metrics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch"
      >
        <ScrollReveal delay={0} className="h-full">
          <article className="glass-card glass-card-interactive h-full rounded-[6px] p-gutter-lg flex flex-col justify-between gap-gutter-sm">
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
        </ScrollReveal>

        <ScrollReveal delay={60} className="h-full">
          <article className="glass-card glass-card-interactive h-full rounded-[6px] p-gutter-lg flex flex-col justify-between gap-gutter-sm">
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
        </ScrollReveal>

        <ScrollReveal delay={120} className="h-full">
          <article className="glass-card glass-card-interactive h-full rounded-[6px] p-gutter-lg flex flex-col justify-between gap-gutter-sm">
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
        </ScrollReveal>

        <ScrollReveal delay={180} className="h-full">
          <article className="glass-card glass-card-interactive h-full rounded-[6px] p-gutter-lg flex flex-col justify-between gap-gutter-sm">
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
        </ScrollReveal>
      </section>

      {/* Main Grid: 65% Luminous Price + Volume Chart / 35% Metallic Revenue vs Net Income Bar Chart */}
      <section
        aria-label="Price performance and fundamental growth"
        className="grid grid-cols-1 lg:grid-cols-[65fr_35fr] gap-gutter-md items-stretch"
      >
        {/* Left (65%): Upgraded Price + Volume Composed Area Chart */}
        <ScrollReveal delay={50} className="h-full">
          <article className="glass-card h-full rounded-[6px] p-gutter-lg flex flex-col justify-between gap-gutter-md">
            <header className="flex flex-wrap items-center justify-between gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <h2 className="font-headline text-headline-sm text-crisp-off-white">
                    Price &amp; Volume Trajectory
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded-sm border font-mono text-mono-sm tabular-nums ${
                      periodStats.retPct >= 0
                        ? 'bg-emerald-tint/80 border-emerald/40 text-emerald'
                        : 'bg-crimson-tint/80 border-crimson/40 text-crimson'
                    }`}
                  >
                    {formatPercent(periodStats.retPct, true, 1)} ({timeframe})
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-muted-slate tabular-nums">
                  <span>High: {formatPrice(periodStats.max)}</span>
                  <span>·</span>
                  <span>Low: {formatPrice(periodStats.min)}</span>
                  <span>·</span>
                  <span className="text-warm-gold/90">Mean: {formatPrice(periodStats.mean)}</span>
                </div>
              </div>

              {/* Timeframe Toggles */}
              <div
                role="group"
                aria-label="Chart timeframe"
                className="inline-flex items-center p-gutter-xs glass-well rounded-[6px]"
              >
                {['1M', '6M', '1Y', '5Y'].map((tf) => {
                  const active = timeframe === tf;
                  return (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setTimeframe(tf)}
                      className={`px-gutter-sm py-1 rounded-sm font-mono text-mono-sm transition-all duration-150 cursor-pointer ${
                        active
                          ? 'bg-gold-tint text-warm-gold border border-warm-gold/60 shadow-[0_0_10px_rgba(212,175,55,0.2)]'
                          : 'text-muted-slate hover:text-crisp-off-white border border-transparent'
                      }`}
                    >
                      {tf}
                    </button>
                  );
                })}
              </div>
            </header>

            <div className="w-full h-[275px] pt-gutter-xs">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={activePriceSeries}
                  margin={{ top: 12, right: 10, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="footnoteGoldArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#F5DC82" stopOpacity={0.34} />
                      <stop offset="45%" stopColor="#D4AF37" stopOpacity={0.14} />
                      <stop offset="100%" stopColor="#D4AF37" stopOpacity={0.0} />
                    </linearGradient>
                    <linearGradient id="footnoteGoldStroke" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#B89024" />
                      <stop offset="50%" stopColor="#D4AF37" />
                      <stop offset="100%" stopColor="#FFE48F" />
                    </linearGradient>
                    <filter id="goldGlowFilter" x="-10%" y="-20%" width="120%" height="140%">
                      <feGaussianBlur stdDeviation="2.5" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>

                  <CartesianGrid
                    stroke="rgba(255,255,255,0.05)"
                    strokeDasharray="3 4"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: '#8B92A5', fontSize: 11, fontFamily: 'Source Code Pro' }}
                    tickFormatter={(str) => (timeframe === '5Y' ? str.slice(0, 4) : str.slice(5))}
                    minTickGap={48}
                    axisLine={{ stroke: 'rgba(255,255,255,0.08)' }}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="price"
                    domain={['auto', 'auto']}
                    tick={{ fill: '#8B92A5', fontSize: 11, fontFamily: 'Source Code Pro' }}
                    tickFormatter={(v) => `$${v}`}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                  />
                  <YAxis
                    yAxisId="vol"
                    orientation="right"
                    domain={[0, (dataMax) => (dataMax || 1) * 4.5]}
                    hide
                  />
                  <Tooltip
                    content={<PriceVolumeTooltip baseClose={periodStats.first} />}
                    cursor={{ stroke: '#D4AF37', strokeWidth: 1, strokeDasharray: '3 3' }}
                  />
                  {periodStats.mean > 0 && (
                    <ReferenceLine
                      yAxisId="price"
                      y={periodStats.mean}
                      stroke="rgba(212, 175, 55, 0.35)"
                      strokeDasharray="4 4"
                    />
                  )}
                  <Bar
                    yAxisId="vol"
                    dataKey="volume"
                    fill="rgba(212, 175, 55, 0.14)"
                    radius={[1, 1, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Area
                    yAxisId="price"
                    type="monotone"
                    dataKey="close"
                    stroke="url(#footnoteGoldStroke)"
                    strokeWidth={2.2}
                    fill="url(#footnoteGoldArea)"
                    filter="url(#goldGlowFilter)"
                    activeDot={{
                      r: 4.5,
                      fill: '#FFE48F',
                      stroke: '#0A0B0E',
                      strokeWidth: 2,
                    }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </article>
        </ScrollReveal>

        {/* Right (35%): Upgraded Metallic Gradient Revenue vs Net Income Bar Chart */}
        <ScrollReveal delay={130} className="h-full">
          <article className="glass-card h-full rounded-[6px] p-gutter-lg flex flex-col justify-between gap-gutter-md">
            <header className="flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between gap-gutter-sm">
                <h2 className="font-headline text-headline-sm text-crisp-off-white">
                  Revenue vs. Net Income
                </h2>
                <span className="px-1.5 py-0.5 rounded-sm glass-well font-mono text-[11px] text-warm-gold">
                  $ BILLIONS
                </span>
              </div>
              <div className="flex items-center gap-gutter-md pt-gutter-xs">
                <span className="inline-flex items-center gap-1.5 text-label-md text-muted-slate">
                  <span
                    className="w-2.5 h-2.5 rounded-sm bg-gradient-to-b from-[#F5DC82] to-[#A68420] inline-block"
                    aria-hidden="true"
                  />
                  <span>Revenue</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-label-md text-muted-slate">
                  <span
                    className="w-2.5 h-2.5 rounded-sm bg-gradient-to-b from-[#34D399] to-[#059669] inline-block"
                    aria-hidden="true"
                  />
                  <span>Net Income</span>
                </span>
              </div>
            </header>

            <div className="w-full h-[275px] pt-gutter-xs">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={barChartData}
                  margin={{ top: 20, right: 8, left: -8, bottom: 0 }}
                  barGap={5}
                >
                  <defs>
                    <linearGradient id="revBarGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#F7DF8B" />
                      <stop offset="48%" stopColor="#D4AF37" />
                      <stop offset="100%" stopColor="#7C5E14" />
                    </linearGradient>
                    <linearGradient id="niBarGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#34D399" />
                      <stop offset="55%" stopColor="#10B981" />
                      <stop offset="100%" stopColor="#065F46" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    stroke="rgba(255,255,255,0.05)"
                    strokeDasharray="3 4"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="year"
                    tick={{ fill: '#8B92A5', fontSize: 11, fontFamily: 'Source Code Pro' }}
                    axisLine={{ stroke: 'rgba(255,255,255,0.08)' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#8B92A5', fontSize: 11, fontFamily: 'Source Code Pro' }}
                    axisLine={false}
                    tickLine={false}
                    width={42}
                  />
                  <Tooltip
                    content={<RevenueNetIncomeTooltip />}
                    cursor={{ fill: 'rgba(212, 175, 55, 0.05)' }}
                  />
                  <Bar
                    dataKey="revenueB"
                    name="Revenue"
                    fill="url(#revBarGrad)"
                    radius={[3, 3, 0, 0]}
                    maxBarSize={26}
                  >
                    <LabelList
                      dataKey="revenueB"
                      position="top"
                      fill="#F3F4F6"
                      fontSize={10}
                      fontFamily="Source Code Pro"
                    />
                  </Bar>
                  <Bar
                    dataKey="netIncomeB"
                    name="Net Income"
                    fill="url(#niBarGrad)"
                    radius={[3, 3, 0, 0]}
                    maxBarSize={26}
                  >
                    <LabelList
                      dataKey="netIncomeB"
                      position="top"
                      fill="#10B981"
                      fontSize={10}
                      fontFamily="Source Code Pro"
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </article>
        </ScrollReveal>
      </section>

      {/* Bottom Section: Specular Glass Financial Statements Table */}
      <ScrollReveal delay={80}>
        <section aria-labelledby="statements-heading" className="flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-gutter-md">
              <h2
                id="statements-heading"
                className="font-headline text-headline-md text-crisp-off-white"
              >
                Financial Statements
              </h2>
              <span className="px-gutter-sm py-0.5 rounded-sm bg-gold-tint border border-warm-gold/40 font-mono text-mono-sm text-warm-gold">
                10-K Verified
              </span>
            </div>

            {/* Pill Toggles */}
            <div
              role="tablist"
              aria-label="Financial statement type"
              className="inline-flex items-center p-gutter-xs glass-card rounded-[6px]"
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
                    className={`px-gutter-md py-gutter-xs rounded-sm font-body text-label-md transition-all duration-150 cursor-pointer ${
                      active
                        ? 'bg-gold-tint text-warm-gold border border-warm-gold/60'
                        : 'text-muted-slate hover:text-crisp-off-white border border-transparent'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="w-full overflow-x-auto glass-card rounded-[6px]">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-white/10 bg-white/[0.025]">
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
              <tbody className="divide-y divide-white/[0.06]">
                {activeStmt.rows.map((rowSpec) => (
                  <tr
                    key={rowSpec.key}
                    className="hover:bg-white/[0.03] transition-colors duration-120"
                  >
                    <td
                      className={`py-gutter-sm px-gutter-lg font-body text-body-md ${
                        rowSpec.emphasis ? 'text-crisp-off-white font-medium' : 'text-muted-slate'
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
      </ScrollReveal>
    </main>
  );
}
