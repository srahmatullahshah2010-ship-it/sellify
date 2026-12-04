import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Minus,
  Package,
  Plus,
  Search,
  ShoppingBag,
  Store as StoreIcon,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, formatMoney } from '../lib/api';
import type { CartItem, Product, ProductVariant, Store } from '../types';

interface PublicStorefrontProps {
  slug: string;
  onExitStorefront?: () => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

interface OrderConfirmationReceipt {
  orderNumber: string;
  storeName: string;
  currency: string;
  subtotal: number;
  shippingFee: number;
  totalAmount: number;
  paymentMethod: string;
  items: Array<{
    productTitle: string;
    variantLabel: string;
    quantity: number;
    totalPrice: number;
  }>;
}

export function PublicStorefront({ slug, onExitStorefront, onToast }: PublicStorefrontProps) {
  const [store, setStore] = useState<Store | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFoundError, setNotFoundError] = useState('');

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [detailImageIdx, setDetailImageIdx] = useState(0);
  const [selectedVariant, setSelectedVariant] = useState<ProductVariant | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState<'cart' | 'checkout' | 'confirmed'>('cart');

  // Checkout form fields
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [receipt, setReceipt] = useState<OrderConfirmationReceipt | null>(null);

  const loadStore = useCallback(async () => {
    setLoading(true);
    setNotFoundError('');
    try {
      const res = await apiFetch<{ store: Store; products: Product[] }>(
        `/api/public/stores/${encodeURIComponent(slug)}`
      );
      setStore(res.store);
      setProducts(res.products);
    } catch (err) {
      setNotFoundError(err instanceof Error ? err.message : 'Storefront unavailable.');
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void loadStore();
  }, [loadStore]);

  const categories = useMemo(() => {
    const set = new Set<string>(['All']);
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          p.title.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [products, selectedCategory, search]);

  const getItemUnitPrice = (product: Product, variant: ProductVariant | null) => {
    const base =
      product.discount_price !== null && product.discount_price < product.price
        ? product.discount_price
        : product.price;
    return Math.max(0, base + (variant?.price_adjustment || 0));
  };

  const addToCart = (product: Product, variant: ProductVariant | null, qty = 1) => {
    if (product.stock_quantity < 1) {
      onToast('error', 'This product is currently out of stock.');
      return;
    }
    setCart((prev) => {
      const idx = prev.findIndex(
        (ci) => ci.product.id === product.id && (ci.variant?.id || null) === (variant?.id || null)
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + qty };
        return next;
      }
      return [...prev, { product, variant, quantity: qty }];
    });
    setCheckoutStep('cart');
    setCartOpen(true);
    onToast('success', `Added "${product.title}" to cart.`);
  };

  const updateCartQty = (idx: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((item, i) => (i === idx ? { ...item, quantity: item.quantity + delta } : item))
        .filter((item) => item.quantity > 0)
    );
  };

