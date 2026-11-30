# Footnote

**Institutional AI Equity Research & SEC Filing Intelligence Terminal**

![Python](https://img.shields.io/badge/Python-3.11%2B-D4AF37?style=flat-square&labelColor=12141A)
![FastAPI](https://img.shields.io/badge/FastAPI-Pydantic_v2-10B981?style=flat-square&labelColor=12141A)
![React](https://img.shields.io/badge/React_18-Vite_6_%2B_Tailwind_v4-F3F4F6?style=flat-square&labelColor=12141A)
![SEC EDGAR](https://img.shields.io/badge/Data-SEC_EDGAR_XBRL_%2B_yfinance-D4AF37?style=flat-square&labelColor=12141A)
![RAG](https://img.shields.io/badge/Vector_Store-ChromaDB_Local-8B92A5?style=flat-square&labelColor=12141A)

**Footnote** lets anyone enter a public US equity ticker (`NVDA`, `AAPL`, `MSFT`, `TSLA`, `AMD`, etc.) to interrogate primary **SEC Form 10-K** filings with verbatim paragraph verification, benchmark peers head-to-head, and stress-test deterministic 5-year **Discounted Cash Flow (DCF)** valuations—with zero login or bank-linking friction.

---

## Key Capabilities

1. **Company Overview & Standardized XBRL Financials**
   - Live share price, daily delta pill, market cap, diluted share count, Revenue (TTM), Gross Margin (with YoY bps delta), and Free Cash Flow margin.
   - Multi-timeframe interactive price performance chart (`1M`, `6M`, `1Y`, `5Y`) paired with a 4-year Revenue vs. Net Income (`$B`) bar chart.
   - Standardized multi-year **Income Statement**, **Balance Sheet**, and **Cash Flow Statement** sourced from SEC EDGAR XBRL (`edgartools`) with `yfinance` fallback.

2. **Split-Screen 10-K Filing Copilot & Verbatim Source Reader**
   - Automatically ingests and chunks **Item 1 (Business)**, **Item 1A (Risk Factors)**, and **Item 7 (MD&A)** from the company's latest Form 10-K into a persistent local ChromaDB vector store.
   - Strict zero-hallucination grounding: every factual claim cites an inline warm-gold pill (`[Item 1A · ¶14]`).
   - Clicking any citation pill opens the exact passage inside the **Verbatim Filing Source** drawer—complete with preceding/following filing paragraphs and a `SHA-256` verification digest.

3. **Head-to-Head Peer Compare & Item 1A Risk Divergence**
   - Dual-ticker comparison selector (`NVDA` vs. `AMD` default, one-click swap, or any custom US ticker pair).
   - Normalized 8-metric institutional table with diverging **Relative Spread** bars highlighting the category leader across growth, margins, leverage, and valuation multiples.
   - Side-by-side **Item 1A Risk Factor** editorial cards contrasting both companies' 10-K risk disclosures with clickable paragraph citations.

4. **Deterministic DCF Valuation Lab**
   - Pure Python financial math (**zero LLM involvement**) pre-populated with each company's real SEC/market baseline.
   - Five live assumption sliders (**5-Year Revenue Growth**, **Operating Margin**, **WACC / Discount Rate**, **Terminal Growth Rate**, and **Effective Tax Rate**).
   - Instant **Implied Share Price vs. Current Price** verdict badge (`UNDERVALUED` / `OVERVALUED`), 5-year Unlevered Free Cash Flow (`UFCF`) & Present Value schedule with Terminal column, and a `5×5` **WACC vs. Terminal Growth Sensitivity Heatmap**.

---

## System Architecture

```mermaid
flowchart LR
    UI["Footnote React Terminal\n(Vite + Tailwind v4 + Recharts)"]
    API["FastAPI Backend\n(Pydantic v2 + Threadpool)"]
    EDGAR["SEC EDGAR\n(edgartools 10-K + XBRL)"]
    YF["Yahoo Finance\n(Live Quotes + 5Y History)"]
    SQL["SQLite Cache\n(cache.db TTL Store)"]
    CHROMA["ChromaDB Vector Store\n(Paragraph Chunks + Metadata)"]
    LLM["LLM Provider Layer\n(Gemini / OpenAI / Ollama / Extractive)"]
    DCF["Deterministic DCF Engine\n(Pure Python Gordon Growth)"]

    UI <-->|REST JSON| API
    API --> SQL
    API --> EDGAR
    API --> YF
    API --> CHROMA
    API --> LLM
    API --> DCF
```

---

## Design System — *Obsidian & Brass Editorial Terminal*

| Token | Value | Usage |
| :--- | :--- | :--- |
| `deep-obsidian` | `#0A0B0E` | Primary terminal background & document reader canvas |
| `elevated-charcoal` | `#12141A` | Metric cards, tables, and Source Verification Drawer |
| `surface-subtle` | `#181B23` | Table headers, hover states, and active pill containers |
| `hairline-border` | `#222631` | 1px structural ledger dividers |
| `warm-gold` / `gold-tint` | `#D4AF37` / `#241A00` | Primary accents, active tabs, sliders, and `[Item 1A · ¶14]` citation pills |
| `emerald` / `emerald-tint` | `#10B981` / `#062E22` | Positive price deltas & undervalued DCF scenarios |
| `crimson` / `crimson-tint` | `#EF4444` / `#260909` | Negative deltas, CapEx outflows & overvalued DCF cells |
| **Typography** | `Crimson Pro` · `Commissioner` · `Source Code Pro` | Editorial serif headers, crisp UI labels, and `tabular-nums` financial figures |

---

## Repository Structure

```text
Footnote/
├── .env.example                 # Environment configuration template
├── design/                      # Reference HTML design specifications for all 4 views
├── backend/
│   ├── main.py                  # FastAPI application & OpenAPI routes
│   ├── requirements.txt         # Python 3.11+ dependencies
│   ├── verify_data.py           # Live NVDA & AAPL verification script
│   └── services/
│       ├── cache_store.py       # SQLite TTL cache (`cache.db`)
│       ├── market_data.py       # edgartools XBRL + 10-K parser & yfinance market service
│       ├── rag_engine.py        # Paragraph chunker, ChromaDB store & context-aware citations
│       ├── comparison.py        # 8-metric normalized peer table + Item 1A Risk Factor diff
│       ├── dcf_engine.py        # Pure-Python 5Y UFCF + Gordon Growth DCF & 5x5 sensitivity matrix
│       └── llm_client.py        # Gemini / OpenAI / Ollama + zero-key extractive fallback
└── frontend/
    ├── index.html               # Google Fonts (Crimson Pro, Commissioner, Source Code Pro)
    ├── vite.config.js           # Vite config with `/api` proxy to `http://127.0.0.1:8000`
    └── src/
        ├── App.jsx              # Multi-tab terminal state & background 10-K indexing
        ├── index.css            # Tailwind v4 `@theme` tokens, typography scale & slider styles
        ├── lib/api.js           # Typed API client & institutional number formatters
        └── components/
            ├── LandingHero.jsx      # Command-bar entry hero, hover-prefetch chips & methodology cards
            ├── TopCommandBar.jsx    # 3D gyroscopic prism Navbar, live 15s auto-sync pill & ⌘K search
            ├── Footer3D.jsx         # 3D perspective horizon grid, orbital sculpture & tilt cards
            ├── ScrollReveal.jsx     # Hardware-accelerated IntersectionObserver 3D scroll reveals
            ├── OverviewTab.jsx      # KPI strip, luminous Price+Volume & metallic Revenue/NI charts
            ├── FilingCopilotTab.jsx # 60/40 split-screen RAG chat & Verbatim Filing Source reader
            ├── PeerCompareTab.jsx   # Dual-ticker selector, spread bars & Item 1A risk cards
            ├── DcfLabTab.jsx        # 5 valuation sliders, verdict card, UFCF table & 5x5 heatmap
            ├── AuthModal.jsx        # Optional Analyst JWT session & Live Engine Telemetry modal
            └── CitationText.jsx     # Interactive `[Item 1A · ¶14]` citation pill renderer
```

---

## Getting Started Locally

### Prerequisites
- **Python 3.11+**
- **Node.js 18+** & **npm**

### 1. Environment Setup

Copy `.env.example` to `.env` in the repository root:

```bash
cp .env.example .env
```

Configure your SEC User-Agent identity (required by SEC EDGAR fair-access guidelines) and optional LLM provider in `.env`:

```ini
SEC_IDENTITY="FootnoteResearch research@yourdomain.com"

# Supported providers: "gemini" | "openai" | "ollama"
LLM_PROVIDER="gemini"
LLM_API_KEY="your-api-key-here"
LLM_MODEL="gemini-2.5-flash"
EMBEDDING_MODEL="default"
```

> **Zero-Key Evaluation Mode:** `edgartools`, `yfinance`, and ChromaDB's local ONNX `all-MiniLM-L6-v2` embeddings require **no API keys**. If `LLM_API_KEY` is left blank, Footnote automatically falls back to its deterministic grounded 10-K passage synthesizer so every feature works out of the box.

---

### 2. Run the FastAPI Backend (`http://127.0.0.1:8000`)

**Windows (PowerShell):**
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

**macOS / Linux:**
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

- Interactive OpenAPI / Swagger UI: `http://127.0.0.1:8000/docs`

---

### 3. Run the React Frontend (`http://localhost:5173`)

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173** in your browser.

---

## Security, Authentication & High-Concurrency System Design

Footnote is engineered for multi-user resilience while preserving **zero-login friction** for public research:

- **Dual-Tier Authentication & RBAC (`services/auth.py`)**:
  - **Public Guest (`role: guest`)**: Immediate access to company overviews, cached 10-K Q&A, peer comparisons, and deterministic DCF modeling with zero login wall.
  - **Authenticated Analyst / Admin (`role: analyst` / `admin`)**: Optional PBKDF2-HMAC-SHA256 (`260,000` iterations, constant-time `hmac.compare_digest`) account registration & stateless `HS256` JWT Bearer sessions (plus `X-API-Key` admin support). Unlocks **3× rate-limit quotas**, force cache re-indexing (`force=true`), and `/api/system/metrics` live telemetry.
- **OWASP API Hardening (`services/security_middleware.py`)**:
  - Enforces `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, strict API `Content-Security-Policy`, correlation `X-Request-ID` headers, and explicit `ALLOWED_ORIGINS` CORS allowlisting.
  - **64 KB Request Body Cap** (`HTTP 413`) against memory-exhaustion payloads, strict regex ticker allowlisting (`^[A-Z0-9.\-]{1,10}$`), `Literal["10-K", "10-Q"]` schema validation, sanitized `500` error responses, and XML-delimited `<analyst_question>` prompt-injection isolation.
- **Scalability Under High User Concurrency (`services/concurrency.py` & `services/cache_store.py`)**:
  - **`KeyedSingleFlight` Stampede Coalescing**: When dozens of concurrent users request an uncached ticker or trigger 10-K ingestion simultaneously, only **1 leader thread** queries SEC EDGAR / ChromaDB while follower threads share the in-flight result in memory.
  - **Two-Tier L1 + L2 Cache with Stale-While-Revalidate**: Bounded thread-safe L1 in-memory TTL LRU cache (`maxsize=256`, `<0.2ms` reads) backed by L2 SQLite WAL (`cache.db`), with automatic stale-cache fallback if upstream feeds experience transient throttling.
  - **Outbound SEC Fair-Access Governor**: Token-bucket rate limiter + `BoundedSemaphore` capping outbound SEC EDGAR traffic safely below SEC's 10 req/sec threshold.
  - **Sliding-Window Rate Limiter**: Bounded per-IP / per-user sliding-window limiter returning `HTTP 429` with `Retry-After` and `X-RateLimit-Remaining` headers.

---

## REST API Endpoints

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Liveness check & active LLM/embedding provider metadata |
| `GET` | `/api/system/metrics` | Analyst / Admin | Live cache hit ratio, SingleFlight coalescing & latency telemetry |
| `POST` | `/api/auth/register` | Public | Register an Analyst account & issue signed JWT |
| `POST` | `/api/auth/login` | Public | Authenticate Analyst credentials & issue signed JWT |
| `GET` | `/api/auth/me` | Public / Bearer | Inspect active session principal (`guest`, `analyst`, `admin`) |
| `GET` | `/api/company/{ticker}/overview` | Public / Bearer | Live quote, multiples, 5Y/1Y price series, 3–5Y XBRL statements & DCF defaults |
| `POST` | `/api/company/{ticker}/ingest` | Public (`force`: Analyst) | Extracts `Item 1`, `Item 1A`, and `Item 7` from latest 10-K into ChromaDB |
| `POST` | `/api/company/{ticker}/ask` | Public / Bearer | Grounded 10-K Q&A returning inline `[chunk_id]` Markdown + verbatim context citations |
| `GET` | `/api/compare?ticker_a=NVDA&ticker_b=AMD` | Public / Bearer | Side-by-side normalized metrics + dual 10-K `Item 1A` risk cards |
| `POST` | `/api/dcf/calculate` | Public / Bearer | Deterministic 5-year UFCF valuation, Gordon Growth Terminal Value & `5×5` sensitivity matrix |

---

## Disclaimer

Footnote is an open-source financial research and engineering tool built over public SEC EDGAR filings and market feeds. Nothing generated or displayed constitutes investment advice.
