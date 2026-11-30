import React, { useEffect, useRef, useState } from 'react';
import { askCompanyFiling, formatCitationPillLabel } from '../lib/api';
import CitationText from './CitationText';

const STARTER_CHIPS = [
  { label: 'Top supply chain & concentration risks', prompt: 'What are the top 3 supply chain and customer concentration risks?' },
  { label: 'Summarize MD&A outlook', prompt: "Summarize management's revenue outlook and operating trends in MD&A" },
  { label: 'International revenue breakdown', prompt: 'How much revenue comes from international markets and geographic regions?' },
  { label: 'R&D & competitive threats', prompt: 'What R&D investments and competitive threats are disclosed in the 10-K?' },
];

export default function FilingCopilotTab({ ticker, overview, ingestState, onEnsureIngested }) {
  const [messages, setMessages] = useState([]);
  const [inputVal, setInputVal] = useState('');
  const [asking, setAsking] = useState(false);
  const [selectedCitation, setSelectedCitation] = useState(null);
  const [activeCitationsPool, setActiveCitationsPool] = useState([]);
  const [mobilePane, setMobilePane] = useState('chat'); // 'chat' | 'source' for <1024px devices
  const chatEndRef = useRef(null);

  useEffect(() => {
    setMessages([]);
    setSelectedCitation(null);
    setActiveCitationsPool([]);
    onEnsureIngested(ticker);
  }, [ticker, onEnsureIngested]);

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
          answer: `## Filing Interrogation Error\n\n${err.message || 'Unable to interrogate SEC 10-K filing.'}`,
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
    <main className="relative z-10 flex-1 w-full max-w-[1360px] mx-auto flex flex-col lg:grid lg:grid-cols-[60fr_40fr] border-x border-white/10 glass-card rounded-none">
      {/* Mobile / Tablet Pane Switcher (<1024px) */}
      <div className="lg:hidden grid grid-cols-2 p-2 gap-2 border-b border-white/10 bg-[#0A0C11]/90 sticky top-[104px] z-20">
        <button
          type="button"
          onClick={() => setMobilePane('chat')}
          className={`py-2 rounded-sm font-mono text-mono-sm transition-colors cursor-pointer ${
            mobilePane === 'chat'
              ? 'bg-gold-tint border border-warm-gold text-warm-gold font-semibold'
              : 'glass-well text-muted-slate'
          }`}
        >
          Research Chat
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('source')}
          className={`py-2 rounded-sm font-mono text-mono-sm transition-colors cursor-pointer ${
            mobilePane === 'source'
              ? 'bg-gold-tint border border-warm-gold text-warm-gold font-semibold'
              : 'glass-well text-muted-slate'
          }`}
        >
          Verbatim Source {selectedCitation ? `(¶${selectedCitation.paragraph_num})` : ''}
        </button>
      </div>

      {/* Left Pane (60%): Research Chat */}
      <section
        aria-label="AI Filing Research Chat"
        className={`${
          mobilePane === 'source' ? 'hidden lg:flex' : 'flex'
        } flex-col bg-[#08090C]/70 h-[calc(100vh-145px)] lg:h-[calc(100vh-65px)] min-h-[540px] lg:min-h-[680px]`}
      >
        {/* Top Subtle Status Bar */}
        <div className="shrink-0 px-4 sm:px-gutter-xl py-gutter-md border-b border-white/10 flex items-center justify-between gap-gutter-md bg-[#0A0C11]/80">
          <div className="flex items-center gap-gutter-sm">
            <span
              className={`w-1.5 h-1.5 rounded-full inline-block ${
                ingestState.loading ? 'bg-warm-gold animate-pulse' : 'bg-emerald'
              }`}
              aria-hidden="true"
            />
            <p className="font-mono text-mono-sm text-muted-slate tabular-nums">
              {ingestState.loading
                ? `Indexing ${ticker} Form 10-K sections (Item 1, Item 1A, Item 7) into ChromaDB...`
                : `Indexed: ${ticker} Form 10-K (${filingYearLabel}) · ${
                    ingestState.chunkCount || '—'
                  } verifiable passages`}
            </p>
          </div>
          <span className="font-body text-label-sm text-muted-slate uppercase tracking-wider">
            SEC EDGAR
          </span>
        </div>

        {/* Chat Conversation Area */}
        <div className="flex-1 min-h-0 px-4 sm:px-gutter-xl py-gutter-xl flex flex-col gap-gutter-xl overflow-y-auto">
          {ingestState.loading && messages.length === 0 && (
            <div className="bg-elevated-charcoal border border-hairline-border rounded-[6px] p-gutter-lg space-y-3">
              <div className="flex items-center gap-gutter-sm">
                <span className="material-symbols-outlined text-[16px] text-warm-gold" aria-hidden="true">
                  auto_awesome
                </span>
                <span className="font-mono text-mono-sm text-warm-gold uppercase tracking-wider">
                  First-Time 10-K Ingestion Active
                </span>
              </div>
              <p className="font-body text-body-sm text-muted-slate">
                Fetching official SEC EDGAR Form 10-K for {overview?.company_name || ticker} and
                chunking verifiable paragraphs...
              </p>
              <div className="space-y-2 pt-1">
                <div className="h-3 w-4/5 rounded-sm bg-surface-subtle skeleton-shimmer" />
                <div className="h-3 w-2/3 rounded-sm bg-surface-subtle skeleton-shimmer" />
              </div>
            </div>
          )}

          {messages.length === 0 && !ingestState.loading && (
            <article className="flex flex-col gap-gutter-md max-w-2xl my-auto">
              <header className="flex items-center gap-gutter-sm">
                <span className="material-symbols-outlined text-[16px] text-warm-gold" aria-hidden="true">
                  auto_awesome
                </span>
                <span className="font-body text-label-md text-warm-gold uppercase tracking-wider">
                  Footnote Copilot · Grounded 10-K Terminal
                </span>
              </header>
              <h2 className="font-display text-headline-lg text-crisp-off-white">
                Interrogate {overview?.company_name || ticker}&apos;s Official Form 10-K
              </h2>
              <p className="font-body text-body-md text-muted-slate leading-relaxed">
                Ask any fundamental research question across <strong className="text-crisp-off-white">Item 1 (Business)</strong>,{' '}
                <strong className="text-crisp-off-white">Item 1A (Risk Factors)</strong>, or{' '}
                <strong className="text-crisp-off-white">Item 7 (MD&amp;A)</strong>. Every factual statement is anchored inline with a{' '}
                <span className="px-gutter-sm py-0.5 rounded-sm bg-gold-tint border border-warm-gold font-mono text-mono-sm text-warm-gold">
                  [Item 1A · ¶14]
                </span>{' '}
                pill linked directly to the verbatim filing reader on the right.
              </p>
            </article>
          )}

          {messages.map((msg, idx) =>
            msg.role === 'user' ? (
              <div key={idx} className="flex justify-end">
                <div className="max-w-xl glass-card rounded-[6px] px-gutter-lg py-gutter-md">
                  <div className="flex items-center justify-between gap-gutter-md mb-gutter-xs">
                    <span className="font-body text-label-sm text-muted-slate uppercase tracking-wider">
                      Analyst Query
                    </span>
                    <span className="font-mono text-mono-sm text-muted-slate tabular-nums">
                      {msg.timestamp}
                    </span>
                  </div>
                  <p className="font-body text-body-md text-crisp-off-white">{msg.content}</p>
                </div>
              </div>
            ) : (
              <article key={idx} className="flex flex-col gap-gutter-md max-w-2xl">
                <header className="flex items-center gap-gutter-sm">
                  <span
                    className="material-symbols-outlined text-[16px] text-warm-gold"
                    aria-hidden="true"
                  >
                    auto_awesome
                  </span>
                  <span className="font-body text-label-md text-warm-gold uppercase tracking-wider">
                    Footnote Copilot · Verified Synthesis
                  </span>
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
            <div className="flex flex-col gap-gutter-sm max-w-xl">
              <div className="flex items-center gap-gutter-sm">
                <span
                  className="material-symbols-outlined text-[16px] text-warm-gold animate-spin"
                  aria-hidden="true"
                >
                  progress_activity
                </span>
                <span className="font-mono text-mono-sm text-warm-gold">
                  Retrieving top {ticker} 10-K passages &amp; verifying inline citations...
                </span>
              </div>
              <div className="h-3 w-11/12 rounded-sm bg-elevated-charcoal skeleton-shimmer" />
              <div className="h-3 w-3/4 rounded-sm bg-elevated-charcoal skeleton-shimmer" />
            </div>
          )}

          <div ref={chatEndRef} />
        </div>

        {/* Bottom Input Bar with Starter Prompt Chips */}
        <div className="px-4 sm:px-gutter-xl py-gutter-lg border-t border-hairline-border bg-deep-obsidian flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center gap-gutter-sm" aria-label="Suggested filing prompts">
            {STARTER_CHIPS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                disabled={asking}
                onClick={() => handleSendQuestion(chip.prompt)}
                className="px-gutter-md py-1 rounded-sm bg-elevated-charcoal border border-hairline-border font-body text-label-md text-muted-slate hover:text-crisp-off-white hover:border-warm-gold transition-colors duration-120 disabled:opacity-50 cursor-pointer"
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
            className="flex items-center gap-gutter-sm bg-elevated-charcoal border border-hairline-border rounded-[6px] px-gutter-md py-gutter-sm focus-within:border-warm-gold transition-colors duration-120"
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
              placeholder={`Interrogate ${ticker} 10-K footnotes, risk factors, or segment disclosures...`}
              className="flex-1 bg-transparent border-0 py-0.5 text-body-md text-crisp-off-white placeholder:text-muted-slate focus:outline-none font-body"
            />
            <button
              type="submit"
              disabled={!inputVal.trim() || asking}
              className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-sm border border-warm-gold bg-gold-tint text-warm-gold font-body text-label-md hover:bg-warm-gold hover:text-on-warm-gold transition-colors duration-120 disabled:opacity-45 shrink-0 cursor-pointer"
            >
              <span>Ask Filing</span>
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                arrow_upward
              </span>
            </button>
          </form>
        </div>
      </section>

      {/* Right Pane (40%): Source Verification Drawer */}
      <aside
        aria-label="Source Verification Drawer"
        className={`${
          mobilePane === 'chat' ? 'hidden lg:flex' : 'flex'
        } flex-col bg-[#0F1219]/85 border-t lg:border-t-0 lg:border-l border-white/10 min-h-[520px]`}
      >
        {/* Drawer Header */}
        <header className="px-gutter-lg py-gutter-md border-b border-white/10 flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm">
            <span className="material-symbols-outlined text-[16px] text-warm-gold" aria-hidden="true">
              verified
            </span>
            <h2 className="font-body text-label-md text-crisp-off-white uppercase tracking-wider">
              VERBATIM FILING SOURCE
            </h2>
          </div>

          <span className="px-gutter-sm py-0.5 rounded-sm bg-gold-tint border border-hairline-border font-mono text-mono-sm text-warm-gold">
            {selectedCitation
              ? `10-K · ${selectedCitation.section || 'Section'} · Paragraph ${
                  selectedCitation.paragraph_num ?? '—'
                }`
              : `10-K · Awaiting Selection`}
          </span>
        </header>

        {/* Refined Dark-Mode SEC Document Reader */}
        <div className="flex-1 p-gutter-lg flex flex-col justify-between gap-gutter-lg overflow-y-auto">
          {selectedCitation ? (
            <div className="flex flex-col gap-gutter-lg">
              <div className="glass-well rounded-[6px] p-gutter-lg flex flex-col gap-gutter-md">
                {/* Filing Page Metadata */}
                <div className="flex items-center justify-between border-b border-hairline-border pb-gutter-sm">
                  <span className="font-mono text-mono-sm text-muted-slate uppercase">
                    {overview?.company_name || ticker} · FORM 10-K · {selectedCitation.filing_date || ''}
                  </span>
                  <span className="font-mono text-mono-sm text-muted-slate tabular-nums">
                    ¶{selectedCitation.paragraph_num}
                  </span>
                </div>

                {/* Preceding Context Paragraph (if present in 10-K) */}
                {selectedCitation.context_before && (
                  <p className="font-body text-body-sm text-muted-slate leading-relaxed">
                    {selectedCitation.context_before}
                  </p>
                )}

                {/* Exact Cited Passage with Warm-Gold 15% Tint & Vertical Gold Left-Accent Bar */}
                <blockquote className="border-l-2 border-warm-gold bg-warm-gold/15 px-gutter-md py-gutter-md rounded-r-sm">
                  <p className="font-body text-body-md text-crisp-off-white leading-relaxed">
                    &ldquo;{selectedCitation.excerpt}&rdquo;
                  </p>
                </blockquote>

                {/* Following Context Paragraph (if present in 10-K) */}
                {selectedCitation.context_after && (
                  <p className="font-body text-body-sm text-muted-slate leading-relaxed">
                    {selectedCitation.context_after}
                  </p>
                )}
              </div>

              {/* Passage Switcher Strip */}
              {activeCitationsPool.length > 1 && (
                <div className="flex flex-col gap-gutter-xs">
                  <span className="font-body text-label-sm uppercase tracking-wider text-muted-slate">
                    Retrieved 10-K Passages
                  </span>
                  <div className="flex flex-wrap gap-gutter-xs">
                    {activeCitationsPool.map((cit) => {
                      const active = cit.chunk_id === selectedCitation.chunk_id;
                      return (
                        <button
                          key={cit.chunk_id}
                          type="button"
                          onClick={() => setSelectedCitation(cit)}
                          className={`px-gutter-sm py-0.5 rounded-sm font-mono text-mono-sm transition-colors duration-120 cursor-pointer ${
                            active
                              ? 'bg-warm-gold border border-warm-gold text-on-warm-gold font-semibold'
                              : 'bg-deep-obsidian border border-hairline-border text-warm-gold hover:border-warm-gold'
                          }`}
                        >
                          [{formatCitationPillLabel(cit.chunk_id)}]
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="my-auto bg-deep-obsidian border border-hairline-border rounded-[6px] p-gutter-lg text-center flex flex-col items-center gap-gutter-sm">
              <span className="material-symbols-outlined text-[24px] text-warm-gold" aria-hidden="true">
                verified
              </span>
              <h3 className="font-display text-headline-lg text-crisp-off-white">
                Verbatim SEC Document Reader
              </h3>
              <p className="font-body text-body-sm text-muted-slate max-w-xs leading-relaxed">
                Submit a query or select a starter prompt on the left. Click any gold citation pill
                to inspect the exact paragraph and surrounding 10-K context here.
              </p>
            </div>
          )}

          {/* Passage Verification Footer */}
          <div className="flex items-center justify-between px-gutter-xs text-muted-slate border-t border-hairline-border pt-gutter-sm">
            <span className="font-mono text-mono-sm text-muted-slate tabular-nums">
              {selectedCitation?.sha256 ? `SHA-256: ${selectedCitation.sha256}` : 'SEC EDGAR XBRL / 10-K'}
            </span>
            <span className="font-body text-label-sm text-muted-slate">
              Click any gold citation pill to inspect source
            </span>
          </div>
        </div>
      </aside>
    </main>
  );
}
