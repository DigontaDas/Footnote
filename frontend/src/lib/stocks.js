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

  // Bangladesh · Dhaka Stock Exchange (DSE, live BDT)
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

// Additional top Bangladesh (DSE), US & Global equities for instant 0ms client-side search
const INSTANT_SEARCH_EXTRAS = [
  { ticker: 'BEXIMCO.BD', name: 'Bangladesh Export Import Company (Beximco)', sector: 'Bangladesh (DSE)', aliases: 'beximco bangladesh dse' },
  { ticker: 'SQUARETEXT.BD', name: 'Square Textiles PLC', sector: 'Bangladesh (DSE)', aliases: 'square bangladesh dse' },
  { ticker: 'LHBL.BD', name: 'LafargeHolcim Bangladesh PLC', sector: 'Bangladesh (DSE)', aliases: 'lafarge holcim cement bangladesh dse' },
  { ticker: 'MARICO.BD', name: 'Marico Bangladesh Limited', sector: 'Bangladesh (DSE)', aliases: 'marico parachute bangladesh dse' },
  { ticker: 'OLYMPIC.BD', name: 'Olympic Industries Limited', sector: 'Bangladesh (DSE)', aliases: 'olympic biscuit bangladesh dse' },
  { ticker: 'CITYBANK.BD', name: 'The City Bank PLC', sector: 'Bangladesh (DSE)', aliases: 'city bank bangladesh dse' },
  { ticker: 'ISLAMIBANK.BD', name: 'Islami Bank Bangladesh PLC', sector: 'Bangladesh (DSE)', aliases: 'islami bank ibbl bangladesh dse' },
  { ticker: 'DUTCHBANGL.BD', name: 'Dutch-Bangla Bank PLC', sector: 'Bangladesh (DSE)', aliases: 'dbbl dutch bangla bank dse' },
  { ticker: 'BERGERPBL.BD', name: 'Berger Paints Bangladesh', sector: 'Bangladesh (DSE)', aliases: 'berger paints bangladesh dse' },
  { ticker: 'ACI.BD', name: 'ACI Limited', sector: 'Bangladesh (DSE)', aliases: 'aci bangladesh dse' },
  { ticker: 'UPGDCL.BD', name: 'United Power Generation & Distribution', sector: 'Bangladesh (DSE)', aliases: 'united power bangladesh dse' },
  { ticker: 'SUMITPOWER.BD', name: 'Summit Power Limited', sector: 'Bangladesh (DSE)', aliases: 'summit power bangladesh dse' },
  { ticker: 'EBL.BD', name: 'Eastern Bank PLC', sector: 'Bangladesh (DSE)', aliases: 'eastern bank ebl bangladesh dse' },
  { ticker: 'PUBALIBANK.BD', name: 'Pubali Bank PLC', sector: 'Bangladesh (DSE)', aliases: 'pubali bank bangladesh dse' },
  { ticker: 'HDFCBANK.NS', name: 'HDFC Bank Limited (India)', sector: 'Global Markets', aliases: 'hdfc india nse' },
  { ticker: 'INFY.NS', name: 'Infosys Limited (India)', sector: 'Global Markets', aliases: 'infosys india nse' },
  { ticker: 'ICICIBANK.NS', name: 'ICICI Bank Limited (India)', sector: 'Global Markets', aliases: 'icici india nse' },
  { ticker: 'SBIN.NS', name: 'State Bank of India (SBI)', sector: 'Global Markets', aliases: 'sbi india nse' },
  { ticker: '6758.T', name: 'Sony Group Corporation (Japan)', sector: 'Global Markets', aliases: 'sony japan tokyo' },
  { ticker: '9988.HK', name: 'Alibaba Group Holding (Hong Kong)', sector: 'Global Markets', aliases: 'alibaba baba china hk' },
  { ticker: 'SAP.DE', name: 'SAP SE (Germany)', sector: 'Global Markets', aliases: 'sap germany europe' },
  { ticker: 'NESN.SW', name: 'Nestle S.A. (Switzerland)', sector: 'Global Markets', aliases: 'nestle switzerland europe' },
  { ticker: 'AZN.L', name: 'AstraZeneca PLC (UK)', sector: 'Global Markets', aliases: 'astrazeneca uk london' },
  { ticker: 'HSBA.L', name: 'HSBC Holdings plc (UK)', sector: 'Global Markets', aliases: 'hsbc uk london' },
  { ticker: 'SHOP.TO', name: 'Shopify Inc. (Canada)', sector: 'Global Markets', aliases: 'shopify canada tsx' },
  { ticker: 'RY.TO', name: 'Royal Bank of Canada', sector: 'Global Markets', aliases: 'rbc royal bank canada' },
  { ticker: 'BHP.AX', name: 'BHP Group Limited (Australia)', sector: 'Global Markets', aliases: 'bhp australia asx' },
  { ticker: 'CBA.AX', name: 'Commonwealth Bank of Australia', sector: 'Global Markets', aliases: 'commbank cba australia' },
  { ticker: 'PETR4.SA', name: 'Petrobras (Brazil)', sector: 'Global Markets', aliases: 'petrobras brazil' },
  { ticker: 'UBER', name: 'Uber Technologies, Inc.', sector: 'Big Tech', aliases: 'uber rideshare' },
  { ticker: 'COIN', name: 'Coinbase Global, Inc.', sector: 'Financials', aliases: 'coinbase crypto' },
  { ticker: 'ARM', name: 'Arm Holdings plc', sector: 'Semiconductors', aliases: 'arm chips' },
  { ticker: 'MU', name: 'Micron Technology, Inc.', sector: 'Semiconductors', aliases: 'micron memory' },
  { ticker: 'QCOM', name: 'Qualcomm Incorporated', sector: 'Semiconductors', aliases: 'qualcomm snapdragon' },
  { ticker: 'SPOT', name: 'Spotify Technology S.A.', sector: 'Big Tech', aliases: 'spotify music' },
  { ticker: 'SNOW', name: 'Snowflake Inc.', sector: 'Cloud & AI', aliases: 'snowflake cloud' },
  { ticker: 'CRWD', name: 'CrowdStrike Holdings', sector: 'Cloud & AI', aliases: 'crowdstrike security' },
  { ticker: 'PANW', name: 'Palo Alto Networks', sector: 'Cloud & AI', aliases: 'palo alto security' },
  { ticker: 'NET', name: 'Cloudflare, Inc.', sector: 'Cloud & AI', aliases: 'cloudflare' },
  { ticker: 'MA', name: 'Mastercard Incorporated', sector: 'Financials', aliases: 'mastercard' },
  { ticker: 'GS', name: 'Goldman Sachs Group', sector: 'Financials', aliases: 'goldman sachs' },
  { ticker: 'BAC', name: 'Bank of America Corp.', sector: 'Financials', aliases: 'bank of america bofa' },
  { ticker: 'KO', name: 'The Coca-Cola Company', sector: 'Consumer & Energy', aliases: 'coca cola coke' },
  { ticker: 'PEP', name: 'PepsiCo, Inc.', sector: 'Consumer & Energy', aliases: 'pepsi' },
  { ticker: 'MCD', name: "McDonald's Corporation", sector: 'Consumer & Energy', aliases: 'mcdonalds' },
  { ticker: 'NKE', name: 'NIKE, Inc.', sector: 'Consumer & Energy', aliases: 'nike' },
  { ticker: 'SBUX', name: 'Starbucks Corporation', sector: 'Consumer & Energy', aliases: 'starbucks' },
  { ticker: 'BA', name: 'The Boeing Company', sector: 'Consumer & Energy', aliases: 'boeing' },
  { ticker: 'PFE', name: 'Pfizer Inc.', sector: 'Healthcare', aliases: 'pfizer' },
  { ticker: 'MRNA', name: 'Moderna, Inc.', sector: 'Healthcare', aliases: 'moderna' },
];

