"""
Deterministic Discounted Cash Flow (DCF) Valuation Engine.
Pure Python financial math — zero LLM involvement.
"""

from __future__ import annotations

from typing import List, Optional, Union
from pydantic import BaseModel, Field, field_validator


class DCFInput(BaseModel):
    ticker: Optional[str] = Field(default=None, description="Optional stock ticker symbol")
    base_revenue: float = Field(..., gt=0, description="Trailing 12M or latest annual revenue ($)")
    revenue_growth_rates: Union[float, List[float]] = Field(
        ...,
        description="Single annual growth rate (decimal, e.g. 0.12) or 5-year list of rates",
    )
    operating_margin: float = Field(
        ..., ge=-1.0, le=0.95, description="Target EBIT / Operating margin (decimal, e.g. 0.30)"
    )
    tax_rate: float = Field(
        default=0.21, ge=0.0, le=0.60, description="Effective corporate tax rate (decimal, e.g. 0.21)"
    )
    da_pct_revenue: float = Field(
        default=0.035,
        ge=0.0,
        le=0.40,
        description="Depreciation & Amortization as % of revenue (decimal, e.g. 0.035)",
    )
    capex_pct_revenue: float = Field(
        default=0.045,
        ge=0.0,
        le=0.60,
        description="Capital Expenditures as % of revenue (decimal, e.g. 0.045)",
    )
    nwc_pct_revenue: float = Field(
        default=0.02,
        ge=-0.50,
        le=0.50,
        description="Net Working Capital intensity as % of incremental revenue (decimal, e.g. 0.02)",
    )
    wacc: float = Field(
        ..., gt=0.01, le=0.35, description="Weighted Average Cost of Capital (decimal, e.g. 0.095)"
    )
    terminal_growth_rate: float = Field(
        ..., ge=-0.02, le=0.10, description="Perpetual Gordon Growth rate (decimal, e.g. 0.03)"
    )
    cash: float = Field(default=0.0, ge=0.0, description="Cash & cash equivalents ($)")
    total_debt: float = Field(default=0.0, ge=0.0, description="Total short + long term debt ($)")
    shares_outstanding: float = Field(..., gt=0, description="Diluted shares outstanding")
    current_price: float = Field(..., gt=0, description="Current live market share price ($)")

    @field_validator("revenue_growth_rates")
    @classmethod
    def validate_growth_rates(cls, v: Union[float, List[float]]) -> List[float]:
        if isinstance(v, (int, float)):
            rate = float(v)
            if rate < -0.80 or rate > 2.50:
                raise ValueError("Revenue growth rate must be between -80% (-0.80) and +250% (2.50).")
            return [rate] * 5
        if len(v) == 0:
            raise ValueError("revenue_growth_rates cannot be empty.")
        if len(v) == 1:
            return [float(v[0])] * 5
        if len(v) != 5:
            raise ValueError("revenue_growth_rates must be a single float or a 5-year array.")
        for rate in v:
            if rate < -0.80 or rate > 2.50:
                raise ValueError("Each annual revenue growth rate must be between -0.80 and 2.50.")
        return [float(x) for x in v]


class YearlyProjection(BaseModel):
    year: int
    growth_rate: float
    revenue: float
    ebit: float
    nopat: float
    da: float
    capex: float
    delta_nwc: float
    ufcf: float
    discount_factor: float
    pv_ufcf: float


class SensitivityCell(BaseModel):
    wacc: float
    terminal_growth_rate: float
    implied_price: Optional[float]
    upside_pct: Optional[float]
    is_base_case: bool = False
    is_valid: bool = True


class DCFOutput(BaseModel):
    ticker: Optional[str] = None
    current_price: float
    implied_share_price: float
    upside_downside_pct: float
    valuation_verdict: str
    enterprise_value: float
    equity_value: float
    sum_pv_ufcf: float
    terminal_value: float
    pv_terminal_value: float
    terminal_value_pct_ev: float
    net_debt: float
    wacc: float
    terminal_growth_rate: float
    projections: List[YearlyProjection]
    sensitivity_wacc_axis: List[float]
    sensitivity_tgr_axis: List[float]
    sensitivity_matrix: List[List[SensitivityCell]]


