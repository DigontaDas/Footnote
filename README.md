<p align="center">
  <img src="docs/footnote-logo-banner.svg" alt="Footnote Equity Research Platform" width="100%" />
</p>

<p align="center">
  <a href="https://footnote-stock.vercel.app"><img src="https://img.shields.io/badge/Live_Web_App-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white" alt="Vercel Live" /></a>
  <a href="https://footnote-wr4j.onrender.com/docs"><img src="https://img.shields.io/badge/API_Engine-FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI" /></a>
  <img src="https://img.shields.io/badge/Frontend-React_19_+_Vite-61DAFB?style=for-the-badge&logo=react&logoColor=000000" alt="React 19" />
  <img src="https://img.shields.io/badge/Desktop_App-Windows_.exe_(19MB)-E2A354?style=for-the-badge&logo=windows&logoColor=000000" alt="Windows Desktop" />
  <img src="https://img.shields.io/badge/Access-Zero_Login_Open-22C58B?style=for-the-badge" alt="Zero Login" />
</p>

---

**Footnote** is a zero-login open public equity research platform built for speed, security and primary-source verification. Query official SEC Form 10-K filings with verbatim paragraph citations, track live US, global and Bangladesh Dhaka Stock Exchange (DSE) equities, score 24-hour breaking news with `ProsusAI/finbert` and run deterministic 5-year DCF valuations from the web or your Windows desktop.

---

## Key Capabilities

| Module | What It Does |
| :--- | :--- |
| **Global & Bangladesh DSE Markets** | Live quotes, price charts and autocomplete search across US exchanges, global markets (India, Japan, Korea, UK, EU, Hong Kong, Taiwan, Saudi Arabia) and all **413 Dhaka Stock Exchange (Bangladesh)** equities in BDT (`৳`). |
| **SEC Form 10-K AI Copilot** | Interrogates `Item 1 (Business)`, `Item 1A (Risk Factors)` and `Item 7 (MD&A)` using Google Gemini 2.5 Flash grounded strictly in numbered paragraphs with clickable verbatim excerpts and SHA-256 hashes. |
| **24h News Signal Engine** | Pulls 24-hour company news via Finnhub, Yahoo Finance and Google News RSS, scores sentiment with `ProsusAI/finbert` using exponential time decay `exp(-0.08 * t)`, outputs directional bias (`BULLISH / NEUTRAL / BEARISH`) and tracks historical accuracy in a SQLite hit-rate ledger. |
| **Peer Comparison & Signals** | Two-stage side-by-side financial spread benchmarking, Wall Street consensus price targets, EPS surprise history, technical indicators (`RSI-14`, `SMA-50/200`, 52-week range) and direct SEC EDGAR filing links. |
| **Deterministic 5-Year DCF Lab** | Pure Python unlevered free cash flow model with Gordon Growth terminal value (`WACC > g` guard), interactive sliders and a 5x5 WACC vs. terminal growth sensitivity heatmap. |
| **Windows Desktop Companion (19 MB)** | Standalone zero-login `FootnoteWatcher.exe` featuring native 30-day trend graphs, per-stock inline sparklines, Windows 11 toast notifications, Resend/SMTP email drop alerts with cooldown deduplication and system-tray background polling. |

---

## Architecture & Production Hardening

```mermaid
flowchart LR
    Web["React 19 + Vite + Tailwind v4<br/>(Vercel Edge)"] --> API["FastAPI Hardened Gateway<br/>(WAF · Rate Limit · GZip · Cache-Control)"]
    Desktop["FootnoteWatcher.exe (19 MB)<br/>(Tkinter Graphs · Win11 Toast · Tray)"] --> Markets
    API --> Cache["L1 LRU + L2 SQLite WAL<br/>(SingleFlight · Indexed · Auto-Prune)"]
    API --> RAG["Dual-Mode Filing RAG<br/>(ChromaDB Desktop / Zero-OOM BM25 Cloud)"]
    API --> News["24h News Signal Engine<br/>(FinBERT + Signal Hit-Rate Ledger)"]
    API --> Markets["SEC EDGAR · Yahoo Finance · Finnhub · DSE Bangladesh"]
```

