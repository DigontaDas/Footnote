import React, { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  calculateDcfValuation,
  formatCompactCurrency,
  formatPrice,
} from '../lib/api';
import ScrollReveal from './ScrollReveal';

function formatBillions(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '-';
  const numB = Number(val) / 1e9;
  const sign = numB < 0 ? '-' : '';
  return `${sign}$${Math.abs(numB).toFixed(1)}`;
}

export default function DcfLabTab({ overview }) {
  const [params, setParams] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (overview?.dcf_defaults) {
      const d = overview.dcf_defaults;
      setParams({
        ticker: overview.ticker,
        base_revenue: d.base_revenue,
        revenue_growth_rate: d.revenue_growth_rate,
        operating_margin: d.operating_margin,
        tax_rate: d.tax_rate,
        da_pct_revenue: d.da_pct_revenue,
        capex_pct_revenue: d.capex_pct_revenue,
        nwc_pct_revenue: d.nwc_pct_revenue,
        wacc: d.wacc,
        terminal_growth_rate: d.terminal_growth_rate,
        cash: d.cash,
        total_debt: d.total_debt,
        shares_outstanding: d.shares_outstanding,
        current_price: d.current_price,
      });
    }
  }, [overview?.ticker]);

  useEffect(() => {
    if (!params) return;
    let cancelled = false;

    const timer = setTimeout(async () => {
      if (params.wacc <= params.terminal_growth_rate + 0.0025) {
        setError('WACC must exceed Terminal Growth Rate by at least 25 bps (0.25%).');
        return;
      }
      setError('');
      try {
        const res = await calculateDcfValuation({
          ticker: params.ticker,
          base_revenue: params.base_revenue,
          revenue_growth_rates: params.revenue_growth_rate,
          operating_margin: params.operating_margin,
          tax_rate: params.tax_rate,
          da_pct_revenue: params.da_pct_revenue,
          capex_pct_revenue: params.capex_pct_revenue,
          nwc_pct_revenue: params.nwc_pct_revenue,
          wacc: params.wacc,
          terminal_growth_rate: params.terminal_growth_rate,
          cash: params.cash,
          total_debt: params.total_debt,
          shares_outstanding: params.shares_outstanding,
          current_price: params.current_price,
        });
        if (!cancelled) setResult(res);
      } catch (err) {
        if (!cancelled) setError(err.message || 'DCF calculation failed.');
      }
    }, 70);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [params]);

  const handleReset = () => {
    if (!overview?.dcf_defaults) return;
    const d = overview.dcf_defaults;
    setParams({
      ticker: overview.ticker,
      base_revenue: d.base_revenue,
      revenue_growth_rate: d.revenue_growth_rate,
      operating_margin: d.operating_margin,
      tax_rate: d.tax_rate,
      da_pct_revenue: d.da_pct_revenue,
      capex_pct_revenue: d.capex_pct_revenue,
      nwc_pct_revenue: d.nwc_pct_revenue,
      wacc: d.wacc,
      terminal_growth_rate: d.terminal_growth_rate,
      cash: d.cash,
      total_debt: d.total_debt,
      shares_outstanding: d.shares_outstanding,
      current_price: d.current_price,
    });
  };

  if (!overview || !params) {
    return (
      <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 lg:grid-cols-[35fr_65fr] gap-6">
        <div className="h-[520px] rounded-lg fn-surface skeleton-shimmer" />
        <div className="h-[520px] rounded-lg fn-surface skeleton-shimmer" />
      </main>
    );
  }

  const updateSlider = (key, val) => {
    setParams((prev) => ({ ...prev, [key]: Number(val) }));
  };

  const netCash = params.cash - params.total_debt;
  const netCashSign = netCash >= 0 ? '+' : '-';
  const sharesB = (params.shares_outstanding / 1e9).toFixed(2);
  const upsidePct = result?.upside_downside_pct ?? 0;
  const isUndervalued = upsidePct >= 0;

  const sliders = [
    {
      id: 'slider-rev-growth',
      key: 'revenue_growth_rate',
      label: '5-Year Revenue Growth',
      min: -0.05,
      max: 0.45,
      step: 0.005,
      display: `${(params.revenue_growth_rate * 100).toFixed(1)}%`,
      minLabel: '-5.0%',
      maxLabel: '45.0%',
    },
    {
      id: 'slider-op-margin',
      key: 'operating_margin',
      label: 'Operating Margin',
      min: 0.05,
      max: 0.72,
      step: 0.005,
      display: `${(params.operating_margin * 100).toFixed(1)}%`,
      minLabel: '5.0%',
      maxLabel: '72.0%',
    },
    {
      id: 'slider-wacc',
      key: 'wacc',
      label: 'Discount Rate (WACC)',
      min: 0.065,
      max: 0.15,
      step: 0.0025,
      display: `${(params.wacc * 100).toFixed(2)}%`,
      minLabel: '6.5%',
      maxLabel: '15.0%',
    },
    {
      id: 'slider-tgr',
      key: 'terminal_growth_rate',
      label: 'Terminal Growth Rate',
      min: 0.01,
      max: 0.05,
      step: 0.0025,
      display: `${(params.terminal_growth_rate * 100).toFixed(2)}%`,
      minLabel: '1.0%',
      maxLabel: '5.0%',
    },
    {
      id: 'slider-tax',
      key: 'tax_rate',
      label: 'Effective Tax Rate',
      min: 0.08,
      max: 0.30,
      step: 0.005,
      display: `${(params.tax_rate * 100).toFixed(1)}%`,
      minLabel: '8.0%',
      maxLabel: '30.0%',
    },
  ];

  return (
    <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 lg:grid-cols-[35fr_65fr] gap-6 items-start">
      {/* Left Column (35%): Valuation Inputs */}
      <ScrollReveal>
        <aside aria-label="Valuation Assumptions" className="fn-surface p-5 flex flex-col gap-5">
          <header className="flex items-start justify-between gap-2 pb-4 border-b border-[var(--border-subtle)]">
            <div>
              <h1 className="text-[16px] font-semibold text-[var(--text-primary)]">
                Model Assumptions
              </h1>
              <p className="mt-0.5 text-[12.5px] text-[var(--text-secondary)]">
                {overview.ticker} base {formatCompactCurrency(params.base_revenue, 1)} · {sharesB}B
                diluted shares
              </p>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="fn-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-[12px] shrink-0 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={1.6} />
              <span>Reset</span>
            </button>
          </header>

          <div className="flex flex-col gap-5">
            {sliders.map((s) => (
              <div key={s.key} className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={s.id}
                    className="text-[13px] font-medium text-[var(--text-primary)]"
                  >
                    {s.label}
                  </label>
                  <span className="font-mono-num text-[13px] font-semibold text-[var(--text-primary)]">
                    {s.display}
                  </span>
                </div>
                <input
                  id={s.id}
                  type="range"
                  min={s.min}
                  max={s.max}
                  step={s.step}
                  value={params[s.key]}
                  onChange={(e) => updateSlider(s.key, e.target.value)}
                  className="dcf-slider"
                />
                <div className="flex justify-between font-mono-num text-[11px] text-[var(--text-muted)]">
                  <span>{s.minLabel}</span>
                  <span>{s.maxLabel}</span>
                </div>
              </div>
            ))}
          </div>

          <footer className="pt-4 border-t border-[var(--border-subtle)] flex flex-col gap-1.5 font-mono-num text-[12px]">
            <div className="flex justify-between text-[var(--text-secondary)]">
              <span>Net Cash / (Debt)</span>
              <span className="text-[var(--text-primary)]">
                {netCashSign}
                {formatCompactCurrency(Math.abs(netCash), 2)}
              </span>
            </div>
            <div className="flex justify-between text-[var(--text-secondary)]">
              <span>CapEx (% of Revenue)</span>
              <span className="text-[var(--text-primary)]">
                {(params.capex_pct_revenue * 100).toFixed(1)}%
              </span>
            </div>
          </footer>
        </aside>
      </ScrollReveal>

      {/* Right Column (65%): Valuation Output */}
      <section aria-label="DCF Valuation Output" className="flex flex-col gap-6">
        {error && (
          <div
            className="rounded-[6px] px-4 py-2.5 text-[13px]"
            style={{
              backgroundColor: 'var(--neg-soft)',
              border: '1px solid var(--neg-border)',
              color: 'var(--neg)',
            }}
          >
            {error}
          </div>
        )}

        {result && (
          <>
            {/* Summary Verdict Card */}
            <ScrollReveal delay={30}>
              <article className="fn-surface fn-surface-interactive p-5 sm:p-6 flex flex-wrap items-center justify-between gap-6">
                <div className="flex items-center gap-6 sm:gap-8">
                  <div className="flex flex-col gap-1">
                    <span className="text-[11.5px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                      Implied Value / Share
                    </span>
                    <span className="font-mono-num text-[32px] sm:text-[36px] leading-none font-medium tracking-tight text-[var(--text-primary)]">
                      {formatPrice(result.implied_share_price)}
                    </span>
                  </div>

                  <div className="h-10 w-px bg-[var(--border-subtle)]" aria-hidden="true" />

                  <div className="flex flex-col gap-1">
                    <span className="text-[11.5px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                      Current Share Price
                    </span>
                    <span className="font-mono-num text-[20px] leading-tight text-[var(--text-secondary)]">
                      {formatPrice(result.current_price)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col sm:items-end gap-1.5">
                  <span
                    className="px-3 py-1 rounded font-mono-num text-[12.5px] font-semibold"
                    style={{
                      backgroundColor: isUndervalued ? 'var(--pos-soft)' : 'var(--neg-soft)',
                      border: `1px solid ${
                        isUndervalued ? 'var(--pos-border)' : 'var(--neg-border)'
                      }`,
                      color: isUndervalued ? 'var(--pos)' : 'var(--neg)',
                    }}
                  >
                    {upsidePct >= 0 ? '+' : ''}
                    {upsidePct.toFixed(1)}% {isUndervalued ? 'Upside' : 'Downside'}
                  </span>
                  <span className="font-mono-num text-[12px] text-[var(--text-secondary)]">
                    Enterprise Value {formatCompactCurrency(result.enterprise_value, 1)} · Equity
                    Value {formatCompactCurrency(result.equity_value, 1)}
                  </span>
                </div>
              </article>
            </ScrollReveal>

            {/* 5-Year UFCF Projection Schedule */}
            <ScrollReveal delay={70}>
              <section aria-labelledby="ufcf-heading" className="flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2
                    id="ufcf-heading"
                    className="text-[15px] font-semibold text-[var(--text-primary)]"
                  >
                    5-Year Unlevered Free Cash Flow Schedule
                  </h2>
                  <span className="font-mono-num text-[11.5px] text-[var(--text-muted)]">
                    USD Billions · Discounted at {(params.wacc * 100).toFixed(2)}% WACC
                    <span className="sm:hidden ml-2" style={{ color: 'var(--accent)' }}>· Swipe →</span>
                  </span>
                </div>

                <div className="w-full overflow-x-auto touch-pan-x fn-surface">
                  <table className="w-full border-collapse text-left min-w-[410px]">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/65">
                        <th
                          scope="col"
                          className="sticky-col py-2 px-2.5 sm:py-2.5 sm:px-4 text-[10.5px] sm:text-[11.5px] font-medium uppercase tracking-wider text-[var(--text-muted)]"
                          style={{ backgroundColor: 'var(--bg-subtle)' }}
                        >
                          Line Item ($B)
                        </th>
                        {result.projections.map((p) => (
                          <th
                            key={p.year}
                            scope="col"
                            className="py-2 px-2 sm:py-2.5 sm:px-3.5 text-right font-mono-num text-[10.5px] sm:text-[11.5px] font-medium text-[var(--text-muted)]"
                          >
                            Yr {p.year}
                          </th>
                        ))}
                        <th
                          scope="col"
                          className="py-2 px-2.5 sm:py-2.5 sm:px-4 text-right font-mono-num text-[10.5px] sm:text-[11.5px] font-semibold text-[var(--text-primary)]"
                        >
                          Term
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      <tr className="hover:bg-[var(--bg-subtle)]/50">
                        <td className="sticky-col py-2 px-2.5 sm:py-2.5 sm:px-4 text-[11.5px] sm:text-[13px] font-medium text-[var(--text-primary)]">
                          Projected Revenue
                        </td>
                        {result.projections.map((p) => (
                          <td
                            key={p.year}
                            className="py-2 px-2 sm:py-2.5 sm:px-3.5 text-right font-mono-num text-[11.5px] sm:text-[12.5px] text-[var(--text-primary)]"
                          >
                            {formatBillions(p.revenue)}
                          </td>
                        ))}
                        <td className="py-2 px-2.5 sm:py-2.5 sm:px-4 text-right font-mono-num text-[11.5px] sm:text-[12.5px] text-[var(--text-muted)]">
                          -
                        </td>
                      </tr>

                      <tr className="hover:bg-[var(--bg-subtle)]/50">
                        <td className="sticky-col py-2 px-2.5 sm:py-2.5 sm:px-4 text-[11.5px] sm:text-[13px] text-[var(--text-secondary)]">
                          Operating Income
                        </td>
                        {result.projections.map((p) => (
                          <td
                            key={p.year}
                            className="py-2 px-2 sm:py-2.5 sm:px-3.5 text-right font-mono-num text-[11.5px] sm:text-[12.5px] text-[var(--text-secondary)]"
                          >
                            {formatBillions(p.ebit)}
                          </td>
                        ))}
                        <td className="py-2.5 px-4 text-right font-mono-num text-[12.5px] text-[var(--text-muted)]">
                          , 
                        </td>
                      </tr>

                      <tr className="hover:bg-[var(--bg-subtle)]/50">
                        <td className="sticky-col py-2.5 px-4 text-[13px] font-medium text-[var(--text-primary)]">
                          Unlevered FCF
                        </td>
                        {result.projections.map((p) => (
                          <td
                            key={p.year}
                            className="py-2.5 px-3.5 text-right font-mono-num text-[12.5px] text-[var(--text-primary)]"
                          >
                            {formatBillions(p.ufcf)}
                          </td>
                        ))}
                        <td className="py-2.5 px-4 text-right font-mono-num text-[12.5px] font-medium text-[var(--text-primary)]">
                          {formatBillions(result.terminal_value)}
                        </td>
                      </tr>

                      <tr className="bg-[var(--bg-subtle)]/45">
                        <td
                          className="sticky-col py-2.5 px-4 text-[13px] font-semibold text-[var(--text-primary)]"
                          style={{ backgroundColor: 'var(--bg-subtle)' }}
                        >
                          Present Value (PV)
                        </td>
                        {result.projections.map((p) => (
                          <td
                            key={p.year}
                            className="py-2.5 px-3.5 text-right font-mono-num text-[12.5px] font-medium"
                            style={{ color: 'var(--pos)' }}
                          >
                            {formatBillions(p.pv_ufcf)}
                          </td>
                        ))}
                        <td
                          className="py-2.5 px-4 text-right font-mono-num text-[12.5px] font-semibold"
                          style={{ color: 'var(--pos)' }}
                        >
                          {formatBillions(result.pv_terminal_value)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>
            </ScrollReveal>

            {/* 5x5 Sensitivity Matrix */}
            <ScrollReveal delay={110}>
              <section aria-labelledby="sensitivity-heading" className="flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2
                    id="sensitivity-heading"
                    className="text-[15px] font-semibold text-[var(--text-primary)]"
                  >
                    Sensitivity Table (WACC vs. Terminal Growth)
                  </h2>
                  <div className="flex items-center gap-4 font-mono-num text-[11.5px]">
                    <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--pos)' }}>
                      <span
                        className="w-2.5 h-2.5 rounded-[2px] inline-block"
                        style={{
                          backgroundColor: 'var(--pos-soft)',
                          border: '1px solid var(--pos-border)',
                        }}
                        aria-hidden="true"
                      />
                      <span>&ge; {formatPrice(result.current_price)}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--neg)' }}>
                      <span
                        className="w-2.5 h-2.5 rounded-[2px] inline-block"
                        style={{
                          backgroundColor: 'var(--neg-soft)',
                          border: '1px solid var(--neg-border)',
                        }}
                        aria-hidden="true"
                      />
                      <span>&lt; {formatPrice(result.current_price)}</span>
                    </span>
                  </div>
                </div>

                <div className="w-full overflow-x-auto touch-pan-x fn-surface">
                  <table className="w-full border-collapse text-center min-w-[380px]">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/65">
                        <th
                          scope="col"
                          className="sticky-col py-2 px-2 sm:py-2.5 sm:px-3.5 text-left font-mono-num text-[10.5px] sm:text-[11.5px] font-medium text-[var(--text-muted)]"
                          style={{ backgroundColor: 'var(--bg-subtle)' }}
                        >
                          WACC \ g
                        </th>
                        {result.sensitivity_tgr_axis.map((gVal, cIdx) => (
                          <th
                            key={gVal}
                            scope="col"
                            className={`py-2 px-2 sm:py-2.5 sm:px-3.5 font-mono-num text-[11px] sm:text-[12px] ${
                              cIdx === 2
                                ? 'text-[var(--text-primary)] font-semibold'
                                : 'text-[var(--text-muted)] font-medium'
                            }`}
                          >
                            {(gVal * 100).toFixed(2)}%
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] font-mono-num text-[11px] sm:text-[12.5px]">
                      {result.sensitivity_matrix.map((row, rIdx) => {
                        const wVal = result.sensitivity_wacc_axis[rIdx];
                        const isCenterRow = rIdx === 2;
                        return (
                          <tr key={wVal}>
                            <th
                              scope="row"
                              className={`sticky-col py-2 px-2 sm:py-2.5 sm:px-3.5 text-left bg-[var(--bg-subtle)]/55 ${
                                isCenterRow
                                  ? 'text-[var(--text-primary)] font-semibold'
                                  : 'text-[var(--text-muted)] font-medium'
                              }`}
                            >
                              {(wVal * 100).toFixed(2)}%
                            </th>
                            {row.map((cell, cIdx) => {
                              if (!cell.is_valid || cell.implied_price === null) {
                                return (
                                  <td
                                    key={`${rIdx}-${cIdx}`}
                                    className="py-2.5 px-3.5 bg-[var(--bg-inset)] text-[var(--text-muted)]"
                                  >
                                    , 
                                  </td>
                                );
                              }
                              const cellUnder = cell.implied_price >= result.current_price;
                              const cellStyle = {
                                backgroundColor: cellUnder ? 'var(--pos-soft)' : 'var(--neg-soft)',
                                color: cell.is_base_case
                                  ? 'var(--text-primary)'
                                  : cellUnder
                                  ? 'var(--pos)'
                                  : 'var(--neg)',
                                ...(cell.is_base_case
                                  ? {
                                      boxShadow: 'inset 0 0 0 2px var(--text-primary)',
                                    }
                                  : {}),
                              };

                              return (
                                <td
                                  key={`${rIdx}-${cIdx}`}
                                  style={cellStyle}
                                  className={`py-2.5 px-3.5 ${
                                    cell.is_base_case ? 'font-semibold' : ''
                                  }`}
                                >
                                  {formatPrice(cell.implied_price)}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </ScrollReveal>
          </>
        )}
      </section>
    </main>
  );
}
