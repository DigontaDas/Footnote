import React, { useCallback, useEffect, useState } from 'react';
import { Lock, RefreshCw } from 'lucide-react';
import {
  deleteAdminChromaTicker,
  fetchAdminDashboard,
  purgeAdminCache,
  reindexAdminChromaTicker,
  unlockAdminSession,
  updateAdminRuntimeConfig,
  updateAdminUserRole,
} from '../lib/api';
import ScrollReveal from './ScrollReveal';

export default function AdminTab({ authUser, onAuthChange, onSelectTicker }) {
  const [passcode, setPasscode] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [authError, setAuthError] = useState('');

  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(false);
  const [actionNotice, setActionNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const [cfgForm, setCfgForm] = useState({
    llm_provider: 'gemini',
    llm_model: 'gemini-2.5-flash',
    guest_rpm: 90,
    guest_rag_rpm: 20,
    analyst_rpm: 240,
    analyst_rag_rpm: 60,
  });
  const [evictTickerInput, setEvictTickerInput] = useState('');
  const [newIndexTicker, setNewIndexTicker] = useState('');

  const isAdmin = authUser?.role === 'admin';

  const loadDashboard = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setActionError('');
    try {
      const snap = await fetchAdminDashboard();
      setDashboard(snap);
      const rc = snap.runtime_config || {};
      setCfgForm({
        llm_provider: rc.effective_provider || 'gemini',
        llm_model: rc.effective_model || 'gemini-2.5-flash',
        guest_rpm: rc.guest_rpm ?? 90,
        guest_rag_rpm: rc.guest_rag_rpm ?? 20,
        analyst_rpm: rc.analyst_rpm ?? 240,
        analyst_rag_rpm: rc.analyst_rag_rpm ?? 60,
      });
    } catch (err) {
      setActionError(err.message || 'Failed to load Admin dashboard.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleUnlock = async (e) => {
    e.preventDefault();
    setUnlocking(true);
    setAuthError('');
    try {
      const res = await unlockAdminSession(passcode);
      onAuthChange(res.user);
      setPasscode('');
    } catch (err) {
      setAuthError(err.message || 'Invalid Admin passcode.');
    } finally {
      setUnlocking(false);
    }
  };

  const notify = (msg) => {
    setActionNotice(msg);
    setTimeout(() => setActionNotice(''), 4000);
  };

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    setBusyAction(true);
    setActionError('');
    try {
      await updateAdminRuntimeConfig({
        llm_provider: cfgForm.llm_provider,
        llm_model: cfgForm.llm_model,
        guest_rpm: Number(cfgForm.guest_rpm),
        guest_rag_rpm: Number(cfgForm.guest_rag_rpm),
        analyst_rpm: Number(cfgForm.analyst_rpm),
        analyst_rag_rpm: Number(cfgForm.analyst_rag_rpm),
      });
      notify('Runtime configuration updated.');
      await loadDashboard();
    } catch (err) {
      setActionError(err.message || 'Failed to update configuration.');
    } finally {
      setBusyAction(false);
    }
  };

  const handlePurge = async (scope, target = null) => {
    setBusyAction(true);
    setActionError('');
    try {
      const res = await purgeAdminCache(scope, target);
      notify(
        `Cache cleared (${scope}${target ? `: ${target}` : ''}) — ${res.removed_l1} L1 & ${res.removed_l2} SQLite entries removed.`
      );
      setEvictTickerInput('');
      await loadDashboard();
    } catch (err) {
      setActionError(err.message || 'Cache purge failed.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleReindex = async (sym) => {
    const clean = (sym || '').trim().toUpperCase();
    if (!clean) return;
    setBusyAction(true);
    setActionError('');
    try {
      const res = await reindexAdminChromaTicker(clean);
      notify(`Indexed ${res.ticker} Form 10-K (${res.chunk_count} paragraphs).`);
      setNewIndexTicker('');
      await loadDashboard();
    } catch (err) {
      setActionError(err.message || `Re-index failed for ${clean}.`);
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteChroma = async (sym) => {
    setBusyAction(true);
    setActionError('');
    try {
      const res = await deleteAdminChromaTicker(sym);
      notify(`Deleted ${res.deleted_chunks} ChromaDB chunks for ${res.ticker}.`);
      await loadDashboard();
    } catch (err) {
      setActionError(err.message || `Failed to delete vectors for ${sym}.`);
    } finally {
      setBusyAction(false);
    }
  };

  const handleRoleToggle = async (userObj) => {
    const nextRole = userObj.role === 'admin' ? 'analyst' : 'admin';
    setBusyAction(true);
    setActionError('');
    try {
      await updateAdminUserRole(userObj.id, nextRole);
      notify(`Updated ${userObj.email} role to ${nextRole}.`);
      await loadDashboard();
    } catch (err) {
      setActionError(err.message || 'Failed to update user role.');
    } finally {
      setBusyAction(false);
    }
  };

  if (!isAdmin) {
    return (
      <main className="flex-1 w-full max-w-md mx-auto px-4 sm:px-6 py-16 flex flex-col justify-center">
        <ScrollReveal>
          <section className="fn-surface p-6 sm:p-7">
            <div className="inline-flex items-center gap-1.5 font-mono-num text-[11.5px] text-[var(--text-muted)] uppercase tracking-wider">
              <Lock className="h-3.5 w-3.5" strokeWidth={1.6} />
              <span>System Administration</span>
            </div>
            <h1 className="mt-1.5 font-editorial text-[28px] text-[var(--text-primary)]">
              Admin Console
            </h1>
            <p className="mt-2 text-[13px] text-[var(--text-secondary)] leading-relaxed">
              Enter your operator passcode (<code className="font-mono-num">ADMIN_PASSCODE</code> in{' '}
              <code className="font-mono-num">.env</code>; local default:{' '}
              <code className="font-mono-num text-[var(--text-primary)]">footnote-admin-2026</code>)
              to manage model routing, rate limits, caches, and ChromaDB indices.
            </p>

            <form onSubmit={handleUnlock} className="mt-5 flex flex-col gap-3.5">
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="admin-passcode"
                  className="text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  Passcode
                </label>
                <input
                  id="admin-passcode"
                  type="password"
                  required
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter ADMIN_PASSCODE..."
                  className="fn-inset px-3 py-2 font-mono-num text-[13px] text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
                />
              </div>

              {authError && (
                <div
                  className="rounded px-3 py-2 text-[12.5px]"
                  style={{
                    backgroundColor: 'var(--neg-soft)',
                    border: '1px solid var(--neg-border)',
                    color: 'var(--neg)',
                  }}
                >
                  {authError}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={unlocking || !passcode.trim()}
                  className="flex-1 fn-btn-primary py-2 px-4 text-[13px] disabled:opacity-50 cursor-pointer"
                >
                  {unlocking ? 'Signing in...' : 'Unlock Console'}
                </button>
                <button
                  type="button"
                  onClick={() => setPasscode('footnote-admin-2026')}
                  className="fn-btn-secondary py-2 px-3 font-mono-num text-[12px] cursor-pointer"
                >
                  Use default
                </button>
              </div>
            </form>
          </section>
        </ScrollReveal>
      </main>
    );
  }

  const tel = dashboard?.telemetry || {};

  return (
    <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
      {/* Header */}
      <ScrollReveal>
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[var(--border-subtle)]">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded fn-inset font-mono-num text-[11px] text-[var(--text-primary)] uppercase">
                Admin Session
              </span>
              <span className="font-mono-num text-[12px] text-[var(--text-muted)]">
                {authUser?.email}
              </span>
            </div>
            <h1 className="mt-1.5 font-editorial text-[28px] sm:text-[32px] text-[var(--text-primary)]">
              System Administration
            </h1>
          </div>

          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading || busyAction}
            className="fn-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] cursor-pointer self-start sm:self-auto"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              strokeWidth={1.6}
            />
            <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </header>
      </ScrollReveal>

      {actionNotice && (
        <div
          className="rounded-[6px] px-4 py-2.5 font-mono-num text-[12.5px]"
          style={{
            backgroundColor: 'var(--pos-soft)',
            border: '1px solid var(--pos-border)',
            color: 'var(--pos)',
          }}
        >
          {actionNotice}
        </div>
      )}

      {actionError && (
        <div
          className="rounded-[6px] px-4 py-2.5 text-[13px]"
          style={{
            backgroundColor: 'var(--neg-soft)',
            border: '1px solid var(--neg-border)',
            color: 'var(--neg)',
          }}
        >
          {actionError}
        </div>
      )}

      {/* 4-Card System Metrics */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <article className="fn-surface p-5">
          <span className="text-[12px] font-medium text-[var(--text-secondary)]">
            HTTP Requests
          </span>
          <p className="mt-2 font-mono-num text-[22px] font-medium text-[var(--text-primary)]">
            {tel.http?.total_requests ?? 0}
          </p>
          <p className="mt-1 font-mono-num text-[11.5px] text-[var(--text-muted)]">
            Avg {tel.http?.avg_latency_ms ?? 0} ms · Up {tel.http?.uptime_seconds ?? 0}s
          </p>
        </article>

        <article className="fn-surface p-5">
          <span className="text-[12px] font-medium text-[var(--text-secondary)]">
            Cache Hit Ratio
          </span>
          <p
            className="mt-2 font-mono-num text-[22px] font-medium"
            style={{ color: 'var(--pos)' }}
          >
            {tel.cache?.hit_ratio_pct ?? 0}%
          </p>
          <p className="mt-1 font-mono-num text-[11.5px] text-[var(--text-muted)]">
            L1: {tel.cache?.l1_hits ?? 0} · L2: {tel.cache?.l2_hits ?? 0} · Miss:{' '}
            {tel.cache?.misses ?? 0}
          </p>
        </article>

        <article className="fn-surface p-5">
          <span className="text-[12px] font-medium text-[var(--text-secondary)]">
            Coalesced Requests
          </span>
          <p className="mt-2 font-mono-num text-[22px] font-medium text-[var(--text-primary)]">
            {tel.singleflight?.coalesced_followers ?? 0}
          </p>
          <p className="mt-1 font-mono-num text-[11.5px] text-[var(--text-muted)]">
            Leaders: {tel.singleflight?.leader_executions ?? 0} · Inflight:{' '}
            {tel.singleflight?.active_inflight_keys ?? 0}
          </p>
        </article>

        <article className="fn-surface p-5">
          <span className="text-[12px] font-medium text-[var(--text-secondary)]">
            Rate-Limit Blocks
          </span>
          <p className="mt-2 font-mono-num text-[22px] font-medium text-[var(--text-primary)]">
            {tel.http?.rate_limiter?.throttled_429 ?? 0}
          </p>
          <p className="mt-1 font-mono-num text-[11.5px] text-[var(--text-muted)]">
            Active client buckets: {tel.rate_limiter_buckets ?? 0}
          </p>
        </article>
      </section>

      {/* Top 2-Column Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Panel 1: Model & Rate Limits */}
        <section className="fn-surface p-5 flex flex-col gap-4">
          <header className="border-b border-[var(--border-subtle)] pb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Model &amp; Rate-Limit Settings
              </h2>
              <p className="text-[12.5px] text-[var(--text-secondary)]">
                Update provider, model name, and per-minute request quotas in memory.
              </p>
            </div>
            <span
              className="px-2 py-0.5 rounded font-mono-num text-[11px]"
              style={{
                backgroundColor: dashboard?.runtime_config?.llm_key_configured
                  ? 'var(--pos-soft)'
                  : 'var(--bg-subtle)',
                color: dashboard?.runtime_config?.llm_key_configured
                  ? 'var(--pos)'
                  : 'var(--text-secondary)',
              }}
            >
              {dashboard?.runtime_config?.llm_key_configured ? 'Key active' : 'Extractive'}
            </span>
          </header>

          <form onSubmit={handleSaveConfig} className="flex flex-col gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="cfg-provider"
                  className="text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  Provider
                </label>
                <select
                  id="cfg-provider"
                  value={cfgForm.llm_provider}
                  onChange={(e) => setCfgForm((p) => ({ ...p, llm_provider: e.target.value }))}
                  className="fn-inset px-3 py-2 font-mono-num text-[12.5px] text-[var(--text-primary)] focus:outline-none"
                >
                  <option value="gemini">Google Gemini</option>
                  <option value="openai">OpenAI</option>
                  <option value="ollama">Local Ollama</option>
                  <option value="extractive">Deterministic Extractive</option>
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label
                  htmlFor="cfg-model"
                  className="text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  Model Name
                </label>
                <input
                  id="cfg-model"
                  type="text"
                  value={cfgForm.llm_model}
                  onChange={(e) => setCfgForm((p) => ({ ...p, llm_model: e.target.value }))}
                  className="fn-inset px-3 py-2 font-mono-num text-[12.5px] text-[var(--text-primary)] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { key: 'guest_rpm', label: 'Guest RPM' },
                { key: 'guest_rag_rpm', label: 'Guest RAG' },
                { key: 'analyst_rpm', label: 'Analyst RPM' },
                { key: 'analyst_rag_rpm', label: 'Analyst RAG' },
              ].map((field) => (
                <div key={field.key} className="flex flex-col gap-1">
                  <label className="font-mono-num text-[11px] text-[var(--text-muted)]">
                    {field.label}
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={5000}
                    value={cfgForm[field.key]}
                    onChange={(e) => setCfgForm((p) => ({ ...p, [field.key]: e.target.value }))}
                    className="fn-inset px-2.5 py-1.5 font-mono-num text-[12.5px] text-[var(--text-primary)] focus:outline-none"
                  />
                </div>
              ))}
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={busyAction}
                className="fn-btn-primary px-4 py-2 text-[12.5px] disabled:opacity-50 cursor-pointer"
              >
                Save Settings
              </button>
            </div>
          </form>
        </section>

        {/* Panel 2: Cache Management */}
        <section className="fn-surface p-5 flex flex-col justify-between gap-4">
          <div>
            <header className="border-b border-[var(--border-subtle)] pb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                  Memory &amp; SQLite Cache
                </h2>
                <p className="text-[12.5px] text-[var(--text-secondary)]">
                  Inspect cached namespaces or clear stale entries.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => handlePurge('l1')}
                  className="fn-btn-secondary px-2.5 py-1 font-mono-num text-[11.5px] cursor-pointer"
                >
                  Flush L1
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => handlePurge('expired')}
                  className="fn-btn-secondary px-2.5 py-1 font-mono-num text-[11.5px] cursor-pointer"
                >
                  Clear Expired
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => handlePurge('all')}
                  className="px-2.5 py-1 rounded font-mono-num text-[11.5px] cursor-pointer"
                  style={{
                    backgroundColor: 'var(--neg-soft)',
                    border: '1px solid var(--neg-border)',
                    color: 'var(--neg)',
                  }}
                >
                  Purge All
                </button>
              </div>
            </header>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left font-mono-num text-[12px]">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                    <th className="py-2 pr-3 font-medium">Namespace</th>
                    <th className="py-2 px-3 text-right font-medium">Active / Total</th>
                    <th className="py-2 pl-3 text-right font-medium">Size</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {(dashboard?.cache_namespaces || []).map((ns) => (
                    <tr key={ns.namespace}>
                      <td className="py-2 pr-3 text-[var(--text-primary)]">{ns.namespace}</td>
                      <td className="py-2 px-3 text-right text-[var(--text-secondary)]">
                        {ns.active_entries} / {ns.entries}
                      </td>
                      <td className="py-2 pl-3 text-right text-[var(--text-muted)]">
                        {ns.size_kb} KB
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (evictTickerInput.trim()) handlePurge('ticker', evictTickerInput);
            }}
            className="flex items-center gap-2 pt-3 border-t border-[var(--border-subtle)]"
          >
            <input
              type="text"
              value={evictTickerInput}
              onChange={(e) => setEvictTickerInput(e.target.value.toUpperCase())}
              placeholder="Evict ticker (e.g. NVDA)..."
              className="flex-1 fn-inset px-3 py-1.5 font-mono-num text-[12.5px] text-[var(--text-primary)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={busyAction || !evictTickerInput.trim()}
              className="fn-btn-secondary px-3 py-1.5 font-mono-num text-[12px] disabled:opacity-40 cursor-pointer"
            >
              Evict
            </button>
          </form>
        </section>
      </div>

      {/* Bottom 2-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Panel 3: ChromaDB Vector Store */}
        <section className="fn-surface p-5 flex flex-col justify-between gap-4">
          <div>
            <header className="border-b border-[var(--border-subtle)] pb-3">
              <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                Indexed Form 10-K Filings (ChromaDB)
              </h2>
              <p className="text-[12.5px] text-[var(--text-secondary)]">
                Pre-warm new tickers, re-index filings, or delete stored paragraph vectors.
              </p>
            </header>

            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left font-mono-num text-[12px]">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                    <th className="py-2 pr-3 font-medium">Ticker</th>
                    <th className="py-2 px-3 font-medium">Filing Date</th>
                    <th className="py-2 px-3 text-right font-medium">Paragraphs</th>
                    <th className="py-2 pl-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {(dashboard?.chroma_inventory || []).map((row) => (
                    <tr key={row.ticker}>
                      <td className="py-2.5 pr-3 font-semibold text-[var(--text-primary)]">
                        <button
                          type="button"
                          onClick={() => onSelectTicker && onSelectTicker(row.ticker)}
                          className="hover:underline cursor-pointer"
                        >
                          {row.ticker}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 text-[var(--text-secondary)]">
                        {row.filing_date || '10-K'}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[var(--text-primary)]">
                        {row.chunk_count}
                      </td>
                      <td className="py-2.5 pl-3 text-right space-x-1.5">
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => handleReindex(row.ticker)}
                          className="fn-btn-secondary px-2 py-0.5 text-[11px] cursor-pointer"
                        >
                          Re-index
                        </button>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => handleDeleteChroma(row.ticker)}
                          className="px-2 py-0.5 rounded text-[11px] cursor-pointer"
                          style={{
                            backgroundColor: 'var(--neg-soft)',
                            border: '1px solid var(--neg-border)',
                            color: 'var(--neg)',
                          }}
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (newIndexTicker.trim()) handleReindex(newIndexTicker);
            }}
            className="flex items-center gap-2 pt-3 border-t border-[var(--border-subtle)]"
          >
            <input
              type="text"
              value={newIndexTicker}
              onChange={(e) => setNewIndexTicker(e.target.value.toUpperCase())}
              placeholder="Index ticker 10-K (e.g. COST)..."
              className="flex-1 fn-inset px-3 py-1.5 font-mono-num text-[12.5px] text-[var(--text-primary)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={busyAction || !newIndexTicker.trim()}
              className="fn-btn-primary px-3.5 py-1.5 font-mono-num text-[12px] disabled:opacity-40 cursor-pointer"
            >
              Index 10-K
            </button>
          </form>
        </section>

        {/* Panel 4: User Accounts */}
        <section className="fn-surface p-5 flex flex-col gap-4">
          <header className="border-b border-[var(--border-subtle)] pb-3">
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
              Registered Accounts
            </h2>
            <p className="text-[12.5px] text-[var(--text-secondary)]">
              Manage Analyst and Admin role assignments.
            </p>
          </header>

          <div className="overflow-x-auto">
            {(dashboard?.users || []).length === 0 ? (
              <p className="py-6 text-center text-[13px] text-[var(--text-muted)]">
                No accounts registered yet. Use &ldquo;Sign in&rdquo; in the top bar to create one.
              </p>
            ) : (
              <table className="w-full text-left text-[12.5px]">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] font-mono-num text-[11.5px] text-[var(--text-muted)]">
                    <th className="py-2 pr-3 font-medium">User</th>
                    <th className="py-2 px-3 font-medium">Role</th>
                    <th className="py-2 pl-3 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {dashboard.users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-[var(--text-primary)]">
                          {u.display_name}
                        </div>
                        <div className="font-mono-num text-[11.5px] text-[var(--text-muted)]">
                          {u.email}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded fn-inset font-mono-num text-[11px] uppercase text-[var(--text-primary)]">
                          {u.role}
                        </span>
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => handleRoleToggle(u)}
                          className="fn-btn-secondary px-2.5 py-1 font-mono-num text-[11.5px] cursor-pointer"
                        >
                          Set {u.role === 'admin' ? 'Analyst' : 'Admin'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
