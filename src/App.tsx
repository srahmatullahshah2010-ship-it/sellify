import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Package,
  Settings,
  Shield,
  ShoppingBag,
  Store as StoreIcon,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, setOnPinRequired } from './lib/api';
import { ToastContainer, type ToastMessage } from './components/Toast';
import { LandingAndAuth } from './components/LandingAndAuth';
import { PinLockScreen } from './components/PinLockScreen';
import { DashboardHome } from './components/DashboardHome';
import { StoresView } from './components/StoresView';
import { ProductsView } from './components/ProductsView';
import { OrdersView } from './components/OrdersView';
import { CustomersView } from './components/CustomersView';
import { AnalyticsView } from './components/AnalyticsView';
import { SettingsView } from './components/SettingsView';
import { SuperAdminView } from './components/SuperAdminView';
import { PublicStorefront } from './components/PublicStorefront';
import type {
  AnalyticsData,
  AuthMeResponse,
  Customer,
  Order,
  Product,
  Store,
} from './types';

function detectInitialStoreSlug(): string | null {
  const params = new URLSearchParams(window.location.search);
  const queryStore = params.get('store');
  if (queryStore) return queryStore.trim().toLowerCase();
  const match = window.location.pathname.match(/^\/store\/([^/]+)/i);
  if (match && match[1]) return decodeURIComponent(match[1]).toLowerCase();
  return null;
}