// Pre-compiled O(1) prefix inverted index built ONCE at load time for instant 0ms mobile search
const SEARCH_CATALOG = (() => {
  const seen = new Set();
  const entries = [];
  const prefixBuckets = new Map();

  const allItems = [...STOCK_DIRECTORY, ...INSTANT_SEARCH_EXTRAS];
  for (const item of allItems) {
    if (seen.has(item.ticker)) continue;
    seen.add(item.ticker);
    const tickerL = item.ticker.toLowerCase();
    const baseCode = tickerL.split('.')[0];
    const nameL = item.name.toLowerCase();
    const sectorL = (item.sector || '').toLowerCase();
    const extraAlias = (item.aliases || '').toLowerCase();
    // Common household aliases for core US tech
    const builtInAlias =
      item.ticker === 'GOOGL'
        ? 'google'
        : item.ticker === 'META'
        ? 'facebook instagram whatsapp'
        : item.ticker === 'GP.BD'
        ? 'grameenphone gp bangladesh dse'
        : item.ticker === 'SQURPHARMA.BD'
        ? 'square pharma bangladesh dse'
        : item.ticker === 'BXPHARMA.BD'
        ? 'beximco pharma bangladesh dse'
        : item.ticker === 'BRACBANK.BD'
        ? 'brac bank bangladesh dse'
        : item.ticker === 'ROBI.BD'
        ? 'robi axiata bangladesh dse'
        : item.ticker === 'WALTONHIL.BD'
        ? 'walton bangladesh dse'
        : item.ticker === 'BATBC.BD'
        ? 'bat british american tobacco bangladesh dse'
        : '';
    const searchBlob = `${tickerL} ${baseCode} ${nameL} ${sectorL} ${extraAlias} ${builtInAlias}`;
    const words = searchBlob.match(/[a-z0-9]+/g) || [];

    const entry = {
      item,
      tickerL,
      baseCode,
      nameL,
      sectorL,
      searchBlob,
      words,
    };
    const idx = entries.length;
    entries.push(entry);

    const addedKeys = new Set();
    for (const w of words) {
      if (!w) continue;
      const k1 = w[0];
      if (!addedKeys.has(k1)) {
        addedKeys.add(k1);
        let arr = prefixBuckets.get(k1);
        if (!arr) {
          arr = [];
          prefixBuckets.set(k1, arr);
        }
        arr.push(idx);
      }
      if (w.length >= 2) {
        const k2 = w.slice(0, 2);
        if (!addedKeys.has(k2)) {
          addedKeys.add(k2);
          let arr = prefixBuckets.get(k2);
          if (!arr) {
            arr = [];
            prefixBuckets.set(k2, arr);
          }
          arr.push(idx);
        }
      }
    }
  }
  return { entries, prefixBuckets };
})();

