import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchCompanyOverview,
  fetchLiveQuote,
  fetchPeerComparisonFast,
  getSmartDefaultPeer,
  getStoredAdmin,
  ingestCompanyFiling,
  searchGlobalStocks,
} from './lib/api';
import { readInitialUrlState, syncSeoAndUrl } from './lib/seo';
import { useTheme } from './lib/theme';
import { useWatchlist } from './lib/stocks';
import TopCommandBar from './components/TopCommandBar';
import LandingHero from './components/LandingHero';
import Footer3D from './components/Footer3D';
import PricingPlansSection from './components/PricingPlansSection';
import UserGuideModal from './components/UserGuideModal';
import WatchlistAlertsDrawer from './components/WatchlistAlertsDrawer';
import FloatingNewsRipple from './components/FloatingNewsRipple';
import PageTransitionCurtain from './components/PageTransitionCurtain';

const OverviewTab = lazy(() => import('./components/OverviewTab'));
const FilingCopilotTab = lazy(() => import('./components/FilingCopilotTab'));
const PeerCompareTab = lazy(() => import('./components/PeerCompareTab'));
const DcfLabTab = lazy(() => import('./components/DcfLabTab'));
const AdminTab = lazy(() => import('./components/AdminTab'));

function TabLoadingFallback() {
  return (
    <div className="w-full max-w-[1320px] mx-auto px-4 sm:px-6 py-8 space-y-4">
      <div className="h-24 rounded-lg fn-surface skeleton-shimmer" />
      <div className="h-72 rounded-lg fn-surface skeleton-shimmer" />
    </div>
  );
}

