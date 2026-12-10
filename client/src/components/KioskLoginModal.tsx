import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../lib/api';
import type { KioskUser } from '../types';

interface KioskLoginModalProps {
  open: boolean;
  onClose: () => void;
  onLoginSuccess: (user: KioskUser, token: string) => void;
}

export function KioskLoginModal({ open, onClose, onLoginSuccess }: KioskLoginModalProps) {
  const [nip, setNip] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nipRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPassword('');
    window.setTimeout(() => nipRef.current?.focus(), 40);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!nip.trim() || !password.trim()) {
      setError('NIP / Username dan PIN / Password wajib diisi.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{ user: KioskUser; token: string }>('/api/auth/login', {
        method: 'POST',
        body: { nip: nip.trim(), password: password.trim() }
      });
      setNip('');
      setPassword('');
      onLoginSuccess(res.user, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login gagal. Periksa kembali NIP dan PIN Anda.');
    } finally {
      setSubmitting(false);
    }
  }

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-kiosk-login-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#18161D]/55 p-4 md:p-6"
    >
      <div className="flex w-full max-w-[440px] flex-col gap-5 rounded-[26px] bg-white p-6 shadow-2xl md:p-7">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="modal-kiosk-login-title" className="m-0 text-2xl font-bold tracking-[-0.02em] text-ink">
              Login Kiosk
            </h2>
            <p className="mt-1 mb-0 text-[13px] text-ink-muted">
              Masuk dengan NIP / Username dan PIN Anda sebelum memilih tools & material.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela login"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-surface-muted text-ink hover:bg-accent-soft"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M6 6L18 18M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5" noValidate>
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[#F3C2BF] bg-[#FCECEA] px-3.5 py-2.5 text-[13px] font-semibold text-[#A9332F]"
            >
              {error}
            </div>
          )}

          <div>
            <label htmlFor="login-nip" className="mb-1.5 block text-[13px] font-semibold text-ink">
              NIP / Username *
            </label>
            <input
              ref={nipRef}
              id="login-nip"
              type="text"
              autoComplete="username"
              required
              value={nip}
              onChange={(e) => setNip(e.target.value)}
              placeholder="Masukkan NIP atau Username"
              className="min-h-[48px] w-full rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-[15px] text-ink focus:border-accent focus:bg-white"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="mb-1.5 block text-[13px] font-semibold text-ink">
              PIN / Password *
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan PIN atau Password"
              className="min-h-[48px] w-full rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-[15px] text-ink focus:border-accent focus:bg-white"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-1 min-h-[52px] w-full rounded-full bg-ink px-6 text-[15px] font-bold text-white transition-colors hover:bg-[#35323C] disabled:opacity-50"
          >
            {submitting ? 'Memverifikasi...' : 'Masuk & Mulai Shopping List'}
          </button>
        </form>
      </div>
    </div>
  );
}
