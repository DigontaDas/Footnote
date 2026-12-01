import { useCallback, useEffect, useState } from 'react';

export const STOCK_DIRECTORY = [
  { ticker: 'NVDA', name: 'NVIDIA Corporation', sector: 'Semiconductors', country: 'US', filing: '10-K' },
  { ticker: 'AAPL', name: 'Apple Inc.', sector: 'Big Tech', country: 'US', filing: '10-K' },
  { ticker: 'MSFT', name: 'Microsoft Corporation', sector: 'Big Tech', country: 'US', filing: '10-K' },
  { ticker: 'AMZN', name: 'Amazon.com, Inc.', sector: 'Big Tech', country: 'US', filing: '10-K' },
  { ticker: 'GOOGL', name: 'Alphabet Inc.', sector: 'Big Tech', country: 'US', filing: '10-K' },
  { ticker: 'META', name: 'Meta Platforms, Inc.', sector: 'Big Tech', country: 'US', filing: '10-K' },
  { ticker: 'TSLA', name: 'Tesla, Inc.', sector: 'Consumer & Energy', country: 'US', filing: '10-K' },
  { ticker: 'AMD', name: 'Advanced Micro Devices', sector: 'Semiconductors', country: 'US', filing: '10-K' },
  { ticker: 'AVGO', name: 'Broadcom Inc.', sector: 'Semiconductors', country: 'US', filing: '10-K' },
  { ticker: 'INTC', name: 'Intel Corporation', sector: 'Semiconductors', country: 'US', filing: '10-K' },
  { ticker: 'ORCL', name: 'Oracle Corporation', sector: 'Cloud & AI', country: 'US', filing: '10-K' },
  { ticker: 'CRM', name: 'Salesforce, Inc.', sector: 'Cloud & AI', country: 'US', filing: '10-K' },
  { ticker: 'PLTR', name: 'Palantir Technologies', sector: 'Cloud & AI', country: 'US', filing: '10-K' },
  { ticker: 'NFLX', name: 'Netflix, Inc.', sector: 'Consumer & Energy', country: 'US', filing: '10-K' },
  { ticker: 'JPM', name: 'JPMorgan Chase & Co.', sector: 'Financials', country: 'US', filing: '10-K' },
  { ticker: 'V', name: 'Visa Inc.', sector: 'Financials', country: 'US', filing: '10-K' },
  { ticker: 'BRK-B', name: 'Berkshire Hathaway', sector: 'Financials', country: 'US', filing: '10-K' },
  { ticker: 'WMT', name: 'Walmart Inc.', sector: 'Consumer & Energy', country: 'US', filing: '10-K' },
  { ticker: 'COST', name: 'Costco Wholesale', sector: 'Consumer & Energy', country: 'US', filing: '10-K' },
  { ticker: 'DIS', name: 'The Walt Disney Co.', sector: 'Consumer & Energy', country: 'US', filing: '10-K' },
  { ticker: 'XOM', name: 'Exxon Mobil Corp.', sector: 'Consumer & Energy', country: 'US', filing: '10-K' },
  { ticker: 'LLY', name: 'Eli Lilly and Company', sector: 'Healthcare', country: 'US', filing: '10-K' },
  { ticker: 'UNH', name: 'UnitedHealth Group', sector: 'Healthcare', country: 'US', filing: '10-K' },
  { ticker: 'JNJ', name: 'Johnson & Johnson', sector: 'Healthcare', country: 'US', filing: '10-K' },

  // Bangladesh — Dhaka Stock Exchange (DSE, live BDT)
  { ticker: 'GP.BD', name: 'Grameenphone Ltd.', sector: 'Bangladesh (DSE)', country: 'BD', filing: 'DSE' },
  { ticker: 'SQURPHARMA.BD', name: 'Square Pharmaceuticals PLC', sector: 'Bangladesh (DSE)', country: 'BD', filing: 'DSE' },
  { ticker: 'BATBC.BD', name: 'British American Tobacco BD', sector: 'Bangladesh (DSE)', country: 'BD', filing: 'DSE' },
  { ticker: 'BRACBANK.BD', name: 'BRAC Bank PLC', sector: 'Bangladesh (DSE)', country: 'BD', filing: 'DSE' },
  { ticker: 'ROBI.BD', name: 'Robi Axiata PLC', sector: 'Bangladesh (DSE)', country: 'BD', filing: 'DSE' },
  { ticker: 'WALTONHIL.BD', name: 'Walton Hi-Tech Industries', sector: 'Bangladesh (DSE)', country: 'BD', filing: 'DSE' },
  { ticker: 'RENATA.BD', name: 'Renata PLC', sector: 'Bangladesh (DSE)', country: 'BD', filing: 'DSE' },
  { ticker: 'BXPHARMA.BD', name: 'Beximco Pharmaceuticals', sector: 'Bangladesh (DSE)', country: 'BD', filing: 'DSE' },

  // Global Markets (India, Japan, Korea, Europe, UK, HK, Taiwan, Middle East)
  { ticker: 'RELIANCE.NS', name: 'Reliance Industries (India)', sector: 'Global Markets', country: 'IN', filing: 'NSE' },
  { ticker: 'TCS.NS', name: 'Tata Consultancy Services (India)', sector: 'Global Markets', country: 'IN', filing: 'NSE' },
  { ticker: '7203.T', name: 'Toyota Motor Corp. (Japan)', sector: 'Global Markets', country: 'JP', filing: 'TSE' },
  { ticker: '005930.KS', name: 'Samsung Electronics (Korea)', sector: 'Global Markets', country: 'KR', filing: 'KRX' },
  { ticker: '0700.HK', name: 'Tencent Holdings (Hong Kong)', sector: 'Global Markets', country: 'HK', filing: 'HKEX' },
  { ticker: '2330.TW', name: 'TSMC (Taiwan)', sector: 'Global Markets', country: 'TW', filing: 'TWSE' },
  { ticker: 'ASML.AS', name: 'ASML Holding (Netherlands)', sector: 'Global Markets', country: 'NL', filing: 'AMS' },
  { ticker: 'SHEL.L', name: 'Shell plc (United Kingdom)', sector: 'Global Markets', country: 'UK', filing: 'LSE' },
  { ticker: 'MC.PA', name: 'LVMH Moët Hennessy (France)', sector: 'Global Markets', country: 'FR', filing: 'EPA' },
  { ticker: '2222.SR', name: 'Saudi Aramco (Saudi Arabia)', sector: 'Global Markets', country: 'SA', filing: 'TADAWUL' },
];

