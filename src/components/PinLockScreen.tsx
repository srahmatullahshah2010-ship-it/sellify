import React, { useEffect, useState } from 'react';
import { Delete, KeyRound, Lock, LogOut, ShieldAlert } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { SecurityState, UserProfile } from '../types';

interface PinLockScreenProps {
  user: UserProfile;
  security: SecurityState;
  onUnlocked: () => Promise<void>;
  onLogout: () => Promise<void>;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function PinLockScreen({
  user,
  security,
  onUnlocked,
  onLogout,
  onToast,
}: PinLockScreenProps) {
  const expectedLength = security.pinLength || 4;
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lockedUntil, setLockedUntil] = useState<number | null>(security.lockedUntil);
  const [secondsLeft, setSecondsLeft] = useState(0);

  // Forgot PIN recovery modal state
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [accountPassword, setAccountPassword] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');

  useEffect(() => {
    setLockedUntil(security.lockedUntil);
  }, [security.lockedUntil]);

  useEffect(() => {
    if (!lockedUntil) {
      setSecondsLeft(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((lockedUntil - Date.now()) / 1000));
      setSecondsLeft(rem);
      if (rem === 0) setLockedUntil(null);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [lockedUntil]);

  const submitPin = async (codeToVerify: string) => {
    if (loading || secondsLeft > 0) return;
    setLoading(true);
    setError('');
    try {
      await apiFetch('/api/pin/verify', {
        method: 'POST',
        body: JSON.stringify({ pin: codeToVerify }),
      });
      setPin('');
      onToast('success', 'Dashboard unlocked.');
      await onUnlocked();
    } catch (err: unknown) {
      setPin('');
      if (err && typeof err === 'object' && 'data' in err) {
        const apiErr = err as { message: string; data?: { lockedUntil?: number } };
        setError(apiErr.message);
        if (apiErr.data?.lockedUntil) {
          setLockedUntil(apiErr.data.lockedUntil);
        }
      } else {
        setError('Incorrect PIN.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDigit = (digit: string) => {
    if (secondsLeft > 0 || loading) return;
    if (pin.length >= expectedLength) return;
    const next = pin + digit;
    setPin(next);
    setError('');
    if (next.length === expectedLength) {
      void submitPin(next);
    }
  };

  const handleBackspace = () => {
    if (loading) return;
    setPin((prev) => prev.slice(0, -1));
  };

  const handleRecoverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await apiFetch('/api/pin/recover', {
        method: 'POST',
        body: JSON.stringify({
          accountPassword,
          newPin,
          confirmPin: confirmNewPin,
        }),
      });
      onToast('success', 'Security PIN reset and dashboard unlocked.');
      setRecoveryOpen(false);
      await onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to recover PIN.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0F1115] text-white flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-sm bg-[#161920] border border-neutral-800 rounded-2xl p-7 shadow-2xl">
        <div className="flex items-center justify-between mb-6">
          <span className="text-base font-bold tracking-tight text-white">SELLIFY</span>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-400 hover:text-white transition-colors px-2.5 py-1.5 rounded-lg hover:bg-neutral-800"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>

        <div className="text-center mb-6">
          <div className="w-12 h-12 rounded-xl bg-neutral-800 border border-neutral-700 flex items-center justify-center mx-auto mb-3">
            <Lock className="w-5 h-5 text-white" />
          </div>
          <h1 className="text-xl font-bold text-white">Dashboard Locked</h1>
          <p className="text-xs text-neutral-400 mt-1 truncate">
            {user.full_name} · {user.email}
          </p>
          <p className="text-xs text-neutral-400 mt-2">
            Enter your {expectedLength}-digit security PIN to continue
          </p>
        </div>

        {!recoveryOpen ? (
          <>
            {/* PIN Dots */}
            <div className="flex items-center justify-center gap-3 mb-5">
              {Array.from({ length: expectedLength }).map((_, idx) => {
                const filled = idx < pin.length;
                return (
                  <div
                    key={idx}
                    className={`w-3.5 h-3.5 rounded-full border transition-all duration-150 ${
                      filled
                        ? 'bg-white border-white scale-110'
                        : 'bg-transparent border-neutral-600'
                    }`}
                  />
                );
              })}
            </div>

            {secondsLeft > 0 ? (
              <div className="mb-5 p-3 rounded-xl bg-red-950/60 border border-red-800/70 text-xs text-red-200 flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>
                  Temporarily locked due to repeated incorrect attempts. Try again in{' '}
                  <strong className="font-mono tabular-nums">{secondsLeft}s</strong> or recover via password.
                </span>
              </div>
            ) : error ? (
              <p className="mb-4 text-center text-xs text-red-400 font-medium">{error}</p>
            ) : (
              <div className="mb-4 h-4" />
            )}

            {/* Keyboard Input Fallback */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (pin.length === expectedLength) void submitPin(pin);
              }}
              className="mb-4"
            >
              <input
                type="password"
                inputMode="numeric"
                maxLength={expectedLength}
                value={pin}
                disabled={secondsLeft > 0 || loading}
                onChange={(e) => {
                  const val = e.target.value.replace(/\D/g, '').slice(0, expectedLength);
                  setPin(val);
                  setError('');
                  if (val.length === expectedLength) {
                    void submitPin(val);
                  }
                }}
                placeholder={`Type ${expectedLength}-digit PIN`}
                className="w-full text-center tracking-[0.5em] font-mono text-base bg-[#0F1115] border border-neutral-800 rounded-lg py-2.5 text-white placeholder:tracking-normal placeholder:text-xs placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-500"
              />
            </form>

            {/* Numeric Keypad */}
            <div className="grid grid-cols-3 gap-2.5 mb-5">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button
                  key={d}
                  type="button"
                  disabled={secondsLeft > 0 || loading}
                  onClick={() => handleDigit(d)}
                  className="h-12 rounded-xl bg-[#1E222B] hover:bg-[#272C37] active:scale-[0.98] text-lg font-semibold font-mono text-white transition-all disabled:opacity-40"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setRecoveryOpen(true);
                  setError('');
                }}
                className="h-12 rounded-xl bg-transparent hover:bg-neutral-800 text-xs font-medium text-neutral-400 hover:text-white transition-colors"
              >
                Forgot?
              </button>
              <button
                type="button"
                disabled={secondsLeft > 0 || loading}
                onClick={() => handleDigit('0')}
                className="h-12 rounded-xl bg-[#1E222B] hover:bg-[#272C37] active:scale-[0.98] text-lg font-semibold font-mono text-white transition-all disabled:opacity-40"
              >
                0
              </button>
              <button
                type="button"
                onClick={handleBackspace}
                className="h-12 rounded-xl bg-[#1E222B] hover:bg-[#272C37] text-neutral-300 flex items-center justify-center transition-colors"
                aria-label="Backspace"
              >
                <Delete className="w-5 h-5" />
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={handleRecoverSubmit} className="space-y-3.5">
            <div className="p-3 rounded-xl bg-neutral-900 border border-neutral-800 text-xs text-neutral-300 flex items-start gap-2">
              <KeyRound className="w-4 h-4 text-neutral-400 shrink-0 mt-0.5" />
              <span>Verify your SELLIFY account password to set a new 4 or 6-digit PIN.</span>
            </div>

            {error && <p className="text-xs text-red-400">{error}</p>}

            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1">Account Password</label>
              <input
                type="password"
                required
                value={accountPassword}
                onChange={(e) => setAccountPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#0F1115] border border-neutral-700 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-neutral-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1">New PIN (4 or 6 digits)</label>
              <input
                type="password"
                inputMode="numeric"
                required
                maxLength={6}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                className="w-full px-3 py-2 text-sm font-mono bg-[#0F1115] border border-neutral-700 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-neutral-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1">Confirm New PIN</label>
              <input
                type="password"
                inputMode="numeric"
                required
                maxLength={6}
                value={confirmNewPin}
                onChange={(e) => setConfirmNewPin(e.target.value.replace(/\D/g, ''))}
                className="w-full px-3 py-2 text-sm font-mono bg-[#0F1115] border border-neutral-700 rounded-lg text-white focus:outline-none focus:ring-2 focus:ring-neutral-500"
              />
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setRecoveryOpen(false);
                  setError('');
                }}
                className="flex-1 py-2.5 text-xs font-medium text-neutral-300 bg-neutral-800 rounded-lg hover:bg-neutral-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="flex-1 py-2.5 text-xs font-semibold text-[#111827] bg-white rounded-lg hover:bg-neutral-200 disabled:opacity-60"
              >
                {loading ? 'Verifying...' : 'Reset & Unlock'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
