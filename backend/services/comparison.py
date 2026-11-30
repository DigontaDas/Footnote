"""
Peer Comparison Service (`services/comparison.py`).
Produces a side-by-side normalized institutional financial table and grounded
SEC 10-K Item 1A (Risk Factors) comparative cards with verbatim `[chunk_id]` citations.
"""

from __future__ import annotations

import hashlib
import json
import re
from typing import Any, Dict, List, Optional

from .llm_client import generate_grounded_completion
from .market_data import get_company_overview
from .rag_engine import retrieve_chunks


def _determine_leader(
    val_a: Optional[float],
    val_b: Optional[float],
    higher_is_better: bool = True,
    ticker_a: str = "A",
    ticker_b: str = "B",
) -> Optional[str]:
    if val_a is None or val_b is None:
        return None
    if abs(val_a - val_b) < 1e-9:
        return "TIE"
    if higher_is_better:
        return ticker_a if val_a > val_b else ticker_b
    if val_a <= 0 and val_b > 0:
        return ticker_b
    if val_b <= 0 and val_a > 0:
        return ticker_a
    return ticker_a if val_a < val_b else ticker_b


def _extract_company_risk_items(ticker: str, chunks: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Build 3 crisp, grounded Item 1A risk bullets with distinct headlines for a single company card."""
    fallback_titles = [
        "Supply Chain & Foundry Concentration",
        "Competitive & Architecture Execution",
        "Regulatory, Export & Macro Exposure",
    ]
    candidate_rules = [
        ("Foundry & Supply Commitments", ("supplier", "foundry", "manufactur", "tsmc", "wafer", "packaging", "capacity")),
        ("Customer & Demand Concentration", ("customer", "concentration", "cloud", "hyperscal")),
        ("Export Controls & Geopolitics", ("export", "china", "tariff", "trade", "geopolit", "government", "licens")),
        ("Product Cycle & Competition", ("competit", "product", "transition", "architecture", "software", "ai")),
        ("Margin & Inventory Sensitivity", ("margin", "inventory", "cyclical", "macro", "pricing", "write-down")),
    ]
    used_titles: set[str] = set()
    items: List[Dict[str, Any]] = []
    for idx in range(min(3, len(chunks))):
        ch = chunks[idx]
        txt = re.sub(r"\s+", " ", ch.get("excerpt", "")).strip()
        sents = [s.strip() for s in re.split(r"(?<=[.!?])\s+", txt) if len(s.strip()) > 42]
        summary = sents[0] if sents else txt[:210]
        if len(summary) > 210:
            summary = summary[:207].rsplit(" ", 1)[0] + "..."

        low = summary.lower()
        chosen_title = None
        for label, keywords in candidate_rules:
            if label not in used_titles and any(w in low for w in keywords):
                chosen_title = label
                break
        if not chosen_title:
            for fb in fallback_titles:
                if fb not in used_titles:
                    chosen_title = fb
                    break
        chosen_title = chosen_title or f"Item 1A Risk Factor #{idx + 1}"
        used_titles.add(chosen_title)

        items.append(
            {
                "title": chosen_title,
                "summary": summary,
                "chunk_id": ch["chunk_id"],
                "paragraph_num": ch["paragraph_num"],
            }
        )
    return items


def _fallback_risk_diff_points(
    ticker_a: str,
    ticker_b: str,
    chunks_a: List[Dict[str, Any]],
    chunks_b: List[Dict[str, Any]],
) -> List[Dict[str, str]]:
    themes = [
        ("Supply Chain, Foundry & Operational Concentration", 0),
        ("Competitive Intensity & Technological Transition Risk", 1),
        ("Geopolitical, Export Controls & Regulatory Exposure", 2),
    ]
    points: List[Dict[str, str]] = []

    for title, idx in themes:
        ca = chunks_a[idx] if idx < len(chunks_a) else (chunks_a[0] if chunks_a else None)
        cb = chunks_b[idx] if idx < len(chunks_b) else (chunks_b[0] if chunks_b else None)

        def _first_clean_sentence(ch: Optional[Dict[str, Any]]) -> str:
            if not ch:
                return "No Risk Factor excerpt available."
            txt = re.sub(r"\s+", " ", ch["excerpt"]).strip()
            sents = [s.strip() for s in re.split(r"(?<=[.!?])\s+", txt) if len(s.strip()) > 40]
            chosen = sents[0] if sents else txt[:220]
            if len(chosen) > 220:
                chosen = chosen[:217].rsplit(" ", 1)[0] + "..."
            return f"{chosen} [{ch['chunk_id']}]"

        summary = (
            f"**{ticker_a}** highlights in Item 1A: {_first_clean_sentence(ca)} "
            f"In contrast, **{ticker_b}** discloses: {_first_clean_sentence(cb)}"
        )
        points.append({"title": title, "analysis": summary})

    return points


def compare_peers(ticker_a: str, ticker_b: str) -> Dict[str, Any]:
    """
    Compare `ticker_a` and `ticker_b` across 8 standardized institutional metrics
    and generate grounded Item 1A Risk Factor diffs + dual editorial company risk cards.
    """
    ta = ticker_a.strip().upper()
    tb = ticker_b.strip().upper()

    overview_a = get_company_overview(ta)
    overview_b = get_company_overview(tb)

    metric_specs = [
        ("market_cap", "Market Cap", "currency_compact", True),
        ("revenue_ttm", "Revenue (TTM)", "currency_compact", True),
        ("yoy_revenue_growth_pct", "YoY Revenue Growth", "percent_signed", True),
        ("gross_margin_pct", "Gross Margin (TTM)", "percent", True),
        ("operating_margin_pct", "Operating Margin (TTM)", "percent", True),
        ("fcf_margin_pct", "Free Cash Flow Margin", "percent", True),
        ("pe_ratio", "P/E Ratio (TTM)", "multiple", False),
        ("debt_to_equity", "Debt-to-Equity", "ratio", False),
    ]

    metrics_table: List[Dict[str, Any]] = []
    for key, label, fmt, higher_better in metric_specs:
        va = overview_a.get(key)
        vb = overview_b.get(key)
        metrics_table.append(
            {
                "key": key,
                "label": label,
                "format": fmt,
                "higher_is_better": higher_better,
                "value_a": va,
                "value_b": vb,
                "leader": _determine_leader(va, vb, higher_is_better=higher_better, ticker_a=ta, ticker_b=tb),
            }
        )

    risk_query = (
        "supply chain foundry customer concentration competition export controls margin risks"
    )
    chunks_a = retrieve_chunks(ta, risk_query, n_results=4, section_filter="Item 1A: Risk Factors")
    if not chunks_a:
        chunks_a = retrieve_chunks(ta, risk_query, n_results=4)

    chunks_b = retrieve_chunks(tb, risk_query, n_results=4, section_filter="Item 1A: Risk Factors")
    if not chunks_b:
        chunks_b = retrieve_chunks(tb, risk_query, n_results=4)

    company_a_risks = _extract_company_risk_items(ta, chunks_a)
    company_b_risks = _extract_company_risk_items(tb, chunks_b)

    excerpts_a = "\n\n".join(
        f"[{c['chunk_id']}] ({ta} {c['section']}, ¶{c['paragraph_num']}, Filed {c['filing_date']}):\n\"{c['excerpt']}\""
        for c in chunks_a
    )
    excerpts_b = "\n\n".join(
        f"[{c['chunk_id']}] ({tb} {c['section']}, ¶{c['paragraph_num']}, Filed {c['filing_date']}):\n\"{c['excerpt']}\""
        for c in chunks_b
    )

    system_prompt = (
        "You are Footnote, an institutional equity research analyst comparing two companies' SEC 10-K Risk Factors.\n"
        "STRICT RULES:\n"
        "1. Rely ONLY on the provided Item 1A excerpts for both companies. Never invent numbers or external claims.\n"
        "2. Output strictly valid JSON with:\n"
        "   - \"differences\": array of EXACTLY 3 objects {\"title\": \"...\", \"analysis\": \"... with [chunk_id] citations\"}\n"
        "   - \"risks_a\": optional array of 3 objects {\"title\": \"...\", \"summary\": \"1-sentence summary\", \"chunk_id\": \"exact_id\"}\n"
        "   - \"risks_b\": optional array of 3 objects {\"title\": \"...\", \"summary\": \"1-sentence summary\", \"chunk_id\": \"exact_id\"}"
    )

    user_prompt = (
        f"Compare Key Strategic & Risk Differences between {ta} and {tb}.\n\n"
        f"=== {ta} ITEM 1A EXCERPTS ===\n{excerpts_a}\n\n"
        f"=== {tb} ITEM 1A EXCERPTS ===\n{excerpts_b}\n"
    )

    raw_llm = generate_grounded_completion(system_prompt=system_prompt, user_prompt=user_prompt, temperature=0.1)
    risk_differences: List[Dict[str, str]] = []

    if raw_llm:
        try:
            cleaned_json = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw_llm.strip(), flags=re.I)
            parsed = json.loads(cleaned_json)
            diffs = parsed.get("differences", [])
            if isinstance(diffs, list):
                for d in diffs[:3]:
                    if isinstance(d, dict) and d.get("title") and d.get("analysis"):
                        risk_differences.append(
                            {
                                "title": str(d["title"]).strip(),
                                "analysis": str(d["analysis"]).strip(),
                            }
                        )
            valid_ids_a = {c["chunk_id"]: c["paragraph_num"] for c in chunks_a}
            valid_ids_b = {c["chunk_id"]: c["paragraph_num"] for c in chunks_b}
            if isinstance(parsed.get("risks_a"), list) and len(parsed["risks_a"]) >= 3:
                parsed_a = []
                for item in parsed["risks_a"][:3]:
                    cid = str(item.get("chunk_id", ""))
                    if cid in valid_ids_a and item.get("title") and item.get("summary"):
                        parsed_a.append(
                            {
                                "title": str(item["title"]),
                                "summary": str(item["summary"]),
                                "chunk_id": cid,
                                "paragraph_num": valid_ids_a[cid],
                            }
                        )
                if len(parsed_a) == 3:
                    company_a_risks = parsed_a
            if isinstance(parsed.get("risks_b"), list) and len(parsed["risks_b"]) >= 3:
                parsed_b = []
                for item in parsed["risks_b"][:3]:
                    cid = str(item.get("chunk_id", ""))
                    if cid in valid_ids_b and item.get("title") and item.get("summary"):
                        parsed_b.append(
                            {
                                "title": str(item["title"]),
                                "summary": str(item["summary"]),
                                "chunk_id": cid,
                                "paragraph_num": valid_ids_b[cid],
                            }
                        )
                if len(parsed_b) == 3:
                    company_b_risks = parsed_b
        except Exception:
            risk_differences = []

    if len(risk_differences) < 3:
        risk_differences = _fallback_risk_diff_points(ta, tb, chunks_a, chunks_b)

    def _enrich_cit(c: Dict[str, Any], sym: str) -> Dict[str, Any]:
        digest = hashlib.sha256(c["excerpt"].encode("utf-8")).hexdigest()
        return {
            "chunk_id": c["chunk_id"],
            "ticker": sym,
            "section": c["section"],
            "paragraph_num": c["paragraph_num"],
            "filing_date": c["filing_date"],
            "excerpt": c["excerpt"],
            "sha256": f"{digest[:4]}...{digest[-4:]}",
        }

    all_citations = [_enrich_cit(c, ta) for c in chunks_a] + [_enrich_cit(c, tb) for c in chunks_b]

    filing_date_a = chunks_a[0]["filing_date"] if chunks_a else None
    filing_date_b = chunks_b[0]["filing_date"] if chunks_b else None

    return {
        "company_a": {
            "ticker": ta,
            "company_name": overview_a["company_name"],
            "exchange": overview_a.get("exchange", "NASDAQ"),
            "sector": overview_a["sector"],
            "industry": overview_a["industry"],
            "price": overview_a["price"],
            "price_change_pct": overview_a["price_change_pct"],
            "filing_date": filing_date_a,
            "risks": company_a_risks,
        },
        "company_b": {
            "ticker": tb,
            "company_name": overview_b["company_name"],
            "exchange": overview_b.get("exchange", "NASDAQ"),
            "sector": overview_b["sector"],
            "industry": overview_b["industry"],
            "price": overview_b["price"],
            "price_change_pct": overview_b["price_change_pct"],
            "filing_date": filing_date_b,
            "risks": company_b_risks,
        },
        "metrics": metrics_table,
        "risk_differences": risk_differences,
        "citations": all_citations,
    }
