import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchCompanyOverview,
  fetchLiveQuote,
  fetchPeerComparison,
  getSmartDefaultPeer,
  getStoredAuth,
  ingestCompanyFiling,
} from './lib/api';
import { readInitialUrlState, syncSeoAndUrl } from './lib/seo';
import TopCommandBar from './components/TopCommandBar';
import LandingHero from './components/LandingHero';
import Footer3D from './components/Footer3D';
import AuthModal from './components/AuthModal';
import UserGuideModal from './components/UserGuideModal';

/* Route/Tab Code-Splitting for Blazing-Fast Initial Page Load */
const OverviewTab = lazy(() => import('./components/OverviewTab'));
const FilingCopilotTab = lazy(() => import('./components/FilingCopilotTab'));
const PeerCompareTab = lazy(() => import('./components/PeerCompareTab'));
const DcfLabTab = lazy(() => import('./components/DcfLabTab'));
const AdminTab = lazy(() => import('./components/AdminTab'));

function TabLoadingFallback() {
  return (
    <div className="w-full max-w-[1360px] mx-auto px-4 sm:px-gutter-xl py-gutter-xl space-y-4">
      <div className="h-24 rounded glass-card skeleton-shimmer" />
      <div className="h-72 rounded glass-card skeleton-shimmer" />
    </div>
  );
}

export default function App() {
  const initialUrl = useRef(readInitialUrlState());
  const [activeTicker, setActiveTicker] = useState(null);
  const [activeTab, setActiveTab] = useState(initialUrl.current.tab || 'overview');
  const [overview, setOverview] = useState(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [landingError, setLandingError] = useState('');
  const [workspaceError, setWorkspaceError] = useState('');

  const [authUser, setAuthUser] = useState(() => getStoredAuth().user);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [guideModalOpen, setGuideModalOpen] = useState(false);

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
      const sym = rawTicker.trim().toUpperCase();
      if (!sym) return;

      setLoadingOverview(true);
      setLandingError('');
      setWorkspaceError('');

      try {
        const data = await fetchCompanyOverview(sym);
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
          triggerBackgroundIngest(data.ticker);
        }

        // Background prefetch default Peer Compare pair so switching to Peer Compare is 0ms instant
        const defaultPeer = getSmartDefaultPeer(data.ticker);
        setTimeout(() => {
          fetchPeerComparison(data.ticker, defaultPeer).catch(() => {});
        }, 450);
      } catch (err) {
        const msg = err.message || `Could not load equity data for '${sym}'.`;
        if (!activeTicker) {
          setLandingError(msg);
        } else {
          setWorkspaceError(msg);
        }
      } finally {
        setLoadingOverview(false);
      }
    },
    [activeTicker, triggerBackgroundIngest]
  );

  // Hydrate initial deep-link URL (?ticker=NVDA&tab=dcf) for SEO & bookmarking
  useEffect(() => {
    if (initialUrl.current.ticker) {
      handleSelectTicker(initialUrl.current.ticker);
    }
  }, [handleSelectTicker]);

  // Synchronize dynamic SEO meta tags, Schema.org JSON-LD & shareable URL
  useEffect(() => {
    syncSeoAndUrl({ activeTicker, overview, activeTab });
  }, [activeTicker, overview, activeTab]);

  // Visibility-aware 15-second live quote auto-updater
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
        // Silently ignore transient background tick failures
      }
    };

    const intervalId = setInterval(pollQuote, 15_000);
    return () => {
      clearInterval(intervalId);
      clearTimeout(flashTimer);
    };
  }, [activeTicker, autoSyncEnabled]);

  const handleGoHome = useCallback(() => {
    setActiveTicker(null);
    setOverview(null);
    setActiveTab('overview');
    setLandingError('');
    setWorkspaceError('');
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
    <div className="obsidian-textured-bg min-h-screen flex flex-col text-crisp-off-white">
      <TopCommandBar
        activeTicker={activeTicker}
        overview={overview}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onSelectTicker={handleSelectTicker}
        onGoHome={handleGoHome}
        loadingOverview={loadingOverview}
        authUser={authUser}
        onOpenAuth={() => setAuthModalOpen(true)}
        onOpenGuide={() => setGuideModalOpen(true)}
        autoSyncEnabled={autoSyncEnabled}
        onToggleAutoSync={() => setAutoSyncEnabled((v) => !v)}
        priceFlashDirection={priceFlashDirection}
      />

      {workspaceError && activeTicker && (
        <div className="relative z-10 w-full max-w-[1360px] mx-auto px-4 sm:px-gutter-xl pt-gutter-md">
          <div className="flex items-center justify-between rounded-[6px] border border-crimson bg-crimson-tint/90 px-gutter-lg py-gutter-sm font-body text-body-sm text-crimson">
            <span>{workspaceError}</span>
            <button
              type="button"
              onClick={() => setWorkspaceError('')}
              className="font-mono text-mono-sm underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {showLanding ? (
        <LandingHero
          onSelectTicker={handleSelectTicker}
          loadingTicker={loadingOverview ? '...' : null}
          errorMsg={landingError}
          onOpenGuide={() => setGuideModalOpen(true)}
        />
      ) : (
        <Suspense fallback={<TabLoadingFallback />}>
          {activeTab === 'admin' && (
            <AdminTab
              authUser={authUser}
              onAuthChange={setAuthUser}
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
        </Suspense>
      )}

      <Footer3D
        activeTicker={activeTicker}
        onSelectTicker={handleSelectTicker}
        onNavigateTab={setActiveTab}
        onOpenGuide={() => setGuideModalOpen(true)}
      />

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        authUser={authUser}
        onAuthChange={setAuthUser}
      />

      <UserGuideModal
        isOpen={guideModalOpen}
        onClose={() => setGuideModalOpen(false)}
        onJumpToModule={handleGuideJump}
      />
    </div>
  );
}
