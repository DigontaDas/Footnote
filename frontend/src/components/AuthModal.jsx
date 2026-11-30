import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
    >
      <div
        className="w-full max-w-md fn-surface p-6"
        style={{ boxShadow: 'var(--shadow-pop)' }}
      >
        <header className="flex items-center justify-between pb-3.5 border-b border-[var(--border-subtle)]">
          <h2
            id="auth-modal-title"
            className="font-editorial text-[22px] text-[var(--text-primary)]"
          >
            {authUser ? 'Account Session' : 'Sign in to Footnote'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.6} />
          </button>
        </header>

        {authUser ? (
          <div className="mt-4 flex flex-col gap-4">
            <div className="fn-inset p-3.5 flex items-center justify-between">
              <div>
                <p className="text-[14px] font-medium text-[var(--text-primary)]">
                  {authUser.display_name}
                </p>
                <p className="font-mono-num text-[12px] text-[var(--text-muted)]">
                  {authUser.email}
                </p>
              </div>
              <span className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-subtle)] font-mono-num text-[11px] uppercase text-[var(--text-primary)]">
                {authUser.role}
              </span>
            </div>

            <p className="text-[13px] text-[var(--text-secondary)]">
              Signed-in sessions receive higher rate-limit ceilings (240 RPM / 60 filing queries per
              minute) and system telemetry access.
            </p>

            {metrics && (
              <div className="fn-inset p-3.5 flex flex-col gap-1.5 font-mono-num text-[12px]">
                <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)] mb-1">
                  Runtime Telemetry
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">Cache Hit Ratio</span>
                  <span style={{ color: 'var(--pos)' }}>{metrics.cache?.hit_ratio_pct}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">L1 / L2 Hits</span>
                  <span className="text-[var(--text-primary)]">
                    {metrics.cache?.l1_hits} / {metrics.cache?.l2_hits}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">Avg Latency</span>
                  <span className="text-[var(--text-primary)]">
                    {metrics.http?.avg_latency_ms} ms
                  </span>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleSignOut}
                className="px-3.5 py-1.5 rounded text-[12.5px] font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--neg-soft)',
                  border: '1px solid var(--neg-border)',
                  color: 'var(--neg)',
                }}
              >
                Sign out
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3.5">
            <p className="text-[13px] text-[var(--text-secondary)]">
              All equity filings, comparisons, and DCF models work without an account. Sign in for
              higher rate limits.
            </p>

            <div className="grid grid-cols-2 p-0.5 fn-inset">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`py-1.5 rounded-[4px] text-[12.5px] transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-medium border border-[var(--border-subtle)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`py-1.5 rounded-[4px] text-[12.5px] transition-colors cursor-pointer ${
                  mode === 'register'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-medium border border-[var(--border-subtle)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Create account
              </button>
            </div>

            {mode === 'register' && (
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="auth-name"
                  className="text-[12px] font-medium text-[var(--text-secondary)]"
                >
                  Full name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  minLength={2}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Alex Morgan"
                  className="fn-inset px-3 py-2 text-[13.5px] text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
                />
              </div>
            )}

            <div className="flex flex-col gap-1">
              <label
                htmlFor="auth-email"
                className="text-[12px] font-medium text-[var(--text-secondary)]"
              >
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@firm.com"
                className="fn-inset px-3 py-2 text-[13.5px] text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label
                htmlFor="auth-password"
                className="text-[12px] font-medium text-[var(--text-secondary)]"
              >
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
                className="fn-inset px-3 py-2 text-[13.5px] text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>

            {error && (
              <div
                className="rounded px-3 py-2 text-[12.5px]"
                style={{
                  backgroundColor: 'var(--neg-soft)',
                  border: '1px solid var(--neg-border)',
                  color: 'var(--neg)',
                }}
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="mt-1 fn-btn-primary py-2.5 text-[13px] disabled:opacity-50 cursor-pointer"
            >
              {loading
                ? 'Submitting...'
                : mode === 'register'
                ? 'Create account'
                : 'Sign in'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