  const subtotal = cart.reduce(
    (sum, item) => sum + getItemUnitPrice(item.product, item.variant) * item.quantity,
    0
  );
  const shippingFee =
    store && cart.length > 0
      ? store.free_shipping_threshold > 0 && subtotal >= store.free_shipping_threshold
        ? 0
        : Number(store.shipping_fee || 0)
      : 0;
  const totalAmount = subtotal + shippingFee;
  const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!store || cart.length === 0) return;
    setSubmittingOrder(true);
    try {
      const res = await apiFetch<{ message: string; order: OrderConfirmationReceipt }>(
        `/api/public/stores/${encodeURIComponent(store.slug)}/checkout`,
        {
          method: 'POST',
          body: JSON.stringify({
            customerName,
            customerPhone,
            customerEmail,
            deliveryAddress,
            notes,
            items: cart.map((c) => ({
              productId: c.product.id,
              variantId: c.variant?.id || null,
              quantity: c.quantity,
            })),
          }),
        }
      );
      setReceipt(res.order);
      setCart([]);
      setCheckoutStep('confirmed');
      onToast('success', `Order ${res.order.orderNumber} confirmed!`);
      await loadStore();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      setSubmittingOrder(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAFAFA] flex items-center justify-center p-6 text-sm text-neutral-500">
        Loading storefront...
      </div>
    );
  }

  if (notFoundError || !store) {
    return (
      <div className="min-h-screen bg-[#FAFAFA] flex flex-col items-center justify-center p-6 text-center">
        <StoreIcon className="w-10 h-10 text-neutral-400 mb-3" />
        <h1 className="text-xl font-bold text-[#111827]">Storefront Not Found</h1>
        <p className="text-sm text-neutral-600 mt-1 max-w-md">
          {notFoundError || 'This store may be unpublished or the URL slug is incorrect.'}
        </p>
        {onExitStorefront && (
          <button
            type="button"
            onClick={onExitStorefront}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#111827] rounded-lg"
          >
            <ArrowLeft className="w-4 h-4" />
            Return to SELLIFY
          </button>
        )}
      </div>
    );
  }

  const isDarkTheme = store.theme_style === 'dark';
  const isEditorial = store.theme_style === 'editorial';
  const pageBg = isDarkTheme ? 'bg-[#0F1115] text-neutral-100' : isEditorial ? 'bg-[#F8F6F2] text-[#111827]' : 'bg-[#FAFAFA] text-[#111827]';
  const cardBg = isDarkTheme ? 'bg-[#161920] border-neutral-800' : 'bg-white border-neutral-200';
  const mutedText = isDarkTheme ? 'text-neutral-400' : 'text-neutral-500';
  const accentStyle = { backgroundColor: store.theme_accent || '#111827' };

  return (
    <div className={`min-h-screen flex flex-col ${pageBg}`}>
      {/* Slim Announcement Banner */}
      {store.announcement_text && (
        <div
          style={accentStyle}
          className="h-9 px-4 flex items-center justify-center text-xs font-medium text-white text-center truncate"
        >
          {store.announcement_text}
        </div>
      )}

      {/* Store Header */}
      <header
        className={`sticky top-0 z-30 border-b backdrop-blur-sm ${
          isDarkTheme ? 'bg-[#0F1115]/95 border-neutral-800' : 'bg-white/95 border-neutral-200'
        }`}
      >
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {onExitStorefront && (
              <button
                type="button"
                onClick={onExitStorefront}
                className={`p-2 rounded-lg transition-colors ${
                  isDarkTheme ? 'hover:bg-neutral-800 text-neutral-400' : 'hover:bg-neutral-100 text-neutral-500'
                }`}
                title="Back to SELLIFY"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            {store.logo_url ? (
              <img
                src={store.logo_url}
                alt={store.name}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-lg object-cover border border-neutral-200 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-lg bg-neutral-900 text-white flex items-center justify-center shrink-0">
                <StoreIcon className="w-4 h-4" />
              </div>
            )}
            <span className="text-lg font-bold tracking-tight truncate">{store.name}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                setCheckoutStep(receipt && cart.length === 0 ? 'confirmed' : 'cart');
                setCartOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white rounded-lg transition-opacity hover:opacity-90"
              style={accentStyle}
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Cart ({totalItems})</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-6 py-10 space-y-10">
        {/* Store Intro */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-neutral-200/70">
          <div className="max-w-2xl">
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-balance">
              {store.name}
            </h1>
            {store.description && (
              <p className={`mt-2 text-sm sm:text-base leading-relaxed ${mutedText}`}>
                {store.description}
              </p>
            )}
          </div>
          <div className={`text-xs ${mutedText} space-y-0.5`}>
            {store.cod_enabled ? <p>Cash on Delivery available</p> : null}
            {store.free_shipping_threshold > 0 && (
              <p className="tabular-nums">
                Free shipping on orders over{' '}
                {formatMoney(store.free_shipping_threshold, store.currency)}
              </p>
            )}
          </div>
        </section>

        {/* Search & Categories */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="relative max-w-sm w-full">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search catalog..."
              className={`w-full pl-10 pr-3.5 py-2.5 text-sm border rounded-lg focus:outline-none ${
                isDarkTheme
                  ? 'bg-[#161920] border-neutral-800 text-white'
                  : 'bg-white border-neutral-200 text-[#111827]'
              }`}
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  selectedCategory === cat
                    ? 'bg-[#111827] text-white'
                    : isDarkTheme
                      ? 'bg-[#161920] text-neutral-300 hover:bg-neutral-800'
                      : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </section>

        {/* Product Catalog Grid */}
        {filteredProducts.length === 0 ? (
          <div className={`border rounded-2xl p-12 text-center ${cardBg}`}>
            <Package className="w-10 h-10 text-neutral-400 mx-auto mb-3" />
            <h2 className="text-base font-bold">No products available</h2>
            <p className={`text-sm mt-1 ${mutedText}`}>
              {products.length === 0
                ? 'This store has not published any products yet.'
                : 'No products matched your search or selected category.'}
            </p>
          </div>
        ) : (
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProducts.map((product) => {
              const cover = product.images[0]?.image_url;
              const activePrice = getItemUnitPrice(product, null);
              const outOfStock = product.stock_quantity < 1;

              return (
                <article
                  key={product.id}
                  className={`border rounded-2xl overflow-hidden flex flex-col transition-transform duration-150 hover:-translate-y-0.5 ${cardBg}`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setDetailProduct(product);
                      setDetailImageIdx(0);
                      setSelectedVariant(product.variants[0] || null);
                    }}
                    className="aspect-[4/3] w-full bg-neutral-100 overflow-hidden block text-left"
                  >
                    {cover ? (
                      <img
                        src={cover}
                        alt={product.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-neutral-400">
                        <Package className="w-10 h-10" />
                      </div>
                    )}
                  </button>

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <p className={`text-xs ${mutedText}`}>
                        {product.category} · {outOfStock ? 'Out of stock' : `${product.stock_quantity} in stock`}
                      </p>
                      <h3
                        onClick={() => {
                          setDetailProduct(product);
                          setDetailImageIdx(0);
                          setSelectedVariant(product.variants[0] || null);
                        }}
                        className="text-base font-semibold mt-1 cursor-pointer hover:underline"
                      >
                        {product.title}
                      </h3>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <div className="tabular-nums">
                        <span className="text-base font-bold">
                          {formatMoney(activePrice, store.currency)}
                        </span>
                        {product.discount_price !== null && product.discount_price < product.price && (
                          <span className={`text-xs line-through ml-2 ${mutedText}`}>
                            {formatMoney(product.price, store.currency)}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={outOfStock}
                        onClick={() => addToCart(product, product.variants[0] || null, 1)}
                        style={outOfStock ? undefined : accentStyle}
                        className="px-3.5 py-2 text-xs font-semibold text-white rounded-lg disabled:bg-neutral-300 disabled:text-neutral-600 transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
                      >
                        {outOfStock ? 'Sold Out' : 'Add to Cart'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </main>

      {/* Store Footer */}
      <footer className={`border-t py-8 mt-12 ${isDarkTheme ? 'border-neutral-800' : 'border-neutral-200'}`}>
        <div className={`max-w-[1280px] mx-auto px-6 flex flex-wrap items-center justify-between gap-4 text-xs ${mutedText}`}>
          <div>
            <span className="font-semibold">{store.name}</span>
            {store.contact_phone && <span> · {store.contact_phone}</span>}
            {store.contact_email && <span> · {store.contact_email}</span>}
          </div>
          <span>Powered by SELLIFY</span>
        </div>
      </footer>

      {/* Product Detail Modal */}
      {detailProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 overflow-y-auto">
          <div className={`border rounded-2xl max-w-3xl w-full overflow-hidden shadow-2xl ${cardBg}`}>
            <div className="grid md:grid-cols-2">
              <div className="bg-neutral-100 flex flex-col">
                <div className="aspect-square w-full overflow-hidden">
                  {detailProduct.images[detailImageIdx]?.image_url ? (
                    <img
                      src={detailProduct.images[detailImageIdx].image_url}
                      alt={detailProduct.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-neutral-400">
                      <Package className="w-12 h-12" />
                    </div>
                  )}
                </div>
                {detailProduct.images.length > 1 && (
                  <div className="flex gap-2 p-3 overflow-x-auto bg-white border-t border-neutral-200">
                    {detailProduct.images.map((img, idx) => (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => setDetailImageIdx(idx)}
                        className={`w-14 h-14 rounded-lg overflow-hidden border-2 shrink-0 ${
                          detailImageIdx === idx ? 'border-[#111827]' : 'border-transparent'
                        }`}
                      >
                        <img
                          src={img.image_url}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-6 flex flex-col justify-between gap-6">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className={`text-xs ${mutedText}`}>{detailProduct.category}</p>
                      <h2 className="text-xl font-bold mt-1">{detailProduct.title}</h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDetailProduct(null)}
                      className="p-1.5 text-neutral-400 hover:text-neutral-700 rounded-lg"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="mt-3 tabular-nums flex items-baseline gap-2">
                    <span className="text-2xl font-bold">
                      {formatMoney(getItemUnitPrice(detailProduct, selectedVariant), store.currency)}
                    </span>
                    {detailProduct.discount_price !== null &&
                      detailProduct.discount_price < detailProduct.price && (
                        <span className={`text-sm line-through ${mutedText}`}>
                          {formatMoney(detailProduct.price, store.currency)}
                        </span>
                      )}
                  </div>

                  {detailProduct.description && (
                    <p className={`mt-4 text-sm leading-relaxed ${mutedText}`}>
                      {detailProduct.description}
                    </p>
                  )}

                  {detailProduct.variants.length > 0 && (
                    <div className="mt-5">
                      <p className="text-xs font-semibold mb-2">Select Option</p>
                      <div className="flex flex-wrap gap-2">
                        {detailProduct.variants.map((v) => (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => setSelectedVariant(v)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                              selectedVariant?.id === v.id
                                ? 'bg-[#111827] text-white border-[#111827]'
                                : 'border-neutral-300 hover:border-neutral-500'
                            }`}
                          >
                            {v.variant_name}: {v.variant_value}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={detailProduct.stock_quantity < 1}
                  onClick={() => {
                    addToCart(detailProduct, selectedVariant, 1);
                    setDetailProduct(null);
                  }}
                  style={detailProduct.stock_quantity < 1 ? undefined : accentStyle}
                  className="w-full py-3 px-4 text-sm font-semibold text-white rounded-xl disabled:bg-neutral-300 disabled:text-neutral-600"
                >
                  {detailProduct.stock_quantity < 1 ? 'Out of Stock' : 'Add to Cart'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Slide-over Cart & Checkout Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50">
          <div className="bg-white text-[#111827] w-full max-w-md h-full flex flex-col shadow-2xl">
            <div className="px-6 py-4 border-b border-neutral-200 flex items-center justify-between">
              <h2 className="text-base font-bold">
                {checkoutStep === 'cart' && `Shopping Cart (${totalItems})`}
                {checkoutStep === 'checkout' && 'Cash on Delivery Checkout'}
                {checkoutStep === 'confirmed' && 'Order Confirmed'}
              </h2>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="p-1.5 text-neutral-400 hover:text-neutral-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              {checkoutStep === 'confirmed' && receipt ? (
                <div className="space-y-5">
                  <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 text-center">
                    <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto mb-2" />
                    <h3 className="text-lg font-bold text-neutral-900">
                      Thank you! Order {receipt.orderNumber}
                    </h3>
                    <p className="text-xs text-neutral-600 mt-1">
                      Saved to {receipt.storeName} · {receipt.paymentMethod}
                    </p>
                  </div>

                  <div className="border border-neutral-200 rounded-xl divide-y divide-neutral-100 text-sm">
                    {receipt.items.map((it, idx) => (
                      <div key={idx} className="p-3 flex justify-between gap-2">
                        <div>
                          <p className="font-medium text-neutral-900">{it.productTitle}</p>
                          <p className="text-xs text-neutral-500">
                            {it.variantLabel ? `${it.variantLabel} · ` : ''}Qty {it.quantity}
                          </p>
                        </div>
                        <span className="font-semibold tabular-nums">
                          {formatMoney(it.totalPrice, receipt.currency)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-1.5 text-sm border-t border-neutral-200 pt-3">
                    <div className="flex justify-between text-neutral-600">
                      <span>Subtotal</span>
                      <span className="tabular-nums">
                        {formatMoney(receipt.subtotal, receipt.currency)}
                      </span>
                    </div>
                    <div className="flex justify-between text-neutral-600">
                      <span>Shipping</span>
                      <span className="tabular-nums">
                        {formatMoney(receipt.shippingFee, receipt.currency)}
                      </span>
                    </div>
                    <div className="flex justify-between font-bold text-base pt-1">
                      <span>Total Due on Delivery</span>
                      <span className="tabular-nums">
                        {formatMoney(receipt.totalAmount, receipt.currency)}
                      </span>
                    </div>
                  </div>
                </div>
              ) : cart.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-12">
                  <ShoppingBag className="w-10 h-10 text-neutral-300 mb-3" />
                  <p className="text-sm font-semibold text-neutral-800">Your cart is empty</p>
                  <p className="text-xs text-neutral-500 mt-1">
                    Add products from the catalog to start checkout.
                  </p>
                </div>
              ) : checkoutStep === 'cart' ? (
                <div className="space-y-4">
                  {cart.map((item, idx) => {
                    const priceEach = getItemUnitPrice(item.product, item.variant);
                    return (
                      <div
                        key={`${item.product.id}-${item.variant?.id || 'base'}`}
                        className="flex gap-3 pb-4 border-b border-neutral-100"
                      >
                        <div className="w-16 h-16 rounded-lg bg-neutral-100 overflow-hidden shrink-0">
                          {item.product.images[0]?.image_url ? (
                            <img
                              src={item.product.images[0].image_url}
                              alt={item.product.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-neutral-400">
                              <Package className="w-5 h-5" />
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold truncate">{item.product.title}</p>
                          {item.variant && (
                            <p className="text-xs text-neutral-500">
                              {item.variant.variant_name}: {item.variant.variant_value}
                            </p>
                          )}
                          <p className="text-xs font-medium text-neutral-700 mt-1 tabular-nums">
                            {formatMoney(priceEach, store.currency)}
                          </p>
                          <div className="flex items-center justify-between mt-2">
                            <div className="inline-flex items-center border border-neutral-200 rounded-lg">
                              <button
                                type="button"
                                onClick={() => updateCartQty(idx, -1)}
                                className="p-1.5 text-neutral-600 hover:text-[#111827]"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="px-2.5 text-xs font-semibold tabular-nums">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateCartQty(idx, 1)}
                                className="p-1.5 text-neutral-600 hover:text-[#111827]"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => updateCartQty(idx, -item.quantity)}
                              className="p-1.5 text-neutral-400 hover:text-red-600"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <form id="cod-checkout-form" onSubmit={handlePlaceOrder} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Your full name"
                      className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 mb-1">
                      Phone Number *
                    </label>
                    <input
                      type="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="+92 300 0000000"
                      className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 mb-1">
                      Email (optional)
                    </label>
                    <input
                      type="email"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 mb-1">
                      Delivery Address *
                    </label>
                    <textarea
                      rows={3}
                      required
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="House, Street, City, Landmark"
                      className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 mb-1">
                      Delivery Notes (optional)
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Any special delivery instructions"
                      className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg"
                    />
                  </div>
                  <div className="bg-neutral-50 border border-neutral-200 rounded-xl p-3 text-xs text-neutral-700">
                    Payment Method: <strong>Cash on Delivery (COD)</strong>
                  </div>
                </form>
              )}
            </div>

            {cart.length > 0 && checkoutStep !== 'confirmed' && (
              <div className="p-6 border-t border-neutral-200 bg-neutral-50 space-y-4">
                <div className="space-y-1.5 text-sm">
                  <div className="flex justify-between text-neutral-600">
                    <span>Subtotal</span>
                    <span className="tabular-nums">{formatMoney(subtotal, store.currency)}</span>
                  </div>
                  <div className="flex justify-between text-neutral-600">
                    <span>Shipping</span>
                    <span className="tabular-nums">
                      {shippingFee === 0 ? 'Free' : formatMoney(shippingFee, store.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-base pt-1">
                    <span>Total</span>
                    <span className="tabular-nums">{formatMoney(totalAmount, store.currency)}</span>
                  </div>
                </div>

                {checkoutStep === 'cart' ? (
                  <button
                    type="button"
                    onClick={() => setCheckoutStep('checkout')}
                    style={accentStyle}
                    className="w-full py-3 px-4 text-sm font-semibold text-white rounded-xl hover:opacity-90"
                  >
                    Proceed to Checkout
                  </button>
                ) : (
                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      onClick={() => setCheckoutStep('cart')}
                      className="px-4 py-3 text-sm font-medium text-neutral-700 bg-neutral-200 rounded-xl"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      form="cod-checkout-form"
                      disabled={submittingOrder}
                      style={accentStyle}
                      className="flex-1 py-3 px-4 text-sm font-semibold text-white rounded-xl hover:opacity-90 disabled:opacity-60"
                    >
                      {submittingOrder ? 'Placing Order...' : 'Confirm Cash on Delivery Order'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
