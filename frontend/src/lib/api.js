const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

async function requestJson(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  if (!res.ok) {
    let errMessage = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) {
        errMessage = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail);
      }
    } catch {
      // fallback to status text
    }
    throw new Error(errMessage);
  }
  return res.json();
}

export function fetchCompanyOverview(ticker) {
  return requestJson(`/api/company/${encodeURIComponent(ticker.trim().toUpperCase())}/overview`);
}

export function ingestCompanyFiling(ticker, form = '10-K', force = false) {
  return requestJson(`/api/company/${encodeURIComponent(ticker.trim().toUpperCase())}/ingest`, {
    method: 'POST',
    body: JSON.stringify({ form, force }),
  });
}

export function askCompanyFiling(ticker, question) {
  return requestJson(`/api/company/${encodeURIComponent(ticker.trim().toUpperCase())}/ask`, {
    method: 'POST',
    body: JSON.stringify({ question }),
  });
}

export function fetchPeerComparison(tickerA, tickerB) {
  const params = new URLSearchParams({
    ticker_a: tickerA.trim().toUpperCase(),
    ticker_b: tickerB.trim().toUpperCase(),
  });
  return requestJson(`/api/compare?${params.toString()}`);
}

export function calculateDcfValuation(payload) {
  return requestJson('/api/dcf/calculate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/* Institutional Formatting Utilities */

export function formatCompactCurrency(value, decimals = 2) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  const num = Number(value);
  const sign = num < 0 ? '-' : '';
  const abs = Math.abs(num);
  if (abs >= 1e12) return `${sign}$${(abs / 1e12).toFixed(decimals)}T`;
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(decimals)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(decimals)}`;
}

export function formatPrice(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return `$${Number(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatPercent(value, showPlus = false, decimals = 2) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  const num = Number(value);
  const prefix = showPlus && num > 0 ? '+' : '';
  return `${prefix}${num.toFixed(decimals)}%`;
}

export function formatMultiple(value, suffix = 'x') {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return `${Number(value).toFixed(2)}${suffix}`;
}

/**
 * Convert raw chunk ID like `NVDA_10K_Item1A_14` into `[Item 1A · ¶14]`
 * (or include ticker prefix in peer comparison mode).
 */
export function formatCitationPillLabel(chunkId, includeTicker = false) {
  if (!chunkId) return 'Citation';
  const parts = String(chunkId).split('_');
  if (parts.length >= 4) {
    const ticker = parts[0];
    const rawSec = parts[2];
    const para = parts[3];
    let secLabel = rawSec;
    if (rawSec === 'Item1A') secLabel = 'Item 1A';
    else if (rawSec === 'Item1') secLabel = 'Item 1';
    else if (rawSec === 'Item7') secLabel = 'Item 7';
    return includeTicker ? `${ticker} · ${secLabel} · ¶${para}` : `${secLabel} · ¶${para}`;
  }
  return chunkId;
}

export function getSmartDefaultPeer(ticker) {
  const map = {
    NVDA: 'AMD',
    AMD: 'NVDA',
    AAPL: 'MSFT',
    MSFT: 'AAPL',
    TSLA: 'RIVN',
    GOOGL: 'META',
    META: 'GOOGL',
    AMZN: 'MSFT',
    INTC: 'AMD',
    JPM: 'GS',
  };
  const clean = (ticker || 'NVDA').toUpperCase();
  return map[clean] || (clean === 'NVDA' ? 'AMD' : 'NVDA');
}
