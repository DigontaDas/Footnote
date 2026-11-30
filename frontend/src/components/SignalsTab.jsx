import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, FileText, Loader2, TrendingDown, TrendingUp } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  fetchCompanySignals,
  formatMultiple,
  formatPercent,
  formatPrice,
} from '../lib/api';
import ScrollReveal from './ScrollReveal';

function EpsTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0]?.payload || {};
  return (
    <div className="fn-surface px-3.5 py-2.5 min-w-[165px]" style={{ boxShadow: 'var(--shadow-pop)' }}>
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-1">
        <span className="font-mono-num text-[11.5px] font-semibold text-[var(--text-primary)]">{label}</span>
        {row.surprise_pct != null && (
          <span
            className="font-mono-num text-[11px] font-medium"
            style={{ color: row.surprise_pct >= 0 ? 'var(--pos)' : 'var(--neg)' }}
          >
            {formatPercent(row.surprise_pct, true, 1)}
          </span>
        )}
      </div>
      <div className="mt-1.5 space-y-0.5 font-mono-num text-[12px]">
        <div className="flex justify-between gap-4">
          <span className="text-[var(--text-secondary)]">Actual EPS</span>
          <span className="font-semibold text-[var(--text-primary)]">{formatPrice(row.eps_actual)}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="text-[var(--text-secondary)]">Estimate</span>
          <span className="text-[var(--text-secondary)]">{formatPrice(row.eps_estimate)}</span>
        </div>
      </div>
    </div>
  );
}

