import React, { useEffect, useState } from 'react';
import {
  calculateDcfValuation,
  formatCompactCurrency,
  formatPrice,
} from '../lib/api';
import ScrollReveal from './ScrollReveal';

function formatBillions(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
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
      <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-gutter-xl py-gutter-xl grid grid-cols-1 lg:grid-cols-[35fr_65fr] gap-gutter-lg">
        <div className="h-[520px] rounded bg-elevated-charcoal border border-hairline-border skeleton-shimmer" />
        <div className="h-[520px] rounded bg-elevated-charcoal border border-hairline-border skeleton-shimmer" />
      </main>
    );
  }

  const updateSlider = (key, val) => {
    setParams((prev) => ({ ...prev, [key]: Number(val) }));
  };

  const netCash = params.cash - params.total_debt;
  const netCashSign = netCash >= 0 ? '+' : '-';
  const sharesB = (params.shares_outstanding / 1e9).toFixed(1);
  const upsidePct = result?.upside_downside_pct ?? 0;
  const isUndervalued = upsidePct >= 0;

  return (
    <main className="relative z-10 flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-gutter-xl py-gutter-xl grid grid-cols-1 lg:grid-cols-[35fr_65fr] gap-gutter-lg items-start">
      {/* Left Column (35%): Assumptions Panel */}
      <ScrollReveal direction="left">
      <aside
        aria-label="Valuation Assumptions"
        className="glass-card rounded-[6px] p-gutter-lg flex flex-col gap-gutter-lg"
      >
        <header className="flex items-center justify-between gap-gutter-sm pb-gutter-md border-b border-hairline-border">
          <div className="flex flex-col gap-gutter-xs">
            <h1 className="font-headline text-headline-md text-crisp-off-white">
              Valuation Assumptions
            </h1>
            <p className="font-body text-body-sm text-muted-slate">
              {overview.ticker} Base {formatCompactCurrency(params.base_revenue, 1)} · {sharesB}B
              Diluted Shares
            </p>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="font-body text-label-md text-warm-gold hover:text-crisp-off-white transition-colors duration-120 shrink-0 cursor-pointer"
          >
            Reset to Consensus
          </button>
        </header>

        {/* 5 Sleek Institutional Sliders */}
        <div className="flex flex-col gap-gutter-lg">
          {/* Slider 1: 5-Year Revenue Growth */}
          <div className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-sm">
              <label
                htmlFor="slider-rev-growth"
                className="font-body text-label-lg text-crisp-off-white"
              >
                5-Year Revenue Growth
              </label>
              <span className="font-mono text-mono-md text-warm-gold tabular-nums">
                {(params.revenue_growth_rate * 100).toFixed(1)}%
              </span>
            </div>
            <input
              id="slider-rev-growth"
              type="range"
              min="-0.05"
              max="0.45"
              step="0.005"
              value={params.revenue_growth_rate}
              onChange={(e) => updateSlider('revenue_growth_rate', e.target.value)}
              className="dcf-slider"
            />
            <div className="flex justify-between font-mono text-mono-sm text-muted-slate tabular-nums">
              <span>-5.0%</span>
              <span>45.0%</span>
            </div>
          </div>

          {/* Slider 2: Operating Margin */}
          <div className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-sm">
              <label
                htmlFor="slider-op-margin"
                className="font-body text-label-lg text-crisp-off-white"
              >
                Operating Margin
              </label>
              <span className="font-mono text-mono-md text-warm-gold tabular-nums">
                {(params.operating_margin * 100).toFixed(1)}%
              </span>
            </div>
            <input
              id="slider-op-margin"
              type="range"
              min="0.05"
              max="0.72"
              step="0.005"
              value={params.operating_margin}
              onChange={(e) => updateSlider('operating_margin', e.target.value)}
              className="dcf-slider"
            />
            <div className="flex justify-between font-mono text-mono-sm text-muted-slate tabular-nums">
              <span>5.0%</span>
              <span>72.0%</span>
            </div>
          </div>

          {/* Slider 3: WACC / Discount Rate */}
          <div className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-sm">
              <label htmlFor="slider-wacc" className="font-body text-label-lg text-crisp-off-white">
                WACC / Discount Rate
              </label>
              <span className="font-mono text-mono-md text-warm-gold tabular-nums">
                {(params.wacc * 100).toFixed(2)}%
              </span>
            </div>
            <input
              id="slider-wacc"
              type="range"
              min="0.065"
              max="0.15"
              step="0.0025"
              value={params.wacc}
              onChange={(e) => updateSlider('wacc', e.target.value)}
              className="dcf-slider"
            />
            <div className="flex justify-between font-mono text-mono-sm text-muted-slate tabular-nums">
              <span>6.5%</span>
              <span>15.0%</span>
            </div>
          </div>

          {/* Slider 4: Terminal Growth Rate */}
          <div className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-sm">
              <label htmlFor="slider-tgr" className="font-body text-label-lg text-crisp-off-white">
                Terminal Growth Rate
              </label>
              <span className="font-mono text-mono-md text-warm-gold tabular-nums">
                {(params.terminal_growth_rate * 100).toFixed(2)}%
              </span>
            </div>
            <input
              id="slider-tgr"
              type="range"
              min="0.01"
              max="0.05"
              step="0.0025"
              value={params.terminal_growth_rate}
              onChange={(e) => updateSlider('terminal_growth_rate', e.target.value)}
              className="dcf-slider"
            />
            <div className="flex justify-between font-mono text-mono-sm text-muted-slate tabular-nums">
              <span>1.0%</span>
              <span>5.0%</span>
            </div>
          </div>

          {/* Slider 5: Effective Tax Rate */}
          <div className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between gap-gutter-sm">
              <label htmlFor="slider-tax" className="font-body text-label-lg text-crisp-off-white">
                Effective Tax Rate
              </label>
              <span className="font-mono text-mono-md text-warm-gold tabular-nums">
                {(params.tax_rate * 100).toFixed(1)}%
              </span>
            </div>
            <input
              id="slider-tax"
              type="range"
              min="0.08"
              max="0.30"
              step="0.005"
              value={params.tax_rate}
              onChange={(e) => updateSlider('tax_rate', e.target.value)}
              className="dcf-slider"
            />
            <div className="flex justify-between font-mono text-mono-sm text-muted-slate tabular-nums">
              <span>8.0%</span>
              <span>30.0%</span>
            </div>
          </div>
        </div>

        {/* Capital Structure Bridge Note */}
        <footer className="pt-gutter-md border-t border-hairline-border flex flex-col gap-gutter-xs">
          <div className="flex justify-between font-mono text-mono-sm text-muted-slate tabular-nums">
            <span>Net Cash / (Debt)</span>
            <span className="text-crisp-off-white">
              {netCashSign}
              {formatCompactCurrency(Math.abs(netCash), 2)}
            </span>
          </div>
          <div className="flex justify-between font-mono text-mono-sm text-muted-slate tabular-nums">
            <span>CapEx Intensity</span>
            <span className="text-crisp-off-white">
              {(params.capex_pct_revenue * 100).toFixed(1)}% of Rev
            </span>
          </div>
        </footer>
      </aside>
      </ScrollReveal>

      {/* Right Column (65%): Valuation Output */}
      <section aria-label="DCF Valuation Output" className="flex flex-col gap-gutter-lg">
        {error && (
          <div className="rounded-[6px] border border-crimson bg-crimson-tint px-gutter-lg py-gutter-sm font-body text-body-sm text-crimson">
            {error}
          </div>
        )}

        {result && (
          <>
            {/* Top Hero Verdict Card */}
            <ScrollReveal delay={40}>
            <article className="glass-card glass-card-interactive rounded-[6px] p-gutter-lg flex flex-wrap items-center justify-between gap-gutter-lg">
              <div className="flex items-center gap-gutter-xl">
                <div className="flex flex-col gap-gutter-xs">
                  <span className="font-body text-label-md text-muted-slate uppercase tracking-wider">
                    Implied Share Price
                  </span>
                  <span className="font-mono text-display-lg text-crisp-off-white tabular-nums">
                    {formatPrice(result.implied_share_price)}
                  </span>
                </div>

                <div className="h-10 w-px bg-hairline-border" aria-hidden="true" />

                <div className="flex flex-col gap-gutter-xs">
                  <span className="font-body text-label-md text-muted-slate uppercase tracking-wider">
                    Current Price
                  </span>
                  <span className="font-mono text-mono-lg text-muted-slate tabular-nums">
                    {formatPrice(result.current_price)}
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:items-end gap-gutter-xs">
                <span
                  className={`px-gutter-md py-gutter-xs rounded-sm font-mono text-mono-md tabular-nums border ${
                    isUndervalued
                      ? 'bg-emerald-tint border-emerald text-emerald'
                      : 'bg-crimson-tint border-crimson text-crimson'
                  }`}
                >
                  {upsidePct >= 0 ? '+' : ''}
                  {upsidePct.toFixed(1)}% {isUndervalued ? 'UNDERVALUED' : 'OVERVALUED'}
                </span>
                <span className="font-mono text-mono-sm text-muted-slate tabular-nums">
                  Implied EV: {formatCompactCurrency(result.enterprise_value, 1)} · Equity Value:{' '}
                  {formatCompactCurrency(result.equity_value, 1)}
                </span>
              </div>
            </article>
            </ScrollReveal>

            {/* Middle Section: Compact 5-Year UFCF Projection Table */}
            <ScrollReveal delay={100}>
            <section aria-labelledby="ufcf-heading" className="flex flex-col gap-gutter-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="ufcf-heading" className="font-headline text-headline-sm text-crisp-off-white">
                  Unlevered Free Cash Flow (UFCF) Projection
                </h2>
                <span className="font-mono text-mono-sm text-muted-slate">
                  $ Billions · Present Value Discounted at WACC
                </span>
              </div>

              <div className="w-full overflow-x-auto glass-card rounded-[6px]">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-hairline-border bg-surface-subtle">
                      <th
                        scope="col"
                        className="py-gutter-sm px-gutter-md text-muted-slate uppercase tracking-wider font-body text-label-md"
                      >
                        Metric ($B)
                      </th>
                      {result.projections.map((p) => (
                        <th
                          key={p.year}
                          scope="col"
                          className="py-gutter-sm px-gutter-md text-right text-muted-slate uppercase tracking-wider font-mono text-mono-sm tabular-nums"
                        >
                          Year {p.year}
                        </th>
                      ))}
                      <th
                        scope="col"
                        className="py-gutter-sm px-gutter-md text-right text-warm-gold uppercase tracking-wider font-mono text-mono-sm tabular-nums"
                      >
                        Terminal
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline-border">
                    <tr className="hover:bg-surface-subtle transition-colors duration-120">
                      <td className="py-gutter-sm px-gutter-md text-crisp-off-white font-body text-body-sm">
                        Revenue
                      </td>
                      {result.projections.map((p) => (
                        <td
                          key={p.year}
                          className="py-gutter-sm px-gutter-md text-right text-crisp-off-white font-mono text-mono-sm tabular-nums"
                        >
                          {formatBillions(p.revenue)}
                        </td>
                      ))}
                      <td className="py-gutter-sm px-gutter-md text-right text-muted-slate font-mono text-mono-sm tabular-nums">
                        —
                      </td>
                    </tr>

                    <tr className="hover:bg-surface-subtle transition-colors duration-120">
                      <td className="py-gutter-sm px-gutter-md text-muted-slate font-body text-body-sm">
                        Operating Income (EBIT)
                      </td>
                      {result.projections.map((p) => (
                        <td
                          key={p.year}
                          className="py-gutter-sm px-gutter-md text-right text-muted-slate font-mono text-mono-sm tabular-nums"
                        >
                          {formatBillions(p.ebit)}
                        </td>
                      ))}
                      <td className="py-gutter-sm px-gutter-md text-right text-muted-slate font-mono text-mono-sm tabular-nums">
                        —
                      </td>
                    </tr>

                    <tr className="hover:bg-surface-subtle transition-colors duration-120">
                      <td className="py-gutter-sm px-gutter-md text-crisp-off-white font-body text-body-sm">
                        Unlevered FCF
                      </td>
                      {result.projections.map((p) => (
                        <td
                          key={p.year}
                          className="py-gutter-sm px-gutter-md text-right text-crisp-off-white font-mono text-mono-sm tabular-nums"
                        >
                          {formatBillions(p.ufcf)}
                        </td>
                      ))}
                      <td className="py-gutter-sm px-gutter-md text-right text-warm-gold font-mono text-mono-sm tabular-nums">
                        {formatBillions(result.terminal_value)}
                      </td>
                    </tr>

                    <tr className="bg-surface-subtle hover:bg-surface-subtle transition-colors duration-120">
                      <td className="py-gutter-sm px-gutter-md text-crisp-off-white font-body text-body-sm">
                        PV of Cash Flows
                      </td>
                      {result.projections.map((p) => (
                        <td
                          key={p.year}
                          className="py-gutter-sm px-gutter-md text-right text-emerald font-mono text-mono-sm tabular-nums"
                        >
                          {formatBillions(p.pv_ufcf)}
                        </td>
                      ))}
                      <td className="py-gutter-sm px-gutter-md text-right text-warm-gold font-mono text-mono-sm tabular-nums">
                        {formatBillions(result.pv_terminal_value)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
            </ScrollReveal>

            {/* Bottom Section: 5x5 Sensitivity Matrix Heatmap */}
            <ScrollReveal delay={160}>
            <section aria-labelledby="sensitivity-heading" className="flex flex-col gap-gutter-sm">
              <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                <h2
                  id="sensitivity-heading"
                  className="font-headline text-headline-sm text-crisp-off-white"
                >
                  Sensitivity Matrix (WACC vs. Terminal Growth Rate)
                </h2>
                <div className="flex items-center gap-gutter-md font-mono text-mono-sm">
                  <span className="inline-flex items-center gap-1.5 text-emerald">
                    <span
                      className="w-2.5 h-2.5 rounded-sm bg-emerald-tint border border-emerald inline-block"
                      aria-hidden="true"
                    />
                    <span>Undervalued (&gt; {formatPrice(result.current_price)})</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-crimson">
                    <span
                      className="w-2.5 h-2.5 rounded-sm bg-crimson-tint border border-crimson inline-block"
                      aria-hidden="true"
                    />
                    <span>Overvalued (&lt; {formatPrice(result.current_price)})</span>
                  </span>
                </div>
              </div>

              <div className="w-full overflow-x-auto glass-card rounded-[6px]">
                <table className="w-full border-collapse text-center">
                  <thead>
                    <tr className="border-b border-hairline-border bg-surface-subtle">
                      <th
                        scope="col"
                        className="py-gutter-sm px-gutter-md text-left text-muted-slate font-mono text-mono-sm uppercase"
                      >
                        WACC \ TGR
                      </th>
                      {result.sensitivity_tgr_axis.map((gVal, cIdx) => (
                        <th
                          key={gVal}
                          scope="col"
                          className={`py-gutter-sm px-gutter-md font-mono text-mono-sm tabular-nums ${
                            cIdx === 2 ? 'text-warm-gold' : 'text-muted-slate'
                          }`}
                        >
                          {(gVal * 100).toFixed(2)}%
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline-border font-mono text-mono-sm tabular-nums">
                    {result.sensitivity_matrix.map((row, rIdx) => {
                      const wVal = result.sensitivity_wacc_axis[rIdx];
                      const isCenterRow = rIdx === 2;
                      return (
                        <tr key={wVal}>
                          <th
                            scope="row"
                            className={`py-gutter-sm px-gutter-md text-left bg-surface-subtle ${
                              isCenterRow ? 'text-warm-gold' : 'text-muted-slate'
                            }`}
                          >
                            {(wVal * 100).toFixed(2)}%
                          </th>
                          {row.map((cell, cIdx) => {
                            if (!cell.is_valid || cell.implied_price === null) {
                              return (
                                <td
                                  key={`${rIdx}-${cIdx}`}
                                  className="py-gutter-sm px-gutter-md bg-deep-obsidian text-muted-slate"
                                >
                                  —
                                </td>
                              );
                            }
                            const cellUnder = cell.implied_price >= result.current_price;
                            let cellClass = cellUnder
                              ? 'bg-emerald-tint text-emerald'
                              : 'bg-crimson-tint text-crimson';
                            if (cell.is_base_case) {
                              cellClass = `${
                                cellUnder ? 'bg-emerald-tint' : 'bg-crimson-tint'
                              } text-warm-gold border-2 border-warm-gold font-semibold`;
                            }
                            return (
                              <td
                                key={`${rIdx}-${cIdx}`}
                                className={`py-gutter-sm px-gutter-md ${cellClass}`}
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
