import { useMemo, useState } from 'react';
import { Eye, Search, Users, X } from 'lucide-react';
import { apiFetch, formatMoney } from '../lib/api';
import type { Customer } from '../types';

interface CustomersViewProps {
  customers: Customer[];
  selectedStoreId: string;
  onToast: (type: 'success' | 'error', text: string) => void;
}

interface CustomerOrderRow {
  id: string;
  order_number: string;
  total_amount: number;
  status: string;
  payment_method: string;
  created_at: string;
}

export function CustomersView({ customers, selectedStoreId, onToast }: CustomersViewProps) {
  const [search, setSearch] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customerOrders, setCustomerOrders] = useState<CustomerOrderRow[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  const filtered = useMemo(() => {
    return customers.filter((c) => {
      if (selectedStoreId && c.store_id !== selectedStoreId) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          c.name.toLowerCase().includes(q) ||
          (c.email || '').toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [customers, selectedStoreId, search]);

  const openDetails = async (c: Customer) => {
    setSelectedCustomer(c);
    setLoadingOrders(true);
    try {
      const res = await apiFetch<{ orders: CustomerOrderRow[] }>(`/api/merchant/customers/${c.id}`);
      setCustomerOrders(res.orders);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load customer orders.');
    } finally {
      setLoadingOrders(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[#111827]">Customers</h2>
        <p className="text-sm text-neutral-500">
          Every customer record is scoped to your store and updates automatically at checkout.
        </p>
      </div>

      <div className="bg-white border border-neutral-200 rounded-xl p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer name, phone, or email..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-neutral-200 rounded-2xl p-12 text-center">
          <Users className="w-10 h-10 text-neutral-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-[#111827]">No customers yet</h3>
          <p className="text-sm text-neutral-500 mt-1">
            Customers appear automatically when buyers place orders on your public storefront.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium text-neutral-500">
                  <th className="py-3 px-5">Customer</th>
                  <th className="py-3 px-4">Phone</th>
                  <th className="py-3 px-4">Store</th>
                  <th className="py-3 px-4 text-right">Orders</th>
                  <th className="py-3 px-4 text-right">Total Spent</th>
                  <th className="py-3 px-5 text-right">History</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-sm">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-neutral-50/70 transition-colors">
                    <td className="py-3 px-5">
                      <p className="font-semibold text-[#111827]">{c.name}</p>
                      <p className="text-xs text-neutral-500">{c.email || 'No email provided'}</p>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-neutral-700">{c.phone}</td>
                    <td className="py-3 px-4 text-xs text-neutral-600">{c.store_name}</td>
                    <td className="py-3 px-4 text-right tabular-nums text-neutral-800">
                      {c.total_orders}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-[#111827] tabular-nums">
                      {formatMoney(c.total_spent, c.store_currency || 'USD')}
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => openDetails(c)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#111827] bg-neutral-100 hover:bg-neutral-200 rounded-lg"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {selectedCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white border border-neutral-200 rounded-2xl max-w-lg w-full p-6 shadow-xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-200 mb-4">
              <div>
                <h3 className="text-lg font-bold text-[#111827]">{selectedCustomer.name}</h3>
                <p className="text-xs text-neutral-500">
                  {selectedCustomer.phone} {selectedCustomer.email ? `· ${selectedCustomer.email}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                className="p-1.5 text-neutral-400 hover:text-neutral-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-4 mb-4 text-xs text-neutral-700 space-y-1">
              <p className="font-semibold text-[#111827]">Saved Delivery Address</p>
              <p>{selectedCustomer.address || 'Not provided'}</p>
              <p className="pt-1 font-medium text-neutral-600 tabular-nums">
                Lifetime Purchases: {selectedCustomer.total_orders} orders ·{' '}
                {formatMoney(selectedCustomer.total_spent, selectedCustomer.store_currency || 'USD')}
              </p>
            </div>

            <h4 className="text-xs font-semibold text-neutral-500 mb-2">Order History</h4>
            {loadingOrders ? (
              <p className="text-xs text-neutral-500 py-4">Loading order history...</p>
            ) : customerOrders.length === 0 ? (
              <p className="text-xs text-neutral-500 py-4">No orders found.</p>
            ) : (
              <div className="border border-neutral-200 rounded-xl divide-y divide-neutral-100">
                {customerOrders.map((ord) => (
                  <div key={ord.id} className="p-3 flex items-center justify-between text-sm">
                    <div>
                      <p className="font-mono text-xs font-semibold text-[#111827]">
                        {ord.order_number}
                      </p>
                      <p className="text-xs text-neutral-500">
                        {ord.status} · {new Date(ord.created_at).toLocaleDateString()}
                      </p>
                    </div>
                    <p className="font-semibold text-[#111827] tabular-nums">
                      {formatMoney(ord.total_amount, selectedCustomer.store_currency || 'USD')}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
