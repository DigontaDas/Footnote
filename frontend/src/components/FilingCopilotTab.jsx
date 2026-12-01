import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, FileCheck2, FileText, Loader2 } from 'lucide-react';
import { askCompanyFiling, formatCitationPillLabel } from '../lib/api';
import CitationText from './CitationText';

const STARTER_CHIPS = [
  {
    label: 'Supply chain & concentration risks',
    prompt: 'What are the top 3 supply chain and customer concentration risks?',
  },
  {
    label: 'MD&A revenue & margin drivers',
    prompt: "Summarize management's revenue outlook and operating trends in MD&A",
  },
  {
    label: 'Geographic revenue mix',
    prompt: 'How much revenue comes from international markets and geographic regions?',
  },
  {
    label: 'R&D & competition',
    prompt: 'What R&D investments and competitive threats are disclosed in the 10-K?',
  },
];

export default function FilingCopilotTab({ ticker, overview, ingestState, onEnsureIngested }) {
  const [messages, setMessages] = useState([]);
  const [inputVal, setInputVal] = useState('');
  const [asking, setAsking] = useState(false);
  const [selectedCitation, setSelectedCitation] = useState(null);
  const [activeCitationsPool, setActiveCitationsPool] = useState([]);
  const [mobilePane, setMobilePane] = useState('chat'); // 'chat' | 'source'
  const chatEndRef = useRef(null);

  const isNonSecListing = ticker.includes('.');

  useEffect(() => {
    setMessages([]);
    setSelectedCitation(null);
    setActiveCitationsPool([]);
    if (!isNonSecListing) {
      onEnsureIngested(ticker);
    }
  }, [ticker, isNonSecListing, onEnsureIngested]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, asking]);

  const handleSendQuestion = async (questionText) => {
    const q = (questionText ?? inputVal).trim();
    if (!q || asking) return;

    const nowTime = new Date().toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });

    setInputVal('');
    setMessages((prev) => [...prev, { role: 'user', content: q, timestamp: nowTime }]);
    setAsking(true);

    try {
      const response = await askCompanyFiling(ticker, q);
      const citations = response.citations || [];
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          answer: response.answer,
          citations,
        },
      ]);
      if (citations.length > 0) {
        setActiveCitationsPool(citations);
        setSelectedCitation(citations[0]);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          answer: `## Filing Query Error\n\n${err.message || 'Unable to query Form 10-K filing.'}`,
          citations: [],
        },
      ]);
    } finally {
      setAsking(false);
    }
  };

  const handleSelectCitation = (cit, pool) => {
    if (pool && pool.length > 0) {
      setActiveCitationsPool(pool);
    }
    setSelectedCitation(cit);
    setMobilePane('source');
  };

  const filingYearLabel = ingestState.filingDate
    ? `Filed ${ingestState.filingDate}`
    : 'Latest Form 10-K';

  return (
    <main className="flex-1 w-full max-w-[1320px] mx-auto flex flex-col lg:grid lg:grid-cols-[60fr_40fr] border-x border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      {/* Mobile / Tablet Pane Switcher (<1024px) */}
      <div className="lg:hidden grid grid-cols-2 p-2 gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
        <button
          type="button"
          onClick={() => setMobilePane('chat')}
          className={`py-2 rounded-[5px] text-[12.5px] font-medium transition-colors cursor-pointer ${
            mobilePane === 'chat'
              ? 'fn-btn-primary'
              : 'fn-inset text-[var(--text-secondary)]'
          }`}
        >
          Filing Q&amp;A
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('source')}
          className={`py-2 rounded-[5px] text-[12.5px] font-medium transition-colors cursor-pointer ${
            mobilePane === 'source'
              ? 'fn-btn-primary'
              : 'fn-inset text-[var(--text-secondary)]'
          }`}
        >
          Source Excerpt {selectedCitation ? `(¶${selectedCitation.paragraph_num})` : ''}
        </button>
      </div>

      {/* Left Pane (60%): Filing Q&A */}
      <section
        aria-label="SEC Form 10-K Q&A"
        className={`${
          mobilePane === 'source' ? 'hidden lg:flex' : 'flex'
        } flex-col bg-[var(--bg-surface)] h-[calc(100vh-145px)] lg:h-[calc(100vh-57px)] min-h-[540px] lg:min-h-[660px]`}
      >
        {/* Status Bar */}
        <div className="shrink-0 px-4 sm:px-6 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 bg-[var(--bg-subtle)]/55">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                ingestState.loading ? 'animate-pulse' : ''
              }`}
              style={{
                backgroundColor: ingestState.loading ? 'var(--accent)' : 'var(--pos)',
              }}
              aria-hidden="true"
            />
            <p className="font-mono-num text-[12px] text-[var(--text-secondary)] truncate">
              {ingestState.loading
                ? `Indexing ${ticker} Form 10-K (Item 1, Item 1A, Item 7)...`
                : `${ticker} Form 10-K · ${filingYearLabel} · ${
                    ingestState.chunkCount || '—'
                  } indexed paragraphs`}
            </p>
          </div>
          <span className="font-mono-num text-[11px] text-[var(--text-muted)] shrink-0">
            SEC EDGAR
          </span>
        </div>

        {/* Conversation Body */}
        <div className="flex-1 min-h-0 px-4 sm:px-6 py-6 flex flex-col gap-6 overflow-y-auto">
          {isNonSecListing && messages.length === 0 && (
            <div className="fn-inset p-4 space-y-2">
              <div className="font-mono-num text-[12px] font-medium" style={{ color: 'var(--accent)' }}>
                International / DSE Exchange Listing ({ticker})
              </div>
              <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                SEC EDGAR Form 10-K filings apply to US-listed registrants (e.g., NVDA, AAPL, MSFT).
                For {overview?.company_name || ticker}, explore live pricing, history charts, and
                technical indicators in the <strong>Overview</strong> and <strong>Signals</strong> tabs.
              </p>
            </div>
          )}

          {!isNonSecListing && ingestState.loading && messages.length === 0 && (
            <div className="fn-inset p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--text-secondary)]" />
                  <span className="font-mono-num text-[12px] text-[var(--text-primary)] font-medium">
                    Indexing Form 10-K
                  </span>
                </div>
                <span className="font-mono-num text-[10.5px] px-2 py-0.5 rounded border border-[var(--accent-border)] text-[var(--accent)]">
                  Free Cloud Tier
                </span>
              </div>
              <p className="text-[13px] text-[var(--text-secondary)]">
                Downloading {overview?.company_name || ticker}&apos;s latest 10-K from SEC EDGAR and
                indexing numbered paragraphs (first load on the Free Cloud Tier takes ~10–25s; cached
                instantly afterward). You can already type a question below!
              </p>
            </div>
          )}

          {messages.length === 0 && !ingestState.loading && (
            <article className="flex flex-col gap-3 max-w-xl my-auto">
              <div className="inline-flex items-center gap-1.5 text-[12px] font-mono-num text-[var(--text-muted)]">
                <FileText className="h-3.5 w-3.5" strokeWidth={1.6} />
                <span>Form 10-K Research</span>
              </div>
              <h1 className="font-editorial text-[26px] sm:text-[30px] leading-snug font-normal text-[var(--text-primary)]">
                Ask questions directly against {overview?.company_name || ticker}&apos;s Form 10-K.
              </h1>
              <p className="text-[13.5px] text-[var(--text-secondary)] leading-relaxed">
                Covers <strong className="text-[var(--text-primary)] font-medium">Item 1 (Business)</strong>,{' '}
                <strong className="text-[var(--text-primary)] font-medium">Item 1A (Risk Factors)</strong>, and{' '}
                <strong className="text-[var(--text-primary)] font-medium">Item 7 (MD&amp;A)</strong>. Click any
                inline footnote tag such as{' '}
                <span className="fn-cite-pill cursor-default">Item 1A · ¶14</span> to read the
                verbatim paragraph on the right.
              </p>
            </article>
          )}

          {messages.map((msg, idx) =>
            msg.role === 'user' ? (
              <div key={idx} className="flex justify-end">
                <div className="max-w-xl fn-inset px-4 py-3">
                  <div className="flex items-center justify-between gap-4 mb-1">
                    <span className="text-[11px] font-medium text-[var(--text-muted)] uppercase tracking-wider">
                      Question
                    </span>
                    <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                      {msg.timestamp}
                    </span>
                  </div>
                  <p className="text-[13.5px] text-[var(--text-primary)]">{msg.content}</p>
                </div>
              </div>
            ) : (
              <article
                key={idx}
                className="flex flex-col gap-2.5 max-w-2xl pb-4 border-b border-[var(--border-subtle)] last:border-b-0"
              >
                <header className="flex items-center gap-1.5 text-[11.5px] font-mono-num text-[var(--text-muted)]">
                  <FileCheck2 className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.6} />
                  <span>10-K Filing Note · {msg.citations?.length || 0} cited passages</span>
                </header>

                <CitationText
                  text={msg.answer}
                  citations={msg.citations}
                  activeChunkId={selectedCitation?.chunk_id}
                  onSelectCitation={(c) => handleSelectCitation(c, msg.citations)}
                />
              </article>
            )
          )}

          {asking && (
            <div className="flex flex-col gap-2.5 max-w-xl">
              <div className="flex items-center gap-2 text-[12px] font-mono-num text-[var(--text-secondary)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Searching {ticker} Form 10-K paragraphs...</span>
              </div>
              <div className="h-3 w-11/12 rounded skeleton-shimmer" />
              <div className="h-3 w-3/4 rounded skeleton-shimmer" />
            </div>
          )}

          <div ref={chatEndRef} />
        </div>

        {/* Input & Starter Questions */}
        <div className="px-4 sm:px-6 py-4 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-1.5" aria-label="Starter filing questions">
            {STARTER_CHIPS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                disabled={asking}
                onClick={() => handleSendQuestion(chip.prompt)}
                className="fn-btn-secondary px-2.5 py-1 text-[12px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50 cursor-pointer"
              >
                {chip.label}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendQuestion();
            }}
            className="flex items-center gap-2 fn-surface px-3 py-1.5 focus-within:border-[var(--border-strong)] transition-colors"
          >
            <label htmlFor="copilot-input" className="sr-only">
              Ask a question about {ticker} Form 10-K
            </label>
            <input
              id="copilot-input"
              type="text"
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              disabled={asking}
              placeholder={`Ask about ${ticker}'s business, risk factors, or MD&A...`}
              className="flex-1 bg-transparent border-0 py-1 text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!inputVal.trim() || asking}
              className="fn-btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-[12.5px] disabled:opacity-40 shrink-0 cursor-pointer"
            >
              <span>Ask</span>
              <ArrowUp className="h-3.5 w-3.5" strokeWidth={1.8} />
            </button>
          </form>
        </div>
      </section>

      {/* Right Pane (40%): Verbatim Source Excerpt Reader */}
      <aside
        aria-label="Source Excerpt Reader"
        className={`${
          mobilePane === 'chat' ? 'hidden lg:flex' : 'flex'
        } flex-col bg-[var(--bg-subtle)]/40 border-t lg:border-t-0 lg:border-l border-[var(--border-subtle)] min-h-[520px]`}
      >
        <header className="px-5 py-2.5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-subtle)]/55">
          <div className="flex items-center gap-1.5">
            <FileCheck2 className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.6} />
            <h2 className="text-[12px] font-medium uppercase tracking-wider text-[var(--text-primary)]">
              Source Excerpt
            </h2>
          </div>

          <span className="font-mono-num text-[11.5px] text-[var(--text-secondary)]">
            {selectedCitation
              ? `${selectedCitation.section || 'Form 10-K'} · ¶${selectedCitation.paragraph_num ?? '—'}`
              : 'No citation selected'}
          </span>
        </header>

        <div className="flex-1 p-5 flex flex-col justify-between gap-5 overflow-y-auto">
          {selectedCitation ? (
            <div className="flex flex-col gap-5">
              <div className="fn-surface p-5 flex flex-col gap-4">
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5 font-mono-num text-[11.5px] text-[var(--text-muted)]">
                  <span>
                    {overview?.company_name || ticker} · Form 10-K · {selectedCitation.filing_date || ''}
                  </span>
                  <span>¶{selectedCitation.paragraph_num}</span>
                </div>

                {selectedCitation.context_before && (
                  <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                    {selectedCitation.context_before}
                  </p>
                )}

                <blockquote
                  className="px-3.5 py-3 rounded-r-[4px]"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    borderLeft: '2px solid var(--accent)',
                  }}
                >
                  <p className="text-[13.5px] text-[var(--text-primary)] leading-relaxed">
                    &ldquo;{selectedCitation.excerpt}&rdquo;
                  </p>
                </blockquote>

                {selectedCitation.context_after && (
                  <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                    {selectedCitation.context_after}
                  </p>
                )}
              </div>

              {activeCitationsPool.length > 1 && (
                <div className="flex flex-col gap-2">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                    Cited paragraphs in this answer
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {activeCitationsPool.map((cit) => {
                      const active = cit.chunk_id === selectedCitation.chunk_id;
                      return (
                        <button
                          key={cit.chunk_id}
                          type="button"
                          onClick={() => setSelectedCitation(cit)}
                          className={`fn-cite-pill ${active ? 'fn-cite-pill-active' : ''}`}
                        >
                          {formatCitationPillLabel(cit.chunk_id)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="my-auto fn-surface p-6 text-center flex flex-col items-center gap-2">
              <FileText className="h-5 w-5 text-[var(--text-muted)]" strokeWidth={1.5} />
              <h3 className="font-editorial text-[20px] text-[var(--text-primary)]">
                Form 10-K Document Reader
              </h3>
              <p className="text-[13px] text-[var(--text-secondary)] max-w-xs leading-relaxed">
                Ask a question on the left and click any footnote reference tag to inspect the exact
                paragraph and surrounding filing text.
              </p>
            </div>
          )}

          <div className="flex items-center justify-between pt-3 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
            <span className="font-mono-num">
              {selectedCitation?.sha256 ? `SHA-256: ${selectedCitation.sha256}` : 'SEC EDGAR Form 10-K'}
            </span>
            <span>Verbatim filing text</span>
          </div>
        </div>
      </aside>
    </main>
  );
}
