import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Download, FileText, Star } from 'lucide-react';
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
import NewsSignalCard from './NewsSignalCard';

function OverviewSkeleton() {
  return (
    <div className="w-full max-w-[1320px] mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
      <div className="h-20 rounded-lg fn-surface skeleton-shimmer" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 rounded-lg fn-surface skeleton-shimmer" />
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-[65fr_35fr] gap-4">
        <div className="h-80 rounded-lg fn-surface skeleton-shimmer" />
        <div className="h-80 rounded-lg fn-surface skeleton-shimmer" />
      </div>
      <div className="h-64 rounded-lg fn-surface skeleton-shimmer" />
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
    <div className="fn-surface px-3.5 py-2.5 min-w-[175px]" style={{ boxShadow: 'var(--shadow-pop)' }}>
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-1.5">
        <span className="font-mono-num text-[11.5px] text-[var(--text-muted)]">{label}</span>
        <span
          className="font-mono-num text-[11.5px] font-medium"
          style={{ color: pctVsStart >= 0 ? 'var(--pos)' : 'var(--neg)' }}
        >
          {formatPercent(pctVsStart, true, 1)}
        </span>
      </div>
      <div className="mt-1.5 flex items-baseline justify-between gap-4">
        <span className="text-[11.5px] text-[var(--text-secondary)]">Close</span>
        <span className="font-mono-num text-[13px] font-semibold text-[var(--text-primary)]">
          {formatPrice(closeVal)}
        </span>
      </div>
      {volMillions && (
        <div className="mt-0.5 flex items-baseline justify-between gap-4">
          <span className="text-[11.5px] text-[var(--text-secondary)]">Volume</span>
          <span className="font-mono-num text-[12px] text-[var(--text-secondary)]">{volMillions}M</span>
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
    <div className="fn-surface px-3.5 py-2.5 min-w-[180px]" style={{ boxShadow: 'var(--shadow-pop)' }}>
      <div className="mb-1.5 flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5">
        <span className="font-mono-num text-[12px] font-semibold text-[var(--text-primary)]">
          {label}
        </span>
        {netMargin && (
          <span
            className="font-mono-num text-[11px]"
            style={{ color: Number(netMargin) >= 0 ? 'var(--pos)' : 'var(--neg)' }}
          >
            {netMargin}% net margin
          </span>
        )}
      </div>
      {payload.map((entry) => (
        <div
          key={entry.dataKey}
          className="flex items-center justify-between gap-4 py-0.5 font-mono-num text-[12px]"
        >
          <span className="text-[var(--text-secondary)]">{entry.name}</span>
          <span className="text-[var(--text-primary)] font-semibold">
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

export default function OverviewTab({
  overview,
  loading,
  ingestState,
  onNavigateTab,
  theme = 'dark',
  isWatched = false,
  onToggleWatchlist,
}) {
  const [timeframe, setTimeframe] = useState('1Y');
  const [stmtTab, setStmtTab] = useState('income');

  const isLight = theme === 'light';
  const chartColors = useMemo(
    () =>
      isLight
        ? {
            grid: '#ECECE8',
            axis: '#6B7280',
            axisLine: '#E4E4E0',
            line: '#181A20',
            areaTop: 'rgba(24, 26, 32, 0.11)',
            areaBottom: 'rgba(24, 26, 32, 0.0)',
            meanRef: '#9CA3AF',
            volume: 'rgba(24, 26, 32, 0.08)',
            barPrimary: '#181A20',
            barSecondary: '#9CA3AF',
            labelPrimary: '#111317',
            labelSecondary: '#555B66',
            dotBg: '#FFFFFF',
          }
        : {
            grid: '#1D2028',
            axis: '#7D8392',
            axisLine: '#21242C',
            line: '#E2E4E9',
            areaTop: 'rgba(226, 228, 233, 0.15)',
            areaBottom: 'rgba(226, 228, 233, 0.0)',
            meanRef: '#5E6472',
            volume: 'rgba(255, 255, 255, 0.07)',
            barPrimary: '#D4D7DF',
            barSecondary: '#4B5263',
            labelPrimary: '#EDEDEF',
            labelSecondary: '#9CA3AF',
            dotBg: '#121418',
          },
    [isLight]
  );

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
      gmBpsBadge = `${bps >= 0 ? '+' : ''}${bps} bps YoY`;
    }
  }

  const filingDateLabel = ingestState?.filingDate
    ? ingestState.filingDate.slice(0, 10)
    : overview.rag_status?.filing_date?.slice(0, 10) || 'SEC EDGAR';

  const statementConfigs = {
    income: {
      header: 'Income Statement ($ Millions)',
      rows: [
        { label: 'Total Revenue', key: 'revenue', emphasis: true },
        { label: 'Gross Profit', key: 'gross_profit', emphasis: true },
        { label: 'Operating Income', key: 'operating_income', emphasis: true },
        { label: 'Net Income', key: 'net_income', emphasis: true, positiveHighlight: true },
      ],
    },
    balance: {
      header: 'Balance Sheet ($ Millions)',
      rows: [
        { label: 'Cash & Marketable Securities', key: 'cash_and_equivalents', emphasis: true },
        { label: 'Total Assets', key: 'total_assets', emphasis: true },
        { label: 'Total Debt', key: 'total_debt', emphasis: false },
        { label: "Shareholders' Equity", key: 'stockholders_equity', emphasis: true, positiveHighlight: true },
      ],
    },
    cashflow: {
      header: 'Cash Flow Statement ($ Millions)',
      rows: [
        { label: 'Operating Cash Flow', key: 'operating_cash_flow', emphasis: true },
        { label: 'Depreciation & Amortization', key: 'depreciation_amortization', emphasis: false },
        { label: 'Capital Expenditures', key: 'capex', emphasis: false, negativeOutflow: true },
        { label: 'Free Cash Flow', key: 'free_cash_flow', emphasis: true, positiveHighlight: true },
      ],
    },
  };

  const activeStmt = statementConfigs[stmtTab];

  return (
    <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 py-8 flex flex-col gap-7">
      {/* Company Header */}
      <ScrollReveal>
        <section
          aria-labelledby="company-heading"
          className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[var(--border-subtle)]"
        >
          <div>
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h1
                id="company-heading"
                className="font-editorial text-[28px] sm:text-[34px] leading-tight font-normal text-[var(--text-primary)]"
              >
                {overview.company_name}
              </h1>
              <span className="font-mono-num text-[13px] text-[var(--text-muted)]">
                {overview.exchange}: {overview.ticker}
              </span>
            </div>
            <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
              {overview.industry || overview.sector} · Form 10-K ({filingDateLabel}) · P/E{' '}
              <span className="font-mono-num text-[var(--text-primary)]">
                {overview.pe_ratio ? `${overview.pe_ratio}x` : '—'}
              </span>{' '}
              · EV/EBITDA{' '}
              <span className="font-mono-num text-[var(--text-primary)]">
                {overview.ev_ebitda ? `${overview.ev_ebitda}x` : '—'}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onToggleWatchlist && (
              <button
                type="button"
                onClick={onToggleWatchlist}
                aria-label={isWatched ? 'Remove from watchlist' : 'Add to watchlist'}
                className="fn-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-[13px] cursor-pointer"
                style={isWatched ? { borderColor: 'var(--accent-border)' } : undefined}
              >
                <Star
                  className="h-3.5 w-3.5"
                  strokeWidth={1.6}
                  fill={isWatched ? 'var(--accent)' : 'none'}
                  style={{ color: isWatched ? 'var(--accent)' : 'var(--text-secondary)' }}
                />
                <span>{isWatched ? 'Watching' : 'Watch'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigateTab('copilot')}
              className="fn-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5" strokeWidth={1.6} />
              <span>Open 10-K Q&amp;A</span>
              <ArrowUpRight className="h-3.5 w-3.5 opacity-80" strokeWidth={1.6} />
            </button>
          </div>
        </section>
      </ScrollReveal>

      {/* 4-Card KPI Strip */}
      <section
        aria-label="Key financial metrics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch"
      >
        <ScrollReveal delay={0} className="h-full">
          <article className="fn-surface fn-surface-interactive h-full p-5 flex flex-col justify-between gap-3">
            <header className="flex items-center justify-between gap-2">
              <h2 className="text-[12px] font-medium text-[var(--text-secondary)]">Market Cap</h2>
              <span className="font-mono-num text-[11.5px] text-[var(--text-muted)]">
                {overview.shares_outstanding
                  ? `${(overview.shares_outstanding / 1e9).toFixed(2)}B shs`
                  : '—'}
              </span>
            </header>
            <p className="font-mono-num text-[24px] font-medium tracking-tight text-[var(--text-primary)]">
              {formatCompactCurrency(overview.market_cap, 2)}
            </p>
          </article>
        </ScrollReveal>

        <ScrollReveal delay={40} className="h-full">
          <article className="fn-surface fn-surface-interactive h-full p-5 flex flex-col justify-between gap-3">
            <header className="flex items-center justify-between gap-2">
              <h2 className="text-[12px] font-medium text-[var(--text-secondary)]">Revenue (TTM)</h2>
              <span
                className="font-mono-num text-[11.5px] font-medium"
                style={{
                  color: (overview.yoy_revenue_growth_pct ?? 0) >= 0 ? 'var(--pos)' : 'var(--neg)',
                }}
              >
                {overview.yoy_revenue_growth_pct != null
                  ? `${formatPercent(overview.yoy_revenue_growth_pct, true, 1)} YoY`
                  : 'TTM'}
              </span>
            </header>
            <p className="font-mono-num text-[24px] font-medium tracking-tight text-[var(--text-primary)]">
              {formatCompactCurrency(overview.revenue_ttm, 1)}
            </p>
          </article>
        </ScrollReveal>

        <ScrollReveal delay={80} className="h-full">
          <article className="fn-surface fn-surface-interactive h-full p-5 flex flex-col justify-between gap-3">
            <header className="flex items-center justify-between gap-2">
              <h2 className="text-[12px] font-medium text-[var(--text-secondary)]">Gross Margin</h2>
              <span
                className="font-mono-num text-[11.5px] font-medium"
                style={{
                  color: gmBpsBadge.startsWith('-') ? 'var(--neg)' : 'var(--pos)',
                }}
              >
                {gmBpsBadge}
              </span>
            </header>
            <p className="font-mono-num text-[24px] font-medium tracking-tight text-[var(--text-primary)]">
              {formatPercent(overview.gross_margin_pct, false, 1)}
            </p>
          </article>
        </ScrollReveal>

        <ScrollReveal delay={120} className="h-full">
          <article className="fn-surface fn-surface-interactive h-full p-5 flex flex-col justify-between gap-3">
            <header className="flex items-center justify-between gap-2">
              <h2 className="text-[12px] font-medium text-[var(--text-secondary)]">Free Cash Flow</h2>
              <span className="font-mono-num text-[11.5px] text-[var(--text-muted)]">
                {overview.fcf_margin_pct != null
                  ? `${overview.fcf_margin_pct.toFixed(1)}% margin`
                  : 'TTM'}
              </span>
            </header>
            <p className="font-mono-num text-[24px] font-medium tracking-tight text-[var(--text-primary)]">
              {formatCompactCurrency(overview.fcf_ttm, 1)}
            </p>
          </article>
        </ScrollReveal>
      </section>

      {/* Charts Row: 65% Price & Volume / 35% Annual Revenue & Net Income */}
      <section
        aria-label="Price performance and annual fundamentals"
        className="grid grid-cols-1 lg:grid-cols-[65fr_35fr] gap-4 items-stretch"
      >
        {/* Left (65%): Price & Volume */}
        <ScrollReveal delay={40} className="h-full">
          <article className="fn-surface h-full p-5 flex flex-col justify-between gap-4">
            <header className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                    Share Price &amp; Volume
                  </h2>
                  <span
                    className="px-2 py-0.5 rounded font-mono-num text-[11.5px] font-medium"
                    style={{
                      backgroundColor: periodStats.retPct >= 0 ? 'var(--pos-soft)' : 'var(--neg-soft)',
                      border: `1px solid ${
                        periodStats.retPct >= 0 ? 'var(--pos-border)' : 'var(--neg-border)'
                      }`,
                      color: periodStats.retPct >= 0 ? 'var(--pos)' : 'var(--neg)',
                    }}
                  >
                    {formatPercent(periodStats.retPct, true, 1)} ({timeframe})
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2.5 font-mono-num text-[11.5px] text-[var(--text-muted)]">
                  <span>High {formatPrice(periodStats.max)}</span>
                  <span>·</span>
                  <span>Low {formatPrice(periodStats.min)}</span>
                  <span>·</span>
                  <span>Avg {formatPrice(periodStats.mean)}</span>
                </div>
              </div>

              <div
                role="group"
                aria-label="Chart timeframe"
                className="inline-flex items-center p-0.5 fn-inset"
              >
                {['1M', '6M', '1Y', '5Y'].map((tf) => {
                  const active = timeframe === tf;
                  return (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setTimeframe(tf)}
                      className={`px-2.5 py-1 rounded-[4px] font-mono-num text-[11.5px] transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-medium border border-[var(--border-subtle)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent'
                      }`}
                    >
                      {tf}
                    </button>
                  );
                })}
              </div>
            </header>

            <div className="w-full h-[270px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={activePriceSeries}
                  margin={{ top: 10, right: 8, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="priceAreaFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={chartColors.areaTop} stopOpacity={1} />
                      <stop offset="100%" stopColor={chartColors.areaBottom} stopOpacity={0} />
                    </linearGradient>
                  </defs>

                  <CartesianGrid
                    stroke={chartColors.grid}
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: chartColors.axis, fontSize: 11, fontFamily: 'Geist Mono' }}
                    tickFormatter={(str) => (timeframe === '5Y' ? str.slice(0, 4) : str.slice(5))}
                    minTickGap={48}
                    axisLine={{ stroke: chartColors.axisLine }}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="price"
                    domain={['auto', 'auto']}
                    tick={{ fill: chartColors.axis, fontSize: 11, fontFamily: 'Geist Mono' }}
                    tickFormatter={(v) => `$${v}`}
                    axisLine={false}
                    tickLine={false}
                    width={52}
                  />
                  <YAxis
                    yAxisId="vol"
                    orientation="right"
                    domain={[0, (dataMax) => (dataMax || 1) * 4.5]}
                    hide
                  />
                  <Tooltip
                    content={<PriceVolumeTooltip baseClose={periodStats.first} />}
                    cursor={{ stroke: chartColors.meanRef, strokeWidth: 1, strokeDasharray: '3 3' }}
                  />
                  {periodStats.mean > 0 && (
                    <ReferenceLine
                      yAxisId="price"
                      y={periodStats.mean}
                      stroke={chartColors.meanRef}
                      strokeDasharray="4 4"
                      strokeOpacity={0.55}
                    />
                  )}
                  <Bar
                    yAxisId="vol"
                    dataKey="volume"
                    fill={chartColors.volume}
                    radius={[1, 1, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Area
                    yAxisId="price"
                    type="monotone"
                    dataKey="close"
                    stroke={chartColors.line}
                    strokeWidth={1.75}
                    fill="url(#priceAreaFill)"
                    activeDot={{
                      r: 4,
                      fill: chartColors.line,
                      stroke: chartColors.dotBg,
                      strokeWidth: 2,
                    }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </article>
        </ScrollReveal>

        {/* Right (35%): Annual Revenue vs Net Income */}
        <ScrollReveal delay={80} className="h-full">
          <article className="fn-surface h-full p-5 flex flex-col justify-between gap-4">
            <header>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  Revenue &amp; Net Income
                </h2>
                <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                  USD Billions
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-4 text-[12px] text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-[2px] inline-block"
                    style={{ backgroundColor: chartColors.barPrimary }}
                    aria-hidden="true"
                  />
                  <span>Revenue</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-[2px] inline-block"
                    style={{ backgroundColor: chartColors.barSecondary }}
                    aria-hidden="true"
                  />
                  <span>Net Income</span>
                </span>
              </div>
            </header>

            <div className="w-full h-[270px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={barChartData}
                  margin={{ top: 18, right: 8, left: -10, bottom: 0 }}
                  barGap={4}
                >
                  <CartesianGrid
                    stroke={chartColors.grid}
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="year"
                    tick={{ fill: chartColors.axis, fontSize: 11, fontFamily: 'Geist Mono' }}
                    axisLine={{ stroke: chartColors.axisLine }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: chartColors.axis, fontSize: 11, fontFamily: 'Geist Mono' }}
                    axisLine={false}
                    tickLine={false}
                    width={40}
                  />
                  <Tooltip
                    content={<RevenueNetIncomeTooltip />}
                    cursor={{ fill: chartColors.volume }}
                  />
                  <Bar
                    dataKey="revenueB"
                    name="Revenue"
                    fill={chartColors.barPrimary}
                    radius={[2, 2, 0, 0]}
                    maxBarSize={24}
                  >
                    <LabelList
                      dataKey="revenueB"
                      position="top"
                      fill={chartColors.labelPrimary}
                      fontSize={10}
                      fontFamily="Geist Mono"
                    />
                  </Bar>
                  <Bar
                    dataKey="netIncomeB"
                    name="Net Income"
                    fill={chartColors.barSecondary}
                    radius={[2, 2, 0, 0]}
                    maxBarSize={24}
                  >
                    <LabelList
                      dataKey="netIncomeB"
                      position="top"
                      fill={chartColors.labelSecondary}
                      fontSize={10}
                      fontFamily="Geist Mono"
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </article>
        </ScrollReveal>
      </section>

      {/* 24-Hour FinBERT News Sentiment & Directional Signal Engine */}
      <ScrollReveal delay={50}>
        <NewsSignalCard ticker={overview.ticker} />
      </ScrollReveal>

      {/* Standardized XBRL Financial Statements */}
      <ScrollReveal delay={60}>
        <section aria-labelledby="statements-heading" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h2
                id="statements-heading"
                className="text-[16px] font-semibold text-[var(--text-primary)]"
              >
                Financial Statements
              </h2>
              <span className="px-2 py-0.5 rounded fn-inset font-mono-num text-[11px] text-[var(--text-secondary)]">
                SEC XBRL
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div
                role="tablist"
                aria-label="Financial statement type"
                className="inline-flex items-center p-0.5 fn-inset"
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
                      className={`px-3 py-1 rounded-[4px] text-[12.5px] transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-medium border border-[var(--border-subtle)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  const headers = [activeStmt.header, ...displayYears.map((y) => `FY${String(y.year).slice(-2)}`)];
                  const csvRows = [
                    headers.join(','),
                    ...activeStmt.rows.map((r) => [
                      `"${r.label}"`,
                      ...displayYears.map((y) => (y[r.key] != null ? Math.round(Number(y[r.key]) / 1e6) : '')),
                    ].join(',')),
                  ];
                  const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${overview.ticker}_${stmtTab}_XBRL.csv`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                title="Download statement as CSV"
                className="fn-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.6} />
                <span className="hidden sm:inline">CSV</span>
              </button>
            </div>
          </div>

          <div className="w-full overflow-x-auto fn-surface">
            <table className="w-full border-collapse text-left min-w-[540px]">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/65">
                  <th
                    scope="col"
                    className="sticky-col py-2.5 px-4 text-[11.5px] font-medium uppercase tracking-wider text-[var(--text-muted)]"
                    style={{ backgroundColor: 'var(--bg-subtle)' }}
                  >
                    {activeStmt.header}
                  </th>
                  {displayYears.map((yrObj, idx) => {
                    const isLatest = idx === displayYears.length - 1;
                    return (
                      <th
                        key={yrObj.year}
                        scope="col"
                        className={`py-2.5 px-4 text-right font-mono-num text-[12px] ${
                          isLatest
                            ? 'text-[var(--text-primary)] font-semibold'
                            : 'text-[var(--text-muted)] font-medium'
                        }`}
                      >
                        FY{String(yrObj.year).slice(-2)}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {activeStmt.rows.map((rowSpec) => (
                  <tr
                    key={rowSpec.key}
                    className="hover:bg-[var(--bg-subtle)]/50 transition-colors"
                  >
                    <td
                      className={`sticky-col py-3 px-4 text-[13.5px] ${
                        rowSpec.emphasis
                          ? 'text-[var(--text-primary)] font-medium'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {rowSpec.label}
                    </td>
                    {displayYears.map((yrObj, idx) => {
                      const isLatest = idx === displayYears.length - 1;
                      const val = yrObj[rowSpec.key];
                      let textStyle = {};
                      if (rowSpec.negativeOutflow) {
                        textStyle = { color: 'var(--neg)' };
                      } else if (rowSpec.positiveHighlight && isLatest && (val ?? 0) > 0) {
                        textStyle = { color: 'var(--pos)' };
                      }
                      return (
                        <td
                          key={`${rowSpec.key}-${yrObj.year}`}
                          style={textStyle}
                          className={`py-3 px-4 text-right font-mono-num text-[13px] ${
                            rowSpec.emphasis
                              ? 'text-[var(--text-primary)]'
                              : 'text-[var(--text-secondary)]'
                          } ${isLatest && rowSpec.emphasis ? 'font-semibold' : ''}`}
                        >
                          {formatMillions(val, rowSpec.negativeOutflow)}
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
