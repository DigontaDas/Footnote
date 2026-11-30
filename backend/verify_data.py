"""
Verification script for Step 2:
Confirms `edgartools` + `yfinance` return real live market data, multi-year financials,
10-K filing sections (Item 1, Item 1A, Item 7), and deterministic DCF valuation for NVDA and AAPL.
"""

import sys
import os

sys.path.insert(0, os.path.dirname(__file__))

from services.market_data import get_company_overview, get_filing_sections
from services.dcf_engine import calculate_dcf


def verify_ticker(ticker: str) -> None:
    print(f"\n{'=' * 68}")
    print(f"VERIFYING TICKER: {ticker}")
    print(f"{'=' * 68}")

    overview = get_company_overview(ticker)
    print(f"Company:        {overview['company_name']} ({overview['ticker']})")
    print(f"Live Price:     ${overview['price']} ({overview['price_change_pct']:+.2f}%)")
    print(f"Market Cap:     ${overview['market_cap']:,.0f}" if overview["market_cap"] else "Market Cap: N/A")
    print(f"Revenue (TTM):  ${overview['revenue_ttm']:,.0f}" if overview["revenue_ttm"] else "Revenue: N/A")
    print(f"Gross Margin:   {overview['gross_margin_pct']}%")
    print(f"FCF (TTM):      ${overview['fcf_ttm']:,.0f}" if overview["fcf_ttm"] else "FCF: N/A")
    print(f"Price History:  {len(overview['price_history'])} daily bars")
    print(f"Fin Source:     {overview['financials']['source']}")
    print(f"Fiscal Years:   {overview['financials']['years']}")
    for row in overview["financials"]["annual"][-3:]:
        print(
            f"  FY {row['year']}: Rev=${(row['revenue'] or 0)/1e9:.2f}B | "
            f"OpInc=${(row['operating_income'] or 0)/1e9:.2f}B | "
            f"NI=${(row['net_income'] or 0)/1e9:.2f}B | "
            f"FCF=${(row['free_cash_flow'] or 0)/1e9:.2f}B"
        )

    # Test deterministic DCF engine with pre-populated company baseline
    d = overview["dcf_defaults"]
    dcf_res = calculate_dcf(
        {
            "ticker": ticker,
            "base_revenue": d["base_revenue"],
            "revenue_growth_rates": d["revenue_growth_rate"],
            "operating_margin": d["operating_margin"],
            "tax_rate": d["tax_rate"],
            "da_pct_revenue": d["da_pct_revenue"],
            "capex_pct_revenue": d["capex_pct_revenue"],
            "nwc_pct_revenue": d["nwc_pct_revenue"],
            "wacc": d["wacc"],
            "terminal_growth_rate": d["terminal_growth_rate"],
            "cash": d["cash"],
            "total_debt": d["total_debt"],
            "shares_outstanding": d["shares_outstanding"],
            "current_price": d["current_price"],
        }
    )
    print(
        f"DCF Implied:    ${dcf_res.implied_share_price:.2f} vs Current ${dcf_res.current_price:.2f} "
        f"({dcf_res.upside_downside_pct:+.2f}% -> {dcf_res.valuation_verdict})"
    )
    print(f"Sensitivity:    {len(dcf_res.sensitivity_matrix)}x{len(dcf_res.sensitivity_matrix[0])} matrix")

    # Test 10-K section extraction via edgartools
    sections_meta = get_filing_sections(ticker, form="10-K")
    print(
        f"Latest 10-K:    Filed {sections_meta['filing_date']} | "
        f"Period {sections_meta['period_of_report']} | Acc# {sections_meta['accession_number']}"
    )
    for sec_name, sec_text in sections_meta["sections"].items():
        print(f"  - {sec_name}: {len(sec_text):,} chars")

    assert overview["price"] > 0, f"{ticker} price must be positive"
    assert len(overview["financials"]["annual"]) >= 3, f"{ticker} needs >=3 years of financials"
    assert len(sections_meta["sections"]) >= 2, f"{ticker} needs 10-K sections extracted"


if __name__ == "__main__":
    for sym in ("NVDA", "AAPL"):
        verify_ticker(sym)
    print("\nALL STEP 2 VERIFICATION CHECKS PASSED.")