export default function SignalsTab({ ticker, theme = 'dark' }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const isLight = theme === 'light';
  const chartColors = useMemo(
    () =>
      isLight
        ? { grid: '#ECECE8', axis: '#6B7280', primary: '#181A20', secondary: '#9CA3AF' }
        : { grid: '#1D2028', axis: '#7D8392', primary: '#D4D7DF', secondary: '#4B5263' },
    [isLight]
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchCompanySignals(ticker)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load signals data.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ticker]);

  if (loading) {
    return (
      <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 py-8 space-y-5">
        <div className="fn-surface p-6 flex items-center gap-2 font-mono-num text-[12.5px] text-[var(--text-secondary)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Loading analyst targets, earnings history, technicals &amp; SEC EDGAR filings for {ticker}...</span>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="h-60 rounded-lg fn-surface skeleton-shimmer" />
          <div className="h-60 rounded-lg fn-surface skeleton-shimmer" />
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 py-8">
        <div
          className="rounded-[6px] px-4 py-3 text-[13px]"
          style={{ backgroundColor: 'var(--neg-soft)', border: '1px solid var(--neg-border)', color: 'var(--neg)' }}
        >
          {error || 'Signals data unavailable.'}
        </div>
      </main>
    );
  }

  const ac = data.analyst_consensus || {};
  const tech = data.technicals || {};
  const qual = data.quality || {};
  const eps = data.eps_history || [];
  const filings = data.recent_sec_filings || [];

  // Position of current price along analyst Low -> High range
  let targetPosPct = 50;
  let meanPosPct = 50;
  if (ac.target_low && ac.target_high && ac.target_high > ac.target_low) {
    const span = ac.target_high - ac.target_low;
    targetPosPct = Math.max(0, Math.min(100, ((ac.current_price - ac.target_low) / span) * 100));
    if (ac.target_mean) {
      meanPosPct = Math.max(0, Math.min(100, ((ac.target_mean - ac.target_low) / span) * 100));
    }
  }

  const rsiLabel =
    tech.rsi_14 == null
      ? '—'
      : tech.rsi_14 >= 70
      ? 'Overbought'
      : tech.rsi_14 <= 30
      ? 'Oversold'
      : 'Neutral';

  return (
    <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
      {/* Header */}
      <ScrollReveal>
        <header className="flex flex-wrap items-end justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
          <div>
            <span className="font-mono-num text-[11.5px] uppercase tracking-[0.14em]" style={{ color: 'var(--accent)' }}>
              Market Intelligence &amp; Filings Feed
            </span>
            <h1 className="mt-1 font-editorial text-[28px] sm:text-[32px] text-[var(--text-primary)]">
              {data.company_name} ({data.ticker}) Signals
            </h1>
          </div>
          {ac.recommendation && ac.recommendation !== 'None' && (
            <span
              className="px-3 py-1 rounded font-mono-num text-[12px] font-semibold uppercase"
              style={{
                backgroundColor: 'var(--accent-soft)',
                border: '1px solid var(--accent-border)',
                color: 'var(--accent)',
              }}
            >
              Consensus: {ac.recommendation} ({ac.analyst_count} analysts)
            </span>
          )}
        </header>
      </ScrollReveal>

      {/* Row 1: Analyst Price Targets + Technical Momentum */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Analyst Price Targets */}
        <ScrollReveal delay={30}>
          <section className="fn-surface fn-surface-interactive p-5 h-full flex flex-col justify-between gap-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  Wall Street Price Targets
                </h2>
                <p className="text-[12.5px] text-[var(--text-secondary)]">
                  12-month consensus target range vs. current price
                </p>
              </div>
              {ac.upside_to_mean_pct != null && (
                <span
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded font-mono-num text-[12px] font-semibold"
                  style={{
                    backgroundColor: ac.upside_to_mean_pct >= 0 ? 'var(--pos-soft)' : 'var(--neg-soft)',
                    border: `1px solid ${ac.upside_to_mean_pct >= 0 ? 'var(--pos-border)' : 'var(--neg-border)'}`,
                    color: ac.upside_to_mean_pct >= 0 ? 'var(--pos)' : 'var(--neg)',
                  }}
                >
                  {ac.upside_to_mean_pct >= 0 ? (
                    <TrendingUp className="h-3.5 w-3.5" />
                  ) : (
                    <TrendingDown className="h-3.5 w-3.5" />
                  )}
                  {formatPercent(ac.upside_to_mean_pct, true, 1)} to Mean
                </span>
              )}
            </div>

            {ac.target_low && ac.target_high ? (
              <div className="space-y-4">
                <div className="relative pt-6 pb-2">
                  {/* Track */}
                  <div className="h-2 rounded-full bg-[var(--bg-inset)] border border-[var(--border-subtle)] relative">
                    {/* Mean marker */}
                    <div
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-4 w-1 rounded-full"
                      style={{ left: `${meanPosPct}%`, backgroundColor: 'var(--accent)' }}
                      title={`Mean Target: ${formatPrice(ac.target_mean)}`}
                    />
                    {/* Current price marker */}
                    <div
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3.5 w-3.5 rounded-full border-2"
                      style={{
                        left: `${targetPosPct}%`,
                        backgroundColor: 'var(--text-primary)',
                        borderColor: 'var(--bg-surface)',
                      }}
                      title={`Current: ${formatPrice(ac.current_price)}`}
                    />
                  </div>
                  <div className="mt-2.5 flex justify-between font-mono-num text-[12px]">
                    <span className="text-[var(--text-muted)]">Low {formatPrice(ac.target_low)}</span>
                    <span className="font-semibold" style={{ color: 'var(--accent)' }}>
                      Mean {formatPrice(ac.target_mean)}
                    </span>
                    <span className="text-[var(--text-muted)]">High {formatPrice(ac.target_high)}</span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 pt-2 border-t border-[var(--border-subtle)] font-mono-num">
                  <div className="fn-inset p-3">
                    <div className="text-[11px] text-[var(--text-muted)]">Current</div>
                    <div className="mt-0.5 text-[14px] font-semibold text-[var(--text-primary)]">
                      {formatPrice(ac.current_price)}
                    </div>
                  </div>
                  <div className="fn-inset p-3">
                    <div className="text-[11px] text-[var(--text-muted)]">Median Target</div>
                    <div className="mt-0.5 text-[14px] font-semibold text-[var(--text-primary)]">
                      {formatPrice(ac.target_median)}
                    </div>
                  </div>
                  <div className="fn-inset p-3">
                    <div className="text-[11px] text-[var(--text-muted)]">Analysts</div>
                    <div className="mt-0.5 text-[14px] font-semibold text-[var(--text-primary)]">
                      {ac.analyst_count || '—'}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-[13px] text-[var(--text-muted)]">
                Analyst price target coverage is not published for this ticker.
              </p>
            )}
          </section>
        </ScrollReveal>

        {/* Technicals & Momentum */}
        <ScrollReveal delay={70}>
          <section className="fn-surface fn-surface-interactive p-5 h-full flex flex-col justify-between gap-4">
            <div>
              <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Technicals &amp; 52-Week Range
              </h2>
              <p className="text-[12.5px] text-[var(--text-secondary)]">
                Computed directly from trailing 1-year daily closing prices
              </p>
            </div>

            {tech.fifty_two_week_low != null && tech.fifty_two_week_high != null && (
              <div>
                <div className="flex justify-between font-mono-num text-[11.5px] text-[var(--text-muted)] mb-1.5">
                  <span>52W Low {formatPrice(tech.fifty_two_week_low)}</span>
                  <span className="text-[var(--text-primary)] font-medium">
                    {tech.range_position_pct != null ? `${tech.range_position_pct}% of range` : ''}
                  </span>
                  <span>52W High {formatPrice(tech.fifty_two_week_high)}</span>
                </div>
                <div className="h-2 rounded-full bg-[var(--bg-inset)] border border-[var(--border-subtle)] overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${tech.range_position_pct ?? 50}%`,
                      backgroundColor: 'var(--accent)',
                    }}
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 font-mono-num">
              <div className="fn-inset p-3">
                <div className="text-[11px] text-[var(--text-muted)]">RSI (14)</div>
                <div className="mt-0.5 text-[14px] font-semibold text-[var(--text-primary)]">
                  {tech.rsi_14 ?? '—'}{' '}
                  <span className="text-[11px] font-normal text-[var(--text-secondary)]">
                    {rsiLabel}
                  </span>
                </div>
              </div>
              <div className="fn-inset p-3">
                <div className="text-[11px] text-[var(--text-muted)]">50D SMA</div>
                <div
                  className="mt-0.5 text-[14px] font-semibold"
                  style={{
                    color: tech.above_sma_50 == null ? 'var(--text-primary)' : tech.above_sma_50 ? 'var(--pos)' : 'var(--neg)',
                  }}
                >
                  {formatPrice(tech.sma_50)}
                </div>
              </div>
              <div className="fn-inset p-3">
                <div className="text-[11px] text-[var(--text-muted)]">200D SMA</div>
                <div
                  className="mt-0.5 text-[14px] font-semibold"
                  style={{
                    color: tech.above_sma_200 == null ? 'var(--text-primary)' : tech.above_sma_200 ? 'var(--pos)' : 'var(--neg)',
                  }}
                >
                  {formatPrice(tech.sma_200)}
                </div>
              </div>
              <div className="fn-inset p-3">
                <div className="text-[11px] text-[var(--text-muted)]">1Y Volatility</div>
                <div className="mt-0.5 text-[14px] font-semibold text-[var(--text-primary)]">
                  {tech.annualized_volatility_pct != null ? `${tech.annualized_volatility_pct}%` : '—'}
                </div>
              </div>
              <div className="fn-inset p-3">
                <div className="text-[11px] text-[var(--text-muted)]">Beta</div>
                <div className="mt-0.5 text-[14px] font-semibold text-[var(--text-primary)]">
                  {tech.beta ?? '—'}
                </div>
              </div>
              <div className="fn-inset p-3">
                <div className="text-[11px] text-[var(--text-muted)]">Dividend Yield</div>
                <div className="mt-0.5 text-[14px] font-semibold text-[var(--text-primary)]">
                  {tech.dividend_yield_pct != null ? `${tech.dividend_yield_pct}%` : '—'}
                </div>
              </div>
            </div>
          </section>
        </ScrollReveal>
      </div>

      {/* Row 2: Quality & Balance Sheet Scorecard */}
      <ScrollReveal delay={50}>
        <section className="fn-surface p-5">
          <div className="flex items-center justify-between mb-3.5">
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
              Financial Health &amp; Valuation Ratios
            </h2>
            <span className="font-mono-num text-[11.5px] text-[var(--text-muted)]">TTM / MRQ</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 font-mono-num">
            {[
              { label: 'ROE', val: qual.roe_pct != null ? `${qual.roe_pct}%` : '—' },
              { label: 'ROA', val: qual.roa_pct != null ? `${qual.roa_pct}%` : '—' },
              { label: 'Net Margin', val: qual.net_margin_pct != null ? `${qual.net_margin_pct}%` : '—' },
              { label: 'Op Margin', val: qual.operating_margin_pct != null ? `${qual.operating_margin_pct}%` : '—' },
              { label: 'Current Ratio', val: qual.current_ratio != null ? `${qual.current_ratio}x` : '—' },
              { label: 'Debt / Equity', val: qual.debt_to_equity != null ? `${qual.debt_to_equity}x` : '—' },
              { label: 'Forward P/E', val: formatMultiple(qual.forward_pe, 'x') },
              { label: 'Price / Sales', val: formatMultiple(qual.price_to_sales, 'x') },
            ].map((m) => (
              <div key={m.label} className="fn-inset p-3">
                <div className="text-[11px] text-[var(--text-muted)]">{m.label}</div>
                <div className="mt-1 text-[14px] font-semibold text-[var(--text-primary)]">{m.val}</div>
              </div>
            ))}
          </div>
        </section>
      </ScrollReveal>

      {/* Row 3: Quarterly EPS Surprise Chart + Official SEC EDGAR Filings Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left (6 cols): Quarterly EPS History */}
        <ScrollReveal delay={60} className="lg:col-span-6">
          <section className="fn-surface p-5 h-full flex flex-col justify-between gap-4">
            <header className="flex items-center justify-between">
              <div>
                <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  Quarterly EPS: Actual vs. Estimate
                </h2>
                <p className="text-[12.5px] text-[var(--text-secondary)]">
                  Trailing 4 quarters earnings beat / miss history
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11.5px] text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-[2px] inline-block" style={{ backgroundColor: chartColors.primary }} />
                  Actual
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-[2px] inline-block" style={{ backgroundColor: chartColors.secondary }} />
                  Estimate
                </span>
              </div>
            </header>

            {eps.length > 0 ? (
              <>
                <div className="w-full h-[210px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={eps} margin={{ top: 10, right: 8, left: -12, bottom: 0 }} barGap={4}>
                      <CartesianGrid stroke={chartColors.grid} strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        dataKey="quarter"
                        tick={{ fill: chartColors.axis, fontSize: 11, fontFamily: 'Geist Mono' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fill: chartColors.axis, fontSize: 11, fontFamily: 'Geist Mono' }}
                        tickFormatter={(v) => `$${v}`}
                        axisLine={false}
                        tickLine={false}
                        width={44}
                      />
                      <Tooltip content={<EpsTooltip />} cursor={{ fill: 'rgba(128,128,128,0.08)' }} />
                      <Bar dataKey="eps_actual" name="Actual" fill={chartColors.primary} radius={[2, 2, 0, 0]} maxBarSize={26} />
                      <Bar dataKey="eps_estimate" name="Estimate" fill={chartColors.secondary} radius={[2, 2, 0, 0]} maxBarSize={26} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-[var(--border-subtle)] font-mono-num text-[11.5px]">
                  {eps.map((q) => (
                    <div key={q.quarter} className="fn-inset px-2.5 py-1.5 flex items-center justify-between">
                      <span className="text-[var(--text-muted)]">{q.quarter.slice(0, 7)}</span>
                      <span
                        className="font-semibold"
                        style={{ color: (q.surprise_pct ?? 0) >= 0 ? 'var(--pos)' : 'var(--neg)' }}
                      >
                        {q.surprise_pct != null ? formatPercent(q.surprise_pct, true, 1) : '—'}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="my-auto text-center text-[13px] text-[var(--text-muted)] py-10">
                Quarterly EPS surprise history not available for this ticker.
              </p>
            )}
          </section>
        </ScrollReveal>

        {/* Right (6 cols): Official SEC EDGAR Filings Feed */}
        <ScrollReveal delay={100} className="lg:col-span-6">
          <section className="fn-surface p-5 h-full flex flex-col gap-3">
            <header className="flex items-center justify-between">
              <div>
                <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  Recent SEC EDGAR Filings
                </h2>
                <p className="text-[12.5px] text-[var(--text-secondary)]">
                  Direct links to official 10-K, 10-Q, and 8-K submissions on sec.gov
                </p>
              </div>
              <FileText className="h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.6} />
            </header>

            {filings.length > 0 ? (
              <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
                {filings.map((f, idx) => (
                  <a
                    key={`${f.accession_number}-${idx}`}
                    href={f.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group py-2.5 flex items-center justify-between gap-3 hover:bg-[var(--bg-subtle)]/60 px-2 -mx-2 rounded transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="px-2 py-0.5 rounded font-mono-num text-[11px] font-semibold shrink-0"
                        style={{
                          backgroundColor: f.form === '10-K' ? 'var(--accent-soft)' : 'var(--bg-inset)',
                          border: `1px solid ${f.form === '10-K' ? 'var(--accent-border)' : 'var(--border-subtle)'}`,
                          color: f.form === '10-K' ? 'var(--accent)' : 'var(--text-primary)',
                        }}
                      >
                        {f.form}
                      </span>
                      <span className="font-mono-num text-[12px] text-[var(--text-secondary)] truncate">
                        {f.accession_number || 'EDGAR Submission'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono-num text-[12px] text-[var(--text-muted)]">
                        {f.filing_date}
                      </span>
                      <ExternalLink
                        className="h-3.5 w-3.5 text-[var(--text-muted)] group-hover:text-[var(--text-primary)]"
                        strokeWidth={1.6}
                      />
                    </div>
                  </a>
                ))}
              </div>
            ) : (
              <p className="my-auto text-center text-[13px] text-[var(--text-muted)] py-10">
                No recent SEC filings retrieved.
              </p>
            )}
          </section>
        </ScrollReveal>
      </div>
    </main>
  );
}
