import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  History,
  Loader2,
  Newspaper,
  TrendingDown,
  TrendingUp,
  Minus,
} from 'lucide-react';
import { fetchCompanyNewsSignal, formatPercent, formatPrice } from '../lib/api';

function biasStyle(bias) {
  if (bias === 'BULLISH') {
    return {
      bg: 'var(--pos-soft)',
      border: 'var(--pos-border)',
      color: 'var(--pos)',
      Icon: TrendingUp,
    };
  }
  if (bias === 'BEARISH') {
    return {
      bg: 'var(--neg-soft)',
      border: 'var(--neg-border)',
      color: 'var(--neg)',
      Icon: TrendingDown,
    };
  }
  return {
    bg: 'var(--accent-soft)',
    border: 'var(--accent-border)',
    color: 'var(--accent)',
    Icon: Minus,
  };
}

function sentimentBadgeStyle(sentiment) {
  if (sentiment === 'POSITIVE') {
    return { bg: 'var(--pos-soft)', border: 'var(--pos-border)', color: 'var(--pos)' };
  }
  if (sentiment === 'NEGATIVE') {
    return { bg: 'var(--neg-soft)', border: 'var(--neg-border)', color: 'var(--neg)' };
  }
  return { bg: 'var(--bg-inset)', border: 'var(--border-subtle)', color: 'var(--text-secondary)' };
}

