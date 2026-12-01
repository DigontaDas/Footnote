"""
SEC EDGAR (`edgartools`) & Market Data (`yfinance`) Service.
Fetches live equity pricing, valuation multiples, 1-year price history,
3–5 years of standardized XBRL financial statements (with yfinance fallback),
and clean 10-K filing sections (Item 1, Item 1A, Item 7) backed by SQLite caching.
"""

from __future__ import annotations

import gc
import math
import os
import re
from typing import Any, Dict, List, Optional

import pandas as pd
import yfinance as yf
from dotenv import load_dotenv
try:
    from edgar import Company, set_identity
except ImportError:  # Lightweight desktop watcher executable doesn't bundle edgartools
    Company = None  # type: ignore[assignment]
    def set_identity(_identity: str) -> None:  # type: ignore[misc]
        pass

from .cache_store import get_cached, set_cached
from .concurrency import SINGLEFLIGHT, UPSTREAM_GOVERNOR
from .global_markets import (
    get_dse_company_overview,
    get_dse_company_signals,
    get_dse_live_quote,
    is_bangladesh_symbol,
)
from .security_middleware import validate_ticker_symbol

load_dotenv()
load_dotenv(os.path.join(os.path.dirname(__file__), "..", "..", ".env"))

SEC_IDENTITY = os.getenv("SEC_IDENTITY", "FootnoteResearch research@footnote.ai")
set_identity(SEC_IDENTITY)


class TickerNotFoundError(ValueError):
    """Raised when a stock ticker cannot be resolved in market data or SEC EDGAR."""


def _clean_num(val: Any) -> Optional[float]:
    """Convert numpy/pandas scalars to finite Python floats or None."""
    if val is None:
        return None
    try:
        f = float(val)
        if math.isnan(f) or math.isinf(f):
            return None
        return f
    except (TypeError, ValueError):
        return None


def _statement_to_df(stmt_obj: Any) -> Optional[pd.DataFrame]:
    """Safely convert an edgartools Statement object into a pandas DataFrame."""
    if stmt_obj is None:
        return None
    if isinstance(stmt_obj, pd.DataFrame):
        return stmt_obj
    for attr in ("to_dataframe", "get_dataframe"):
        fn = getattr(stmt_obj, attr, None)
        if callable(fn):
            try:
                df = fn()
                if isinstance(df, pd.DataFrame) and not df.empty:
                    return df
            except Exception:
                continue
    data_attr = getattr(stmt_obj, "data", None)
    if isinstance(data_attr, pd.DataFrame) and not data_attr.empty:
        return data_attr
    return None


def _extract_year_columns(df: pd.DataFrame) -> Dict[str, Any]:
    """Map column headers in an XBRL or yfinance DataFrame to 4-digit fiscal years."""
    year_map: Dict[str, Any] = {}
    for col in df.columns:
        col_str = str(col)
        # Skip metadata columns present in edgartools DataFrames
        if col_str.lower() in {
            "concept",
            "label",
            "level",
            "abstract",
            "dimension",
            "is_total",
            "section",
            "balance",
            "weight",
            "preferred_sign",
            "standard_concept",
        }:
            continue
        m = re.search(r"(20\d{2})", col_str)
        if m:
            yr = m.group(1)
            # Keep the first (usually latest/primary) column representing that fiscal year
            if yr not in year_map:
                year_map[yr] = col
    return year_map


def _lookup_edgar_metric(
    df: Optional[pd.DataFrame],
    year_cols: Dict[str, Any],
    concepts: List[str],
    label_patterns: List[str],
) -> Dict[str, float]:
    """Extract {year: float_value} from an edgartools XBRL statement DataFrame."""
    result: Dict[str, float] = {}
    if df is None or df.empty or not year_cols:
        return result

    # Filter out dimensional breakdown rows if present so we only grab consolidated totals
    working_df = df
    if "dimension" in working_df.columns:
        non_dim = working_df[working_df["dimension"].isna() | (working_df["dimension"] == False)]  # noqa: E712
        if not non_dim.empty:
            working_df = non_dim

    concept_col = "concept" if "concept" in working_df.columns else None
    label_col = "label" if "label" in working_df.columns else None

    matched_row = None

    # 1. Exact concept suffix match (e.g. us-gaap_Revenues or us-gaap:Revenues)
    if concept_col:
        for target_concept in concepts:
            target_lower = target_concept.lower()
            for _, row in working_df.iterrows():
                c_val = str(row.get(concept_col, "")).lower()
                if c_val.endswith(f"_{target_lower}") or c_val.endswith(f":{target_lower}") or c_val == target_lower:
                    matched_row = row
                    break
            if matched_row is not None:
                break

    # 2. Label regex match
    if matched_row is None and label_col:
        for pat in label_patterns:
            regex = re.compile(pat, re.I)
            for _, row in working_df.iterrows():
                lbl = str(row.get(label_col, "")).strip()
                if regex.search(lbl):
                    matched_row = row
                    break
            if matched_row is not None:
                break

    # 3. Index match if label/concept are in index
    if matched_row is None:
        for pat in label_patterns:
            regex = re.compile(pat, re.I)
            for idx_val, row in working_df.iterrows():
                if regex.search(str(idx_val)):
                    matched_row = row
                    break
            if matched_row is not None:
                break

    if matched_row is not None:
        for yr, col_key in year_cols.items():
            val = _clean_num(matched_row.get(col_key))
            if val is not None:
                result[yr] = val

    return result


def _lookup_yf_metric(df: Optional[pd.DataFrame], row_names: List[str]) -> Dict[str, float]:
    """Extract {year: float_value} from a yfinance annual statement DataFrame."""
    out: Dict[str, float] = {}
    if df is None or df.empty:
        return out

    index_map = {str(idx).strip().lower(): idx for idx in df.index}
    chosen_idx = None
    for candidate in row_names:
        c_low = candidate.lower()
        if c_low in index_map:
            chosen_idx = index_map[c_low]
            break

    if chosen_idx is None:
        for candidate in row_names:
            c_low = candidate.lower()
            for idx_low, orig_idx in index_map.items():
                if c_low in idx_low:
                    chosen_idx = orig_idx
                    break
            if chosen_idx is not None:
                break

    if chosen_idx is None:
        return out

    row = df.loc[chosen_idx]
    for col in df.columns:
        m = re.search(r"(20\d{2})", str(col))
        if not m:
            continue
        yr = m.group(1)
        val = _clean_num(row[col])
        if val is not None and yr not in out:
            out[yr] = val
    return out


def _merge_series(primary: Dict[str, float], fallback: Dict[str, float]) -> Dict[str, float]:
    merged = dict(fallback)
    for yr, val in primary.items():
        if val is not None:
            merged[yr] = val
    return merged