def _compute_core_valuation(
    projections_ufcf: List[float],
    wacc: float,
    terminal_growth_rate: float,
    cash: float,
    total_debt: float,
    shares_outstanding: float,
) -> tuple[List[float], float, float, float, float, float]:
    """Compute PVs, Terminal Value, Enterprise Value, Equity Value, and Implied Share Price."""
    if wacc <= terminal_growth_rate:
        raise ValueError(
            f"WACC ({wacc:.4f}) must be strictly greater than terminal growth rate ({terminal_growth_rate:.4f})."
        )
    if wacc - terminal_growth_rate < 0.0025:
        raise ValueError(
            f"Spread between WACC ({wacc:.2%}) and terminal growth ({terminal_growth_rate:.2%}) "
            "must be at least 25 bps (0.25%) for Gordon Growth stability."
        )

    pv_ufcfs: List[float] = []
    for idx, ufcf in enumerate(projections_ufcf, start=1):
        pv_ufcfs.append(ufcf / ((1.0 + wacc) ** idx))

    sum_pv_ufcf = sum(pv_ufcfs)
    ufcf_5 = projections_ufcf[-1]
    terminal_value = (ufcf_5 * (1.0 + terminal_growth_rate)) / (wacc - terminal_growth_rate)
    pv_terminal_value = terminal_value / ((1.0 + wacc) ** 5)

    enterprise_value = sum_pv_ufcf + pv_terminal_value
    equity_value = enterprise_value + cash - total_debt
    implied_price = equity_value / shares_outstanding

    return pv_ufcfs, sum_pv_ufcf, terminal_value, pv_terminal_value, enterprise_value, implied_price


