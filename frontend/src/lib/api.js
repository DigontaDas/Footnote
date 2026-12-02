export const API_BASE = import.meta.env.VITE_API_BASE_URL || '';
const ADMIN_TOKEN_KEY = 'footnote_admin_token';
const ADMIN_USER_KEY = 'footnote_admin_user';

/* Client-side Stale-While-Revalidate cache for instant tab/ticker switches */
const CLIENT_CACHE = new Map();
const INFLIGHT_PROMISES = new Map();

function getCachedClient(key) {
  const entry = CLIENT_CACHE.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    CLIENT_CACHE.delete(key);
    return null;
  }
  return entry.data;
}

function setCachedClient(key, data, ttlMs) {
  CLIENT_CACHE.set(key, { data, expiresAt: Date.now() + ttlMs });
  if (CLIENT_CACHE.size > 150) {
    const oldestKey = CLIENT_CACHE.keys().next().value;
    CLIENT_CACHE.delete(oldestKey);
  }
}

export function getStoredAdmin() {
  try {
    const token = sessionStorage.getItem(ADMIN_TOKEN_KEY);
    const rawUser = sessionStorage.getItem(ADMIN_USER_KEY);
    return {
      token: token || null,
      user: rawUser ? JSON.parse(rawUser) : null,
    };
  } catch {
    return { token: null, user: null };
  }
}