def _is_low_memory_cloud() -> bool:
    """Detect 512 MB cloud containers (e.g., Render Free) so heavy 300 MB XBRL/DOM parses are bypassed."""
    if os.getenv("FULL_EDGAR_MEMORY", "").strip().lower() in {"1", "true", "yes"}:
        return False
    return (
        os.getenv("RENDER", "").strip().lower() == "true"
        or os.getenv("LOW_MEMORY_MODE", "").strip().lower() in {"1", "true", "yes"}
    )


def _fetch_standardized_financials(ticker: str, yf_ticker: yf.Ticker) -> Dict[str, Any]:
    """
    Build 3–5 years of standardized annual Income Statement, Balance Sheet, and Cash Flow
    metrics using `edgartools` XBRL first (on full-RAM hosts) and `yfinance` as fast fallback.
    """
    cached = get_cached("financials_v1", ticker)
    if cached:
        return cached

    edgar_inc_df = None
    edgar_bal_df = None
    edgar_cf_df = None

    if Company is not None and not _is_low_memory_cloud():
        try:
            company = Company(ticker)
            if company and getattr(company, "cik", None):
                fin = company.get_financials()
                if fin is not None:
                    for m_name in ("income_statement", "get_income_statement"):
                        fn = getattr(fin, m_name, None)
                        if callable(fn):
                            edgar_inc_df = _statement_to_df(fn())
                            if edgar_inc_df is not None:
                                break
                    for m_name in ("balance_sheet", "get_balance_sheet"):
                        fn = getattr(fin, m_name, None)
                        if callable(fn):
                            edgar_bal_df = _statement_to_df(fn())
                            if edgar_bal_df is not None:
                                break
                    for m_name in ("cashflow_statement", "cash_flow_statement", "get_cash_flow_statement"):
                        fn = getattr(fin, m_name, None)
                        if callable(fn):
                            edgar_cf_df = _statement_to_df(fn())
                            if edgar_cf_df is not None:
                                break
        except Exception as exc:
            print(f"[EDGAR XBRL Notice] {ticker}: fallback to yfinance where needed ({exc})")

    inc_years = _extract_year_columns(edgar_inc_df) if edgar_inc_df is not None else {}
    bal_years = _extract_year_columns(edgar_bal_df) if edgar_bal_df is not None else {}
    cf_years = _extract_year_columns(edgar_cf_df) if edgar_cf_df is not None else {}

    # EDGAR XBRL extractions
    ed_rev = _lookup_edgar_metric(
        edgar_inc_df,
        inc_years,
        [
            "RevenueFromContractWithCustomerExcludingAssessedTax",
            "Revenues",
            "SalesRevenueNet",
            "RevenueFromContractWithCustomerIncludingAssessedTax",
        ],
        [r"^(total\s+)?revenues?$", r"^net\s+(sales|revenues?)$", r"^contract\s+revenues?$"],
    )
    ed_gp = _lookup_edgar_metric(
        edgar_inc_df,
        inc_years,
        ["GrossProfit"],
        [r"^gross\s+profit$", r"^gross\s+margin$"],
    )
    ed_opinc = _lookup_edgar_metric(
        edgar_inc_df,
        inc_years,
        ["OperatingIncomeLoss"],
        [r"^operating\s+income", r"^income\s+\(loss\)\s+from\s+operations"],
    )
    ed_ni = _lookup_edgar_metric(
        edgar_inc_df,
        inc_years,
        ["NetIncomeLoss", "ProfitLoss"],
        [r"^net\s+income(\s+\(loss\))?$", r"^net\s+earnings"],
    )

    ed_cash = _lookup_edgar_metric(
        edgar_bal_df,
        bal_years,
        [
            "CashAndCashEquivalentsAtCarryingValue",
            "CashCashEquivalentsAndShortTermInvestments",
        ],
        [r"^cash\s+and\s+cash\s+equivalents", r"^cash,?\s+cash\s+equivalents"],
    )
    ed_lt_debt = _lookup_edgar_metric(
        edgar_bal_df,
        bal_years,
        ["LongTermDebtNoncurrent", "LongTermDebt", "LongTermDebtAndCapitalLeaseObligations"],
        [r"^long[- ]term\s+debt"],
    )
    ed_st_debt = _lookup_edgar_metric(
        edgar_bal_df,
        bal_years,
        ["LongTermDebtCurrent", "ShortTermBorrowings", "DebtCurrent"],
        [r"^short[- ]term\s+debt", r"^current\s+portion\s+of\s+long[- ]term\s+debt", r"^commercial\s+paper"],
    )
    ed_assets = _lookup_edgar_metric(
        edgar_bal_df,
        bal_years,
        ["Assets"],
        [r"^total\s+assets$"],
    )
    ed_equity = _lookup_edgar_metric(
        edgar_bal_df,
        bal_years,
        ["StockholdersEquity", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"],
        [r"^total\s+(stockholders|shareholders)'?\s+equity$"],
    )

    ed_ocf = _lookup_edgar_metric(
        edgar_cf_df,
        cf_years,
        ["NetCashProvidedByUsedInOperatingActivities"],
        [r"net\s+cash\s+provided\s+by\s+\(used\s+in\)\s+operating", r"operating\s+activities"],
    )
    ed_capex = _lookup_edgar_metric(
        edgar_cf_df,
        cf_years,
        [
            "PaymentsToAcquirePropertyPlantAndEquipment",
            "PaymentsToAcquireProductiveAssets",
        ],
        [r"property,?\s+plant\s+and\s+equipment", r"capital\s+expenditures", r"additions\s+to\s+property"],
    )
    ed_da = _lookup_edgar_metric(
        edgar_cf_df,
        cf_years,
        ["DepreciationDepletionAndAmortization", "DepreciationAndAmortization"],
        [r"depreciation\s+and\s+amortization", r"depreciation,?\s+depletion"],
    )

    # yfinance fallback DataFrames (provides multi-year coverage if XBRL tags vary)
    yf_inc = None
    yf_bal = None
    yf_cf = None
    try:
        yf_inc = yf_ticker.income_stmt
        yf_bal = yf_ticker.balance_sheet
        yf_cf = yf_ticker.cashflow
    except Exception:
        pass

    yf_rev = _lookup_yf_metric(yf_inc, ["Total Revenue", "Operating Revenue"])
    yf_gp = _lookup_yf_metric(yf_inc, ["Gross Profit"])
    yf_opinc = _lookup_yf_metric(yf_inc, ["Operating Income", "Total Operating Income As Reported", "EBIT"])
    yf_ni = _lookup_yf_metric(yf_inc, ["Net Income", "Net Income Common Stockholders"])

    yf_cash = _lookup_yf_metric(
        yf_bal,
        [
            "Cash Cash Equivalents And Short Term Investments",
            "Cash And Cash Equivalents",
            "Cash Financial",
        ],
    )
    yf_debt = _lookup_yf_metric(yf_bal, ["Total Debt", "Long Term Debt And Capital Lease Obligation", "Long Term Debt"])
    yf_assets = _lookup_yf_metric(yf_bal, ["Total Assets"])
    yf_equity = _lookup_yf_metric(yf_bal, ["Stockholders Equity", "Total Equity Gross Minority Interest"])

    yf_ocf = _lookup_yf_metric(yf_cf, ["Operating Cash Flow", "Cash Flow From Continuing Operating Activities"])
    yf_capex = _lookup_yf_metric(yf_cf, ["Capital Expenditure", "Purchase Of PPE"])
    yf_fcf = _lookup_yf_metric(yf_cf, ["Free Cash Flow"])
    yf_da = _lookup_yf_metric(yf_cf, ["Depreciation And Amortization", "Depreciation Amortization Depletion"])

    # Combine EDGAR Total Debt (LT + ST) with yfinance Total Debt fallback
    ed_total_debt: Dict[str, float] = {}
    for yr in set(ed_lt_debt.keys()) | set(ed_st_debt.keys()):
        ed_total_debt[yr] = abs(ed_lt_debt.get(yr, 0.0)) + abs(ed_st_debt.get(yr, 0.0))

    rev_map = _merge_series(ed_rev, yf_rev)
    gp_map = _merge_series(ed_gp, yf_gp)
    opinc_map = _merge_series(ed_opinc, yf_opinc)
    ni_map = _merge_series(ed_ni, yf_ni)
    cash_map = _merge_series(ed_cash, yf_cash)
    debt_map = _merge_series(ed_total_debt, yf_debt)
    assets_map = _merge_series(ed_assets, yf_assets)
    equity_map = _merge_series(ed_equity, yf_equity)
    ocf_map = _merge_series(ed_ocf, yf_ocf)

    # CapEx should be stored as positive outflow magnitude for clear display & FCF = OCF - CapEx
    capex_map: Dict[str, float] = {}
    for yr, v in _merge_series(ed_capex, yf_capex).items():
        capex_map[yr] = abs(v)

    da_map = _merge_series(ed_da, yf_da)

    fcf_map: Dict[str, float] = dict(yf_fcf)
    for yr in set(ocf_map.keys()) | set(capex_map.keys()):
        if yr in ocf_map and yr in capex_map:
            fcf_map[yr] = ocf_map[yr] - capex_map[yr]
        elif yr in ocf_map and yr not in fcf_map:
            fcf_map[yr] = ocf_map[yr]

    # Determine the latest 4–5 fiscal years that have core revenue/income data
    all_years = sorted(rev_map.keys())
    if not all_years:
        all_years = sorted(set(ni_map.keys()) | set(assets_map.keys()))
    selected_years = all_years[-5:]  # Up to 5 years chronological (e.g., 2021..2025)

    annual_records: List[Dict[str, Any]] = []
    for yr in selected_years:
        rev = rev_map.get(yr)
        gp = gp_map.get(yr)
        op_inc = opinc_map.get(yr)
        ni = ni_map.get(yr)
        ocf = ocf_map.get(yr)
        capex = capex_map.get(yr)
        fcf = fcf_map.get(yr)
        cash = cash_map.get(yr)
        debt = debt_map.get(yr)
        assets = assets_map.get(yr)
        equity = equity_map.get(yr)
        da = da_map.get(yr)

        gross_margin_pct = (gp / rev * 100.0) if (rev and gp is not None and rev != 0) else None
        op_margin_pct = (op_inc / rev * 100.0) if (rev and op_inc is not None and rev != 0) else None
        fcf_margin_pct = (fcf / rev * 100.0) if (rev and fcf is not None and rev != 0) else None

        annual_records.append(
            {
                "year": yr,
                "revenue": rev,
                "gross_profit": gp,
                "operating_income": op_inc,
                "net_income": ni,
                "operating_cash_flow": ocf,
                "capex": capex,
                "free_cash_flow": fcf,
                "depreciation_amortization": da,
                "cash_and_equivalents": cash,
                "total_debt": debt,
                "total_assets": assets,
                "stockholders_equity": equity,
                "gross_margin_pct": round(gross_margin_pct, 2) if gross_margin_pct is not None else None,
                "operating_margin_pct": round(op_margin_pct, 2) if op_margin_pct is not None else None,
                "fcf_margin_pct": round(fcf_margin_pct, 2) if fcf_margin_pct is not None else None,
            }
        )

    payload = {
        "years": selected_years,
        "annual": annual_records,
        "source": "SEC EDGAR XBRL + Yahoo Finance Fallback" if ed_rev else "Yahoo Finance Standardized",
    }
    if annual_records:
        set_cached("financials_v1", ticker, payload, ttl_seconds=86400)
    return payload


def get_company_overview(ticker: str) -> Dict[str, Any]:
    """
    Fetch comprehensive live market snapshot, 5-year/1-year price series, 3–5 year financial statements,
    and baseline DCF model assumptions for `ticker` with SingleFlight stampede protection.
    """
    try:
        clean_ticker = validate_ticker_symbol(ticker)
    except ValueError as exc:
        raise TickerNotFoundError(str(exc)) from exc

    if is_bangladesh_symbol(clean_ticker):
        dse_ov = get_dse_company_overview(clean_ticker)
        if not dse_ov:
            raise TickerNotFoundError(
                f"We couldn't find '{clean_ticker}' on the Dhaka Stock Exchange. Try searching by company name (e.g., Grameenphone, Square Pharma, BRAC Bank)."
            )
        return dse_ov

    cached = get_cached("overview_v2", clean_ticker)
    if cached:
        return cached

    def _load_overview_upstream() -> Dict[str, Any]:
        recheck = get_cached("overview_v2", clean_ticker)
        if recheck:
            return recheck
        try:
            with UPSTREAM_GOVERNOR:
                return _fetch_company_overview_uncached(clean_ticker)
        except TickerNotFoundError:
            raise
        except Exception as exc:
            stale = get_cached("overview_v2", clean_ticker, allow_stale=True)
            if stale:
                stale["stale_fallback"] = True
                return stale
            raise exc

    return SINGLEFLIGHT.run(f"overview:{clean_ticker}", _load_overview_upstream)


def _fetch_company_overview_uncached(clean_ticker: str) -> Dict[str, Any]:
    yf_ticker = yf.Ticker(clean_ticker)

    # 1. Fetch 5-year price history so 1M, 6M, 1Y, and 5Y chart toggles all use real market data
    try:
        hist_5y_df = yf_ticker.history(period="5y", interval="1d", auto_adjust=False)
    except Exception:
        hist_5y_df = pd.DataFrame()

    hist_df = hist_5y_df.tail(252) if (hist_5y_df is not None and not hist_5y_df.empty) else pd.DataFrame()

    info: Dict[str, Any] = {}
    try:
        info = yf_ticker.info or {}
    except Exception:
        info = {}

    if (hist_df is None or hist_df.empty) and not info.get("regularMarketPrice") and not info.get("currentPrice"):
        raise TickerNotFoundError(
            f"We couldn't find '{clean_ticker}'. Try searching by company name (e.g., NVIDIA, Grameenphone, Toyota, Reliance)."
        )

    price_history_5y: List[Dict[str, Any]] = []
    if hist_5y_df is not None and not hist_5y_df.empty:
        # Downsample 5Y series slightly (every 5th trading day + final point) for snappy payload, keep full 1Y daily
        total_rows = len(hist_5y_df)
        for i, (dt_idx, row) in enumerate(hist_5y_df.iterrows()):
            if i < total_rows - 260 and (i % 5 != 0):
                continue
            close_val = _clean_num(row.get("Close"))
            if close_val is None:
                continue
            vol_val = _clean_num(row.get("Volume")) or 0.0
            dt_str = dt_idx.strftime("%Y-%m-%d") if hasattr(dt_idx, "strftime") else str(dt_idx)[:10]
            price_history_5y.append(
                {
                    "date": dt_str,
                    "close": round(close_val, 2),
                    "volume": int(vol_val),
                }
            )

    price_history: List[Dict[str, Any]] = []
    if hist_df is not None and not hist_df.empty:
        for dt_idx, row in hist_df.iterrows():
            close_val = _clean_num(row.get("Close"))
            if close_val is None:
                continue
            vol_val = _clean_num(row.get("Volume")) or 0.0
            dt_str = dt_idx.strftime("%Y-%m-%d") if hasattr(dt_idx, "strftime") else str(dt_idx)[:10]
            price_history.append(
                {
                    "date": dt_str,
                    "close": round(close_val, 2),
                    "volume": int(vol_val),
                }
            )

    latest_hist_close = price_history[-1]["close"] if price_history else None
    prev_hist_close = price_history[-2]["close"] if len(price_history) >= 2 else latest_hist_close

    live_price = (
        _clean_num(info.get("currentPrice"))
        or _clean_num(info.get("regularMarketPrice"))
        or latest_hist_close
    )
    if live_price is None:
        raise TickerNotFoundError(f"No live pricing data available for '{clean_ticker}'.")

    prev_close = _clean_num(info.get("previousClose")) or _clean_num(info.get("regularMarketPreviousClose")) or prev_hist_close or live_price
    price_change = live_price - prev_close
    price_change_pct = ((price_change / prev_close) * 100.0) if prev_close else 0.0

    # 2. Fetch standardized 3–5 year financial statements
    fin_data = _fetch_standardized_financials(clean_ticker, yf_ticker)
    annual_list = fin_data.get("annual", [])
    latest_annual = annual_list[-1] if annual_list else {}
    prior_annual = annual_list[-2] if len(annual_list) >= 2 else {}

    shares_outstanding = (
        _clean_num(info.get("sharesOutstanding"))
        or _clean_num(info.get("impliedSharesOutstanding"))
    )
    market_cap = _clean_num(info.get("marketCap"))
    if market_cap is None and shares_outstanding:
        market_cap = live_price * shares_outstanding
    if shares_outstanding is None and market_cap and live_price > 0:
        shares_outstanding = market_cap / live_price

    # TTM / Latest KPIs
    revenue_ttm = _clean_num(info.get("totalRevenue")) or latest_annual.get("revenue")
    gross_margin_ttm = (
        (_clean_num(info.get("grossMargins")) * 100.0)
        if _clean_num(info.get("grossMargins")) is not None
        else latest_annual.get("gross_margin_pct")
    )
    operating_margin_ttm = (
        (_clean_num(info.get("operatingMargins")) * 100.0)
        if _clean_num(info.get("operatingMargins")) is not None
        else latest_annual.get("operating_margin_pct")
    )
    fcf_ttm = _clean_num(info.get("freeCashflow")) or latest_annual.get("free_cash_flow")
    # Note: yfinance occasionally underreports FCF or misses working capital items vs annual statement
    if fcf_ttm is None and latest_annual.get("free_cash_flow") is not None:
        fcf_ttm = latest_annual.get("free_cash_flow")

    fcf_margin_ttm = (fcf_ttm / revenue_ttm * 100.0) if (fcf_ttm is not None and revenue_ttm) else latest_annual.get("fcf_margin_pct")

    # YoY Revenue Growth %
    yoy_rev_growth_pct = None
    if _clean_num(info.get("revenueGrowth")) is not None:
        yoy_rev_growth_pct = _clean_num(info.get("revenueGrowth")) * 100.0
    elif latest_annual.get("revenue") and prior_annual.get("revenue"):
        yoy_rev_growth_pct = (
            (latest_annual["revenue"] - prior_annual["revenue"]) / abs(prior_annual["revenue"])
        ) * 100.0

    pe_ratio = _clean_num(info.get("trailingPE")) or _clean_num(info.get("forwardPE"))
    ev_ebitda = _clean_num(info.get("enterpriseToEbitda"))

    week_52_high = _clean_num(info.get("fiftyTwoWeekHigh")) or (
        max(p["close"] for p in price_history) if price_history else live_price
    )
    week_52_low = _clean_num(info.get("fiftyTwoWeekLow")) or (
        min(p["close"] for p in price_history) if price_history else live_price
    )

    cash_latest = (
        _clean_num(info.get("totalCash"))
        or latest_annual.get("cash_and_equivalents")
        or 0.0
    )
    debt_latest = (
        _clean_num(info.get("totalDebt"))
        or latest_annual.get("total_debt")
        or 0.0
    )

    # Debt-to-Equity (normalized ratio, e.g. 0.42x; note yfinance `debtToEquity` is reported as percentage like 42.0)
    raw_dte = _clean_num(info.get("debtToEquity"))
    if raw_dte is not None:
        debt_to_equity = round(raw_dte / 100.0, 2)
    elif latest_annual.get("stockholders_equity") and latest_annual["stockholders_equity"] > 0:
        debt_to_equity = round(debt_latest / latest_annual["stockholders_equity"], 2)
    else:
        debt_to_equity = None

    # Estimate sensible institutional DCF baseline assumptions from real company fundamentals
    beta = _clean_num(info.get("beta")) or 1.15
    estimated_wacc = max(0.075, min(0.135, round(0.0425 + beta * 0.048, 4)))
    base_rev = revenue_ttm or latest_annual.get("revenue") or 10_000_000_000.0
    hist_growth_dec = (yoy_rev_growth_pct / 100.0) if yoy_rev_growth_pct is not None else 0.10
    # Taper extreme cyclical/AI boom YoY growth into a sustainable 5Y CAGR baseline
    default_rev_growth = round(max(0.04, min(0.28, hist_growth_dec * 0.65 if hist_growth_dec > 0.22 else hist_growth_dec)), 4)
    default_op_margin = round(
        max(0.08, min(0.65, (operating_margin_ttm / 100.0) if operating_margin_ttm is not None else 0.25)),
        4,
    )
    latest_capex = latest_annual.get("capex")
    latest_da = latest_annual.get("depreciation_amortization")
    latest_rev_ann = latest_annual.get("revenue") or base_rev
    default_capex_pct = (
        round(min(0.22, max(0.015, abs(latest_capex) / latest_rev_ann)), 4)
        if latest_capex is not None and latest_rev_ann > 0
        else 0.045
    )
    default_da_pct = (
        round(min(0.18, max(0.015, abs(latest_da) / latest_rev_ann)), 4)
        if latest_da is not None and latest_rev_ann > 0
        else 0.035
    )

    overview_payload = {
        "ticker": clean_ticker,
        "company_name": info.get("longName") or info.get("shortName") or clean_ticker,
        "sector": info.get("sector") or "Public Equity",
        "industry": info.get("industry") or "US Exchange Listed",
        "currency": info.get("currency") or "USD",
        "exchange": info.get("exchange") or "NASDAQ/NYSE",
        "price": round(live_price, 2),
        "price_change": round(price_change, 2),
        "price_change_pct": round(price_change_pct, 2),
        "market_cap": market_cap,
        "shares_outstanding": shares_outstanding,
        "pe_ratio": round(pe_ratio, 2) if pe_ratio is not None else None,
        "ev_ebitda": round(ev_ebitda, 2) if ev_ebitda is not None else None,
        "week_52_high": round(week_52_high, 2) if week_52_high is not None else None,
        "week_52_low": round(week_52_low, 2) if week_52_low is not None else None,
        "revenue_ttm": revenue_ttm,
        "yoy_revenue_growth_pct": round(yoy_rev_growth_pct, 2) if yoy_rev_growth_pct is not None else None,
        "gross_margin_pct": round(gross_margin_ttm, 2) if gross_margin_ttm is not None else None,
        "operating_margin_pct": round(operating_margin_ttm, 2) if operating_margin_ttm is not None else None,
        "fcf_ttm": fcf_ttm,
        "fcf_margin_pct": round(fcf_margin_ttm, 2) if fcf_margin_ttm is not None else None,
        "cash": cash_latest,
        "total_debt": debt_latest,
        "debt_to_equity": debt_to_equity,
        "beta": round(beta, 2),
        "price_history": price_history,
        "price_history_5y": price_history_5y,
        "financials": fin_data,
        "dcf_defaults": {
            "base_revenue": round(base_rev, 2),
            "revenue_growth_rate": default_rev_growth,
            "operating_margin": default_op_margin,
            "tax_rate": 0.18 if default_op_margin > 0.35 else 0.21,
            "da_pct_revenue": default_da_pct,
            "capex_pct_revenue": default_capex_pct,
            "nwc_pct_revenue": 0.02,
            "wacc": estimated_wacc,
            "terminal_growth_rate": 0.03,
            "cash": round(cash_latest, 2),
            "total_debt": round(debt_latest, 2),
            "shares_outstanding": round(shares_outstanding or 1_000_000_000.0, 2),
            "current_price": round(live_price, 2),
        },
    }

    set_cached("overview_v2", clean_ticker, overview_payload, ttl_seconds=900)
    return overview_payload


def get_live_quote(ticker: str) -> Dict[str, Any]:
    """
    Ultra-lightweight live price & daily delta poller (`15s` TTL + SingleFlight)
    powering real-time UI auto-updates without re-parsing full XBRL statements.
    """
    try:
        clean_ticker = validate_ticker_symbol(ticker)
    except ValueError as exc:
        raise TickerNotFoundError(str(exc)) from exc

    if is_bangladesh_symbol(clean_ticker):
        dse_q = get_dse_live_quote(clean_ticker)
        if not dse_q:
            raise TickerNotFoundError(
                f"No live market price available right now for '{clean_ticker}'."
            )
        return dse_q

    cached_quote = get_cached("live_quote_v1", clean_ticker)
    if cached_quote:
        return cached_quote

    def _fetch_fast_quote() -> Dict[str, Any]:
        recheck = get_cached("live_quote_v1", clean_ticker)
        if recheck:
            return recheck

        yf_t = yf.Ticker(clean_ticker)
        price: Optional[float] = None
        prev_close: Optional[float] = None
        market_cap: Optional[float] = None

        try:
            fi = yf_t.fast_info
            price = _clean_num(getattr(fi, "last_price", None))
            prev_close = _clean_num(getattr(fi, "previous_close", None))
            market_cap = _clean_num(getattr(fi, "market_cap", None))
        except Exception:
            pass

        if price is None:
            # Fallback to cached overview if fast_info is temporarily unavailable
            ov = get_cached("overview_v2", clean_ticker, allow_stale=True)
            if ov:
                price = ov.get("price")
                prev_close = price - (ov.get("price_change") or 0.0)
                market_cap = ov.get("market_cap")
            else:
                ov_fresh = get_company_overview(clean_ticker)
                price = ov_fresh["price"]
                prev_close = price - ov_fresh["price_change"]
                market_cap = ov_fresh.get("market_cap")

        prev_close = prev_close or price
        change = price - prev_close
        change_pct = ((change / prev_close) * 100.0) if prev_close else 0.0

        import time as _time

        payload = {
            "ticker": clean_ticker,
            "price": round(price, 2),
            "price_change": round(change, 2),
            "price_change_pct": round(change_pct, 2),
            "market_cap": market_cap,
            "updated_at": int(_time.time()),
        }
        set_cached("live_quote_v1", clean_ticker, payload, ttl_seconds=15)
        return payload

    return SINGLEFLIGHT.run(f"quote:{clean_ticker}", _fetch_fast_quote)


def _clean_filing_section_text(raw_text: Any) -> str:
    """Normalize SEC filing section text while preserving paragraph breaks."""
    if raw_text is None:
        return ""
    text = str(raw_text)
    # Remove excessive box-drawing / markdown table border clutter while keeping readable numbers
    text = re.sub(r"[─━═┼┤├┬┴┌┐└┘]{3,}", " ", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n\s*\n\s*\n+", "\n\n", text)
    return text.strip()


def _extract_item_from_obj(filing_obj: Any, item_keys: List[str], attr_names: List[str]) -> str:
    """Attempt both dictionary-style `tenk['Item 1A']` and property access `tenk.risk_factors`."""
    # 1. Attribute access (`business`, `risk_factors`, `management_discussion`)
    for attr in attr_names:
        try:
            val = getattr(filing_obj, attr, None)
            if val:
                cleaned = _clean_filing_section_text(val)
                if len(cleaned) > 250:
                    return cleaned
        except Exception:
            continue

    # 2. Item indexer access (`tenk['Item 1']`, `tenk['Item 1A']`, `tenk['Item 7']`)
    for key in item_keys:
        try:
            val = filing_obj[key]
            if val:
                cleaned = _clean_filing_section_text(val)
                if len(cleaned) > 250:
                    return cleaned
        except Exception:
            continue

    return ""


def _fallback_regex_slice(full_text: str, start_patterns: List[str], end_patterns: List[str], max_chars: int = 120_000) -> str:
    """Fallback text slicer if an unusual 10-K/10-Q layout prevents structured item extraction."""
    if not full_text:
        return ""
    best_slice = ""
    for s_pat in start_patterns:
        matches = list(re.finditer(s_pat, full_text, re.I))
        # Iterate matches (skip TOC entries which are short before the next Item header)
        for m in matches:
            start_idx = m.start()
            sub = full_text[start_idx : start_idx + max_chars + 15000]
            end_idx = len(sub)
            for e_pat in end_patterns:
                em = re.search(e_pat, sub[400:], re.I)
                if em:
                    end_idx = min(end_idx, 400 + em.start())
            candidate = _clean_filing_section_text(sub[:end_idx])
            if len(candidate) > len(best_slice) and len(candidate) > 800:
                best_slice = candidate[:max_chars]
    return best_slice


def get_filing_sections(ticker: str, form: str = "10-K") -> Dict[str, Any]:
    """
    Fetch the latest SEC `10-K` (or `10-Q`) filing via `edgartools`, extract clean text for
    Item 1 (Business), Item 1A (Risk Factors), and Item 7 (MD&A) with metadata, and cache locally.
    """
    try:
        clean_ticker = validate_ticker_symbol(ticker)
    except ValueError as exc:
        raise TickerNotFoundError(str(exc)) from exc

    clean_form = form.strip().upper()
    if clean_form not in {"10-K", "10-Q"}:
        raise ValueError("Unsupported SEC filing form. Allowed values: '10-K', '10-Q'.")

    cache_ns = f"filing_sections_{clean_form.replace('-', '')}_v1"
    cached = get_cached(cache_ns, clean_ticker)
    if cached:
        return cached

    def _load_filing_upstream() -> Dict[str, Any]:
        recheck = get_cached(cache_ns, clean_ticker)
        if recheck:
            return recheck
        try:
            with UPSTREAM_GOVERNOR:
                return _fetch_filing_sections_uncached(clean_ticker, clean_form, cache_ns)
        except TickerNotFoundError:
            raise
        except Exception as exc:
            stale = get_cached(cache_ns, clean_ticker, allow_stale=True)
            if stale:
                return stale
            raise exc

    return SINGLEFLIGHT.run(f"filing:{clean_form}:{clean_ticker}", _load_filing_upstream)


def _fetch_filing_sections_uncached(clean_ticker: str, clean_form: str, cache_ns: str) -> Dict[str, Any]:

    try:
        company = Company(clean_ticker)
    except Exception as exc:
        raise TickerNotFoundError(f"Could not resolve SEC EDGAR entity for '{clean_ticker}': {exc}") from exc

    if not company or getattr(company, "not_found", False):
        raise TickerNotFoundError(f"No SEC EDGAR registrant found for ticker '{clean_ticker}'.")

    filings = company.get_filings(form=clean_form)
    if not filings or len(filings) == 0:
        # Foreign private issuers sometimes file 20-F instead of 10-K
        if clean_form == "10-K":
            filings = company.get_filings(form="20-F")
        if not filings or len(filings) == 0:
            raise TickerNotFoundError(f"No {clean_form} filings available on SEC EDGAR for '{clean_ticker}'.")

    latest_filing = filings[0]
    filing_date = str(getattr(latest_filing, "filing_date", "") or "")
    accession_number = str(
        getattr(latest_filing, "accession_no", None)
        or getattr(latest_filing, "accession_number", "")
        or ""
    )
    period_of_report = str(
        getattr(latest_filing, "period_of_report", None)
        or getattr(latest_filing, "report_date", "")
        or filing_date
    )

    filing_obj = None
    if not _is_low_memory_cloud():
        try:
            filing_obj = latest_filing.obj()
        except Exception as exc:
            print(f"[EDGAR Notice] {clean_ticker} {clean_form} .obj() parse warning: {exc}")

    item_1 = ""
    item_1a = ""
    item_7 = ""

    if filing_obj is not None:
        item_1 = _extract_item_from_obj(
            filing_obj,
            ["Item 1", "ITEM 1", "Item 1."],
            ["business"],
        )
        item_1a = _extract_item_from_obj(
            filing_obj,
            ["Item 1A", "ITEM 1A", "Item 1A."],
            ["risk_factors"],
        )
        item_7 = _extract_item_from_obj(
            filing_obj,
            ["Item 7", "ITEM 7", "Item 7.", "Item 2"],
            ["management_discussion", "mda"],
        )
        del filing_obj
        gc.collect()

    # Fast, low-RAM full-text regex extraction (primary on 512 MB Render Free, fallback on desktop)
    if not (item_1 and item_1a and item_7):
        try:
            full_text = (latest_filing.text() or "")[:1_600_000]
        except Exception:
            full_text = ""

        if full_text:
            if not item_1:
                item_1 = _fallback_regex_slice(
                    full_text,
                    [r"item\s+1\.?\s+business"],
                    [r"item\s+1a\.?\s+risk\s+factors", r"item\s+1b\.?"],
                )
            if not item_1a:
                item_1a = _fallback_regex_slice(
                    full_text,
                    [r"item\s+1a\.?\s+risk\s+factors"],
                    [r"item\s+1b\.?\s+unresolved", r"item\s+1c\.?", r"item\s+2\.?\s+properties"],
                )
            if not item_7:
                item_7 = _fallback_regex_slice(
                    full_text,
                    [r"item\s+7\.?\s+management['’]?s\s+discussion"],
                    [r"item\s+7a\.?\s+quantitative", r"item\s+8\.?\s+financial\s+statements"],
                )
            del full_text
            gc.collect()

    # Cap overly massive sections (~120k chars per section) so chunking & embedding remain snappy
    sections_dict: Dict[str, str] = {}
    if item_1:
        sections_dict["Item 1: Business"] = item_1[:120_000]
    if item_1a:
        sections_dict["Item 1A: Risk Factors"] = item_1a[:140_000]
    if item_7:
        sections_dict["Item 7: MD&A"] = item_7[:140_000]

    payload = {
        "ticker": clean_ticker,
        "company_name": getattr(company, "name", clean_ticker),
        "cik": str(getattr(company, "cik", "")),
        "form": clean_form,
        "filing_date": filing_date,
        "accession_number": accession_number,
        "period_of_report": period_of_report,
        "sections": sections_dict,
    }

    if sections_dict:
        # Cache 10-K sections for 7 days
        set_cached(cache_ns, clean_ticker, payload, ttl_seconds=7 * 86400)

    return payload


def get_batch_live_quotes(tickers: List[str]) -> Dict[str, Any]:
    """
    Fetch live prices, daily % changes, and market caps for up to 30 tickers in parallel.
    Uses each ticker's 15-second L1 cache + a bounded thread pool for sub-second updates.
    """
    from concurrent.futures import ThreadPoolExecutor, as_completed
    import datetime

    clean_list: List[str] = []
    seen = set()
    for raw in tickers[:50]:
        try:
            sym = validate_ticker_symbol(raw)
        except ValueError:
            continue
        if sym not in seen:
            seen.add(sym)
            clean_list.append(sym)

    quotes: Dict[str, Any] = {}

    def _fetch_one(sym: str) -> Optional[Dict[str, Any]]:
        try:
            return get_live_quote(sym)
        except Exception:
            return None

    with ThreadPoolExecutor(max_workers=8) as pool:
        futs = {pool.submit(_fetch_one, sym): sym for sym in clean_list}
        for fut in as_completed(futs):
            sym = futs[fut]
            res = fut.result()
            if res:
                quotes[sym] = res

    return {
        "updated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "count": len(quotes),
        "quotes": quotes,
    }


def _compute_rsi_14(closes: List[float]) -> Optional[float]:
    if len(closes) < 16:
        return None
    deltas = [closes[i] - closes[i - 1] for i in range(1, len(closes))]
    recent = deltas[-14:]
    gains = [d for d in recent if d > 0]
    losses = [-d for d in recent if d < 0]
    avg_gain = sum(gains) / 14.0
    avg_loss = sum(losses) / 14.0
    if avg_loss == 0:
        return 100.0
    rs = avg_gain / avg_loss
    return round(100.0 - (100.0 / (1.0 + rs)), 1)


def _compute_annualized_vol(closes: List[float]) -> Optional[float]:
    if len(closes) < 22:
        return None
    rets = [
        (closes[i] - closes[i - 1]) / closes[i - 1]
        for i in range(1, len(closes))
        if closes[i - 1] > 0
    ]
    if len(rets) < 20:
        return None
    mean_r = sum(rets) / len(rets)
    var = sum((r - mean_r) ** 2 for r in rets) / max(1, len(rets) - 1)
    return round(math.sqrt(var) * math.sqrt(252.0) * 100.0, 1)


def get_company_signals(ticker: str) -> Dict[str, Any]:
    """
    Institutional Signals & Intelligence payload:
    - Wall Street analyst price targets & consensus recommendation
    - 52-week range position, 50D/200D SMA, RSI-14, annualized volatility & Beta
    - Quality & balance-sheet health ratios (ROE, ROA, Current Ratio, D/E, Forward P/E)
    - Last 4 quarters EPS Actual vs. Estimate surprise history
    - Recent official SEC EDGAR filings feed (10-K, 10-Q, 8-K) with sec.gov links
    """
    clean_ticker = validate_ticker_symbol(ticker)
    if is_bangladesh_symbol(clean_ticker):
        dse_sig = get_dse_company_signals(clean_ticker)
        if not dse_sig:
            raise TickerNotFoundError(
                f"We couldn't find market signals for '{clean_ticker}'. Try searching by company name."
            )
        return dse_sig

    cached = get_cached("company_signals", clean_ticker)
    if cached is not None:
        return cached

    def _compute() -> Dict[str, Any]:
        yf_t = yf.Ticker(clean_ticker)
        try:
            info = yf_t.info or {}
        except Exception:
            info = {}

        price = _clean_num(info.get("currentPrice") or info.get("regularMarketPrice") or info.get("previousClose"))

        # Resilient fallback when Yahoo Finance rate-limits `.info` on shared cloud IPs (e.g. Render)
        if price is None:
            try:
                fi = yf_t.fast_info
                price = _clean_num(getattr(fi, "last_price", None) or getattr(fi, "previous_close", None))
            except Exception:
                price = None

        if price is None:
            cached_ov = get_cached("overview_v2", clean_ticker, allow_stale=True) or get_cached("live_quote_v1", clean_ticker, allow_stale=True)
            if isinstance(cached_ov, dict) and cached_ov.get("price"):
                price = _clean_num(cached_ov.get("price"))
                if not info.get("shortName") and cached_ov.get("company_name"):
                    info["shortName"] = cached_ov["company_name"]

        if price is None:
            try:
                h_quick = yf_t.history(period="5d", interval="1d")
                if h_quick is not None and not h_quick.empty and "Close" in h_quick.columns:
                    price = _clean_num(h_quick["Close"].dropna().iloc[-1])
            except Exception:
                price = None

        v8_closes: List[float] = []
        v8_meta: Dict[str, Any] = {}
        if price is None:
            try:
                import json as _json
                import urllib.parse as _up
                import urllib.request as _ur

                v8_url = f"https://query1.finance.yahoo.com/v8/finance/chart/{_up.quote(clean_ticker)}?range=1y&interval=1d"
                v8_req = _ur.Request(v8_url, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})
                with _ur.urlopen(v8_req, timeout=8) as resp:
                    v8_data = _json.loads(resp.read().decode("utf-8", "ignore"))
                res0 = (v8_data.get("chart", {}).get("result") or [{}])[0]
                v8_meta = res0.get("meta") or {}
                raw_c = (res0.get("indicators", {}).get("quote") or [{}])[0].get("close") or []
                v8_closes = [float(x) for x in raw_c if isinstance(x, (int, float)) and x > 0]
                price = _clean_num(v8_meta.get("regularMarketPrice") or v8_meta.get("chartPreviousClose") or (v8_closes[-1] if v8_closes else None))
                if not info.get("shortName") and (v8_meta.get("longName") or v8_meta.get("shortName")):
                    info["shortName"] = v8_meta.get("longName") or v8_meta.get("shortName")
            except Exception:
                pass

        if price is None:
            fh_key = os.getenv("FINNHUB_API_KEY", "").strip()
            if fh_key:
                try:
                    import json as _json
                    import urllib.parse as _up
                    import urllib.request as _ur

                    fh_url = f"https://finnhub.io/api/v1/quote?symbol={_up.quote(clean_ticker)}&token={_up.quote(fh_key)}"
                    with _ur.urlopen(_ur.Request(fh_url, headers={"User-Agent": "Mozilla/5.0"}), timeout=6) as resp:
                        fh_d = _json.loads(resp.read().decode("utf-8", "ignore"))
                    price = _clean_num(fh_d.get("c") or fh_d.get("pc"))
                except Exception:
                    pass

        if price is None or price <= 0:
            raise TickerNotFoundError(
                f"We couldn't find '{clean_ticker}'. Try searching by company name (e.g., NVIDIA, Grameenphone, Toyota, Reliance)."
            )

        # 1. Analyst Price Targets & Consensus
        target_low = _clean_num(info.get("targetLowPrice"))
        target_mean = _clean_num(info.get("targetMeanPrice"))
        target_median = _clean_num(info.get("targetMedianPrice"))
        target_high = _clean_num(info.get("targetHighPrice"))
        upside_mean = (
            round(((target_mean - price) / price) * 100.0, 1)
            if (target_mean and price > 0)
            else None
        )

        analyst_consensus = {
            "current_price": round(price, 2),
            "target_low": round(target_low, 2) if target_low else None,
            "target_mean": round(target_mean, 2) if target_mean else None,
            "target_median": round(target_median, 2) if target_median else None,
            "target_high": round(target_high, 2) if target_high else None,
            "upside_to_mean_pct": upside_mean,
            "analyst_count": int(info.get("numberOfAnalystOpinions") or 0),
            "recommendation": str(info.get("recommendationKey") or "none").replace("_", " ").title(),
            "recommendation_mean": _clean_num(info.get("recommendationMean")),
        }

        # 2. Technicals & 52-Week Range
        low_52 = _clean_num(info.get("fiftyTwoWeekLow"))
        high_52 = _clean_num(info.get("fiftyTwoWeekHigh"))
        range_pos = (
            round(max(0.0, min(100.0, ((price - low_52) / (high_52 - low_52)) * 100.0)), 1)
            if (low_52 is not None and high_52 is not None and high_52 > low_52 and price > 0)
            else None
        )

        closes: List[float] = list(v8_closes)
        if not closes:
            try:
                hist = yf_t.history(period="1y", interval="1d", auto_adjust=True)
                if hist is not None and not hist.empty and "Close" in hist.columns:
                    closes = [float(v) for v in hist["Close"].dropna().tolist()]
            except Exception:
                closes = []

        if low_52 is None and closes:
            low_52 = _clean_num(v8_meta.get("fiftyTwoWeekLow")) or min(closes)
        if high_52 is None and closes:
            high_52 = _clean_num(v8_meta.get("fiftyTwoWeekHigh")) or max(closes)
        if range_pos is None and low_52 is not None and high_52 is not None and high_52 > low_52 and price > 0:
            range_pos = round(max(0.0, min(100.0, ((price - low_52) / (high_52 - low_52)) * 100.0)), 1)

        sma_50 = round(sum(closes[-50:]) / 50.0, 2) if len(closes) >= 50 else _clean_num(info.get("fiftyDayAverage"))
        sma_200 = round(sum(closes[-200:]) / 200.0, 2) if len(closes) >= 200 else _clean_num(info.get("twoHundredDayAverage"))
        rsi_14 = _compute_rsi_14(closes)
        vol_ann = _compute_annualized_vol(closes)

        technicals = {
            "fifty_two_week_low": round(low_52, 2) if low_52 else None,
            "fifty_two_week_high": round(high_52, 2) if high_52 else None,
            "range_position_pct": range_pos,
            "sma_50": round(sma_50, 2) if sma_50 else None,
            "sma_200": round(sma_200, 2) if sma_200 else None,
            "above_sma_50": bool(price > sma_50) if (price and sma_50) else None,
            "above_sma_200": bool(price > sma_200) if (price and sma_200) else None,
            "rsi_14": rsi_14,
            "annualized_volatility_pct": vol_ann,
            "beta": round(float(info["beta"]), 2) if _clean_num(info.get("beta")) is not None else None,
            "short_ratio": round(float(info["shortRatio"]), 2) if _clean_num(info.get("shortRatio")) is not None else None,
            "dividend_yield_pct": (
                round(float(info["dividendYield"]) * 100.0, 2)
                if (_clean_num(info.get("dividendYield")) is not None and float(info["dividendYield"]) < 0.25)
                else (round(float(info["dividendYield"]), 2) if _clean_num(info.get("dividendYield")) is not None else None)
            ),
        }

        # 3. Quality & Balance Sheet Health Ratios
        roe = _clean_num(info.get("returnOnEquity"))
        roa = _clean_num(info.get("returnOnAssets"))
        pm = _clean_num(info.get("profitMargins"))
        om = _clean_num(info.get("operatingMargins"))
        cr = _clean_num(info.get("currentRatio"))
        dte = _clean_num(info.get("debtToEquity"))
        fwd_pe = _clean_num(info.get("forwardPE"))
        ps = _clean_num(info.get("priceToSalesTrailing12Months"))

        quality = {
            "roe_pct": round(roe * 100.0, 1) if roe is not None else None,
            "roa_pct": round(roa * 100.0, 1) if roa is not None else None,
            "net_margin_pct": round(pm * 100.0, 1) if pm is not None else None,
            "operating_margin_pct": round(om * 100.0, 1) if om is not None else None,
            "current_ratio": round(cr, 2) if cr is not None else None,
            "debt_to_equity": round(dte / 100.0, 2) if (dte is not None and dte > 10) else (round(dte, 2) if dte is not None else None),
            "forward_pe": round(fwd_pe, 2) if fwd_pe is not None else None,
            "price_to_sales": round(ps, 2) if ps is not None else None,
        }

        # 4. Quarterly EPS History (Actual vs Estimate)
        eps_history: List[Dict[str, Any]] = []
        try:
            eh = yf_t.earnings_history
            if eh is not None and isinstance(eh, pd.DataFrame) and not eh.empty:
                for idx_val, row in eh.tail(4).iterrows():
                    q_label = str(idx_val)[:10]
                    act = _clean_num(row.get("epsActual"))
                    est = _clean_num(row.get("epsEstimate"))
                    surp = _clean_num(row.get("surprisePercent"))
                    if act is not None or est is not None:
                        eps_history.append(
                            {
                                "quarter": q_label,
                                "eps_actual": round(act, 2) if act is not None else None,
                                "eps_estimate": round(est, 2) if est is not None else None,
                                "surprise_pct": round(surp * 100.0, 1) if (surp is not None and abs(surp) <= 2.0) else (round(surp, 1) if surp is not None else None),
                            }
                        )
        except Exception:
            eps_history = []

        # 5. Recent Official SEC EDGAR Filings Feed (10-K, 10-Q, 8-K)
        sec_filings: List[Dict[str, Any]] = []
        try:
            with UPSTREAM_GOVERNOR:
                comp = Company(clean_ticker)
                cik_str = str(getattr(comp, "cik", "")).lstrip("0")
                for form_type, take_n in (("10-K", 2), ("10-Q", 3), ("8-K", 3)):
                    try:
                        subset = comp.get_filings(form=form_type)
                        if subset is None:
                            continue
                        for i in range(min(take_n, len(subset))):
                            f = subset[i]
                            acc = str(getattr(f, "accession_no", None) or getattr(f, "accession_number", "") or "")
                            acc_clean = acc.replace("-", "")
                            f_url = getattr(f, "filing_url", None) or getattr(f, "homepage_url", None)
                            if not f_url and cik_str and acc_clean:
                                f_url = f"https://www.sec.gov/Archives/edgar/data/{cik_str}/{acc_clean}/{acc}-index.htm"
                            sec_filings.append(
                                {
                                    "form": str(getattr(f, "form", form_type)),
                                    "filing_date": str(getattr(f, "filing_date", "")),
                                    "accession_number": acc,
                                    "url": str(f_url or "https://www.sec.gov/edgar/searchedgar/companysearch"),
                                }
                            )
                    except Exception:
                        continue
                sec_filings.sort(key=lambda x: x.get("filing_date", ""), reverse=True)
        except Exception:
            sec_filings = []

        result = {
            "ticker": clean_ticker,
            "company_name": info.get("longName") or info.get("shortName") or clean_ticker,
            "analyst_consensus": analyst_consensus,
            "technicals": technicals,
            "quality": quality,
            "eps_history": eps_history,
            "recent_sec_filings": sec_filings,
        }
        set_cached("company_signals", clean_ticker, result, ttl_seconds=600)
        return result

    return SINGLEFLIGHT.run(f"signals:{clean_ticker}", _compute)
