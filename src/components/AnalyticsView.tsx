import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatMoney } from '../lib/api';
import type { AnalyticsData, Store } from '../types';

interface AnalyticsViewProps {
  analytics: AnalyticsData | null;
  stores: Store[];
  selectedStoreId: string;
  range: 'daily' | 'weekly' | 'monthly';
  onChangeRange: (r: 'daily' | 'weekly' | 'monthly') => void;
}

export function AnalyticsView({
  analytics,
  stores,
  selectedStoreId,
  range,
  onChangeRange,
}: AnalyticsViewProps) {
  const activeStore = stores.find((s) => s.id === selectedStoreId) || stores[0];
  const currency = activeStore?.currency || 'USD';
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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#111827]">Analytics & Reports</h2>
          <p className="text-sm text-neutral-500">
            Real-time financial and customer metrics computed directly from your store orders.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-neutral-200/70 rounded-lg">
          {(['daily', 'weekly', 'monthly'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => onChangeRange(r)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
                range === r ? 'bg-white text-[#111827] shadow-sm' : 'text-neutral-600 hover:text-[#111827]'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <p className="text-xs font-medium text-neutral-500">Total Revenue</p>
          <p className="text-2xl font-bold text-[#111827] mt-1.5 tabular-nums">
            {formatMoney(kpis.totalSales, currency)}
          </p>
        </div>
        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <p className="text-xs font-medium text-neutral-500">Total Orders</p>
          <p className="text-2xl font-bold text-[#111827] mt-1.5 tabular-nums">{kpis.totalOrders}</p>
        </div>
        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <p className="text-xs font-medium text-neutral-500">Average Order Value</p>
          <p className="text-2xl font-bold text-[#111827] mt-1.5 tabular-nums">
            {formatMoney(kpis.averageOrderValue, currency)}
          </p>
        </div>
        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <p className="text-xs font-medium text-neutral-500">Total Customers</p>
          <p className="text-2xl font-bold text-[#111827] mt-1.5 tabular-nums">
            {kpis.totalCustomers}
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white border border-neutral-200 rounded-xl p-6">
          <h3 className="text-base font-bold text-[#111827] mb-1">
            {range === 'daily' ? 'Daily Sales' : range === 'weekly' ? 'Weekly Sales' : 'Monthly Sales'}
          </h3>
          <p className="text-xs text-neutral-500 mb-4">Order revenue across selected timeframe</p>
          {analytics && analytics.revenueSeries.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={analytics.revenueSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#6B7280' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#6B7280' }} axisLine={false} tickLine={false} width={52} />
                  <Tooltip />
                  <Area type="monotone" dataKey="revenue" stroke="#111827" strokeWidth={2} fill="#111827" fillOpacity={0.1} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center border border-dashed border-neutral-200 rounded-xl text-xs text-neutral-500">
              No revenue data available for this period yet.
            </div>
          )}
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-6">
          <h3 className="text-base font-bold text-[#111827] mb-1">Customer Growth</h3>
          <p className="text-xs text-neutral-500 mb-4">New buyers acquired per period</p>
          {analytics && analytics.customerGrowth.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.customerGrowth}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: '#6B7280' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#6B7280' }} axisLine={false} tickLine={false} width={36} />
                  <Tooltip />
                  <Bar dataKey="new_customers" fill="#16A34A" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center border border-dashed border-neutral-200 rounded-xl text-xs text-neutral-500">
              Customer growth chart populates as buyers place orders.
            </div>
          )}
        </div>
      </div>

      {/* Best Selling Products Breakdown */}
      <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200">
          <h3 className="text-base font-bold text-[#111827]">Best-Selling Products Report</h3>
        </div>
        {analytics && analytics.bestSellingProducts.length > 0 ? (
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium text-neutral-500">
                <th className="py-3 px-6">Product</th>
                <th className="py-3 px-4 text-right">Units Sold</th>
                <th className="py-3 px-6 text-right">Gross Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {analytics.bestSellingProducts.map((item, idx) => (
                <tr key={idx}>
                  <td className="py-3 px-6 font-medium text-[#111827]">{item.product_title}</td>
                  <td className="py-3 px-4 text-right tabular-nums text-neutral-700">
                    {item.units_sold}
                  </td>
                  <td className="py-3 px-6 text-right font-semibold text-[#111827] tabular-nums">
                    {formatMoney(item.revenue, currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="p-8 text-center text-xs text-neutral-500">
            No product sales recorded yet.
          </div>
        )}
      </div>
    </div>
  );
}
