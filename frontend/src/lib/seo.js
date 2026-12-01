/**
 * Dynamic SEO & Schema.org JSON-LD Manager (`src/lib/seo.js`).
 * Synchronizes `<title>`, `<meta name="description">`, Open Graph / Twitter tags,
 * canonical URLs, shareable URL query state (`?ticker=NVDA&tab=overview`), and
 * Schema.org `WebApplication` / `Corporation` structured data.
 */

const TAB_TITLES = {
  overview: 'SEC XBRL Financials & Stock Performance',
  copilot: 'AI Form 10-K Filing Copilot & Verbatim Citations',
  compare: 'Peer Valuation & 10-K Risk Factor Comparison',
  dcf: 'Deterministic 5-Year DCF Valuation & WACC Heatmap',
  signals: 'Analyst Price Targets, EPS Surprises & SEC Filings',
  admin: 'Admin Control Center & Engine Telemetry',
};

function setMetaTag(selector, attrName, attrValue, contentValue) {
  let el = document.querySelector(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', contentValue);
}

export function syncSeoAndUrl({ activeTicker, overview, activeTab }) {
  const origin = window.location.origin;

  if (!activeTicker) {
    const isAdminRoute = activeTab === 'admin';
    const defaultTitle = isAdminRoute ? 'Admin Console | Footnote' : 'Footnote';
    const defaultDesc =
      'Interrogate official SEC Form 10-K filings with verbatim paragraph citations, benchmark public US equities side-by-side, and run deterministic 5-year DCF valuations with zero login friction.';

    document.title = defaultTitle;
    setMetaTag('meta[name="description"]', 'name', 'description', defaultDesc);
    setMetaTag('meta[property="og:title"]', 'property', 'og:title', defaultTitle);
    setMetaTag('meta[property="og:description"]', 'property', 'og:description', defaultDesc);
    setMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', defaultTitle);
    setMetaTag('meta[name="twitter:description"]', 'name', 'twitter:description', defaultDesc);

    const canonical = document.getElementById('canonical-link');
    if (canonical) canonical.setAttribute('href', `${origin}/`);

    if (isAdminRoute) {
      if (window.location.search !== '?tab=admin') {
        window.history.replaceState({}, '', '/?tab=admin');
      }
    } else if (window.location.search) {
      window.history.replaceState({}, '', '/');
    }
    return;
  }

  const companyName = overview?.company_name || activeTicker;
  const priceText = overview?.price ? ` ($${Number(overview.price).toFixed(2)})` : '';
  const tabLabel = TAB_TITLES[activeTab] || TAB_TITLES.overview;

  const title = `${companyName} (${activeTicker})${priceText} — ${tabLabel} | Footnote`;
  const desc = `Institutional equity research for ${companyName} (${activeTicker}): live market multiples, standardized SEC EDGAR XBRL statements, verbatim Form 10-K AI Q&A, peer spreads, and 5-year Gordon Growth DCF valuation.`;

  document.title = title;
  setMetaTag('meta[name="description"]', 'name', 'description', desc);
  setMetaTag('meta[property="og:title"]', 'property', 'og:title', title);
  setMetaTag('meta[property="og:description"]', 'property', 'og:description', desc);
  setMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', title);
  setMetaTag('meta[name="twitter:description"]', 'name', 'twitter:description', desc);

  const nextParams = new URLSearchParams();
  nextParams.set('ticker', activeTicker);
  if (activeTab && activeTab !== 'overview') {
    nextParams.set('tab', activeTab);
  }
  const nextUrl = `${origin}/?${nextParams.toString()}`;

  const canonical = document.getElementById('canonical-link');
  if (canonical) canonical.setAttribute('href', nextUrl);
  setMetaTag('meta[property="og:url"]', 'property', 'og:url', nextUrl);

  const currentSearch = `?${nextParams.toString()}`;
  if (window.location.search !== currentSearch) {
    window.history.replaceState({}, '', `/${currentSearch}`);
  }

  // Inject dynamic Corporation + FinancialProduct Schema.org JSON-LD
  const ldEl = document.getElementById('ld-json-dynamic-entity');
  const schemaObj = {
    '@context': 'https://schema.org',
    '@type': 'Corporation',
    name: companyName,
    tickerSymbol: activeTicker,
    description: desc,
    url: nextUrl,
    ...(overview?.sector ? { industry: overview.industry || overview.sector } : {}),
  };

  if (ldEl) {
    ldEl.textContent = JSON.stringify(schemaObj);
  } else {
    const script = document.createElement('script');
    script.id = 'ld-json-dynamic-entity';
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify(schemaObj);
    document.head.appendChild(script);
  }
}

export function readInitialUrlState() {
  try {
    const params = new URLSearchParams(window.location.search);
    const ticker = params.get('ticker')?.trim().toUpperCase() || null;
    const tab = params.get('tab')?.trim().toLowerCase() || 'overview';
    const validTab = ['overview', 'copilot', 'compare', 'dcf', 'signals', 'admin'].includes(tab)
      ? tab
      : 'overview';
    return { ticker, tab: validTab };
  } catch {
    return { ticker: null, tab: 'overview' };
  }
}