export default function App() {
  const [storefrontSlug, setStorefrontSlug] = useState<string | null>(() =>
    detectInitialStoreSlug()
  );
  const [authState, setAuthState] = useState<AuthMeResponse | null>(null);
  const [bootLoading, setBootLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Merchant data
  const [stores, setStores] = useState<Store[]>([]);
  const [selectedStoreId, setSelectedStoreId] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [analyticsRange, setAnalyticsRange] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [dataLoading, setDataLoading] = useState(false);

  // Toast notifications
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const pushToast = useCallback((type: 'success' | 'error', text: string) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadAuth = useCallback(async () => {
    try {
      const me = await apiFetch<AuthMeResponse>('/api/auth/me');
      setAuthState(me);
    } catch {
      setAuthState(null);
    } finally {
      setBootLoading(false);
    }
  }, []);

  useEffect(() => {
    setOnPinRequired(() => {
      void loadAuth();
    });
    return () => setOnPinRequired(null);
  }, [loadAuth]);

  useEffect(() => {
    if (!storefrontSlug) {
      void loadAuth();
    } else {
      setBootLoading(false);
    }
  }, [storefrontSlug, loadAuth]);

  const loadMerchantData = useCallback(async () => {
    if (!authState || authState.pinLocked) return;
    setDataLoading(true);
    try {
      const storeQuery = selectedStoreId ? `storeId=${encodeURIComponent(selectedStoreId)}` : '';
      const rangeQuery = `range=${analyticsRange}${storeQuery ? `&${storeQuery}` : ''}`;

      const [storesRes, productsRes, ordersRes, customersRes, analyticsRes] = await Promise.all([
        apiFetch<{ stores: Store[] }>('/api/merchant/stores'),
        apiFetch<{ products: Product[] }>(`/api/merchant/products${storeQuery ? `?${storeQuery}` : ''}`),
        apiFetch<{ orders: Order[] }>(`/api/merchant/orders${storeQuery ? `?${storeQuery}` : ''}`),
        apiFetch<{ customers: Customer[] }>(`/api/merchant/customers${storeQuery ? `?${storeQuery}` : ''}`),
        apiFetch<AnalyticsData>(`/api/merchant/analytics?${rangeQuery}`),
      ]);

      setStores(storesRes.stores);
      setProducts(productsRes.products);
      setOrders(ordersRes.orders);
      setCustomers(customersRes.customers);
      setAnalytics(analyticsRes);
    } catch {
      // Handled by apiFetch / PIN interceptor
    } finally {
      setDataLoading(false);
    }
  }, [authState, selectedStoreId, analyticsRange]);

  useEffect(() => {
    if (authState && !authState.pinLocked && !storefrontSlug) {
      void loadMerchantData();
    }
  }, [authState, storefrontSlug, loadMerchantData]);

  // Client-side inactivity auto-lock synchronized with user security settings
  const idleTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (!authState || authState.pinLocked || !authState.security.pinEnabled) return;
    const mins = authState.security.autoLockMinutes;
    if (!mins || mins <= 0) return;

    const resetTimer = () => {
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = window.setTimeout(async () => {
        try {
          await apiFetch('/api/pin/lock', { method: 'POST' });
          await loadAuth();
        } catch {
          // ignore
        }
      }, mins * 60 * 1000);
    };

    const events = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [authState, loadAuth]);

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthState(null);
    setStores([]);
    setProducts([]);
    setOrders([]);
    setCustomers([]);
    setAnalytics(null);
    setActiveTab('dashboard');
    pushToast('success', 'Signed out of SELLIFY.');
  };

  const handleLockDashboard = async () => {
    try {
      await apiFetch('/api/pin/lock', { method: 'POST' });
      await loadAuth();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Create a PIN in Settings first.');
    }
  };

  const openStorefront = (slug: string) => {
    const clean = slug.trim().toLowerCase();
    window.history.pushState({}, '', `/?store=${encodeURIComponent(clean)}`);
    setStorefrontSlug(clean);
  };

  const exitStorefront = () => {
    window.history.pushState({}, '', '/');
    setStorefrontSlug(null);
    setBootLoading(true);
    void loadAuth();
  };

  // Public Storefront Route (accessible without login)
  if (storefrontSlug) {
    return (
      <>
        <PublicStorefront
          slug={storefrontSlug}
          onExitStorefront={exitStorefront}
          onToast={pushToast}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  if (bootLoading) {
    return (
      <div className="min-h-screen bg-[#FAFAFA] flex items-center justify-center text-sm text-neutral-500">
        Loading SELLIFY...
      </div>
    );
  }

  // Unauthenticated Landing + Auth
  if (!authState || !authState.authenticated) {
    return (
      <>
        <LandingAndAuth
          onAuthSuccess={loadAuth}
          onToast={pushToast}
          onOpenSampleStoreSlug={openStorefront}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  // Server-Enforced PIN Lock Screen (cannot be bypassed by refresh or URL)
  if (authState.pinLocked) {
    return (
      <>
        <PinLockScreen
          user={authState.user}
          security={authState.security}
          onUnlocked={loadAuth}
          onLogout={handleLogout}
          onToast={pushToast}
        />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'orders', label: 'Orders', icon: ShoppingBag },
    { id: 'products', label: 'Products', icon: Package },
    { id: 'customers', label: 'Customers', icon: Users },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'stores', label: 'Stores', icon: StoreIcon },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  if (authState.user.isSuperAdmin) {
    navItems.push({ id: 'admin', label: 'Super Admin', icon: Shield });
  }

  const subscription = authState.subscription || {
    plan: 'free' as const,
    isPro: false,
    activationType: null,
    expiresAt: null,
    activatedAt: null,
    activatedBy: null,
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#111827] flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Dark Black Shopify-Inspired Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-[250px] bg-[#0F1115] text-neutral-200 flex flex-col shrink-0 transition-transform duration-200 lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 border-b border-neutral-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-lg font-bold tracking-tight text-white">SELLIFY</span>
            <span className="text-[11px] font-medium text-neutral-400">
              {subscription.isPro ? 'PRO' : 'Free'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden p-1.5 text-neutral-400 hover:text-white"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Store Scope Switcher */}
        {stores.length > 0 && (
          <div className="px-4 py-3 border-b border-neutral-800">
            <label className="block text-[11px] text-neutral-400 mb-1">Active Store Scope</label>
            <select
              value={selectedStoreId}
              onChange={(e) => setSelectedStoreId(e.target.value)}
              className="w-full px-2.5 py-2 text-xs font-medium bg-[#181B22] border border-neutral-700 rounded-lg text-white focus:outline-none"
            >
              <option value="">All Stores ({stores.length})</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Primary Nav */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileNavOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-[#111827]'
                    : 'text-neutral-300 hover:bg-[#1B1F27] hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Bottom Merchant Profile & Lock/Logout */}
        <div className="p-4 border-t border-neutral-800 space-y-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">{authState.user.full_name}</p>
            <p className="text-[11px] text-neutral-400 truncate">{authState.user.email}</p>
          </div>
          <div className="flex items-center gap-2">
            {authState.security.hasPin && (
              <button
                type="button"
                onClick={handleLockDashboard}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs font-medium bg-[#1B1F27] hover:bg-[#252A35] text-neutral-200 rounded-lg transition-colors"
              >
                <Lock className="w-3.5 h-3.5" />
                Lock
              </button>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs font-medium bg-[#1B1F27] hover:bg-red-950/70 text-neutral-200 hover:text-red-200 rounded-lg transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur-sm border-b border-neutral-200 px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 text-neutral-600 hover:text-[#111827] rounded-lg"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base font-bold text-[#111827] capitalize truncate">
              {navItems.find((n) => n.id === activeTab)?.label || 'Dashboard'}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {stores.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const s = stores.find((st) => st.id === selectedStoreId) || stores[0];
                  openStorefront(s.slug);
                }}
                className="px-3.5 py-2 text-xs font-semibold text-[#111827] bg-neutral-100 hover:bg-neutral-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Open Live Store
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-8 max-w-[1280px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardHome
              analytics={analytics}
              stores={stores}
              selectedStoreId={selectedStoreId}
              loading={dataLoading}
              onNavigate={setActiveTab}
              onOpenStorefront={openStorefront}
            />
          )}

          {activeTab === 'stores' && (
            <StoresView
              stores={stores}
              isPro={subscription.isPro}
              onRefresh={loadMerchantData}
              onOpenStorefront={openStorefront}
              onToast={pushToast}
            />
          )}

          {activeTab === 'products' && (
            <ProductsView
              stores={stores}
              products={products}
              selectedStoreId={selectedStoreId}
              onRefresh={loadMerchantData}
              onNavigateStores={() => setActiveTab('stores')}
              onToast={pushToast}
            />
          )}

          {activeTab === 'orders' && (
            <OrdersView
              orders={orders}
              selectedStoreId={selectedStoreId}
              onRefresh={loadMerchantData}
              onToast={pushToast}
            />
          )}

          {activeTab === 'customers' && (
            <CustomersView
              customers={customers}
              selectedStoreId={selectedStoreId}
              onToast={pushToast}
            />
          )}

          {activeTab === 'analytics' && (
            <AnalyticsView
              analytics={analytics}
              stores={stores}
              selectedStoreId={selectedStoreId}
              range={analyticsRange}
              onChangeRange={setAnalyticsRange}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              user={authState.user}
              security={authState.security}
              subscription={subscription}
              onRefreshAuth={loadAuth}
              onNavigateStores={() => setActiveTab('stores')}
              onToast={pushToast}
            />
          )}

          {activeTab === 'admin' && authState.user.isSuperAdmin && (
            <SuperAdminView onToast={pushToast} />
          )}
        </main>
      </div>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
