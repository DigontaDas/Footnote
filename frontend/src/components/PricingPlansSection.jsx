import React, { useState } from 'react';
import { Bot, Check, Sparkles, X, Zap } from 'lucide-react';
import ScrollReveal from './ScrollReveal';

export default function PricingPlansSection() {
  const [billing, setBilling] = useState('monthly'); // 'monthly' | 'annual'
  const [modalOpen, setModalOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const proPrice = billing === 'annual' ? 15 : 19;

  const handleActivate = (e) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitted(true);
  };

  return (
    <section
      id="pricing"
      aria-labelledby="pricing-heading"
      className="relative z-10 w-full max-w-[1320px] mx-auto px-4 sm:px-6 pt-10 pb-14"
    >
      <ScrollReveal>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7">
          <div>
            <div
              className="font-mono-num text-[11.5px] uppercase tracking-wider mb-1.5"
              style={{ color: 'var(--accent)' }}
            >
              Plans &amp; Autonomous AI Research Agent
            </div>
            <h2
              id="pricing-heading"
              className="font-editorial text-[28px] sm:text-[34px] leading-tight text-[var(--text-primary)]"
            >
              Open research for everyone,{' '}
              <span className="italic" style={{ color: 'var(--accent)' }}>
                dedicated AI agent when you scale.
              </span>
            </h2>
          </div>

          {/* Billing Toggle */}
          <div className="inline-flex items-center fn-inset p-1 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setBilling('monthly')}
              className={`px-3 py-1.5 rounded text-[12px] font-medium transition-colors cursor-pointer ${
                billing === 'monthly'
                  ? 'fn-btn-primary'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setBilling('annual')}
              className={`px-3 py-1.5 rounded text-[12px] font-medium transition-colors cursor-pointer ${
                billing === 'annual'
                  ? 'fn-btn-primary'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Annual <span style={{ color: billing === 'annual' ? 'inherit' : 'var(--pos)' }}>-20%</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Tier 1: Open Community Free Tier */}
          <div className="fn-surface p-6 sm:p-7 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-[18px] font-semibold text-[var(--text-primary)]">
                    Open Community Tier
                  </h3>
                  <p className="text-[12.5px] text-[var(--text-muted)]">
                    Zero login · Active right now on shared cloud compute
                  </p>
                </div>
                <span className="fn-inset px-2.5 py-1 font-mono-num text-[11px] text-[var(--pos)]">
                  Current Plan
                </span>
              </div>

              <div className="flex items-baseline gap-1.5 pt-1">
                <span className="font-mono-num text-[34px] font-semibold text-[var(--text-primary)]">
                  $0
                </span>
                <span className="text-[13px] text-[var(--text-muted)]">/ forever</span>
              </div>

              <ul className="space-y-2.5 pt-2 text-[13.5px] text-[var(--text-secondary)]">
                {[
                  'Live US, Global & Bangladesh (DSE) quotes and historical charts',
                  'Standardized XBRL financial statements & 5-year DCF Valuation Lab',
                  '24h News Sentiment & Directional Signal Engine + Hit-Rate Ledger',
                  'Standalone Windows Desktop Companion (.exe) with live graphs & toast alerts',
                  'Shared Free-Tier SEC Form 10-K Q&A (may spin up for ~15–25s after idle)',
                ].map((feat) => (
                  <li key={feat} className="flex items-start gap-2.5">
                    <Check
                      className="h-4 w-4 mt-0.5 shrink-0"
                      strokeWidth={2}
                      style={{ color: 'var(--pos)' }}
                    />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="fn-btn-secondary w-full py-2.5 text-center text-[13.5px] cursor-pointer"
            >
              Continue on Free Tier
            </a>
          </div>

          {/* Tier 2: Footnote Pro + Autonomous AI Research Agent */}
          <div
            className="fn-surface fn-surface-interactive p-6 sm:p-7 flex flex-col justify-between gap-6 relative"
            style={{ borderColor: 'var(--accent-border)' }}
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Bot className="h-5 w-5" strokeWidth={1.7} style={{ color: 'var(--accent)' }} />
                  <div>
                    <h3 className="text-[18px] font-semibold text-[var(--text-primary)]">
                      Footnote Pro + AI Research Agent
                    </h3>
                    <p className="text-[12.5px] text-[var(--text-muted)]">
                      Dedicated always-on GPU/RAM + 24/7 personal AI equity assistant
                    </p>
                  </div>
                </div>
                <span
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded font-mono-num text-[11px] font-semibold border"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--accent-border)',
                    color: 'var(--accent)',
                  }}
                >
                  <Sparkles className="h-3 w-3" strokeWidth={1.8} />
                  AI Agent
                </span>
              </div>

              <div className="flex items-baseline gap-1.5 pt-1">
                <span className="font-mono-num text-[34px] font-semibold text-[var(--text-primary)]">
                  ${proPrice}
                </span>
                <span className="text-[13px] text-[var(--text-muted)]">
                  / month {billing === 'annual' ? '(billed annually)' : ''}
                </span>
              </div>

              <ul className="space-y-2.5 pt-2 text-[13.5px] text-[var(--text-secondary)]">
                {[
                  'Personal AI Research Agent that reads 10-K, 10-Q & 8-K filings and explains thesis changes',
                  'Dedicated Always-On Cloud Compute · 0s cold start & instant multi-filing indexing',
                  'Full GPU ProsusAI/FinBERT + Gemini Deep Multi-Peer Risk & M&A Comparison',
                  '24/7 Proactive AI Watchlist Agent · auto-digests why a watched stock dropped & emails you',
                  'Priority API limits, custom DCF thesis templates & multi-device watchlist sync',
                ].map((feat) => (
                  <li key={feat} className="flex items-start gap-2.5">
                    <Zap
                      className="h-4 w-4 mt-0.5 shrink-0"
                      strokeWidth={1.9}
                      style={{ color: 'var(--accent)' }}
                    />
                    <span className="text-[var(--text-primary)]">{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              onClick={() => {
                setSubmitted(false);
                setModalOpen(true);
              }}
              className="fn-btn-primary w-full py-2.5 text-[13.5px] inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Sparkles className="h-4 w-4" strokeWidth={1.8} />
              <span>Activate Pro AI Agent · 14-Day Free Trial</span>
            </button>
          </div>
        </div>
      </ScrollReveal>

      {/* Pro AI Agent Subscription Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="fn-surface w-full max-w-md p-6 space-y-4"
            style={{ boxShadow: 'var(--shadow-pop)' }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Bot className="h-5 w-5" style={{ color: 'var(--accent)' }} />
                <div>
                  <h3 className="text-[16px] font-semibold text-[var(--text-primary)]">
                    Footnote Pro + AI Research Agent
                  </h3>
                  <p className="text-[12px] text-[var(--text-muted)]">
                    ${proPrice}/mo · 14-day free trial · Cancel anytime
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {submitted ? (
              <div className="fn-inset p-4 space-y-2 text-[13px]">
                <div className="font-semibold" style={{ color: 'var(--pos)' }}>
                  ✓ Pro AI Agent Early-Access Reserved!
                </div>
                <p className="text-[var(--text-secondary)]">
                  We&apos;ve registered <strong>{email}</strong> for Footnote Pro + Autonomous AI
                  Research Agent (${proPrice}/mo). You&apos;ll receive your activation link as soon
                  as dedicated Pro seats open, meanwhile, enjoy full Open Community access &amp; the
                  Windows Desktop app!
                </p>
              </div>
            ) : (
              <form onSubmit={handleActivate} className="space-y-3.5">
                <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
                  Enter your email to start your 14-day trial with dedicated zero-cold-start cloud
                  indexing and your personal 24/7 AI equity research assistant.
                </p>
                <div>
                  <label className="block text-[11.5px] font-mono-num text-[var(--text-muted)] mb-1">
                    Work or Personal Email
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.com"
                    className="w-full fn-inset px-3 py-2 text-[13.5px] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-border)]"
                  />
                </div>
                <button
                  type="submit"
                  className="fn-btn-primary w-full py-2.5 text-[13.5px] cursor-pointer"
                >
                  Reserve 14-Day Free Trial →
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