export function setStoredAdmin(token, user) {
  try {
    if (token && user) {
      sessionStorage.setItem(ADMIN_TOKEN_KEY, token);
      sessionStorage.setItem(ADMIN_USER_KEY, JSON.stringify(user));
    } else {
      sessionStorage.removeItem(ADMIN_TOKEN_KEY);
      sessionStorage.removeItem(ADMIN_USER_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
}

async function requestJson(path, options = {}, retries = 1) {
  const { token } = getStoredAdmin();
  const headers = {
    'Content-Type': 'application/json',
    ...(token && path.startsWith('/api/admin') ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });
  } catch (netErr) {
    if (netErr?.name === 'AbortError') {
      throw netErr;
    }
    if (retries > 0) {
      await new Promise((r) => setTimeout(r, 1600));
      return requestJson(path, options, retries - 1);
    }
    throw new Error(
      'Free Cloud Tier server is waking up or busy indexing a large SEC filing (~20s). Please try again in a moment.'
    );
  }

  if ((res.status === 502 || res.status === 503 || res.status === 504) && retries > 0) {
    await new Promise((r) => setTimeout(r, 1800));
    return requestJson(path, options, retries - 1);
  }

  if (res.status === 401 && token && path.startsWith('/api/admin') && !path.endsWith('/unlock')) {
    setStoredAdmin(null, null);
  }

  if (!res.ok) {
    let errMessage =
      res.status === 502 || res.status === 503
        ? 'Free Cloud Tier reached its memory/spin-up limit on this heavy request. Please retry in a few seconds.'
        : `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) {
        errMessage = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail);
      }
    } catch {
      // fallback
    }
    throw new Error(errMessage);
  }
  return res.json();
}

async function cachedGet(cacheKey, path, ttlMs = 60_000) {
  const hit = getCachedClient(cacheKey);
  if (hit) return hit;

  if (INFLIGHT_PROMISES.has(cacheKey)) {
    return INFLIGHT_PROMISES.get(cacheKey);
  }

  const p = requestJson(path)
    .then((data) => {
      setCachedClient(cacheKey, data, ttlMs);
      return data;
    })
    .finally(() => {
      INFLIGHT_PROMISES.delete(cacheKey);
    });

  INFLIGHT_PROMISES.set(cacheKey, p);
  return p;
}

/* Open Market Data & Research Endpoints */

export function searchGlobalStocks(query, limit = 8, signal) {
  const q = (query || '').trim();
  if (!q) return Promise.resolve({ query: '', count: 0, results: [] });

  const cacheKey = `search:${q.toLowerCase()}:${limit}`;
  const hit = getCachedClient(cacheKey);
  if (hit) return Promise.resolve(hit);

  if (signal) {
    return requestJson(
      `/api/market/search?q=${encodeURIComponent(q)}&limit=${limit}`,
      { signal },
      0
    ).then((data) => {
      setCachedClient(cacheKey, data, 300_000);
      return data;
    });
  }

  return cachedGet(
    cacheKey,
    `/api/market/search?q=${encodeURIComponent(q)}&limit=${limit}`,
    300_000
  );
}

export function fetchBatchQuotes(tickers) {
  const joined = (tickers || []).map((t) => t.trim().toUpperCase()).filter(Boolean).join(',');
  return requestJson(`/api/market/quotes?tickers=${encodeURIComponent(joined)}`);
}

export function fetchCompanyOverview(ticker, bypassCache = false) {
  const sym = ticker.trim().toUpperCase();
  const key = `overview:${sym}`;
  if (bypassCache) {
    return requestJson(`/api/company/${encodeURIComponent(sym)}/overview`).then((d) => {
      setCachedClient(key, d, 90_000);
      return d;
    });
  }
  return cachedGet(key, `/api/company/${encodeURIComponent(sym)}/overview`, 90_000);
}

export function prefetchTickerOverview(ticker) {
  if (!ticker) return;
  const sym = ticker.trim().toUpperCase();
  if (!getCachedClient(`overview:${sym}`)) {
    fetchCompanyOverview(sym).catch(() => {});
  }
}

export function fetchLiveQuote(ticker) {
  const sym = ticker.trim().toUpperCase();
  return requestJson(`/api/company/${encodeURIComponent(sym)}/quote`);
}

export function fetchCompanySignals(ticker) {
  const sym = ticker.trim().toUpperCase();
  return cachedGet(`signals:${sym}`, `/api/company/${encodeURIComponent(sym)}/signals`, 180_000);
}

export function fetchCompanyNewsSignal(ticker) {
  const sym = ticker.trim().toUpperCase();
  return cachedGet(`news_signal:${sym}`, `/api/company/${encodeURIComponent(sym)}/news-signal`, 120_000);
}

export function fetchWatchlistAlerts() {
  return requestJson('/api/watchlist');
}

export function saveWatchlistAlerts(payload) {
  return requestJson('/api/watchlist', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteWatchlistRule(ticker) {
  return requestJson(`/api/watchlist/${encodeURIComponent(ticker.trim().toUpperCase())}`, {
    method: 'DELETE',
  });
}

export function triggerWatchlistTestAlert(ticker = 'NVDA') {
  return requestJson('/api/watchlist/test-alert', {
    method: 'POST',
    body: JSON.stringify({ ticker: ticker.trim().toUpperCase() }),
  });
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

export function clearClientCache() {
  CLIENT_CACHE.clear();
}

export function fetchPeerComparisonFast(tickerA, tickerB) {
  const cleanA = tickerA.trim().toUpperCase();
  const cleanB = tickerB.trim().toUpperCase();
  const fullHit = getCachedClient(`compare:${cleanA}:${cleanB}`);
  if (fullHit) return Promise.resolve(fullHit);
  const params = new URLSearchParams({ ticker_a: cleanA, ticker_b: cleanB });
  return cachedGet(`compare_fast:${cleanA}:${cleanB}`, `/api/compare/fast?${params.toString()}`, 60_000);
}

export function fetchPeerComparison(tickerA, tickerB) {
  const cleanA = tickerA.trim().toUpperCase();
  const cleanB = tickerB.trim().toUpperCase();
  const params = new URLSearchParams({ ticker_a: cleanA, ticker_b: cleanB });
  return cachedGet(`compare:${cleanA}:${cleanB}`, `/api/compare?${params.toString()}`, 180_000);
}

export function calculateDcfValuation(payload) {
  return requestJson('/api/dcf/calculate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/* Operator Admin Console Endpoints */

export async function unlockAdminSession(passcode) {
  const data = await requestJson('/api/admin/unlock', {
    method: 'POST',
    body: JSON.stringify({ passcode }),
  });
  setStoredAdmin(data.access_token, data.user);
  return data;
}

export function lockAdminSession() {
  setStoredAdmin(null, null);
}

export function fetchAdminDashboard() {
  return requestJson('/api/admin/dashboard');
}

export function updateAdminRuntimeConfig(payload) {
  return requestJson('/api/admin/config', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function purgeAdminCache(scope, target = null) {
  const res = await requestJson('/api/admin/cache/purge', {
    method: 'POST',
    body: JSON.stringify({ scope, target }),
  });
  clearClientCache();
  return res;
}

export async function deleteAdminChromaTicker(ticker) {
  const res = await requestJson(`/api/admin/chroma/${encodeURIComponent(ticker.trim().toUpperCase())}`, {
    method: 'DELETE',
  });
  clearClientCache();
  return res;
}

export async function reindexAdminChromaTicker(ticker) {
  const res = await requestJson(
    `/api/admin/chroma/${encodeURIComponent(ticker.trim().toUpperCase())}/reindex`,
    { method: 'POST' }
  );
  clearClientCache();
  return res;
}

/* Formatting Utilities */

export function formatCompactCurrency(value, decimals = 2) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '-';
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
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '-';
  return `$${Number(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatPercent(value, showPlus = false, decimals = 2) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '-';
  const num = Number(value);
  const prefix = showPlus && num > 0 ? '+' : '';
  return `${prefix}${num.toFixed(decimals)}%`;
}

export function formatMultiple(value, suffix = 'x') {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '-';
  return `${Number(value).toFixed(2)}${suffix}`;
}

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
    AVGO: 'NVDA',
    INTC: 'AMD',
    AAPL: 'MSFT',
    MSFT: 'AAPL',
    AMZN: 'MSFT',
    GOOGL: 'META',
    META: 'GOOGL',
    ORCL: 'CRM',
    CRM: 'ORCL',
    PLTR: 'CRM',
    NFLX: 'DIS',
    DIS: 'NFLX',
    TSLA: 'AMZN',
    JPM: 'V',
    V: 'JPM',
    'BRK-B': 'JPM',
    WMT: 'COST',
    COST: 'WMT',
    LLY: 'JNJ',
    UNH: 'JNJ',
    JNJ: 'LLY',
    XOM: 'CVX',
  };
  const clean = (ticker || 'NVDA').toUpperCase();
  return map[clean] || (clean === 'NVDA' ? 'AMD' : 'NVDA');
}