export default function NewsSignalCard({ ticker }) {
  const [signal, setSignal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showLedger, setShowLedger] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchCompanyNewsSignal(ticker)
      .then((res) => {
        if (!cancelled) setSignal(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Unable to compute 24h news signal.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ticker]);

  if (loading) {
    return (
      <section className="fn-surface p-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 font-mono-num text-[12.5px] text-[var(--text-secondary)]">
          <Loader2 className="h-4 w-4 animate-spin" style={{ color: 'var(--accent)' }} />
          <span>Scoring 24h {ticker} headlines with FinBERT &amp; checking signal ledger...</span>
        </div>
        <span className="font-mono-num text-[11px] text-[var(--text-muted)]">ProsusAI/finbert</span>
      </section>
    );
  }

  if (error || !signal) {
    return null;
  }

  const bStyle = biasStyle(signal.bias);
  const BiasIcon = bStyle.Icon;
  const net = Number(signal.net_sentiment || 0); // -1.0 to +1.0
  // Map -1..+1 to 0..100%
  const gaugePct = Math.max(2, Math.min(98, ((net + 1) / 2) * 100));
  const ledger = signal.ledger || {};
  const drivers = signal.top_drivers || [];

  return (
    <section aria-labelledby="news-signal-heading" className="fn-surface p-5 sm:p-6 flex flex-col gap-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Newspaper className="h-4 w-4" strokeWidth={1.6} style={{ color: 'var(--accent)' }} />
            <h2 id="news-signal-heading" className="text-[16px] font-semibold text-[var(--text-primary)]">
              24-Hour News Sentiment &amp; Directional Signal
            </h2>
            <span className="px-2 py-0.5 rounded fn-inset font-mono-num text-[11px] text-[var(--text-secondary)]">
              {signal.model_engine}
            </span>
          </div>
          <p className="mt-1 text-[12.5px] text-[var(--text-secondary)]">
            Time-decayed headline sentiment (<code className="font-mono-num">exp(-0.08·t)</code>),{' '}
            {signal.window} cadence ({signal.article_count_scored} articles via{' '}
            {(signal.sources || []).join(' + ')}), and intraday momentum.
          </p>
        </div>

        {/* Directional Bias + Confidence Badge */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-mono-num text-[12.5px] font-semibold"
            style={{
              backgroundColor: bStyle.bg,
              border: `1px solid ${bStyle.border}`,
              color: bStyle.color,
            }}
          >
            <BiasIcon className="h-4 w-4" strokeWidth={1.8} />
            <span>{signal.bias}</span>
          </div>
          <div className="fn-inset px-3 py-1.5 font-mono-num text-[12px]">
            <span className="text-[var(--text-muted)]">Confidence </span>
            <span className="font-semibold text-[var(--text-primary)]">{signal.confidence}%</span>
          </div>
        </div>
      </div>

      {/* Volatility Risk Banner (if triggered) */}
      {signal.volatility_alert && (
        <div
          className="rounded-[6px] px-3.5 py-2.5 flex items-center gap-2.5 text-[12.5px]"
          style={{
            backgroundColor: 'var(--accent-soft)',
            border: '1px solid var(--accent-border)',
            color: 'var(--text-primary)',
          }}
        >
          <AlertTriangle className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
          <div>
            <strong className="font-semibold" style={{ color: 'var(--accent)' }}>
              Elevated Volatility Flag:{' '}
            </strong>
            <span>{signal.volatility_reason}.</span>
          </div>
        </div>
      )}

      {/* Main Grid: Sentiment Gauge + Stats (Left 38%) | Top Driving Headlines (Right 62%) */}
      <div className="grid grid-cols-1 lg:grid-cols-[38fr_62fr] gap-5 items-start">
        {/* Left: Time-Decayed Sentiment Gauge & Signal Metrics */}
        <div className="fn-inset p-4 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between font-mono-num text-[12px] mb-2">
              <span className="text-[var(--text-secondary)]">Net FinBERT Sentiment</span>
              <span
                className="font-semibold"
                style={{
                  color: net > 0.05 ? 'var(--pos)' : net < -0.05 ? 'var(--neg)' : 'var(--text-primary)',
                }}
              >
                {net >= 0 ? `+${net.toFixed(3)}` : net.toFixed(3)}
              </span>
            </div>

            {/* Bi-directional Sentiment Gauge (-1.0 to +1.0) */}
            <div className="relative h-2.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
              <div
                className="absolute top-0 bottom-0 left-1/2 w-px bg-[var(--border-strong)]"
                aria-hidden="true"
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-3.5 w-3.5 rounded-full border-2"
                style={{
                  left: `${gaugePct}%`,
                  backgroundColor: bStyle.color,
                  borderColor: 'var(--bg-surface)',
                }}
              />
            </div>
            <div className="mt-1.5 flex justify-between font-mono-num text-[10.5px] text-[var(--text-muted)]">
              <span>-1.00 Bearish</span>
              <span>0.00</span>
              <span>+1.00 Bullish</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[var(--border-subtle)] font-mono-num text-[12px]">
            <div>
              <div className="text-[10.5px] text-[var(--text-muted)]">24h Articles</div>
              <div className="mt-0.5 font-semibold text-[var(--text-primary)]">
                {signal.article_count_24h}{' '}
                <span className="text-[11px] font-normal text-[var(--text-secondary)]">
                  ({signal.volume_ratio_vs_7d}× 7d avg)
                </span>
              </div>
            </div>
            <div>
              <div className="text-[10.5px] text-[var(--text-muted)]">Volatility Risk</div>
              <div
                className="mt-0.5 font-semibold"
                style={{ color: signal.volatility_alert ? 'var(--accent)' : 'var(--pos)' }}
              >
                {signal.volatility_alert ? 'Elevated' : 'Normal'}
              </div>
            </div>
          </div>

          {/* Honest Signal Ledger Summary */}
          <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[11.5px]">
            <div className="font-mono-num text-[var(--text-secondary)]">
              <span className="text-[var(--text-muted)]">Ledger Hit Rate: </span>
              <span className="font-semibold text-[var(--text-primary)]">
                {ledger.rolling_hit_rate_pct != null
                  ? `${ledger.rolling_hit_rate_pct}% (${ledger.resolved_count} resolved)`
                  : `Tracking (${ledger.pending_count || 1} pending 24h)`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowLedger((v) => !v)}
              className="inline-flex items-center gap-1 font-mono-num text-[11px] hover:underline cursor-pointer"
              style={{ color: 'var(--accent)' }}
            >
              <History className="h-3 w-3" />
              <span>{showLedger ? 'Hide log' : 'Audit log'}</span>
            </button>
          </div>
        </div>

        {/* Right: Top Scored Headlines Driving the Signal */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-[11.5px] font-mono-num text-[var(--text-muted)]">
            <span>Top Headlines Driving Signal</span>
            <span>FinBERT Score</span>
          </div>

          {drivers.length === 0 ? (
            <div className="fn-inset p-4 text-[13px] text-[var(--text-muted)]">
              No recent company headlines found in the past 72 hours.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-[6px] bg-[var(--bg-inset)]/50">
              {drivers.slice(0, 3).map((d, idx) => {
                const sBadge = sentimentBadgeStyle(d.sentiment);
                return (
                  <a
                    key={idx}
                    href={d.url || '#'}
                    target={d.url ? '_blank' : undefined}
                    rel={d.url ? 'noopener noreferrer' : undefined}
                    className="group px-3.5 py-2.5 flex items-start justify-between gap-3 hover:bg-[var(--bg-subtle)]/60 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-medium text-[var(--text-primary)] leading-snug group-hover:underline flex items-start gap-1">
                        <span className="line-clamp-2">{d.headline}</span>
                        {d.url && (
                          <ExternalLink className="h-3 w-3 shrink-0 mt-1 opacity-60" strokeWidth={1.6} />
                        )}
                      </div>
                      <div className="mt-1 font-mono-num text-[11px] text-[var(--text-muted)]">
                        {d.source} · {d.hours_ago < 1 ? `${Math.round(d.hours_ago * 60)}m ago` : `${d.hours_ago}h ago`} · decay {d.decay_weight}
                      </div>
                    </div>

                    <span
                      className="px-2 py-0.5 rounded font-mono-num text-[10.5px] font-semibold shrink-0 mt-0.5"
                      style={{
                        backgroundColor: sBadge.bg,
                        border: `1px solid ${sBadge.border}`,
                        color: sBadge.color,
                      }}
                    >
                      {d.sentiment} {Math.round(d.sentiment_confidence)}%
                    </span>
                  </a>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Expandable Transparent SQLite Signal Audit Ledger */}
      {showLedger && (ledger.recent_entries || []).length > 0 && (
        <div className="pt-3 border-t border-[var(--border-subtle)]">
          <div className="flex items-center justify-between mb-2">
            <span className="font-mono-num text-[11.5px] uppercase tracking-wider text-[var(--text-muted)]">
              SQLite Signal Audit Ledger ({ticker}) — Resolved 24h After Each Signal
            </span>
          </div>
          <div className="overflow-x-auto fn-inset">
            <table className="w-full text-left font-mono-num text-[12px]">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                  <th className="py-2 px-3 font-medium">Logged At</th>
                  <th className="py-2 px-3 font-medium">Signal</th>
                  <th className="py-2 px-3 text-right font-medium">Net Sent.</th>
                  <th className="py-2 px-3 text-right font-medium">Price @ Signal</th>
                  <th className="py-2 px-3 text-right font-medium">24h Price</th>
                  <th className="py-2 px-3 text-right font-medium">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {ledger.recent_entries.map((row, idx) => (
                  <tr key={idx}>
                    <td className="py-2 px-3 text-[var(--text-secondary)]">{row.timestamp}</td>
                    <td className="py-2 px-3 font-semibold text-[var(--text-primary)]">
                      {row.predicted_bias} ({row.confidence}%)
                    </td>
                    <td className="py-2 px-3 text-right text-[var(--text-secondary)]">
                      {row.net_sentiment >= 0 ? `+${row.net_sentiment}` : row.net_sentiment}
                    </td>
                    <td className="py-2 px-3 text-right text-[var(--text-primary)]">
                      {formatPrice(row.price_at_signal)}
                    </td>
                    <td className="py-2 px-3 text-right text-[var(--text-secondary)]">
                      {row.price_after_24h != null
                        ? `${formatPrice(row.price_after_24h)} (${formatPercent(row.actual_return_pct, true, 2)})`
                        : '—'}
                    </td>
                    <td
                      className="py-2 px-3 text-right font-semibold"
                      style={{
                        color:
                          row.outcome === 'HIT'
                            ? 'var(--pos)'
                            : row.outcome === 'MISS'
                            ? 'var(--neg)'
                            : 'var(--text-muted)',
                      }}
                    >
                      {row.outcome}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
