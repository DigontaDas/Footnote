import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  BellRing,
  CheckCircle2,
  Loader2,
  Monitor,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteWatchlistRule,
  fetchWatchlistAlerts,
  formatPercent,
  formatPrice,
  saveWatchlistAlerts,
  triggerWatchlistTestAlert,
} from '../lib/api';

export default function WatchlistAlertsDrawer({ isOpen, onClose, activeTicker, onSelectTicker }) {
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testingSym, setTestingSym] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Editable settings
  const [emailInput, setEmailInput] = useState('');
  const [cooldownInput, setCooldownInput] = useState(240);

  // Add-rule inputs
  const [ruleTicker, setRuleTicker] = useState('');
  const [ruleDropPct, setRuleDropPct] = useState('-3.0');
  const [rulePriceBelow, setRulePriceBelow] = useState('');

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchWatchlistAlerts();
      setState(data);
      setEmailInput(data.alert_email || '');
      setCooldownInput(data.cooldown_minutes ?? 240);
    } catch (err) {
      setError(err.message || 'Could not load watchlist alert configuration.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      loadConfig();
      if (activeTicker) setRuleTicker(activeTicker);
    }
  }, [isOpen, activeTicker, loadConfig]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const flashNotice = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 4200);
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const updated = await saveWatchlistAlerts({
        alert_email: emailInput.trim(),
        cooldown_minutes: Number(cooldownInput) || 240,
      });
      setState(updated);
      flashNotice('Alert email and cooldown saved locally.');
    } catch (err) {
      setError(err.message || 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleGlobal = async () => {
    if (!state) return;
    setSaving(true);
    try {
      const updated = await saveWatchlistAlerts({
        monitoring_enabled: !state.monitoring_enabled,
      });
      setState(updated);
    } catch (err) {
      setError(err.message || 'Failed to toggle monitoring.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddRule = async (e) => {
    e.preventDefault();
    const sym = ruleTicker.trim().toUpperCase();
    if (!sym) return;
    setSaving(true);
    setError('');
    try {
      const dropVal = ruleDropPct !== '' ? -Math.abs(Number(ruleDropPct)) : null;
      const belowVal = rulePriceBelow !== '' ? Number(rulePriceBelow) : null;
      const updated = await saveWatchlistAlerts({
        rule: {
          ticker: sym,
          drop_pct_threshold: dropVal,
          target_price_below: belowVal,
          enabled: true,
        },
      });
      setState(updated);
      setRuleTicker('');
      setRulePriceBelow('');
      flashNotice(`Saved alert rule for ${sym}.`);
    } catch (err) {
      setError(err.message || 'Failed to add rule.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRule = async (rule) => {
    setSaving(true);
    try {
      const updated = await saveWatchlistAlerts({
        rule: {
          ticker: rule.ticker,
          drop_pct_threshold: rule.drop_pct_threshold,
          target_price_below: rule.target_price_below,
          enabled: !rule.enabled,
        },
      });
      setState(updated);
    } catch (err) {
      setError(err.message || 'Failed to update rule.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRule = async (sym) => {
    setSaving(true);
    try {
      const updated = await deleteWatchlistRule(sym);
      setState(updated);
    } catch (err) {
      setError(err.message || 'Failed to remove rule.');
    } finally {
      setSaving(false);
    }
  };

  const handleTestAlert = async (sym) => {
    setTestingSym(sym);
    setError('');
    try {
      const res = await triggerWatchlistTestAlert(sym);
      await loadConfig();
      const emailMsg =
        res.email_status === 'resend_sent' || res.email_status === 'smtp_sent'
          ? ' + email sent'
          : state?.alert_email
          ? ` (${res.email_status})`
          : '';
      flashNotice(`Desktop alert fired for ${sym}${emailMsg}.`);
    } catch (err) {
      setError(err.message || `Test alert failed for ${sym}.`);
    } finally {
      setTestingSym('');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="alerts-drawer-title"
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-xs"
      onClick={onClose}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md h-full bg-[var(--bg-surface)] border-l border-[var(--border-subtle)] flex flex-col overflow-hidden"
        style={{ boxShadow: 'var(--shadow-pop)' }}
      >
        {/* Drawer Header */}
        <header className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <BellRing className="h-4 w-4" strokeWidth={1.7} style={{ color: 'var(--accent)' }} />
            <div>
              <h2 id="alerts-drawer-title" className="text-[16px] font-semibold text-[var(--text-primary)]">
                Watchlist &amp; Background Alerts
              </h2>
              <p className="text-[11.5px] text-[var(--text-muted)]">
                Zero login · Synced locally with Desktop Tray Watcher
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close alerts drawer"
            className="fn-btn-secondary p-1.5 cursor-pointer"
          >
            <X className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.6} />
          </button>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {notice && (
            <div
              className="rounded px-3.5 py-2.5 text-[12.5px] flex items-center gap-2"
              style={{
                backgroundColor: 'var(--pos-soft)',
                border: '1px solid var(--pos-border)',
                color: 'var(--pos)',
              }}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div
              className="rounded px-3.5 py-2.5 text-[12.5px]"
              style={{
                backgroundColor: 'var(--neg-soft)',
                border: '1px solid var(--neg-border)',
                color: 'var(--neg)',
              }}
            >
              {error}
            </div>
          )}

          {loading && !state ? (
            <div className="py-10 flex items-center justify-center gap-2 font-mono-num text-[12.5px] text-[var(--text-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading watcher_config.json...</span>
            </div>
          ) : (
            <>
              {/* Monitoring Master Switch */}
              <div className="fn-inset p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Monitor className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.6} />
                  <div>
                    <div className="text-[13px] font-medium text-[var(--text-primary)]">
                      Background Monitoring
                    </div>
                    <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                      Polls every {state?.poll_interval_seconds ?? 60}s · Desktop toast + Email
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleToggleGlobal}
                  className="px-3 py-1 rounded font-mono-num text-[11.5px] font-semibold cursor-pointer"
                  style={{
                    backgroundColor: state?.monitoring_enabled ? 'var(--pos-soft)' : 'var(--bg-surface)',
                    border: `1px solid ${
                      state?.monitoring_enabled ? 'var(--pos-border)' : 'var(--border-subtle)'
                    }`,
                    color: state?.monitoring_enabled ? 'var(--pos)' : 'var(--text-muted)',
                  }}
                >
                  {state?.monitoring_enabled ? 'ACTIVE' : 'PAUSED'}
                </button>
              </div>

              {/* Local Email & Cooldown Config */}
              <form onSubmit={handleSaveSettings} className="fn-surface p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                    Alert Delivery &amp; Cooldown
                  </span>
                  <span className="font-mono-num text-[10.5px] text-[var(--text-muted)]">
                    {state?.email_delivery_configured ? 'Resend/SMTP Ready' : 'Desktop Toast Active'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[1fr_105px] gap-2.5">
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                      Alert Email (optional)
                    </label>
                    <input
                      type="email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="you@domain.com"
                      className="w-full fn-inset px-2.5 py-1.5 text-[12.5px] text-[var(--text-primary)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                      Cooldown (min)
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={1440}
                      value={cooldownInput}
                      onChange={(e) => setCooldownInput(e.target.value)}
                      className="w-full fn-inset px-2.5 py-1.5 font-mono-num text-[12.5px] text-[var(--text-primary)] focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full fn-btn-secondary py-1.5 text-[12px] cursor-pointer"
                >
                  Save Delivery Settings
                </button>
              </form>

              {/* Add / Update Ticker Rule */}
              <form onSubmit={handleAddRule} className="fn-surface p-4 space-y-3">
                <div className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                  Add or Update Ticker Trigger
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">Ticker</label>
                    <input
                      type="text"
                      required
                      value={ruleTicker}
                      onChange={(e) => setRuleTicker(e.target.value.toUpperCase())}
                      placeholder="NVDA"
                      className="w-full fn-inset px-2.5 py-1.5 font-mono-num text-[12.5px] text-[var(--text-primary)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">Drop %</label>
                    <input
                      type="number"
                      step="0.1"
                      value={ruleDropPct}
                      onChange={(e) => setRuleDropPct(e.target.value)}
                      placeholder="-3.0"
                      className="w-full fn-inset px-2.5 py-1.5 font-mono-num text-[12.5px] text-[var(--text-primary)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                      Below $
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      value={rulePriceBelow}
                      onChange={(e) => setRulePriceBelow(e.target.value)}
                      placeholder="Optional"
                      className="w-full fn-inset px-2.5 py-1.5 font-mono-num text-[12.5px] text-[var(--text-primary)] focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={saving || !ruleTicker.trim()}
                  className="w-full fn-btn-primary py-2 text-[12.5px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={1.8} />
                  <span>Save Watchlist Rule</span>
                </button>
              </form>

              {/* Active Watchlist Rules */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[12px] font-medium text-[var(--text-secondary)]">
                  <span>Watched Rules ({(state?.watchlist || []).length})</span>
                  <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                    Click Test to demo toast
                  </span>
                </div>

                {(state?.watchlist || []).map((r) => {
                  const isPos = (r.live_change_pct ?? 0) >= 0;
                  return (
                    <div
                      key={r.ticker}
                      className="fn-inset p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-mono-num">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectTicker && onSelectTicker(r.ticker);
                              onClose();
                            }}
                            className="text-[13px] font-semibold hover:underline cursor-pointer"
                            style={{ color: 'var(--accent)' }}
                          >
                            {r.ticker}
                          </button>
                          {r.live_price != null && (
                            <span className="text-[12px] text-[var(--text-primary)]">
                              {formatPrice(r.live_price)}
                            </span>
                          )}
                          {r.live_change_pct != null && (
                            <span
                              className="text-[11.5px]"
                              style={{ color: isPos ? 'var(--pos)' : 'var(--neg)' }}
                            >
                              {formatPercent(r.live_change_pct, true, 2)}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-mono-num text-[11px] text-[var(--text-muted)]">
                          {r.drop_pct_threshold != null ? `Drop ≤ ${r.drop_pct_threshold}%` : ''}
                          {r.drop_pct_threshold != null && r.target_price_below != null ? ' · ' : ''}
                          {r.target_price_below != null ? `Below $${r.target_price_below}` : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={testingSym === r.ticker}
                          onClick={() => handleTestAlert(r.ticker)}
                          title={`Send instant test desktop + email alert for ${r.ticker}`}
                          className="fn-btn-secondary inline-flex items-center gap-1 px-2 py-1 font-mono-num text-[11px] cursor-pointer"
                        >
                          {testingSym === r.ticker ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Send className="h-3 w-3" style={{ color: 'var(--accent)' }} />
                          )}
                          <span>Test</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleToggleRule(r)}
                          className="px-2 py-1 rounded font-mono-num text-[10.5px] cursor-pointer border"
                          style={{
                            borderColor: r.enabled ? 'var(--pos-border)' : 'var(--border-subtle)',
                            color: r.enabled ? 'var(--pos)' : 'var(--text-muted)',
                          }}
                        >
                          {r.enabled ? 'ON' : 'OFF'}
                        </button>

                        <button
                          type="button"
                          aria-label={`Delete ${r.ticker} rule`}
                          onClick={() => handleDeleteRule(r.ticker)}
                          className="p-1 text-[var(--text-muted)] hover:text-[var(--neg)] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Recent Alert History */}
              {(state?.recent_alerts || []).length > 0 && (
                <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                  <div className="text-[12px] font-medium text-[var(--text-secondary)]">
                    Recent Dispatched Alerts
                  </div>
                  <div className="space-y-1.5 max-h-44 overflow-y-auto">
                    {state.recent_alerts.slice(0, 5).map((a, idx) => (
                      <div key={idx} className="fn-inset p-2.5 text-[11.5px] space-y-0.5">
                        <div className="flex items-center justify-between font-mono-num">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {a.ticker} {formatPrice(a.price)} ({formatPercent(a.change_pct, true, 2)})
                          </span>
                          <span className="text-[10.5px] text-[var(--text-muted)]">
                            {a.timestamp.slice(11, 19)} UTC
                          </span>
                        </div>
                        <div className="text-[var(--text-secondary)] line-clamp-1">
                          [{a.signal_bias}] {a.headline}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Companion Note */}
        <footer className="px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 text-[11.5px] text-[var(--text-muted)] shrink-0">
          Run <code className="font-mono-num text-[var(--text-primary)]">desktop_agent\start_watcher.bat</code>{' '}
          to keep background alerts active in your Windows system tray even when the browser is closed.
        </footer>
      </aside>
    </div>
  );
}
