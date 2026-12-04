import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, KeyRound, Lock, ShieldCheck, Store as StoreIcon } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { SecurityState, SubscriptionState, UserProfile } from '../types';

interface SettingsViewProps {
  user: UserProfile;
  security: SecurityState;
  subscription: SubscriptionState;
  onRefreshAuth: () => Promise<void>;
  onNavigateStores: () => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

interface ActivationHistoryRow {
  id: string;
  plan: string;
  activation_type: string;
  activated_by: string;
  activated_at: string;
  expires_at: string | null;
  is_active: number;
  notes: string;
}

export function SettingsView({
  user,
  security,
  subscription,
  onRefreshAuth,
  onNavigateStores,
  onToast,
}: SettingsViewProps) {
  const [tab, setTab] = useState<'account' | 'security' | 'pro'>('security');

  // Account settings
  const [fullName, setFullName] = useState(user.full_name);
  const [verifyToken, setVerifyToken] = useState('');
  const [previewVerifyToken, setPreviewVerifyToken] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // PIN setup & change
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const [changeNewPin, setChangeNewPin] = useState('');
  const [changeConfirmPin, setChangeConfirmPin] = useState('');
  const [autoLockMinutes, setAutoLockMinutes] = useState(security.autoLockMinutes);

  // PRO activation
  const [activationCode, setActivationCode] = useState('');
  const [history, setHistory] = useState<ActivationHistoryRow[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setAutoLockMinutes(security.autoLockMinutes);
  }, [security.autoLockMinutes]);