export function searchStockDirectory(rawQuery, limit = 6) {
  const q = (rawQuery || '').trim().toLowerCase();
  if (!q) return [];

  const qWords = q.match(/[a-z0-9]+/g) || [q];
  const firstWord = qWords[0] || q;
  const bucketKey = firstWord.length >= 2 ? firstWord.slice(0, 2) : firstWord[0];
  const candidates = SEARCH_CATALOG.prefixBuckets.get(bucketKey);

  // Fall back to full scan only if no 2-char prefix bucket matched (e.g. mid-word query)
  const indices = candidates || SEARCH_CATALOG.entries.map((_, i) => i);
  const scored = [];

  for (let i = 0; i < indices.length; i += 1) {
    const e = SEARCH_CATALOG.entries[indices[i]];
    let score = 0;
    if (e.tickerL === q || e.baseCode === q) {
      score = 100;
    } else if (e.tickerL.startsWith(q) || e.baseCode.startsWith(q)) {
      score = 92;
    } else if (e.nameL.startsWith(q)) {
      score = 86;
    } else if (e.words.some((w) => w.startsWith(firstWord)) && qWords.every((qw) => e.searchBlob.includes(qw))) {
      score = 78;
    } else if (qWords.every((qw) => e.searchBlob.includes(qw))) {
      score = 64;
    } else if (e.searchBlob.includes(q)) {
      score = 52;
    }
    if (score > 0) {
      scored.push([score, e.item]);
    }
  }

  scored.sort((a, b) => b[0] - a[0]);
  return scored.slice(0, limit).map((x) => x[1]);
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
