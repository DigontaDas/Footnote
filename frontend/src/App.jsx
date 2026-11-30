import React, { useCallback, useState } from 'react';
import { fetchCompanyOverview, getStoredAuth, ingestCompanyFiling } from './lib/api';
import LandingHero from './components/LandingHero';
import TopCommandBar from './components/TopCommandBar';
import OverviewTab from './components/OverviewTab';
import FilingCopilotTab from './components/FilingCopilotTab';
import PeerCompareTab from './components/PeerCompareTab';
import DcfLabTab from './components/DcfLabTab';
import AuthModal from './components/AuthModal';

export default function App() {
  const [activeTicker, setActiveTicker] = useState(null);
  const [activeTab, setActiveTab] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [landingError, setLandingError] = useState('');
  const [workspaceError, setWorkspaceError] = useState('');

  const [authUser, setAuthUser] = useState(() => getStoredAuth().user);
  const [authModalOpen, setAuthModalOpen] = useState(false);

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

  return (
    <>
      {!activeTicker ? (
        <LandingHero
          onSelectTicker={handleSelectTicker}
          loadingTicker={loadingOverview ? '...' : null}
          errorMsg={landingError}
          authUser={authUser}
          onOpenAuth={() => setAuthModalOpen(true)}
        />
      ) : (
        <div className="min-h-screen flex flex-col bg-deep-obsidian text-crisp-off-white">
          <TopCommandBar
            activeTicker={activeTicker}
            overview={overview}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            onSelectTicker={handleSelectTicker}
            onGoHome={() => {
              setActiveTicker(null);
              setOverview(null);
              setLandingError('');
              setWorkspaceError('');
            }}
            loadingOverview={loadingOverview}
            authUser={authUser}
            onOpenAuth={() => setAuthModalOpen(true)}
          />

          {workspaceError && (
            <div className="w-full max-w-[1360px] mx-auto px-4 sm:px-gutter-xl pt-gutter-md">
              <div className="flex items-center justify-between rounded-[6px] border border-crimson bg-crimson-tint px-gutter-lg py-gutter-sm font-body text-body-sm text-crimson">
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

          {activeTab === 'overview' && (
            <OverviewTab
              overview={overview}
              loading={loadingOverview}
              ingestState={ingestState}
              onNavigateTab={setActiveTab}
            />
          )}

          {activeTab === 'copilot' && (
            <FilingCopilotTab
              ticker={activeTicker}
              overview={overview}
              ingestState={ingestState}
              onEnsureIngested={triggerBackgroundIngest}
            />
          )}

          {activeTab === 'compare' && <PeerCompareTab activeTicker={activeTicker} />}

          {activeTab === 'dcf' && <DcfLabTab overview={overview} />}
        </div>
      )}

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        authUser={authUser}
        onAuthChange={setAuthUser}
      />
    </>
  );
}