export const SECTORS = [
  'All',
  'Watchlist',
  'Bangladesh (DSE)',
  'Global Markets',
  'Semiconductors',
  'Big Tech',
  'Cloud & AI',
  'Financials',
  'Healthcare',
  'Consumer & Energy',
];

export function searchStockDirectory(rawQuery, limit = 6) {
  const q = (rawQuery || '').trim().toLowerCase();
  if (!q) return [];
  return STOCK_DIRECTORY.filter(
    (item) =>
      item.ticker.toLowerCase().includes(q) ||
      item.name.toLowerCase().includes(q) ||
      item.sector.toLowerCase().includes(q)
  ).slice(0, limit);
}

const WATCHLIST_KEY = 'footnote_watchlist_v1';

export function useWatchlist() {
  const [watchlist, setWatchlist] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(WATCHLIST_KEY) || 'null');
      if (Array.isArray(saved)) return saved;
    } catch {
      // ignore
    }
    return ['NVDA', 'AAPL', 'MSFT', 'AMD'];
  });

  useEffect(() => {
    try {
      localStorage.setItem(WATCHLIST_KEY, JSON.stringify(watchlist));
    } catch {
      // ignore
    }
  }, [watchlist]);

  const toggleWatchlist = useCallback((ticker) => {
    const sym = (ticker || '').trim().toUpperCase();
    if (!sym) return;
    setWatchlist((prev) =>
      prev.includes(sym) ? prev.filter((t) => t !== sym) : [...prev, sym]
    );
  }, []);

  const isWatched = useCallback(
    (ticker) => watchlist.includes((ticker || '').trim().toUpperCase()),
    [watchlist]
  );

  return { watchlist, toggleWatchlist, isWatched };
}
