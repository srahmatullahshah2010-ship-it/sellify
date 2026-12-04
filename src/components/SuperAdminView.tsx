import React, { useCallback, useEffect, useState } from 'react';
import { Ban, Check, Copy, KeyRound, Plus, Shield, Users } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { ActivationCode, AdminUserRow } from '../types';

interface SuperAdminViewProps {
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function SuperAdminView({ onToast }: SuperAdminViewProps) {
  const [tab, setTab] = useState<'users' | 'codes' | 'platform'>('users');
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [codes, setCodes] = useState<ActivationCode[]>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  // Code generator form
  const [codeType, setCodeType] = useState<'lifetime' | 'expiring' | 'one_time' | 'daily_one_time'>(
    'lifetime'
  );
  const [durationDays, setDurationDays] = useState('30');
  const [quantity, setQuantity] = useState('1');
  const [notes, setNotes] = useState('');
  const [codeFilter, setCodeFilter] = useState<'all' | 'unused' | 'used' | 'revoked'>('all');

  // Manual PRO duration per user
  const [manualDays, setManualDays] = useState('30');

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        users: AdminUserRow[];
        codes: ActivationCode[];
        platformSettings: Record<string, string>;
      }>('/api/admin/overview');
      setUsers(res.users);
      setCodes(res.codes);
      setSettings(res.platformSettings);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load admin overview.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview]);

  const handleManualPro = async (
    userId: string,
    action: 'activate' | 'deactivate',
    days?: number
  ) => {
    try {
      const res = await apiFetch<{ message: string }>(`/api/admin/users/${userId}/pro`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          durationDays: days || null,
          notes: days ? `Super Admin ${days}-day PRO` : 'Super Admin Lifetime PRO',
        }),
      });
      onToast('success', res.message);
      await fetchOverview();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const handleToggleUserStatus = async (userId: string, nextStatus: 'active' | 'suspended') => {
    try {
      const res = await apiFetch<{ message: string }>(`/api/admin/users/${userId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      onToast('success', res.message);
      await fetchOverview();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to update user status.');
    }
  };

  const handleGenerateCodes = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ message: string }>('/api/admin/codes', {
        method: 'POST',
        body: JSON.stringify({
          codeType,
          durationDays: codeType === 'lifetime' ? null : Number(durationDays) || 30,
          quantity: Number(quantity) || 1,
          notes,
        }),
      });
      onToast('success', res.message);
      setNotes('');
      await fetchOverview();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Code generation failed.');
    }
  };

  const handleRevokeCode = async (codeId: string) => {
    try {
      await apiFetch(`/api/admin/codes/${codeId}/revoke`, { method: 'POST' });
      onToast('success', 'Activation code revoked.');
      await fetchOverview();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to revoke code.');
    }
  };

  const handleSavePlatformSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify(settings),
      });
      onToast('success', 'Platform settings saved.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save settings.');
    }
  };

  const filteredCodes = codes.filter((c) => {
    if (codeFilter === 'revoked') return Boolean(c.is_revoked);
    if (codeFilter === 'used') return !c.is_revoked && c.uses_count >= c.max_uses;
    if (codeFilter === 'unused') return !c.is_revoked && c.uses_count < c.max_uses;
    return true;
  });

  if (loading && users.length === 0) {
    return <div className="p-8 text-sm text-neutral-500">Loading Super Admin console...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#111827] text-white flex items-center justify-center">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-[#111827]">Super Admin Panel</h2>
            <p className="text-xs text-neutral-500">
              Backend-verified platform governance, user licensing, and SELLIFY PRO code factory.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-neutral-200/70 rounded-xl">
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              tab === 'users' ? 'bg-white text-[#111827] shadow-sm' : 'text-neutral-600'
            }`}
          >
            Users & PRO ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('codes')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              tab === 'codes' ? 'bg-white text-[#111827] shadow-sm' : 'text-neutral-600'
            }`}
          >
            Activation Codes ({codes.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('platform')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              tab === 'platform' ? 'bg-white text-[#111827] shadow-sm' : 'text-neutral-600'
            }`}
          >
            Platform Settings
          </button>
        </div>
      </div>

      {/* USERS & PRO MANAGEMENT */}
      {tab === 'users' && (
        <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[#111827]">
              <Users className="w-4 h-4" />
              Registered Merchants
            </div>
            <div className="flex items-center gap-2 text-xs text-neutral-600">
              <span>Expiring PRO days:</span>
              <input
                type="number"
                min="1"
                value={manualDays}
                onChange={(e) => setManualDays(e.target.value)}
                className="w-16 px-2 py-1 border border-neutral-200 rounded-md tabular-nums"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium text-neutral-500">
                  <th className="py-3 px-5">User</th>
                  <th className="py-3 px-4">Usage</th>
                  <th className="py-3 px-4">Plan</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-5 text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-5">
                      <p className="font-semibold text-[#111827]">{u.full_name}</p>
                      <p className="text-xs text-neutral-500">{u.email}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-neutral-600 tabular-nums">
                      {u.stores_count} store · {u.products_count} products · {u.orders_count} orders
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span
                        className={`font-semibold ${
                          u.subscription.isPro ? 'text-emerald-700' : 'text-neutral-600'
                        }`}
                      >
                        {u.subscription.isPro ? `PRO (${u.subscription.activationType})` : 'Free'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span
                        className={
                          u.account_status === 'active'
                            ? 'text-emerald-700 font-medium'
                            : 'text-red-700 font-medium'
                        }
                      >
                        {u.account_status}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleManualPro(u.id, 'activate')}
                          className="px-2.5 py-1 text-xs font-semibold bg-[#111827] text-white rounded-md hover:bg-neutral-800"
                        >
                          Lifetime PRO
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleManualPro(u.id, 'activate', Number(manualDays) || 30)
                          }
                          className="px-2.5 py-1 text-xs font-semibold bg-neutral-100 text-[#111827] rounded-md hover:bg-neutral-200"
                        >
                          +{manualDays}d PRO
                        </button>
                        {u.subscription.isPro && (
                          <button
                            type="button"
                            onClick={() => handleManualPro(u.id, 'deactivate')}
                            className="px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 rounded-md hover:bg-red-100"
                          >
                            Remove PRO
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            handleToggleUserStatus(
                              u.id,
                              u.account_status === 'active' ? 'suspended' : 'active'
                            )
                          }
                          className="px-2.5 py-1 text-xs font-medium border border-neutral-200 rounded-md hover:bg-neutral-50"
                        >
                          {u.account_status === 'active' ? 'Suspend' : 'Activate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ACTIVATION CODES FACTORY */}
      {tab === 'codes' && (
        <div className="space-y-6">
          <form
            onSubmit={handleGenerateCodes}
            className="bg-white border border-neutral-200 rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-base font-bold text-[#111827]">
              <KeyRound className="w-4 h-4" />
              Generate SELLIFY PRO Activation Codes
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">Code Type</label>
                <select
                  value={codeType}
                  onChange={(e) =>
                    setCodeType(
                      e.target.value as 'lifetime' | 'expiring' | 'one_time' | 'daily_one_time'
                    )
                  }
                  className="w-full px-3 py-2 text-sm border border-neutral-200 rounded-lg bg-white"
                >
                  <option value="lifetime">Lifetime PRO</option>
                  <option value="expiring">Expiring PRO</option>
                  <option value="one_time">One-Time Use Code</option>
                  <option value="daily_one_time">Daily One-Time Code (24h, 1 use)</option>
                </select>
              </div>

              {codeType !== 'lifetime' && (
                <div>
                  <label className="block text-xs font-medium text-neutral-700 mb-1">
                    PRO Duration (Days)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={durationDays}
                    onChange={(e) => setDurationDays(e.target.value)}
                    className="w-full px-3 py-2 text-sm tabular-nums border border-neutral-200 rounded-lg"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Quantity (1–20)
                </label>
                <input
                  type="number"
                  min="1"
                  max="20"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full px-3 py-2 text-sm tabular-nums border border-neutral-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Client name or campaign"
                  className="w-full px-3 py-2 text-sm border border-neutral-200 rounded-lg"
                />
              </div>
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#111827] rounded-lg hover:bg-neutral-800"
            >
              <Plus className="w-4 h-4" />
              Generate Unique Code(s)
            </button>
          </form>

          <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-[#111827]">Issued Codes</h3>
              <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-lg">
                {(['all', 'unused', 'used', 'revoked'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setCodeFilter(f)}
                    className={`px-3 py-1 text-xs font-medium rounded-md capitalize ${
                      codeFilter === f ? 'bg-white text-[#111827] shadow-sm' : 'text-neutral-600'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium text-neutral-500">
                    <th className="py-3 px-5">Code</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Uses</th>
                    <th className="py-3 px-4">Status / Redeemed By</th>
                    <th className="py-3 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {filteredCodes.map((c) => {
                    const isUsed = c.uses_count >= c.max_uses;
                    const isExpired =
                      c.expires_at !== null && new Date(c.expires_at).getTime() <= Date.now();
                    return (
                      <tr key={c.id}>
                        <td className="py-3 px-5 font-mono text-xs font-semibold text-[#111827]">
                          <div className="flex items-center gap-2">
                            <span>{c.code}</span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(c.code);
                                onToast('success', 'Code copied to clipboard.');
                              }}
                              className="p-1 text-neutral-400 hover:text-[#111827]"
                              title="Copy code"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          {c.notes && <p className="text-[11px] font-sans text-neutral-500">{c.notes}</p>}
                        </td>
                        <td className="py-3 px-4 text-xs text-neutral-700">
                          {c.code_type}
                          {c.duration_days ? ` (${c.duration_days}d)` : ''}
                        </td>
                        <td className="py-3 px-4 text-xs tabular-nums text-neutral-700">
                          {c.uses_count} / {c.max_uses}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {c.is_revoked ? (
                            <span className="text-red-700 font-medium">Revoked</span>
                          ) : isUsed ? (
                            <span className="text-neutral-600">
                              Used {c.redeemed_by_emails ? `by ${c.redeemed_by_emails}` : ''}
                            </span>
                          ) : isExpired ? (
                            <span className="text-amber-700">Expired</span>
                          ) : (
                            <span className="text-emerald-700 font-medium inline-flex items-center gap-1">
                              <Check className="w-3.5 h-3.5" />
                              Unused
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-5 text-right">
                          {!c.is_revoked && !isUsed && (
                            <button
                              type="button"
                              onClick={() => handleRevokeCode(c.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-md"
                            >
                              <Ban className="w-3 h-3" />
                              Revoke
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* PLATFORM SETTINGS */}
      {tab === 'platform' && (
        <form
          onSubmit={handleSavePlatformSettings}
          className="bg-white border border-neutral-200 rounded-2xl p-6 max-w-xl space-y-4"
        >
          <h3 className="text-base font-bold text-[#111827]">Global Platform Settings</h3>
          <div>
            <label className="block text-xs font-medium text-neutral-700 mb-1">
              Allow New Merchant Signups
            </label>
            <select
              value={settings.allow_signups || 'true'}
              onChange={(e) => setSettings({ ...settings, allow_signups: e.target.value })}
              className="w-full px-3.5 py-2 text-sm border border-neutral-200 rounded-lg bg-white"
            >
              <option value="true">Enabled</option>
              <option value="false">Paused</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Free Plan Max Stores
              </label>
              <input
                type="number"
                min="1"
                value={settings.free_max_stores || '1'}
                onChange={(e) => setSettings({ ...settings, free_max_stores: e.target.value })}
                className="w-full px-3.5 py-2 text-sm tabular-nums border border-neutral-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                Free Plan Max Products
              </label>
              <input
                type="number"
                min="1"
                value={settings.free_max_products || '25'}
                onChange={(e) => setSettings({ ...settings, free_max_products: e.target.value })}
                className="w-full px-3.5 py-2 text-sm tabular-nums border border-neutral-200 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-neutral-700 mb-1">Support Email</label>
            <input
              type="email"
              value={settings.support_email || ''}
              onChange={(e) => setSettings({ ...settings, support_email: e.target.value })}
              className="w-full px-3.5 py-2 text-sm border border-neutral-200 rounded-lg"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 text-sm font-semibold text-white bg-[#111827] rounded-lg hover:bg-neutral-800"
          >
            Save Platform Settings
          </button>
        </form>
      )}
    </div>
  );
}
