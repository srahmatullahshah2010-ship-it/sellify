import { useMemo, useState } from 'react';
import { Eye, Search, ShoppingBag, X } from 'lucide-react';
import { apiFetch, formatMoney } from '../lib/api';
import type { Order, OrderStatus } from '../types';

interface OrdersViewProps {
  orders: Order[];
  selectedStoreId: string;
  onRefresh: () => Promise<void>;
  onToast: (type: 'success' | 'error', text: string) => void;
}

const STATUSES: Array<'All' | OrderStatus> = [
  'All',
  'Pending',
  'Confirmed',
  'Processing',
  'Shipped',
  'Delivered',
  'Cancelled',
];

const STATUS_STYLE: Record<OrderStatus, string> = {
  Pending: 'text-amber-700',
  Confirmed: 'text-blue-700',
  Processing: 'text-indigo-700',
  Shipped: 'text-purple-700',
  Delivered: 'text-emerald-700',
  Cancelled: 'text-red-700',
};

export function OrdersView({ orders, selectedStoreId, onRefresh, onToast }: OrdersViewProps) {
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All');
  const [search, setSearch] = useState('');
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return orders.filter((o) => {
      if (selectedStoreId && o.store_id !== selectedStoreId) return false;
      if (statusFilter !== 'All' && o.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          o.order_number.toLowerCase().includes(q) ||
          o.customer_name.toLowerCase().includes(q) ||
          o.customer_phone.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [orders, selectedStoreId, statusFilter, search]);

  const handleStatusChange = async (orderId: string, nextStatus: OrderStatus) => {
    setUpdatingId(orderId);
    try {
      const res = await apiFetch<{ message: string; order: Order }>(
        `/api/merchant/orders/${orderId}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      onToast('success', res.message);
      await onRefresh();
      if (activeOrder && activeOrder.id === orderId) {
        setActiveOrder({ ...activeOrder, status: nextStatus, stock_deducted: res.order.stock_deducted });
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to update status.');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[#111827]">Orders</h2>
        <p className="text-sm text-neutral-500">
          Confirming an order automatically deducts inventory stock; cancelling a confirmed order restores stock transactionally.
        </p>
      </div>

      {/* Filters */}
      <div className="bg-white border border-neutral-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order #, customer name, or phone..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-lg overflow-x-auto">
          {STATUSES.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === st
                  ? 'bg-white text-[#111827] shadow-sm'
                  : 'text-neutral-600 hover:text-[#111827]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Orders Table */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-neutral-200 rounded-2xl p-12 text-center">
          <ShoppingBag className="w-10 h-10 text-neutral-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-[#111827]">No orders yet</h3>
          <p className="text-sm text-neutral-500 mt-1">
            Customer checkout orders from your public storefront will appear here in real time.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium text-neutral-500">
                  <th className="py-3 px-5">Order #</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Items</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-5 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-sm">
                {filtered.map((ord) => (
                  <tr key={ord.id} className="hover:bg-neutral-50/70 transition-colors">
                    <td className="py-3 px-5 font-mono text-xs font-semibold text-[#111827]">
                      {ord.order_number}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#111827]">{ord.customer_name}</p>
                      <p className="text-xs text-neutral-500 font-mono">{ord.customer_phone}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-neutral-600 tabular-nums">
                      {ord.items.reduce((acc, i) => acc + i.quantity, 0)} item(s)
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={ord.status}
                        disabled={updatingId === ord.id}
                        onChange={(e) => handleStatusChange(ord.id, e.target.value as OrderStatus)}
                        className={`text-xs font-semibold border border-neutral-200 rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-[#111827] ${STATUS_STYLE[ord.status]}`}
                      >
                        {STATUSES.filter((s) => s !== 'All').map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 px-4 text-xs text-neutral-500 tabular-nums">
                      {new Date(ord.created_at).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-[#111827] tabular-nums">
                      {formatMoney(ord.total_amount, ord.store_currency || 'USD')}
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => setActiveOrder(ord)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#111827] bg-neutral-100 hover:bg-neutral-200 rounded-lg"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Open
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Order Detail Modal */}
      {activeOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white border border-neutral-200 rounded-2xl max-w-lg w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-200 mb-4">
              <div>
                <h3 className="text-lg font-bold text-[#111827] font-mono">
                  {activeOrder.order_number}
                </h3>
                <p className="text-xs text-neutral-500">
                  {new Date(activeOrder.created_at).toLocaleString()} · {activeOrder.payment_method}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveOrder(null)}
                className="p-1.5 text-neutral-400 hover:text-neutral-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-sm">
              <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-4 space-y-1">
                <p className="text-xs font-medium text-neutral-500">Customer & Delivery</p>
                <p className="font-semibold text-[#111827]">{activeOrder.customer_name}</p>
                <p className="text-xs text-neutral-700 font-mono">{activeOrder.customer_phone}</p>
                {activeOrder.customer_email && (
                  <p className="text-xs text-neutral-600">{activeOrder.customer_email}</p>
                )}
                <p className="text-xs text-neutral-700 pt-1">{activeOrder.delivery_address}</p>
                {activeOrder.notes && (
                  <p className="text-xs text-neutral-500 italic pt-1">Note: {activeOrder.notes}</p>
                )}
              </div>

              <div>
                <p className="text-xs font-medium text-neutral-500 mb-2">Ordered Items</p>
                <div className="border border-neutral-200 rounded-xl divide-y divide-neutral-100">
                  {activeOrder.items.map((item) => (
                    <div key={item.id} className="p-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-medium text-[#111827]">{item.product_title}</p>
                        <p className="text-xs text-neutral-500">
                          {item.variant_label ? `${item.variant_label} · ` : ''}
                          Qty {item.quantity} ×{' '}
                          {formatMoney(item.unit_price, activeOrder.store_currency || 'USD')}
                        </p>
                      </div>
                      <p className="font-semibold text-[#111827] tabular-nums">
                        {formatMoney(item.total_price, activeOrder.store_currency || 'USD')}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="border-t border-neutral-200 pt-3 space-y-1.5 text-sm">
                <div className="flex justify-between text-neutral-600">
                  <span>Subtotal</span>
                  <span className="tabular-nums">
                    {formatMoney(activeOrder.subtotal, activeOrder.store_currency || 'USD')}
                  </span>
                </div>
                <div className="flex justify-between text-neutral-600">
                  <span>Shipping</span>
                  <span className="tabular-nums">
                    {formatMoney(activeOrder.shipping_fee, activeOrder.store_currency || 'USD')}
                  </span>
                </div>
                <div className="flex justify-between font-bold text-[#111827] text-base pt-1">
                  <span>Total</span>
                  <span className="tabular-nums">
                    {formatMoney(activeOrder.total_amount, activeOrder.store_currency || 'USD')}
                  </span>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-between gap-3">
                <span className="text-xs text-neutral-500">
                  Inventory: {activeOrder.stock_deducted ? 'Stock deducted' : 'Stock not deducted'}
                </span>
                <select
                  value={activeOrder.status}
                  disabled={updatingId === activeOrder.id}
                  onChange={(e) => handleStatusChange(activeOrder.id, e.target.value as OrderStatus)}
                  className="text-xs font-semibold border border-neutral-200 rounded-lg px-3 py-2 bg-white"
                >
                  {STATUSES.filter((s) => s !== 'All').map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