export default function App() {
  const initialUrl = useRef(readInitialUrlState());
  const { theme, toggleTheme } = useTheme();
  const { watchlist, toggleWatchlist, isWatched } = useWatchlist();

  const [activeTicker, setActiveTicker] = useState(null);
  const [activeTab, setActiveTab] = useState(initialUrl.current.tab || 'overview');
  const [overview, setOverview] = useState(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [transitionLabel, setTransitionLabel] = useState('');
  const [tabSwitching, setTabSwitching] = useState(false);
  const [landingError, setLandingError] = useState('');
  const [workspaceError, setWorkspaceError] = useState('');

  const [adminUser, setAdminUser] = useState(() => getStoredAdmin().user);
  const [guideModalOpen, setGuideModalOpen] = useState(false);
  const [alertsDrawerOpen, setAlertsDrawerOpen] = useState(false);

  const [autoSyncEnabled, setAutoSyncEnabled] = useState(true);
  const [priceFlashDirection, setPriceFlashDirection] = useState(null);

  const [ingestState, setIngestState] = useState({
    ticker: null,
    loading: false,
    indexed: false,
    chunkCount: 0,
    filingDate: null,
  });

  const triggerBackgroundIngest = useCallback(async (sym) => {
    const clean = sym.trim().toUpperCase();
    setIngestState((prev) =>
      prev.ticker === clean && prev.indexed
        ? prev
        : { ticker: clean, loading: true, indexed: false, chunkCount: 0, filingDate: null }
    );

    try {
      const res = await ingestCompanyFiling(clean, '10-K', false);
      setIngestState({
        ticker: clean,
        loading: false,
        indexed: true,
        chunkCount: res.chunk_count || 0,
        filingDate: res.filing_date || null,
      });
    } catch {
      setIngestState((prev) => ({ ...prev, loading: false }));
    }
  }, []);

  const handleSelectTicker = useCallback(
    async (rawTicker) => {
      const raw = (rawTicker || '').trim();
      if (!raw) return;

      setLoadingOverview(true);
      setTransitionLabel(`Opening ${raw.toUpperCase()} · Syncing live market data...`);
      setLandingError('');
      setWorkspaceError('');

      let sym = raw.toUpperCase();
      // If user typed a company name (contains space or lowercase words), smoothly resolve it first
      if (/\s/.test(raw) || raw.length > 10) {
        try {
          const sr = await searchGlobalStocks(raw, 1);
          if (sr?.results?.[0]?.symbol) {
            sym = sr.results[0].symbol;
          }
        } catch {
          // fall through to direct lookup
        }
      }

      try {
        let data;
        try {
          data = await fetchCompanyOverview(sym);
        } catch (firstErr) {
          // Smooth fallback: try resolving via global + Bangladesh search before showing an error
          const sr = await searchGlobalStocks(raw, 1).catch(() => null);
          const resolved = sr?.results?.[0]?.symbol;
          if (resolved && resolved !== sym) {
            data = await fetchCompanyOverview(resolved);
          } else {
            throw firstErr;
          }
        }
        setActiveTicker(data.ticker);
        setOverview(data);
        setActiveTab((prev) => (prev === 'admin' ? 'overview' : prev));

        if (data.rag_status?.indexed) {
          setIngestState({
            ticker: data.ticker,
            loading: false,
            indexed: true,
            chunkCount: data.rag_status.chunk_count,
            filingDate: data.rag_status.filing_date,
          });
        } else {
          setIngestState({
            ticker: data.ticker,
            loading: false,
            indexed: false,
            chunkCount: 0,
            filingDate: null,
          });
        }

        const defaultPeer = getSmartDefaultPeer(data.ticker);
        setTimeout(() => {
          fetchPeerComparisonFast(data.ticker, defaultPeer).catch(() => {});
        }, 450);
      } catch (err) {
        const rawMsg = err.message || '';
        const cleanMsg = /ticker/i.test(rawMsg)
          ? `We couldn't find a matching company for "${raw}". Try searching by company name (e.g., NVIDIA, Grameenphone, Toyota, Reliance).`
          : rawMsg || `We couldn't find market data for "${raw}". Try another company name.`;
        if (!activeTicker) {
          setLandingError(cleanMsg);
        } else {
          setWorkspaceError(cleanMsg);
        }
      } finally {
        setLoadingOverview(false);
      }
    },
    [activeTicker, triggerBackgroundIngest]
  );

  const didConsumeInitialUrl = useRef(false);

  useEffect(() => {
    if (!didConsumeInitialUrl.current && initialUrl.current.ticker) {
      didConsumeInitialUrl.current = true;
      const startTicker = initialUrl.current.ticker;
      initialUrl.current.ticker = null;
      handleSelectTicker(startTicker);
    }
  }, [handleSelectTicker]);

  // Private operator shortcut (Ctrl+Shift+A / Cmd+Shift+A) to open Admin Console without exposing UI links
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setActiveTab('admin');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    syncSeoAndUrl({ activeTicker, overview, activeTab });
  }, [activeTicker, overview, activeTab]);

  useEffect(() => {
    if (!activeTicker || !autoSyncEnabled) return undefined;

    let flashTimer = null;
    const pollQuote = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const quote = await fetchLiveQuote(activeTicker);
        setOverview((prev) => {
          if (!prev || prev.ticker !== quote.ticker) return prev;
          if (quote.price !== prev.price) {
            const dir = quote.price > prev.price ? 'up' : 'down';
            setPriceFlashDirection(dir);
            clearTimeout(flashTimer);
            flashTimer = setTimeout(() => setPriceFlashDirection(null), 950);
          }
          return {
            ...prev,
            price: quote.price,
            price_change: quote.price_change,
            price_change_pct: quote.price_change_pct,
            market_cap: quote.market_cap ?? prev.market_cap,
          };
        });
      } catch {
        // Ignore transient quote tick errors
      }
    };

    const intervalId = setInterval(pollQuote, 15_000);
    return () => {
      clearInterval(intervalId);
      clearTimeout(flashTimer);
    };
  }, [activeTicker, autoSyncEnabled]);

  const handleTabChange = useCallback((nextTab) => {
    setTabSwitching(true);
    setTransitionLabel(`Switching to ${nextTab === 'overview' ? 'Financials' : nextTab === 'copilot' ? 'SEC Filings' : nextTab === 'compare' ? 'Peer Compare' : nextTab === 'dcf' ? 'DCF Valuation' : nextTab}...`);
    setActiveTab(nextTab);
    setTimeout(() => {
      setTabSwitching(false);
    }, 240);
  }, []);

  const handleGoHome = useCallback(() => {
    initialUrl.current.ticker = null;
    didConsumeInitialUrl.current = true;
    setTabSwitching(true);
    setTransitionLabel('Returning to Footnote Home...');
    setActiveTicker(null);
    setOverview(null);
    setActiveTab('overview');
    setLandingError('');
    setWorkspaceError('');
    if (window.location.search) {
      window.history.replaceState({}, '', '/');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => {
      setTabSwitching(false);
    }, 220);
  }, []);

  const handleGuideJump = useCallback(
    (targetTab) => {
      if (targetTab === 'admin') {
        setActiveTab('admin');
        return;
      }
      if (!activeTicker) {
        handleSelectTicker('NVDA');
      }
      setActiveTab(targetTab);
    },
    [activeTicker, handleSelectTicker]
  );

  const showLanding = !activeTicker && activeTab !== 'admin';

  return (
    <div className="fn-canvas min-h-screen flex flex-col text-[var(--text-primary)]">
      <TopCommandBar
        activeTicker={activeTicker}
        overview={overview}
        activeTab={activeTab}
        onTabChange={handleTabChange}
        onSelectTicker={handleSelectTicker}
        onGoHome={handleGoHome}
        loadingOverview={loadingOverview}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenAlerts={() => setAlertsDrawerOpen(true)}
        autoSyncEnabled={autoSyncEnabled}
        onToggleAutoSync={() => setAutoSyncEnabled((v) => !v)}
        priceFlashDirection={priceFlashDirection}
      />

      {workspaceError && activeTicker && (
        <div className="w-full max-w-[1320px] mx-auto px-4 sm:px-6 pt-4">
          <div
            className="flex items-center justify-between rounded-[6px] px-4 py-2.5 text-[13px]"
            style={{
              backgroundColor: 'var(--neg-soft)',
              border: '1px solid var(--neg-border)',
              color: 'var(--neg)',
            }}
          >
            <span>{workspaceError}</span>
            <button
              type="button"
              onClick={() => setWorkspaceError('')}
              className="font-mono-num text-[12px] underline cursor-pointer ml-4"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {showLanding ? (
        <div key="landing" className="fn-section-enter">
          <LandingHero
            onSelectTicker={handleSelectTicker}
            loadingTicker={loadingOverview ? '...' : null}
            errorMsg={landingError}
            onOpenGuide={() => setGuideModalOpen(true)}
            watchlist={watchlist}
            onToggleWatchlist={toggleWatchlist}
          />
        </div>
      ) : (
        <Suspense fallback={<TabLoadingFallback />}>
          <div key={`${activeTicker || 'root'}-${activeTab}`} className="fn-section-enter">
            {activeTab === 'admin' && (
              <AdminTab
                authUser={adminUser}
                onAuthChange={setAdminUser}
                onSelectTicker={(sym) => {
                  setActiveTab('overview');
                  handleSelectTicker(sym);
                }}
              />
            )}

            {activeTicker && activeTab === 'overview' && (
              <OverviewTab
                overview={overview}
                loading={loadingOverview}
                ingestState={ingestState}
                onNavigateTab={setActiveTab}
                theme={theme}
                isWatched={isWatched(activeTicker)}
                onToggleWatchlist={() => toggleWatchlist(activeTicker)}
              />
            )}

            {activeTicker && activeTab === 'copilot' && (
              <FilingCopilotTab
                ticker={activeTicker}
                overview={overview}
                ingestState={ingestState}
                onEnsureIngested={triggerBackgroundIngest}
              />
            )}

            {activeTicker && activeTab === 'compare' && (
              <PeerCompareTab activeTicker={activeTicker} />
            )}

            {activeTicker && activeTab === 'dcf' && <DcfLabTab overview={overview} />}
          </div>
        </Suspense>
      )}

      <PricingPlansSection />

      <Footer3D
        activeTicker={activeTicker}
        onSelectTicker={handleSelectTicker}
        onNavigateTab={setActiveTab}
        onOpenGuide={() => setGuideModalOpen(true)}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      <UserGuideModal
        isOpen={guideModalOpen}
        onClose={() => setGuideModalOpen(false)}
        onJumpToModule={handleGuideJump}
      />

      <WatchlistAlertsDrawer
        isOpen={alertsDrawerOpen}
        onClose={() => setAlertsDrawerOpen(false)}
        activeTicker={activeTicker}
        onSelectTicker={handleSelectTicker}
      />

      <FloatingNewsRipple onSelectTicker={handleSelectTicker} />

      <PageTransitionCurtain
        active={loadingOverview || tabSwitching}
        label={transitionLabel || 'Syncing live market workspace...'}
      />
    </div>
  );
}
