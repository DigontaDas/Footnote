import { useCallback, useEffect, useState } from 'react';

export const STOCK_DIRECTORY = [
  { ticker: 'NVDA', name: 'NVIDIA Corporation', sector: 'Semiconductors', filing: '10-K' },
  { ticker: 'AAPL', name: 'Apple Inc.', sector: 'Big Tech', filing: '10-K' },
  { ticker: 'MSFT', name: 'Microsoft Corporation', sector: 'Big Tech', filing: '10-K' },
  { ticker: 'AMZN', name: 'Amazon.com, Inc.', sector: 'Big Tech', filing: '10-K' },
  { ticker: 'GOOGL', name: 'Alphabet Inc.', sector: 'Big Tech', filing: '10-K' },
  { ticker: 'META', name: 'Meta Platforms, Inc.', sector: 'Big Tech', filing: '10-K' },
  { ticker: 'TSLA', name: 'Tesla, Inc.', sector: 'Consumer & Energy', filing: '10-K' },
  { ticker: 'AMD', name: 'Advanced Micro Devices', sector: 'Semiconductors', filing: '10-K' },
  { ticker: 'AVGO', name: 'Broadcom Inc.', sector: 'Semiconductors', filing: '10-K' },
  { ticker: 'INTC', name: 'Intel Corporation', sector: 'Semiconductors', filing: '10-K' },
  { ticker: 'ORCL', name: 'Oracle Corporation', sector: 'Cloud & AI', filing: '10-K' },
  { ticker: 'CRM', name: 'Salesforce, Inc.', sector: 'Cloud & AI', filing: '10-K' },
  { ticker: 'PLTR', name: 'Palantir Technologies', sector: 'Cloud & AI', filing: '10-K' },
  { ticker: 'NFLX', name: 'Netflix, Inc.', sector: 'Consumer & Energy', filing: '10-K' },
  { ticker: 'JPM', name: 'JPMorgan Chase & Co.', sector: 'Financials', filing: '10-K' },
  { ticker: 'V', name: 'Visa Inc.', sector: 'Financials', filing: '10-K' },
  { ticker: 'BRK-B', name: 'Berkshire Hathaway', sector: 'Financials', filing: '10-K' },
  { ticker: 'WMT', name: 'Walmart Inc.', sector: 'Consumer & Energy', filing: '10-K' },
  { ticker: 'COST', name: 'Costco Wholesale', sector: 'Consumer & Energy', filing: '10-K' },
  { ticker: 'DIS', name: 'The Walt Disney Co.', sector: 'Consumer & Energy', filing: '10-K' },
  { ticker: 'XOM', name: 'Exxon Mobil Corp.', sector: 'Consumer & Energy', filing: '10-K' },
  { ticker: 'LLY', name: 'Eli Lilly and Company', sector: 'Healthcare', filing: '10-K' },
  { ticker: 'UNH', name: 'UnitedHealth Group', sector: 'Healthcare', filing: '10-K' },
  { ticker: 'JNJ', name: 'Johnson & Johnson', sector: 'Healthcare', filing: '10-K' },
];

export const SECTORS = [
  'All',
  'Watchlist',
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