  useEffect(() => {
    if (tab === 'pro') {
      apiFetch<{ history: ActivationHistoryRow[] }>('/api/pro/status')
        .then((res) => setHistory(res.history || []))
        .catch(() => {});
    }
  }, [tab]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ fullName }),
      });
      onToast('success', 'Profile updated.');
      await onRefreshAuth();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateVerifyToken = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string; verificationTokenPreview?: string }>(
        '/api/auth/resend-verification',
        { method: 'POST' }
      );
      if (res.verificationTokenPreview) {
        setPreviewVerifyToken(res.verificationTokenPreview);
        setVerifyToken(res.verificationTokenPreview);
      }
      onToast('success', res.message);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to generate verification token.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ token: verifyToken }),
      });
      onToast('success', 'Email verified!');
      setPreviewVerifyToken(null);
      await onRefreshAuth();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Invalid verification token.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      onToast('success', 'Password changed successfully.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to change password.');
    } finally {
      setBusy(false);
    }
  };

  const handleSetupPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/pin/setup', {
        method: 'POST',
        body: JSON.stringify({ pin: newPin, confirmPin, enableLock: true }),
      });
      setNewPin('');
      setConfirmPin('');
      onToast('success', 'Security PIN created and PIN Lock enabled.');
      await onRefreshAuth();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to create PIN.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/pin/change', {
        method: 'POST',
        body: JSON.stringify({
          currentPin,
          newPin: changeNewPin,
          confirmPin: changeConfirmPin,
        }),
      });
      setCurrentPin('');
      setChangeNewPin('');
      setChangeConfirmPin('');
      onToast('success', 'Security PIN updated.');
      await onRefreshAuth();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to change PIN.');
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePinLock = async (enabled: boolean) => {
    setBusy(true);
    try {
      await apiFetch('/api/pin/settings', {
        method: 'PATCH',
        body: JSON.stringify({ pinEnabled: enabled, autoLockMinutes }),
      });
      onToast('success', enabled ? 'PIN Lock enabled.' : 'PIN Lock disabled.');
      await onRefreshAuth();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to update PIN Lock.');
    } finally {
      setBusy(false);
    }
  };

  const handleAutoLockChange = async (mins: number) => {
    setAutoLockMinutes(mins);
    try {
      await apiFetch('/api/pin/settings', {
        method: 'PATCH',
        body: JSON.stringify({ autoLockMinutes: mins }),
      });
      onToast('success', 'Auto-lock duration updated.');
      await onRefreshAuth();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to update auto-lock.');
    }
  };

  const handleLockNow = async () => {
    try {
      await apiFetch('/api/pin/lock', { method: 'POST' });
      await onRefreshAuth();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to lock dashboard.');
    }
  };

  const handleActivatePro = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/pro/activate', {
        method: 'POST',
        body: JSON.stringify({ code: activationCode }),
      });
      setActivationCode('');
      onToast('success', res.message);
      await onRefreshAuth();
      const hist = await apiFetch<{ history: ActivationHistoryRow[] }>('/api/pro/status');
      setHistory(hist.history || []);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Activation code rejected.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#111827]">Settings</h2>
          <p className="text-sm text-neutral-500">
            Manage account security, PIN Code lock protection, and SELLIFY PRO licensing.
          </p>
        </div>

        <button
          type="button"
          onClick={onNavigateStores}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#111827] bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50"
        >
          <StoreIcon className="w-4 h-4" />
          Store Settings
        </button>
      </div>

      {/* Settings Sub-Navigation */}
      <div className="flex items-center gap-1 p-1 bg-neutral-200/70 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setTab('security')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            tab === 'security' ? 'bg-white text-[#111827] shadow-sm' : 'text-neutral-600 hover:text-[#111827]'
          }`}
        >
          PIN & Security
        </button>
        <button
          type="button"
          onClick={() => setTab('pro')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            tab === 'pro' ? 'bg-white text-[#111827] shadow-sm' : 'text-neutral-600 hover:text-[#111827]'
          }`}
        >
          SELLIFY PRO Activation
        </button>
        <button
          type="button"
          onClick={() => setTab('account')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
            tab === 'account' ? 'bg-white text-[#111827] shadow-sm' : 'text-neutral-600 hover:text-[#111827]'
          }`}
        >
          Account & Password
        </button>
      </div>

      {/* SECURITY & PIN TAB */}
      {tab === 'security' && (
        <div className="space-y-6">
          <div className="bg-white border border-neutral-200 rounded-2xl p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-neutral-200">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#111827] text-white flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#111827]">PIN Code Protection</h3>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Server-enforced 4 or 6-digit PIN lock with salted hashing and brute-force lockout.
                  </p>
                </div>
              </div>

              {security.hasPin && (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleLockNow}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#111827] rounded-lg hover:bg-neutral-800"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Lock Dashboard Now
                  </button>
                </div>
              )}
            </div>

            {security.hasPin ? (
              <div className="pt-5 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4 bg-neutral-50 border border-neutral-200 rounded-xl p-4">
                  <div>
                    <p className="text-sm font-semibold text-[#111827]">
                      PIN Lock Status: {security.pinEnabled ? 'Enabled' : 'Disabled'}
                    </p>
                    <p className="text-xs text-neutral-500">
                      When enabled, opening or refreshing SELLIFY requires your {security.pinLength}-digit PIN.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleTogglePinLock(!security.pinEnabled)}
                    className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
                      security.pinEnabled
                        ? 'bg-neutral-200 text-[#111827] hover:bg-neutral-300'
                        : 'bg-emerald-600 text-white hover:bg-emerald-700'
                    }`}
                  >
                    {security.pinEnabled ? 'Disable PIN Lock' : 'Enable PIN Lock'}
                  </button>
                </div>

                <div>
                  <label className="block text-sm font-medium text-neutral-700 mb-1.5">
                    Auto-Lock After Inactivity
                  </label>
                  <select
                    value={autoLockMinutes}
                    onChange={(e) => handleAutoLockChange(Number(e.target.value))}
                    className="w-full sm:w-64 px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg bg-white"
                  >
                    <option value={1}>1 minute</option>
                    <option value={5}>5 minutes</option>
                    <option value={10}>10 minutes</option>
                    <option value={15}>15 minutes</option>
                    <option value={30}>30 minutes</option>
                    <option value={60}>60 minutes</option>
                    <option value={0}>Never (manual lock only)</option>
                  </select>
                </div>

                <form onSubmit={handleChangePin} className="pt-4 border-t border-neutral-200 space-y-4">
                  <h4 className="text-sm font-bold text-[#111827]">Change Security PIN</h4>
                  <div className="grid sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-neutral-600 mb-1">
                        Current PIN
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        required
                        maxLength={6}
                        value={currentPin}
                        onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
                        className="w-full px-3 py-2 text-sm font-mono border border-neutral-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-600 mb-1">
                        New PIN (4 or 6 digits)
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        required
                        maxLength={6}
                        value={changeNewPin}
                        onChange={(e) => setChangeNewPin(e.target.value.replace(/\D/g, ''))}
                        className="w-full px-3 py-2 text-sm font-mono border border-neutral-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-600 mb-1">
                        Confirm New PIN
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        required
                        maxLength={6}
                        value={changeConfirmPin}
                        onChange={(e) => setChangeConfirmPin(e.target.value.replace(/\D/g, ''))}
                        className="w-full px-3 py-2 text-sm font-mono border border-neutral-200 rounded-lg"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#111827] rounded-lg hover:bg-neutral-800"
                  >
                    Update PIN
                  </button>
                </form>
              </div>
            ) : (
              <form onSubmit={handleSetupPin} className="pt-5 space-y-4">
                <p className="text-sm text-neutral-600">
                  Create a 4-digit or 6-digit PIN to protect your dashboard revenue, orders, and settings.
                </p>
                <div className="grid sm:grid-cols-2 gap-4 max-w-lg">
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 mb-1">
                      Create PIN (4 or 6 digits)
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      required
                      maxLength={6}
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="••••"
                      className="w-full px-3.5 py-2.5 text-sm font-mono border border-neutral-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 mb-1">
                      Confirm PIN
                    </label>
                    <input
                      type="password"
                      inputMode="numeric"
                      required
                      maxLength={6}
                      value={confirmPin}
                      onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="••••"
                      className="w-full px-3.5 py-2.5 text-sm font-mono border border-neutral-200 rounded-lg"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#111827] rounded-lg hover:bg-neutral-800"
                >
                  <KeyRound className="w-4 h-4" />
                  Create & Enable PIN Lock
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* SELLIFY PRO ACTIVATION TAB */}
      {tab === 'pro' && (
        <div className="space-y-6">
          <div className="bg-white border border-neutral-200 rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-neutral-200">
              <div className="flex items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                    subscription.isPro ? 'bg-emerald-600 text-white' : 'bg-neutral-100 text-neutral-700'
                  }`}
                >
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#111827]">
                    Current Plan: {subscription.isPro ? 'SELLIFY PRO' : 'Free Plan'}
                  </h3>
                  <p className="text-xs text-neutral-500">
                    {subscription.isPro
                      ? subscription.expiresAt
                        ? `Active (${subscription.activationType}) · Expires ${new Date(subscription.expiresAt).toLocaleDateString()}`
                        : `Lifetime PRO Active (${subscription.activationType})`
                      : 'Upgrade with a verified activation code to unlock unlimited stores & products.'}
                  </p>
                </div>
              </div>
            </div>

            <form onSubmit={handleActivatePro} className="space-y-3 max-w-lg">
              <label className="block text-sm font-medium text-neutral-700">
                Enter SELLIFY PRO Activation Code
              </label>
              <div className="flex gap-2.5">
                <input
                  type="text"
                  required
                  value={activationCode}
                  onChange={(e) => setActivationCode(e.target.value.toUpperCase())}
                  placeholder="LIFE-XXXX-XXXX-XXXX"
                  className="flex-1 px-3.5 py-2.5 text-sm font-mono uppercase border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-[#111827] rounded-lg hover:bg-neutral-800 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {busy ? 'Verifying...' : 'Activate PRO'}
                </button>
              </div>
              <p className="text-xs text-neutral-500">
                Supports Lifetime, Expiring, One-Time, and Daily One-Time activation codes issued by SELLIFY Super Admin.
              </p>
            </form>

            {history.length > 0 && (
              <div className="pt-4 border-t border-neutral-200">
                <h4 className="text-xs font-semibold text-neutral-500 mb-3">Activation History</h4>
                <div className="border border-neutral-200 rounded-xl divide-y divide-neutral-100 text-xs">
                  {history.map((h) => (
                    <div key={h.id} className="p-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-[#111827]">
                          SELLIFY PRO ({h.activation_type})
                        </p>
                        <p className="text-neutral-500">{h.notes || `Activated by ${h.activated_by}`}</p>
                      </div>
                      <div className="text-right tabular-nums text-neutral-600">
                        <p>{new Date(h.activated_at).toLocaleDateString()}</p>
                        <p className={h.is_active ? 'text-emerald-700 font-semibold' : 'text-neutral-400'}>
                          {h.is_active ? 'Active' : 'Inactive'}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ACCOUNT TAB */}
      {tab === 'account' && (
        <div className="space-y-6">
          <div className="bg-white border border-neutral-200 rounded-2xl p-6 space-y-5">
            <h3 className="text-base font-bold text-[#111827]">Account Details</h3>
            <form onSubmit={handleSaveProfile} className="space-y-4 max-w-md">
              <div>
                <label className="block text-sm font-medium text-neutral-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-neutral-700 mb-1">Email Address</label>
                <div className="flex items-center justify-between px-3.5 py-2.5 text-sm bg-neutral-50 border border-neutral-200 rounded-lg text-neutral-600">
                  <span>{user.email}</span>
                  {user.email_verified ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verified
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-amber-700">Unverified</span>
                  )}
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#111827] rounded-lg hover:bg-neutral-800"
              >
                Save Profile
              </button>
            </form>

            {!user.email_verified && (
              <div className="pt-4 border-t border-neutral-200 space-y-3 max-w-md">
                <h4 className="text-sm font-bold text-[#111827]">Verify Your Email</h4>
                <button
                  type="button"
                  onClick={handleGenerateVerifyToken}
                  className="px-3.5 py-2 text-xs font-semibold bg-neutral-100 hover:bg-neutral-200 rounded-lg"
                >
                  Generate Verification Token
                </button>
                {previewVerifyToken && (
                  <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5 font-mono break-all">
                    Token: {previewVerifyToken}
                  </p>
                )}
                <form onSubmit={handleConfirmVerifyEmail} className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={verifyToken}
                    onChange={(e) => setVerifyToken(e.target.value)}
                    placeholder="Paste verification token"
                    className="flex-1 px-3 py-2 text-xs font-mono border border-neutral-200 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#111827] rounded-lg"
                  >
                    Verify
                  </button>
                </form>
              </div>
            )}
          </div>

          <div className="bg-white border border-neutral-200 rounded-2xl p-6">
            <h3 className="text-base font-bold text-[#111827] mb-4">Change Password</h3>
            <form onSubmit={handleChangePassword} className="space-y-4 max-w-md">
              <div>
                <label className="block text-sm font-medium text-neutral-700 mb-1">
                  Current Password
                </label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-neutral-700 mb-1">
                  New Password (min 8 chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#111827] rounded-lg hover:bg-neutral-800"
              >
                Update Password
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
