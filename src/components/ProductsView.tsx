import React, { useMemo, useState } from 'react';
import { Edit2, ImagePlus, Package, Plus, Search, Trash2, X } from 'lucide-react';
import { apiFetch, formatMoney, uploadImageFile } from '../lib/api';
import type { Product, Store } from '../types';

interface ProductsViewProps {
  stores: Store[];
  products: Product[];
  selectedStoreId: string;
  onRefresh: () => Promise<void>;
  onNavigateStores: () => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

interface VariantDraft {
  variantName: string;
  variantValue: string;
  priceAdjustment: string;
  stockQuantity: string;
}

export function ProductsView({
  stores,
  products,
  selectedStoreId,
  onRefresh,
  onNavigateStores,
  onToast,
}: ProductsViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  // Modal fields
  const [storeId, setStoreId] = useState(selectedStoreId || stores[0]?.id || '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [discountPrice, setDiscountPrice] = useState('');
  const [category, setCategory] = useState('General');
  const [stockQuantity, setStockQuantity] = useState('10');
  const [isAvailable, setIsAvailable] = useState(true);
  const [images, setImages] = useState<string[]>([]);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [variants, setVariants] = useState<VariantDraft[]>([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [saving, setSaving] = useState(false);

  const categories = useMemo(() => {
    const set = new Set<string>(['All']);
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (selectedStoreId && p.store_id !== selectedStoreId) return false;
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          p.title.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [products, selectedStoreId, categoryFilter, search]);

  const openAddModal = () => {
    setEditingProduct(null);
    setStoreId(selectedStoreId || stores[0]?.id || '');
    setTitle('');
    setDescription('');
    setPrice('');
    setDiscountPrice('');
    setCategory('General');
    setStockQuantity('10');
    setIsAvailable(true);
    setImages([]);
    setImageUrlInput('');
    setVariants([]);
    setModalOpen(true);
  };

  const openEditModal = (p: Product) => {
    setEditingProduct(p);
    setStoreId(p.store_id);
    setTitle(p.title);
    setDescription(p.description || '');
    setPrice(String(p.price));
    setDiscountPrice(p.discount_price !== null ? String(p.discount_price) : '');
    setCategory(p.category || 'General');
    setStockQuantity(String(p.stock_quantity));
    setIsAvailable(Boolean(p.is_available));
    setImages(p.images.map((img) => img.image_url));
    setImageUrlInput('');
    setVariants(
      p.variants.map((v) => ({
        variantName: v.variant_name,
        variantValue: v.variant_value,
        priceAdjustment: String(v.price_adjustment),
        stockQuantity: String(v.stock_quantity),
      }))
    );
    setModalOpen(true);
  };

  const handleImageFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 6);
    if (files.length === 0) return;
    setUploadingImages(true);
    try {
      const uploaded: string[] = [];
      for (const file of files) {
        const url = await uploadImageFile(file);
        uploaded.push(url);
      }
      setImages((prev) => [...prev, ...uploaded].slice(0, 8));
      onToast('success', `Uploaded ${uploaded.length} image(s).`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingImages(false);
    }
  };

  const handleAddVariantRow = () => {
    setVariants((prev) => [
      ...prev,
      { variantName: 'Size', variantValue: '', priceAdjustment: '0', stockQuantity: '5' },
    ]);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        storeId,
        title,
        description,
        price: Number(price),
        discountPrice: discountPrice === '' ? null : Number(discountPrice),
        category,
        stockQuantity: Number(stockQuantity),
        isAvailable,
        images,
        variants: variants
          .filter((v) => v.variantName.trim() && v.variantValue.trim())
          .map((v) => ({
            variantName: v.variantName.trim(),
            variantValue: v.variantValue.trim(),
            priceAdjustment: Number(v.priceAdjustment) || 0,
            stockQuantity: Number(v.stockQuantity) || 0,
          })),
      };

      if (editingProduct) {
        await apiFetch(`/api/merchant/products/${editingProduct.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        onToast('success', 'Product updated.');
      } else {
        await apiFetch('/api/merchant/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onToast('success', 'Product added to catalog.');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (product: Product) => {
    try {
      await apiFetch(`/api/merchant/products/${product.id}`, { method: 'DELETE' });
      onToast('success', `"${product.title}" removed.`);
      await onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to delete product.');
    }
  };

  if (stores.length === 0) {
    return (
      <div className="bg-white border border-neutral-200 rounded-2xl p-10 text-center">
        <Package className="w-10 h-10 text-neutral-400 mx-auto mb-3" />
        <h3 className="text-lg font-bold text-[#111827]">Create a store first</h3>
        <p className="text-sm text-neutral-500 mt-1 max-w-md mx-auto">
          Products belong to an online store. Create your store first before adding products.
        </p>
        <button
          type="button"
          onClick={onNavigateStores}
          className="mt-5 px-4 py-2.5 text-sm font-semibold text-white bg-[#111827] rounded-lg hover:bg-neutral-800"
        >
          Go to Store Setup
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#111827]">Products</h2>
          <p className="text-sm text-neutral-500">
            Manage catalog pricing, multi-image galleries, inventory stock, and size/color variants.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#111827] rounded-lg hover:bg-neutral-800 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Product
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white border border-neutral-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products by title or category..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-lg overflow-x-auto max-w-full">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === cat
                  ? 'bg-white text-[#111827] shadow-sm'
                  : 'text-neutral-600 hover:text-[#111827]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Product Table / Empty State */}
      {filteredProducts.length === 0 ? (
        <div className="bg-white border border-neutral-200 rounded-2xl p-12 text-center">
          <Package className="w-10 h-10 text-neutral-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-[#111827]">No products found</h3>
          <p className="text-sm text-neutral-500 mt-1">
            {products.length === 0
              ? 'Add your first product with images, variants, and stock quantity.'
              : 'Try clearing your search or selecting another category.'}
          </p>
          {products.length === 0 && (
            <button
              type="button"
              onClick={openAddModal}
              className="mt-4 px-4 py-2 text-sm font-semibold text-white bg-[#111827] rounded-lg hover:bg-neutral-800"
            >
              Add First Product
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium text-neutral-500">
                  <th className="py-3 px-5">Product</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Stock</th>
                  <th className="py-3 px-4 text-right">Price</th>
                  <th className="py-3 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 text-sm">
                {filteredProducts.map((p) => {
                  const thumb = p.images[0]?.image_url;
                  const curr = p.store_currency || 'USD';
                  return (
                    <tr key={p.id} className="hover:bg-neutral-50/70 transition-colors">
                      <td className="py-3 px-5">
                        <div className="flex items-center gap-3">
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={p.title}
                              referrerPolicy="no-referrer"
                              className="w-11 h-11 rounded-lg object-cover border border-neutral-200 shrink-0"
                            />
                          ) : (
                            <div className="w-11 h-11 rounded-lg bg-neutral-100 flex items-center justify-center shrink-0">
                              <Package className="w-5 h-5 text-neutral-400" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-[#111827] truncate max-w-[240px]">
                              {p.title}
                            </p>
                            <p className="text-xs text-neutral-500">
                              {p.variants.length > 0
                                ? `${p.variants.length} variant(s)`
                                : p.store_name || 'Standard'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-neutral-600">{p.category}</td>
                      <td className="py-3 px-4 text-xs font-medium">
                        <span className={p.is_available ? 'text-emerald-700' : 'text-neutral-500'}>
                          {p.is_available ? 'Available' : 'Hidden'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-neutral-800">
                        {p.stock_quantity}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        {p.discount_price !== null ? (
                          <div>
                            <span className="font-semibold text-[#111827]">
                              {formatMoney(p.discount_price, curr)}
                            </span>
                            <span className="text-xs text-neutral-400 line-through ml-1.5">
                              {formatMoney(p.price, curr)}
                            </span>
                          </div>
                        ) : (
                          <span className="font-semibold text-[#111827]">
                            {formatMoney(p.price, curr)}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="p-2 text-neutral-500 hover:text-[#111827] rounded-lg hover:bg-neutral-100"
                            aria-label={`Edit ${p.title}`}
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(p)}
                            className="p-2 text-neutral-500 hover:text-red-600 rounded-lg hover:bg-red-50"
                            aria-label={`Delete ${p.title}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="bg-white border border-neutral-200 rounded-2xl max-w-2xl w-full p-6 my-8 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-200 mb-5">
              <h3 className="text-lg font-bold text-[#111827]">
                {editingProduct ? 'Edit Product' : 'Add New Product'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-neutral-400 hover:text-neutral-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-5">
              <div className="grid sm:grid-cols-2 gap-4">
                {!editingProduct && stores.length > 1 && (
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-neutral-700 mb-1">Store *</label>
                    <select
                      value={storeId}
                      onChange={(e) => setStoreId(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg bg-white"
                    >
                      {stores.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-neutral-700 mb-1">
                    Product Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Heavyweight Cotton Overshirt"
                    className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-neutral-700 mb-1">
                    Description
                  </label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-neutral-700 mb-1">Price *</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm tabular-nums border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-neutral-700 mb-1">
                    Discount Price (optional)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={discountPrice}
                    onChange={(e) => setDiscountPrice(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm tabular-nums border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-neutral-700 mb-1">Category</label>
                  <input
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="Apparel, Electronics, Home..."
                    className="w-full px-3.5 py-2.5 text-sm border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-neutral-700 mb-1">
                    Stock Quantity *
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    value={stockQuantity}
                    onChange={(e) => setStockQuantity(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm tabular-nums border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#111827]"
                  />
                </div>
              </div>

              {/* Images */}
              <div>
                <label className="block text-sm font-medium text-neutral-700 mb-2">
                  Product Images (up to 8)
                </label>
                <div className="flex flex-wrap gap-3 mb-3">
                  {images.map((url, idx) => (
                    <div key={idx} className="relative w-20 h-20 rounded-lg overflow-hidden border border-neutral-200">
                      <img
                        src={url}
                        alt={`Product ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute top-1 right-1 bg-black/70 text-white rounded-full p-0.5 hover:bg-black"
                        aria-label="Remove image"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                  <label className="w-20 h-20 rounded-lg border border-dashed border-neutral-300 hover:border-neutral-400 flex flex-col items-center justify-center text-neutral-500 cursor-pointer transition-colors">
                    <ImagePlus className="w-5 h-5 mb-1" />
                    <span className="text-[11px]">{uploadingImages ? '...' : 'Upload'}</span>
                    <input
                      type="file"
                      multiple
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={handleImageFiles}
                      disabled={uploadingImages}
                    />
                  </label>
                </div>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={imageUrlInput}
                    onChange={(e) => setImageUrlInput(e.target.value)}
                    placeholder="Or paste an image URL (https://...)"
                    className="flex-1 px-3 py-2 text-xs border border-neutral-200 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (imageUrlInput.trim()) {
                        setImages((prev) => [...prev, imageUrlInput.trim()].slice(0, 8));
                        setImageUrlInput('');
                      }
                    }}
                    className="px-3 py-2 text-xs font-semibold bg-neutral-100 hover:bg-neutral-200 rounded-lg"
                  >
                    Add URL
                  </button>
                </div>
              </div>

              {/* Variants */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-sm font-medium text-neutral-700">
                    Variants (Size, Color, etc.)
                  </label>
                  <button
                    type="button"
                    onClick={handleAddVariantRow}
                    className="text-xs font-semibold text-[#111827] hover:underline"
                  >
                    + Add Variant
                  </button>
                </div>
                {variants.length > 0 && (
                  <div className="space-y-2">
                    {variants.map((v, idx) => (
                      <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                        <input
                          type="text"
                          placeholder="Option (Size)"
                          value={v.variantName}
                          onChange={(e) => {
                            const next = [...variants];
                            next[idx].variantName = e.target.value;
                            setVariants(next);
                          }}
                          className="col-span-3 px-2.5 py-2 text-xs border border-neutral-200 rounded-lg"
                        />
                        <input
                          type="text"
                          placeholder="Value (Medium)"
                          value={v.variantValue}
                          onChange={(e) => {
                            const next = [...variants];
                            next[idx].variantValue = e.target.value;
                            setVariants(next);
                          }}
                          className="col-span-4 px-2.5 py-2 text-xs border border-neutral-200 rounded-lg"
                        />
                        <input
                          type="number"
                          step="0.01"
                          placeholder="+/- Price"
                          value={v.priceAdjustment}
                          onChange={(e) => {
                            const next = [...variants];
                            next[idx].priceAdjustment = e.target.value;
                            setVariants(next);
                          }}
                          className="col-span-2 px-2.5 py-2 text-xs border border-neutral-200 rounded-lg tabular-nums"
                        />
                        <input
                          type="number"
                          placeholder="Stock"
                          value={v.stockQuantity}
                          onChange={(e) => {
                            const next = [...variants];
                            next[idx].stockQuantity = e.target.value;
                            setVariants(next);
                          }}
                          className="col-span-2 px-2.5 py-2 text-xs border border-neutral-200 rounded-lg tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
                          className="col-span-1 p-1.5 text-neutral-400 hover:text-red-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <label className="inline-flex items-center gap-2 text-sm font-medium text-neutral-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAvailable}
                  onChange={(e) => setIsAvailable(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#111827]"
                />
                Available for purchase on storefront
              </label>

              <div className="pt-4 border-t border-neutral-200 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-neutral-700 bg-neutral-100 rounded-lg hover:bg-neutral-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-semibold text-white bg-[#111827] rounded-lg hover:bg-neutral-800 disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editingProduct ? 'Update Product' : 'Save Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
