import React, { useEffect, useState } from 'react';
import {
  fetchSystemMetrics,
  loginAnalyst,
  logoutAnalyst,
  registerAnalyst,
} from '../lib/api';

export default function AuthModal({ isOpen, onClose, authUser, onAuthChange }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [metrics, setMetrics] = useState(null);

  useEffect(() => {
    if (isOpen && authUser) {
      fetchSystemMetrics()
        .then((data) => setMetrics(data))
        .catch(() => setMetrics(null));
    }
  }, [isOpen, authUser]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res =
        mode === 'register'
          ? await registerAnalyst({ email, display_name: displayName, password })
          : await loginAnalyst({ email, password });
      onAuthChange(res.user);
      setEmail('');
      setDisplayName('');
      setPassword('');
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = () => {
    logoutAnalyst();
    setMetrics(null);
    onAuthChange(null);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
    >
      <div className="w-full max-w-md bg-elevated-charcoal border border-hairline-border rounded-[6px] p-gutter-xl shadow-2xl">
        <header className="flex items-center justify-between pb-gutter-md border-b border-hairline-border">
          <div className="flex items-center gap-gutter-sm">
            <span className="w-2 h-2 rounded-sm bg-warm-gold inline-block" aria-hidden="true" />
            <h2 id="auth-modal-title" className="font-headline text-headline-md text-crisp-off-white">
              {authUser ? 'Analyst Session & Telemetry' : 'Footnote Analyst Access'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="text-muted-slate hover:text-crisp-off-white cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </header>

        {authUser ? (
          <div className="mt-gutter-lg flex flex-col gap-gutter-md">
            <div className="bg-deep-obsidian border border-hairline-border rounded-[6px] p-gutter-md flex items-center justify-between">
              <div>
                <p className="font-headline text-headline-sm text-crisp-off-white">
                  {authUser.display_name}
                </p>
                <p className="font-mono text-mono-sm text-muted-slate">{authUser.email}</p>
              </div>
              <span className="px-gutter-sm py-0.5 rounded-sm bg-gold-tint border border-warm-gold font-mono text-mono-sm text-warm-gold uppercase">
                {authUser.role}
              </span>
            </div>

            <p className="font-body text-body-sm text-muted-slate">
              Authenticated analysts unlock 3× API rate-limit quotas (240 RPM / 60 RAG RPM),
              force-reindex permissions, and live system telemetry.
            </p>

            {metrics && (
              <div className="bg-deep-obsidian border border-hairline-border rounded-[6px] p-gutter-md flex flex-col gap-gutter-xs font-mono text-mono-sm">
                <div className="text-warm-gold uppercase tracking-wider mb-1">
                  Live Engine Telemetry
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-slate">Cache Hit Ratio:</span>
                  <span className="text-emerald tabular-nums">{metrics.cache?.hit_ratio_pct}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-slate">L1 / L2 Cache Hits:</span>
                  <span className="text-crisp-off-white tabular-nums">
                    {metrics.cache?.l1_hits} / {metrics.cache?.l2_hits}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-slate">SingleFlight Coalesced:</span>
                  <span className="text-crisp-off-white tabular-nums">
                    {metrics.singleflight?.coalesced_followers}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-slate">Avg Response Latency:</span>
                  <span className="text-crisp-off-white tabular-nums">
                    {metrics.http?.avg_latency_ms} ms
                  </span>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-gutter-sm pt-gutter-sm">
              <button
                type="button"
                onClick={handleSignOut}
                className="px-gutter-md py-gutter-xs rounded-sm border border-crimson bg-crimson-tint text-crimson font-body text-label-md hover:bg-crimson hover:text-crisp-off-white transition-colors cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-gutter-lg flex flex-col gap-gutter-md">
            <p className="font-body text-body-sm text-muted-slate">
              Core research works with zero login. Sign in or create an Analyst account for elevated
              rate-limit quotas and cache administration.
            </p>

            <div className="grid grid-cols-2 p-gutter-xs bg-deep-obsidian border border-hairline-border rounded-[6px]">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`py-1.5 rounded-sm font-body text-label-md transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-surface-subtle text-warm-gold border border-hairline-border'
                    : 'text-muted-slate hover:text-crisp-off-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`py-1.5 rounded-sm font-body text-label-md transition-colors cursor-pointer ${
                  mode === 'register'
                    ? 'bg-surface-subtle text-warm-gold border border-hairline-border'
                    : 'text-muted-slate hover:text-crisp-off-white'
                }`}
              >
                Create Account
              </button>
            </div>

            {mode === 'register' && (
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="auth-name" className="font-body text-label-md text-muted-slate">
                  Analyst Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  minLength={2}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Alex Morgan, CFA"
                  className="bg-deep-obsidian border border-hairline-border rounded-[6px] px-gutter-md py-2 text-body-md text-crisp-off-white focus:border-warm-gold focus:outline-none"
                />
              </div>
            )}

            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="auth-email" className="font-body text-label-md text-muted-slate">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="analyst@institution.com"
                className="bg-deep-obsidian border border-hairline-border rounded-[6px] px-gutter-md py-2 text-body-md text-crisp-off-white focus:border-warm-gold focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="auth-password" className="font-body text-label-md text-muted-slate">
                Password (8+ characters)
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="bg-deep-obsidian border border-hairline-border rounded-[6px] px-gutter-md py-2 text-body-md text-crisp-off-white focus:border-warm-gold focus:outline-none"
              />
            </div>

            {error && (
              <div className="rounded-sm border border-crimson bg-crimson-tint px-gutter-md py-2 font-body text-body-sm text-crimson">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-1 py-2.5 rounded-[6px] border border-warm-gold bg-gold-tint text-warm-gold font-body text-label-lg hover:bg-warm-gold hover:text-on-warm-gold transition-colors disabled:opacity-50 cursor-pointer"
            >
              {loading
                ? 'Authenticating...'
                : mode === 'register'
                ? 'Create Analyst Session'
                : 'Sign In'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
