import React, { useState } from 'react';
import { ExternalLink, Globe, ImagePlus, Plus, Save, Store as StoreIcon } from 'lucide-react';
import { apiFetch, uploadImageFile } from '../lib/api';
import type { Store } from '../types';

interface StoresViewProps {
  stores: Store[];
  isPro: boolean;
  onRefresh: () => Promise<void>;
  onOpenStorefront: (slug: string) => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function StoresView({
  stores,
  isPro,
  onRefresh,
  onOpenStorefront,
  onToast,
}: StoresViewProps) {
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(stores[0]?.id || null);

  // Form states
  const activeStore = stores.find((s) => s.id === editingId) || null;
  const [name, setName] = useState(activeStore?.name || '');
  const [slug, setSlug] = useState(activeStore?.slug || '');
  const [logoUrl, setLogoUrl] = useState(activeStore?.logo_url || '');
  const [description, setDescription] = useState(activeStore?.description || '');
  const [contactEmail, setContactEmail] = useState(activeStore?.contact_email || '');
  const [contactPhone, setContactPhone] = useState(activeStore?.contact_phone || '');
  const [address, setAddress] = useState(activeStore?.address || '');
  const [currency, setCurrency] = useState(activeStore?.currency || 'USD');
  const [themeAccent, setThemeAccent] = useState(activeStore?.theme_accent || '#111827');
  const [themeStyle, setThemeStyle] = useState<'minimal' | 'editorial' | 'dark'>(
    activeStore?.theme_style || 'minimal'
  );
  const [isPublished, setIsPublished] = useState(
    activeStore ? Boolean(activeStore.is_published) : true
  );
  const [shippingFee, setShippingFee] = useState(String(activeStore?.shipping_fee ?? 0));
  const [freeShippingThreshold, setFreeShippingThreshold] = useState(
    String(activeStore?.free_shipping_threshold ?? 0)
  );
  const [codEnabled, setCodEnabled] = useState(
    activeStore ? Boolean(activeStore.cod_enabled) : true
  );
  const [announcementText, setAnnouncementText] = useState(activeStore?.announcement_text || '');
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const loadStoreIntoForm = (store: Store | null) => {
    if (!store) {
      setName('');
      setSlug('');
      setLogoUrl('');
      setDescription('');
      setContactEmail('');
      setContactPhone('');
      setAddress('');
      setCurrency('USD');
      setThemeAccent('#111827');
      setThemeStyle('minimal');
      setIsPublished(true);
      setShippingFee('0');
      setFreeShippingThreshold('0');
      setCodEnabled(true);
      setAnnouncementText('');
      return;
    }
    setName(store.name);
    setSlug(store.slug);
    setLogoUrl(store.logo_url || '');
    setDescription(store.description || '');
    setContactEmail(store.contact_email || '');
    setContactPhone(store.contact_phone || '');
    setAddress(store.address || '');
    setCurrency(store.currency || 'USD');
    setThemeAccent(store.theme_accent || '#111827');
    setThemeStyle(store.theme_style || 'minimal');
    setIsPublished(Boolean(store.is_published));
    setShippingFee(String(store.shipping_fee ?? 0));
    setFreeShippingThreshold(String(store.free_shipping_threshold ?? 0));
    setCodEnabled(Boolean(store.cod_enabled));
    setAnnouncementText(store.announcement_text || '');
  };

  const handleSelectStore = (s: Store) => {
    setCreating(false);
    setEditingId(s.id);
    loadStoreIntoForm(s);
  };

  const handleStartCreate = () => {
    setCreating(true);
    setEditingId(null);
    loadStoreIntoForm(null);
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const url = await uploadImageFile(file);
      setLogoUrl(url);
      onToast('success', 'Store logo uploaded.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Logo upload failed.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (creating || !editingId) {
        const res = await apiFetch<{ store: Store }>('/api/merchant/stores', {
          method: 'POST',
          body: JSON.stringify({
            name,
            slug,
            logoUrl,
            description,
            contactEmail,
            contactPhone,
            address,
            currency,
            themeAccent,
            themeStyle,
          }),
        });
        onToast('success', 'Store created and published!');
        setCreating(false);
        setEditingId(res.store.id);
        await onRefresh();
        loadStoreIntoForm(res.store);
      } else {
        const res = await apiFetch<{ store: Store }>(`/api/merchant/stores/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name,
            slug,
            logoUrl,
            description,
            contactEmail,
            contactPhone,
            address,
            currency,
            themeAccent,
            themeStyle,
            isPublished,
            shippingFee: Number(shippingFee) || 0,
            freeShippingThreshold: Number(freeShippingThreshold) || 0,
            codEnabled,
            announcementText,
          }),
        });
        onToast('success', 'Store settings saved.');
        await onRefresh();
        loadStoreIntoForm(res.store);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save store.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Store Selector */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#111827]">Store Management</h2>
          <p className="text-sm text-neutral-500">
            Configure your online storefront URL, branding, shipping, and publication status.
          </p>
        </div>
        {(stores.length === 0 || isPro) && (
          <button
            type="button"
            onClick={handleStartCreate}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#111827] rounded-lg hover:bg-neutral-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            New Store
          </button>
        )}
      </div>

      {/* Store Cards List */}
      {stores.length > 0 && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {stores.map((s) => (
            <div
              key={s.id}
              onClick={() => handleSelectStore(s)}
              className={`cursor-pointer bg-white rounded-xl p-4 border transition-all ${
                !creating && editingId === s.id
                  ? 'border-[#111827] ring-1 ring-[#111827]'
                  : 'border-neutral-200 hover:border-neutral-300'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {s.logo_url ? (
                    <img
                      src={s.logo_url}
                      alt={s.name}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-lg object-cover border border-neutral-200 shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-neutral-100 flex items-center justify-center shrink-0">
                      <StoreIcon className="w-5 h-5 text-neutral-600" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#111827] truncate">{s.name}</p>
                    <p className="text-xs text-neutral-500 font-mono truncate">/?store={s.slug}</p>
                  </div>
                </div>
                <span
                  className={`text-xs font-medium shrink-0 ${
                    s.is_published ? 'text-emerald-700' : 'text-neutral-500'
                  }`}
                >
                  {s.is_published ? 'Live' : 'Hidden'}
                </span>
              </div>
              <div className="mt-3 pt-3 border-t border-neutral-100 flex items-center justify-between text-xs text-neutral-500">
                <span>Currency: {s.currency}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenStorefront(s.slug);
                  }}
                  className="inline-flex items-center gap-1 font-semibold text-[#111827] hover:underline"
                >
                  Visit Store
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Store Form */}
      <form
        onSubmit={handleSave}
        className="bg-white border border-neutral-200 rounded-2xl p-6 space-y-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-neutral-200">
          <div>
            <h3 className="text-base font-bold text-[#111827]">
              {creating || !editingId ? 'Create New Storefront' : `Editing: ${name}`}
            </h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              Unique storefront URL:{' '}
              <span className="font-mono text-[#111827]">
                {window.location.origin}/?store={slug || 'your-store'}
              </span>
            </p>
          </div>
          {!creating && editingId && (
            <button
              type="button"
              onClick={() => onOpenStorefront(slug)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#111827] bg-neutral-100 hover:bg-neutral-200 rounded-lg transition-colors"
            >
              <Globe className="w-3.5 h-3.5" />
              Open Storefront
            </button>
          )}
        </div>

        <div className="grid md:grid-cols-2 gap-5">
          <div>
            <label className="block text-sm font-medium text-neutral-700 mb-1">Store Name *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (creating || !editingId) {
                  setSlug(
                    e.target.value
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, '-')
                      .replace(/^-+|-+$/g, '')
                  );
                }
              }}
              placeholder="e.g. Rahmatullah Apparel"
              className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-neutral-700 mb-1">
              Storefront URL Slug *
            </label>
            <input
              type="text"
              required
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
              placeholder="rahmatullah-apparel"
              className="w-full px-3.5 py-2.5 text-sm font-mono border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-neutral-700 mb-1">Store Logo</label>
            <div className="flex flex-wrap items-center gap-4">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt="Store logo preview"
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 rounded-xl object-cover border border-neutral-200"
                />
              ) : (
                <div className="w-14 h-14 rounded-xl bg-neutral-100 border border-dashed border-neutral-300 flex items-center justify-center text-neutral-400">
                  <StoreIcon className="w-6 h-6" />
                </div>
              )}
              <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#111827] bg-neutral-100 hover:bg-neutral-200 rounded-lg cursor-pointer transition-colors">
                <ImagePlus className="w-4 h-4" />
                {uploadingLogo ? 'Uploading...' : 'Upload Logo'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={handleLogoUpload}
                  disabled={uploadingLogo}
                />
              </label>
              <input
                type="url"
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="Or paste image URL (https://...)"
                className="flex-1 min-w-[220px] px-3.5 py-2 text-sm border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-neutral-700 mb-1">
              Store Description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Tell customers about your brand, quality, and delivery promise..."
              className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-neutral-700 mb-1">Contact Email</label>
            <input
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-neutral-700 mb-1">Contact Phone</label>
            <input
              type="text"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              placeholder="+92 300 0000000"
              className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-neutral-700 mb-1">Business Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-neutral-700 mb-1">Currency</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#111827]"
            >
              <option value="USD">USD ($)</option>
              <option value="PKR">PKR (Rs)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
              <option value="AED">AED (د.إ)</option>
              <option value="SAR">SAR (﷼)</option>
              <option value="INR">INR (₹)</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-neutral-700 mb-1">
              Storefront Theme Style
            </label>
            <select
              value={themeStyle}
              onChange={(e) => setThemeStyle(e.target.value as 'minimal' | 'editorial' | 'dark')}
              className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#111827]"
            >
              <option value="minimal">Pearl Minimal (Light)</option>
              <option value="editorial">Warm Editorial</option>
              <option value="dark">Obsidian Studio (Dark)</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-neutral-700 mb-1">Accent Color</label>
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={themeAccent}
                onChange={(e) => setThemeAccent(e.target.value)}
                className="w-11 h-10 rounded-lg border border-neutral-200 cursor-pointer p-1 bg-white"
              />
              <span className="text-xs font-mono text-neutral-600">{themeAccent}</span>
            </div>
          </div>

          {!creating && editingId && (
            <>
              <div>
                <label className="block text-sm font-medium text-neutral-700 mb-1">
                  Standard Shipping Fee
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={shippingFee}
                  onChange={(e) => setShippingFee(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm tabular-nums border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-neutral-700 mb-1">
                  Free Shipping Threshold (0 = disabled)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={freeShippingThreshold}
                  onChange={(e) => setFreeShippingThreshold(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm tabular-nums border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-neutral-700 mb-1">
                  Storefront Announcement Banner
                </label>
                <input
                  type="text"
                  value={announcementText}
                  onChange={(e) => setAnnouncementText(e.target.value)}
                  placeholder="e.g. Cash on Delivery available nationwide · Fast 48h dispatch"
                  className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
                />
              </div>

              <div className="md:col-span-2 flex flex-wrap items-center gap-6 pt-2">
                <label className="inline-flex items-center gap-2.5 text-sm font-medium text-neutral-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPublished}
                    onChange={(e) => setIsPublished(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#111827]"
                  />
                  Publish Storefront Publicly
                </label>

                <label className="inline-flex items-center gap-2.5 text-sm font-medium text-neutral-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={codEnabled}
                    onChange={(e) => setCodEnabled(e.target.checked)}
                    className="w-4 h-4 rounded accent-[#111827]"
                  />
                  Accept Cash on Delivery (COD)
                </label>
              </div>
            </>
          )}
        </div>

        <div className="pt-4 border-t border-neutral-200 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#111827] rounded-lg hover:bg-neutral-800 disabled:opacity-60 transition-colors"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : creating || !editingId ? 'Create Store' : 'Save Store Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}
