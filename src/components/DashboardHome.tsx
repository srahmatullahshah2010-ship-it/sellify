import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight, Package, ShoppingBag, Store as StoreIcon, Users, DollarSign } from 'lucide-react';
import { formatMoney } from '../lib/api';
import type { AnalyticsData, Store } from '../types';

interface DashboardHomeProps {
  analytics: AnalyticsData | null;
  stores: Store[];
  selectedStoreId: string;
  loading: boolean;
  onNavigate: (tab: string) => void;
  onOpenStorefront: (slug: string) => void;
}

export function DashboardHome({
  analytics,
  stores,
  selectedStoreId,
  loading,
  onNavigate,
  onOpenStorefront,
}: DashboardHomeProps) {
  const activeStore = stores.find((s) => s.id === selectedStoreId) || stores[0];
  const currency = activeStore?.currency || 'USD';

  if (loading && !analytics) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="bg-white border border-neutral-200 rounded-xl p-5 h-28 animate-pulse" />
          ))}
        </div>
        <div className="bg-white border border-neutral-200 rounded-xl p-6 h-80 animate-pulse" />
      </div>
    );
  }

  const kpis = analytics?.kpis || {
    totalSales: 0,
    totalOrders: 0,
    averageOrderValue: 0,
    pendingOrders: 0,
    deliveredOrders: 0,
    totalProducts: 0,
    totalCustomers: 0,
  };

  return (
    <div className="space-y-6">
      {/* Store Setup Prompt if user has no store yet */}
      {stores.length === 0 && (
        <div className="bg-white border border-neutral-200 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#111827]">Create your first SELLIFY store</h2>
            <p className="text-sm text-neutral-600 mt-1">
              Set up your store name, logo, currency, and delivery settings to publish your public storefront.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('stores')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#111827] rounded-lg hover:bg-neutral-800 transition-colors whitespace-nowrap shrink-0"
          >
            <StoreIcon className="w-4 h-4" />
            Create Store
          </button>
        </div>
      )}

      {/* Active Store Quick Banner */}
      {activeStore && (
        <div className="bg-white border border-neutral-200 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs text-neutral-500">
              Active Storefront · {activeStore.is_published ? 'Published' : 'Draft'} · {activeStore.currency}
            </p>
            <p className="text-base font-bold text-[#111827] mt-0.5">{activeStore.name}</p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="px-3.5 py-2 text-xs font-semibold text-[#111827] bg-neutral-100 hover:bg-neutral-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Manage Products
            </button>
            <button
              type="button"
              onClick={() => onOpenStorefront(activeStore.slug)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#111827] hover:bg-neutral-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              View Live Store
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* 4 Core KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-neutral-500 text-xs font-medium">
            <span>Total Sales</span>
            <DollarSign className="w-4 h-4 text-neutral-400" />
          </div>
          <p className="text-2xl font-bold text-[#111827] mt-2 tabular-nums">
            {formatMoney(kpis.totalSales, currency)}
          </p>
          <p className="text-xs text-neutral-500 mt-1 tabular-nums">
            Avg order: {formatMoney(kpis.averageOrderValue, currency)}
          </p>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-neutral-500 text-xs font-medium">
            <span>Total Orders</span>
            <ShoppingBag className="w-4 h-4 text-neutral-400" />
          </div>
          <p className="text-2xl font-bold text-[#111827] mt-2 tabular-nums">{kpis.totalOrders}</p>
          <p className="text-xs text-neutral-500 mt-1 tabular-nums">
            {kpis.pendingOrders} pending · {kpis.deliveredOrders} delivered
          </p>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-neutral-500 text-xs font-medium">
            <span>Total Products</span>
            <Package className="w-4 h-4 text-neutral-400" />
          </div>
          <p className="text-2xl font-bold text-[#111827] mt-2 tabular-nums">{kpis.totalProducts}</p>
          <p className="text-xs text-neutral-500 mt-1">Active catalog items</p>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-neutral-500 text-xs font-medium">
            <span>Total Customers</span>
            <Users className="w-4 h-4 text-neutral-400" />
          </div>
          <p className="text-2xl font-bold text-[#111827] mt-2 tabular-nums">{kpis.totalCustomers}</p>
          <p className="text-xs text-neutral-500 mt-1">Verified store buyers</p>
        </div>
      </div>

      {/* Revenue Chart + Best Selling Products */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-neutral-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="text-base font-bold text-[#111827]">Revenue Overview</h3>
              <p className="text-xs text-neutral-500 mt-0.5">
                Real sales aggregated from non-cancelled orders
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="text-xs font-medium text-neutral-600 hover:text-[#111827] hover:underline"
            >
              Full Reports
            </button>
          </div>

          {analytics && analytics.revenueSeries.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={analytics.revenueSeries}>
                  <defs>
                    <linearGradient id="sellifyRevGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#111827" stopOpacity={0.18} />
                      <stop offset="95%" stopColor="#111827" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                  <XAxis
                    dataKey="period"
                    tick={{ fontSize: 11, fill: '#6B7280' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#6B7280' }}
                    axisLine={false}
                    tickLine={false}
                    width={52}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E5E7EB',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="#111827"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#sellifyRevGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex flex-col items-center justify-center text-center border border-dashed border-neutral-200 rounded-xl p-6">
              <p className="text-sm font-medium text-neutral-700">No sales revenue recorded yet</p>
              <p className="text-xs text-neutral-500 mt-1 max-w-sm">
                Once customers place orders through your public storefront, daily revenue trends appear here automatically.
              </p>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 bg-white border border-neutral-200 rounded-xl p-6">
          <h3 className="text-base font-bold text-[#111827] mb-1">Best-Selling Products</h3>
          <p className="text-xs text-neutral-500 mb-4">Top items by units sold</p>

          {analytics && analytics.bestSellingProducts.length > 0 ? (
            <div className="divide-y divide-neutral-100">
              {analytics.bestSellingProducts.map((item, idx) => (
                <div key={idx} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#111827] truncate">{item.product_title}</p>
                    <p className="text-xs text-neutral-500 tabular-nums">{item.units_sold} units sold</p>
                  </div>
                  <p className="text-sm font-semibold text-[#111827] tabular-nums shrink-0">
                    {formatMoney(item.revenue, currency)}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-12 text-center border border-dashed border-neutral-200 rounded-xl px-4">
              <p className="text-sm font-medium text-neutral-700">No product sales yet</p>
              <button
                type="button"
                onClick={() => onNavigate('products')}
                className="mt-3 text-xs font-semibold text-[#111827] hover:underline"
              >
                Add products to catalog
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Recent Orders */}
      <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-[#111827]">Recent Orders</h3>
            <p className="text-xs text-neutral-500">Latest storefront purchases</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="text-xs font-semibold text-[#111827] hover:underline"
          >
            View All Orders
          </button>
        </div>

        {analytics && analytics.recentOrders.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium text-neutral-500">
                  <th className="py-3 px-6">Order</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-6 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-sm">
                {analytics.recentOrders.map((ord) => (
                  <tr key={ord.id} className="hover:bg-neutral-50/70 transition-colors">
                    <td className="py-3 px-6 font-mono text-xs font-semibold text-[#111827]">
                      {ord.order_number}
                    </td>
                    <td className="py-3 px-4 text-neutral-800">{ord.customer_name}</td>
                    <td className="py-3 px-4 text-xs font-medium text-neutral-700">{ord.status}</td>
                    <td className="py-3 px-4 text-xs text-neutral-500 tabular-nums">
                      {new Date(ord.created_at).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-6 text-right font-semibold text-[#111827] tabular-nums">
                      {formatMoney(ord.total_amount, ord.store_currency || currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-neutral-700">No orders placed yet</p>
            <p className="text-xs text-neutral-500 mt-1">
              Share your storefront link with customers to start receiving orders.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