def calculate_dcf(params: Union[DCFInput, dict]) -> DCFOutput:
    """
    Execute a deterministic 5-year Unlevered Free Cash Flow (UFCF) DCF valuation
    with Gordon Growth Terminal Value and a 5x5 WACC vs. Terminal Growth sensitivity matrix.
    """
    data = params if isinstance(params, DCFInput) else DCFInput(**params)

    growth_rates: List[float] = (
        data.revenue_growth_rates
        if isinstance(data.revenue_growth_rates, list)
        else [float(data.revenue_growth_rates)] * 5
    )

    if data.wacc <= data.terminal_growth_rate:
        raise ValueError(
            f"Invalid valuation assumptions: WACC ({data.wacc:.2%}) must exceed "
            f"Terminal Growth Rate ({data.terminal_growth_rate:.2%})."
        )

    # Step 1: Project 5-year unlevered operating cash flows
    raw_rows: List[dict] = []
    prev_revenue = data.base_revenue

    for year_idx in range(1, 6):
        g = growth_rates[year_idx - 1]
        revenue = prev_revenue * (1.0 + g)
        ebit = revenue * data.operating_margin
        nopat = ebit * (1.0 - data.tax_rate)
        da = revenue * data.da_pct_revenue
        capex = revenue * data.capex_pct_revenue
        delta_nwc = (revenue - prev_revenue) * data.nwc_pct_revenue
        ufcf = nopat + da - capex - delta_nwc

        raw_rows.append(
            {
                "year": year_idx,
                "growth_rate": round(g, 6),
                "revenue": revenue,
                "ebit": ebit,
                "nopat": nopat,
                "da": da,
                "capex": capex,
                "delta_nwc": delta_nwc,
                "ufcf": ufcf,
            }
        )
        prev_revenue = revenue

    ufcf_series = [r["ufcf"] for r in raw_rows]

    # Step 2–6: Discount cash flows, Terminal Value, EV, Equity Value, Share Price
    (
        pv_ufcfs,
        sum_pv_ufcf,
        terminal_value,
        pv_terminal_value,
        enterprise_value,
        implied_share_price,
    ) = _compute_core_valuation(
        projections_ufcf=ufcf_series,
        wacc=data.wacc,
        terminal_growth_rate=data.terminal_growth_rate,
        cash=data.cash,
        total_debt=data.total_debt,
        shares_outstanding=data.shares_outstanding,
    )

    equity_value = enterprise_value + data.cash - data.total_debt
    upside_pct = ((implied_share_price - data.current_price) / data.current_price) * 100.0

    if upside_pct >= 5.0:
        verdict = "UNDERVALUED"
    elif upside_pct <= -5.0:
        verdict = "OVERVALUED"
    else:
        verdict = "FAIRLY VALUED"

    projections: List[YearlyProjection] = []
    for idx, row in enumerate(raw_rows):
        year_num = row["year"]
        discount_factor = 1.0 / ((1.0 + data.wacc) ** year_num)
        projections.append(
            YearlyProjection(
                year=year_num,
                growth_rate=row["growth_rate"],
                revenue=round(row["revenue"], 2),
                ebit=round(row["ebit"], 2),
                nopat=round(row["nopat"], 2),
                da=round(row["da"], 2),
                capex=round(row["capex"], 2),
                delta_nwc=round(row["delta_nwc"], 2),
                ufcf=round(row["ufcf"], 2),
                discount_factor=round(discount_factor, 6),
                pv_ufcf=round(pv_ufcfs[idx], 2),
            )
        )

    # Step 7: 5x5 Sensitivity Matrix
    # WACC: ±1.0% in 0.5% steps -> [-0.01, -0.005, 0, +0.005, +0.01]
    # Terminal Growth Rate: ±0.5% in 0.25% steps -> [-0.005, -0.0025, 0, +0.0025, +0.005]
    wacc_steps = [round(data.wacc + delta, 6) for delta in (-0.01, -0.005, 0.0, 0.005, 0.01)]
    tgr_steps = [
        round(data.terminal_growth_rate + delta, 6)
        for delta in (-0.005, -0.0025, 0.0, 0.0025, 0.005)
    ]

    sensitivity_matrix: List[List[SensitivityCell]] = []
    for w_idx, w_val in enumerate(wacc_steps):
        matrix_row: List[SensitivityCell] = []
        for g_idx, g_val in enumerate(tgr_steps):
            is_base = w_idx == 2 and g_idx == 2
            if w_val <= 0.005 or w_val <= g_val or (w_val - g_val) < 0.0025:
                matrix_row.append(
                    SensitivityCell(
                        wacc=w_val,
                        terminal_growth_rate=g_val,
                        implied_price=None,
                        upside_pct=None,
                        is_base_case=is_base,
                        is_valid=False,
                    )
                )
            else:
                _, _, _, _, _, cell_price = _compute_core_valuation(
                    projections_ufcf=ufcf_series,
                    wacc=w_val,
                    terminal_growth_rate=g_val,
                    cash=data.cash,
                    total_debt=data.total_debt,
                    shares_outstanding=data.shares_outstanding,
                )
                cell_upside = ((cell_price - data.current_price) / data.current_price) * 100.0
                matrix_row.append(
                    SensitivityCell(
                        wacc=w_val,
                        terminal_growth_rate=g_val,
                        implied_price=round(cell_price, 2),
                        upside_pct=round(cell_upside, 2),
                        is_base_case=is_base,
                        is_valid=True,
                    )
                )
        sensitivity_matrix.append(matrix_row)

    tv_pct_ev = (pv_terminal_value / enterprise_value * 100.0) if enterprise_value != 0 else 0.0

    return DCFOutput(
        ticker=data.ticker,
        current_price=round(data.current_price, 2),
        implied_share_price=round(implied_share_price, 2),
        upside_downside_pct=round(upside_pct, 2),
        valuation_verdict=verdict,
        enterprise_value=round(enterprise_value, 2),
        equity_value=round(equity_value, 2),
        sum_pv_ufcf=round(sum_pv_ufcf, 2),
        terminal_value=round(terminal_value, 2),
        pv_terminal_value=round(pv_terminal_value, 2),
        terminal_value_pct_ev=round(tv_pct_ev, 2),
        net_debt=round(data.total_debt - data.cash, 2),
        wacc=data.wacc,
        terminal_growth_rate=data.terminal_growth_rate,
        projections=projections,
        sensitivity_wacc_axis=wacc_steps,
        sensitivity_tgr_axis=tgr_steps,
        sensitivity_matrix=sensitivity_matrix,
    )
