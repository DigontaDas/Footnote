import React, { useCallback, useEffect, useState } from 'react';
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

  // Form states for live runtime controls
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
      notify('Runtime AI & Rate-Limit configuration applied live.');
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
        `Cache purge (${scope}${target ? `: ${target}` : ''}) complete — evicted ${res.removed_l1} L1 & ${res.removed_l2} SQLite entries.`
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
      const res = await forcereindexSafe(clean);
      notify(`Indexed ${res.ticker} Form 10-K (${res.chunk_count} paragraphs).`);
      setNewIndexTicker('');
      await loadDashboard();
    } catch (err) {
      setActionError(err.message || `Re-index failed for ${clean}.`);
    } finally {
      setBusyAction(false);
    }
  };

  const forcereindexSafe = (clean) => reindexAdminChromaTicker(clean);

  const handleDeleteChroma = async (sym) => {
    setBusyAction(true);
    setActionError('');
    try {
      const res = await deleteAdminChromaTicker(sym);
      notify(`Deleted ${res.deleted_chunks} ChromaDB chunks & cached rows for ${res.ticker}.`);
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
      notify(`Updated ${userObj.email} role to ${nextRole.toUpperCase()}.`);
      await loadDashboard();
    } catch (err) {
      setActionError(err.message || 'Failed to update user role.');
    } finally {
      setBusyAction(false);
    }
  };

  if (!isAdmin) {
    return (
      <main className="relative z-10 flex-1 w-full max-w-lg mx-auto px-4 sm:px-gutter-xl py-16 flex flex-col justify-center">
        <ScrollReveal>
          <section className="glass-card rounded-[8px] p-6 sm:p-gutter-xl">
            <div className="flex items-center gap-2 mb-2">
              <span className="material-symbols-outlined text-[20px] text-warm-gold">
                admin_panel_settings
              </span>
              <span className="font-mono text-mono-sm uppercase tracking-widest text-warm-gold">
                Restricted Operator Console
              </span>
            </div>
            <h1 className="font-display text-3xl text-crisp-off-white">
              Admin Control Center
            </h1>
            <p className="mt-2 font-body text-body-sm text-muted-slate leading-relaxed">
              Enter your operator passcode (<code className="font-mono text-warm-gold">ADMIN_PASSCODE</code> in{' '}
              <code className="font-mono text-warm-gold">.env</code>; default local passcode:{' '}
              <code className="font-mono text-warm-gold">footnote-admin-2026</code>) to control AI
              models, rate limits, SQLite caches, and ChromaDB vector indices.
            </p>

            <form onSubmit={handleUnlock} className="mt-6 flex flex-col gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="admin-passcode" className="font-body text-label-md text-muted-slate">
                  Operator Passcode
                </label>
                <input
                  id="admin-passcode"
                  type="password"
                  required
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter ADMIN_PASSCODE..."
                  className="glass-well rounded-[6px] px-gutter-md py-2.5 font-mono text-mono-md text-crisp-off-white focus:border-warm-gold focus:outline-none"
                />
              </div>

              {authError && (
                <div className="rounded-sm border border-crimson bg-crimson-tint px-gutter-md py-2 font-body text-body-sm text-crimson">
                  {authError}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={unlocking || !passcode.trim()}
                  className="flex-1 py-2.5 px-4 rounded-[6px] border border-warm-gold bg-gold-tint text-warm-gold font-body text-label-lg hover:bg-warm-gold hover:text-on-warm-gold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {unlocking ? 'Verifying...' : 'Unlock Admin Console'}
                </button>
                <button
                  type="button"
                  onClick={() => setPasscode('footnote-admin-2026')}
                  className="py-2.5 px-3 rounded-[6px] glass-well font-mono text-mono-sm text-muted-slate hover:text-warm-gold cursor-pointer"
                >
                  Fill Local Default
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
    <main className="relative z-10 flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-gutter-xl py-gutter-xl flex flex-col gap-section">
      {/* Header */}
      <ScrollReveal>
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-gutter-md pb-gutter-lg border-b border-white/10">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-sm bg-gold-tint border border-warm-gold font-mono text-[10px] text-warm-gold uppercase">
                ADMIN RBAC UNLOCKED
              </span>
              <span className="font-mono text-mono-sm text-muted-slate">
                {authUser?.email}
              </span>
            </div>
            <h1 className="mt-1.5 font-display text-display-lg text-crisp-off-white">
              Footnote Admin Control Center
            </h1>
          </div>

          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading || busyAction}
            className="inline-flex items-center gap-1.5 px-gutter-md py-2 rounded-[6px] border border-warm-gold bg-gold-tint/90 font-mono text-mono-sm text-warm-gold hover:bg-warm-gold hover:text-on-warm-gold transition-colors cursor-pointer self-start sm:self-auto"
          >
            <span className="material-symbols-outlined text-[15px]">refresh</span>
            <span>{loading ? 'Syncing...' : 'Refresh Telemetry'}</span>
          </button>
        </header>
      </ScrollReveal>

      {actionNotice && (
        <div className="rounded-[6px] border border-emerald bg-emerald-tint/90 px-gutter-lg py-gutter-sm font-mono text-mono-sm text-emerald">
          {actionNotice}
        </div>
      )}

      {actionError && (
        <div className="rounded-[6px] border border-crimson bg-crimson-tint/90 px-gutter-lg py-gutter-sm font-body text-body-sm text-crimson">
          {actionError}
        </div>
      )}

      {/* 4-Card Live System Telemetry Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <article className="glass-card rounded-[6px] p-gutter-lg">
          <span className="font-body text-label-md uppercase tracking-wider text-muted-slate">
            HTTP Traffic &amp; Uptime
          </span>
          <p className="mt-2 font-mono text-mono-lg text-crisp-off-white tabular-nums">
            {tel.http?.total_requests ?? 0} reqs
          </p>
          <p className="mt-1 font-mono text-mono-sm text-muted-slate tabular-nums">
            Avg {tel.http?.avg_latency_ms ?? 0} ms · Up {tel.http?.uptime_seconds ?? 0}s
          </p>
        </article>

        <article className="glass-card rounded-[6px] p-gutter-lg">
          <span className="font-body text-label-md uppercase tracking-wider text-muted-slate">
            L1 + L2 Cache Hit Ratio
          </span>
          <p className="mt-2 font-mono text-mono-lg text-emerald tabular-nums">
            {tel.cache?.hit_ratio_pct ?? 0}%
          </p>
          <p className="mt-1 font-mono text-mono-sm text-muted-slate tabular-nums">
            L1: {tel.cache?.l1_hits ?? 0} · L2: {tel.cache?.l2_hits ?? 0} · Miss: {tel.cache?.misses ?? 0}
          </p>
        </article>

        <article className="glass-card rounded-[6px] p-gutter-lg">
          <span className="font-body text-label-md uppercase tracking-wider text-muted-slate">
            SingleFlight Coalescing
          </span>
          <p className="mt-2 font-mono text-mono-lg text-warm-gold tabular-nums">
            {tel.singleflight?.coalesced_followers ?? 0} saved
          </p>
          <p className="mt-1 font-mono text-mono-sm text-muted-slate tabular-nums">
            Leaders: {tel.singleflight?.leader_executions ?? 0} · Active:{' '}
            {tel.singleflight?.active_inflight_keys ?? 0}
          </p>
        </article>

        <article className="glass-card rounded-[6px] p-gutter-lg">
          <span className="font-body text-label-md uppercase tracking-wider text-muted-slate">
            Rate-Limiter Shield
          </span>
          <p className="mt-2 font-mono text-mono-lg text-crisp-off-white tabular-nums">
            {tel.http?.rate_limiter?.throttled_429 ?? 0} blocked
          </p>
          <p className="mt-1 font-mono text-mono-sm text-muted-slate tabular-nums">
            Active IP/User Buckets: {tel.rate_limiter_buckets ?? 0}
          </p>
        </article>
      </section>

      {/* Main 2-Column Control Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
        {/* Panel 1: Live AI Model & Rate-Limit Controller */}
        <ScrollReveal>
          <section className="glass-card rounded-[6px] p-gutter-lg flex flex-col gap-gutter-md h-full">
            <header className="border-b border-white/10 pb-gutter-sm flex items-center justify-between">
              <div>
                <h2 className="font-headline text-headline-md text-crisp-off-white">
                  AI Provider &amp; Rate-Limit Quotas
                </h2>
                <p className="font-body text-body-sm text-muted-slate">
                  Hot-swap LLM engines and request ceilings in memory with zero downtime
                </p>
              </div>
              <span
                className={`px-2 py-0.5 rounded-sm font-mono text-[11px] ${
                  dashboard?.runtime_config?.llm_key_configured
                    ? 'bg-emerald-tint text-emerald border border-emerald/40'
                    : 'bg-gold-tint text-warm-gold border border-warm-gold/40'
                }`}
              >
                {dashboard?.runtime_config?.llm_key_configured ? 'API KEY READY' : 'EXTRACTIVE'}
              </span>
            </header>

            <form onSubmit={handleSaveConfig} className="flex flex-col gap-gutter-md">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <div className="flex flex-col gap-gutter-xs">
                  <label htmlFor="cfg-provider" className="font-body text-label-md text-muted-slate">
                    Active LLM Provider
                  </label>
                  <select
                    id="cfg-provider"
                    value={cfgForm.llm_provider}
                    onChange={(e) => setCfgForm((p) => ({ ...p, llm_provider: e.target.value }))}
                    className="glass-well rounded-[6px] px-3 py-2 font-mono text-mono-sm text-crisp-off-white focus:border-warm-gold focus:outline-none"
                  >
                    <option value="gemini">Google Gemini</option>
                    <option value="openai">OpenAI</option>
                    <option value="ollama">Local Ollama</option>
                    <option value="extractive">Deterministic Extractive (No LLM)</option>
                  </select>
                </div>

                <div className="flex flex-col gap-gutter-xs">
                  <label htmlFor="cfg-model" className="font-body text-label-md text-muted-slate">
                    Model Identifier
                  </label>
                  <input
                    id="cfg-model"
                    type="text"
                    value={cfgForm.llm_model}
                    onChange={(e) => setCfgForm((p) => ({ ...p, llm_model: e.target.value }))}
                    className="glass-well rounded-[6px] px-3 py-2 font-mono text-mono-sm text-crisp-off-white focus:border-warm-gold focus:outline-none"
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
                    <label className="font-mono text-[11px] text-muted-slate">{field.label}</label>
                    <input
                      type="number"
                      min={5}
                      max={5000}
                      value={cfgForm[field.key]}
                      onChange={(e) => setCfgForm((p) => ({ ...p, [field.key]: e.target.value }))}
                      className="glass-well rounded-[6px] px-2.5 py-1.5 font-mono text-mono-sm text-warm-gold tabular-nums focus:border-warm-gold focus:outline-none"
                    />
                  </div>
                ))}
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-gutter-lg py-2 rounded-[6px] border border-warm-gold bg-gold-tint text-warm-gold font-body text-label-lg hover:bg-warm-gold hover:text-on-warm-gold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  Apply Live Settings
                </button>
              </div>
            </form>
          </section>
        </ScrollReveal>

        {/* Panel 2: SQLite L1/L2 Cache Control */}
        <ScrollReveal delay={80}>
          <section className="glass-card rounded-[6px] p-gutter-lg flex flex-col justify-between gap-gutter-md h-full">
            <div>
              <header className="border-b border-white/10 pb-gutter-sm flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-headline text-headline-md text-crisp-off-white">
                    L1 RAM &amp; SQLite WAL Cache Control
                  </h2>
                  <p className="font-body text-body-sm text-muted-slate">
                    Inspect cached SEC/market namespaces and evict stale records
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => handlePurge('l1')}
                    className="px-2.5 py-1 rounded-sm glass-well font-mono text-mono-sm text-warm-gold hover:border-warm-gold cursor-pointer"
                  >
                    Flush L1
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => handlePurge('expired')}
                    className="px-2.5 py-1 rounded-sm glass-well font-mono text-mono-sm text-crisp-off-white hover:border-warm-gold cursor-pointer"
                  >
                    Purge Expired
                  </button>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => handlePurge('all')}
                    className="px-2.5 py-1 rounded-sm border border-crimson/50 bg-crimson-tint/80 font-mono text-mono-sm text-crimson hover:bg-crimson hover:text-crisp-off-white cursor-pointer"
                  >
                    Purge All
                  </button>
                </div>
              </header>

              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left font-mono text-mono-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-muted-slate">
                      <th className="py-2 pr-3">Namespace</th>
                      <th className="py-2 px-3 text-right">Active / Total</th>
                      <th className="py-2 pl-3 text-right">Size</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {(dashboard?.cache_namespaces || []).map((ns) => (
                      <tr key={ns.namespace}>
                        <td className="py-2 pr-3 text-crisp-off-white">{ns.namespace}</td>
                        <td className="py-2 px-3 text-right text-emerald tabular-nums">
                          {ns.active_entries} / {ns.entries}
                        </td>
                        <td className="py-2 pl-3 text-right text-muted-slate tabular-nums">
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
              className="flex items-center gap-2 pt-3 border-t border-white/10"
            >
              <input
                type="text"
                value={evictTickerInput}
                onChange={(e) => setEvictTickerInput(e.target.value.toUpperCase())}
                placeholder="Evict ticker cache (e.g. NVDA)..."
                className="flex-1 glass-well rounded-[6px] px-3 py-1.5 font-mono text-mono-sm text-crisp-off-white focus:border-warm-gold focus:outline-none"
              />
              <button
                type="submit"
                disabled={busyAction || !evictTickerInput.trim()}
                className="px-3.5 py-1.5 rounded-[6px] glass-well font-mono text-mono-sm text-warm-gold hover:border-warm-gold disabled:opacity-40 cursor-pointer"
              >
                Evict Ticker
              </button>
            </form>
          </section>
        </ScrollReveal>
      </div>

      {/* Bottom 2-Column Grid: ChromaDB Vector Inventory & User Role Manager */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
        {/* Panel 3: ChromaDB SEC 10-K Vector Store Inventory */}
        <ScrollReveal delay={60}>
          <section className="glass-card rounded-[6px] p-gutter-lg flex flex-col justify-between gap-gutter-md h-full">
            <div>
              <header className="border-b border-white/10 pb-gutter-sm">
                <h2 className="font-headline text-headline-md text-crisp-off-white">
                  ChromaDB 10-K Vector Index Inventory
                </h2>
                <p className="font-body text-body-sm text-muted-slate">
                  Manage embedded Form 10-K tickers, trigger pre-warming, or clear vectors
                </p>
              </header>

              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left font-mono text-mono-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-muted-slate">
                      <th className="py-2 pr-3">Ticker</th>
                      <th className="py-2 px-3">Filed</th>
                      <th className="py-2 px-3 text-right">Chunks</th>
                      <th className="py-2 pl-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {(dashboard?.chroma_inventory || []).map((row) => (
                      <tr key={row.ticker}>
                        <td className="py-2.5 pr-3 font-semibold text-warm-gold">
                          <button
                            type="button"
                            onClick={() => onSelectTicker && onSelectTicker(row.ticker)}
                            className="hover:underline cursor-pointer"
                          >
                            {row.ticker}
                          </button>
                        </td>
                        <td className="py-2.5 px-3 text-muted-slate tabular-nums">
                          {row.filing_date || '10-K'}
                        </td>
                        <td className="py-2.5 px-3 text-right text-crisp-off-white tabular-nums">
                          {row.chunk_count}
                        </td>
                        <td className="py-2.5 pl-3 text-right space-x-1.5">
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => handleReindex(row.ticker)}
                            className="px-2 py-0.5 rounded-sm glass-well text-[11px] text-warm-gold hover:border-warm-gold cursor-pointer"
                          >
                            Re-Index
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => handleDeleteChroma(row.ticker)}
                            className="px-2 py-0.5 rounded-sm border border-crimson/40 bg-crimson-tint/70 text-[11px] text-crimson hover:bg-crimson hover:text-crisp-off-white cursor-pointer"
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
              className="flex items-center gap-2 pt-3 border-t border-white/10"
            >
              <input
                type="text"
                value={newIndexTicker}
                onChange={(e) => setNewIndexTicker(e.target.value.toUpperCase())}
                placeholder="Pre-warm & index ticker 10-K (e.g. COST)..."
                className="flex-1 glass-well rounded-[6px] px-3 py-1.5 font-mono text-mono-sm text-crisp-off-white focus:border-warm-gold focus:outline-none"
              />
              <button
                type="submit"
                disabled={busyAction || !newIndexTicker.trim()}
                className="px-3.5 py-1.5 rounded-[6px] border border-warm-gold bg-gold-tint font-mono text-mono-sm text-warm-gold hover:bg-warm-gold hover:text-on-warm-gold disabled:opacity-40 cursor-pointer"
              >
                Index 10-K
              </button>
            </form>
          </section>
        </ScrollReveal>

        {/* Panel 4: Registered Analyst & Admin Accounts */}
        <ScrollReveal delay={120}>
          <section className="glass-card rounded-[6px] p-gutter-lg flex flex-col gap-gutter-md h-full">
            <header className="border-b border-white/10 pb-gutter-sm">
              <h2 className="font-headline text-headline-md text-crisp-off-white">
                Registered Analyst &amp; Admin Directory
              </h2>
              <p className="font-body text-body-sm text-muted-slate">
                Audit accounts and toggle RBAC roles between Analyst and Admin
              </p>
            </header>

            <div className="overflow-x-auto">
              {(dashboard?.users || []).length === 0 ? (
                <p className="py-6 text-center font-body text-body-sm text-muted-slate">
                  No Analyst accounts registered yet. Create one via the Analyst modal in the Navbar.
                </p>
              ) : (
                <table className="w-full text-left font-mono text-mono-sm">
                  <thead>
                    <tr className="border-b border-white/10 text-muted-slate">
                      <th className="py-2 pr-3">Name / Email</th>
                      <th className="py-2 px-3">Role</th>
                      <th className="py-2 pl-3 text-right">RBAC Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {dashboard.users.map((u) => (
                      <tr key={u.id}>
                        <td className="py-2.5 pr-3">
                          <div className="font-sans text-body-sm text-crisp-off-white font-medium">
                            {u.display_name}
                          </div>
                          <div className="text-[11px] text-muted-slate">{u.email}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-sm text-[10px] uppercase ${
                              u.role === 'admin'
                                ? 'bg-gold-tint border border-warm-gold text-warm-gold'
                                : 'glass-well text-emerald'
                            }`}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => handleRoleToggle(u)}
                            className="px-2.5 py-1 rounded-sm glass-well text-[11px] text-crisp-off-white hover:border-warm-gold hover:text-warm-gold cursor-pointer"
                          >
                            Make {u.role === 'admin' ? 'Analyst' : 'Admin'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </ScrollReveal>
      </div>
    </main>
  );
}