### Innovative UX, Technical SEO & Production Engineering
- **Dynamic Technical SEO & Schema.org JSON-LD**: Automatically synchronizes `<title>`, `<meta name="description">`, Open Graph, Twitter cards, canonical URLs (`https://footnote-stock.vercel.app/?ticker=...`) and dynamic `Corporation` + `WebApplication` Schema.org JSON-LD per stock for search engine rich results.
- **Zero-Image Atmospheric Design & GPU Micro-Interactions**: Pure-CSS deep-space nebula + architectural grid (`0 KB` background downloads), unified spinning 3D CSS Cube `[1]` emblem matching the favicon and Windows `.exe` icon, ambient backlit hover glow, floating currency glyph particle canvas (`$`, `€`, `£`, `¥`, `₹`, `₣`, `₩`, `¢`) and a dismissible floating-on-water live market ripple pill.
- **Application-Layer WAF & Security**: Inspects URLs, query strings and `POST/PUT/PATCH` JSON request bodies against XSS, SQL injection, path traversal and null bytes (`400` block).
- **JWT & Admin Protection**: Hidden operator console (`Ctrl+Shift+A` / `/?tab=admin`) with explicit `HS256` JWT header validation (blocks `alg=none`), constant-time passcode checks and bounded IP brute-force lockout (`5` attempts / `15` min).
- **OWASP & DoS Guards**: `64 KB` request body cap (`413`), sliding-window rate limiter (`429`), strict `CSP`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `COOP`, `CORP` and `html.escape` email sanitization.
- **Zero-OOM 512 MB Cloud Mode**: Automatically switches to lightweight SQLite Okapi BM25 lexical RAG and plain-text SEC extraction on 512 MB cloud containers (`RENDER=true`) while running full ChromaDB + warm `ProsusAI/finbert` locally.

---

## Quick Start (Local PC)

### 1. Configure Environment
Copy `.env.example` to `.env` in the repository root and add your keys:
```env
SEC_IDENTITY="FootnoteResearch your.email@example.com"
LLM_PROVIDER="gemini"
LLM_API_KEY="your_google_gemini_key"
FINNHUB_API_KEY=""   # optional (falls back to Yahoo Finance + Google News RSS)
RESEND_API_KEY=""    # optional (enables email alerts alongside Windows toast alerts)
```

### 2. Install & Run
```bash
# Backend
cd backend
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\uvicorn main:app --host 127.0.0.1 --port 8000

# Frontend (new terminal)
cd frontend
npm install
npm run dev
```

Or on Windows, double-click **`start_footnote.bat`** to launch the backend, web app and desktop companion together.

### 3. Build Standalone Windows Desktop App (`19 MB`)
Double-click **`desktop_agent/build_exe.bat`** to compile `desktop_agent/dist/FootnoteWatcher.exe` with the embedded 3D Cube `[1]` icon.

---

## Cloud Deployment

| Layer | Platform | Settings |
| :--- | :--- | :--- |
| **Backend API** | **Render** (Docker) | Root Directory: `backend` · Runtime: `Docker` (`backend/Dockerfile`) · Env: `SEC_IDENTITY`, `LLM_PROVIDER=gemini`, `LLM_API_KEY`, `ALLOW_VERCEL_PREVIEWS=true` |
| **Frontend Web** | **Vercel** (Vite) | Root Directory: `frontend` · Framework: `Vite` · Env: `VITE_API_BASE_URL=https://your-render-service.onrender.com` |
| **Desktop `.exe`** | **GitHub Releases** | Upload `desktop_agent/dist/FootnoteWatcher.exe` as a release asset for 1-click download from the web app |

---

## License

Built for open public equity research and educational analysis. Market data and AI summaries are not investment advice.
