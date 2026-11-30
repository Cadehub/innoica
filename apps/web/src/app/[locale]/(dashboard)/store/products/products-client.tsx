'use client';

import React, { useState } from 'react';
import {
  Plus,
  Loader2,
  AlertCircle,
  Eye,
  EyeOff,
  Layers,
  Trash2,
  ChevronDown,
  ChevronUp,
  Edit2,
  Check,
  X,
  Package,
  Sparkles,
  ShoppingBag,
} from 'lucide-react';
import { ImageUploadButton } from '@/components/ui/image-upload-button';

export interface ProductVariantRow {
  id: string;
  product_id: string;
  title: string;
  sku?: string | null;
  price_xaf: number;
  stock_quantity: number;
  track_stock?: boolean;
  is_active: boolean;
}

export interface ProductRow {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  base_price_xaf: number;
  compare_at_price_xaf?: number | null;
  stock_quantity: number;
  track_stock: boolean;
  has_variants?: boolean;
  is_active: boolean;
  is_featured: boolean;
  images: string[];
  product_variants?: ProductVariantRow[];
}

const fcfa = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} FCFA`;

async function callApi(
  method: 'POST' | 'PATCH' | 'DELETE',
  payload?: Record<string, unknown>,
  params?: string
) {
  const url = params ? `/api/store/products?${params}` : '/api/store/products';
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: payload ? JSON.stringify(payload) : undefined,
  });
  const data = await res.json();
  if (!res.ok || !data.success) throw new Error(data.error || 'Opération impossible');
  return data;
}

// Multi-Image Manager for Product Galleries
function MultiImageManager({
  images,
  onChange,
  label = 'Photos du produit',
}: {
  images: string[];
  onChange: (imgs: string[]) => void;
  label?: string;
}) {
  const handleAddImage = (newUrl: string) => {
    if (!newUrl) return;
    if (!images.includes(newUrl)) {
      onChange([...images, newUrl]);
    }
  };

  const handleRemoveImage = (indexToRemove: number) => {
    onChange(images.filter((_, idx) => idx !== indexToRemove));
  };

  const handleSetPrimary = (indexToPrimary: number) => {
    if (indexToPrimary === 0) return;
    const selected = images[indexToPrimary];
    const filtered = images.filter((_, idx) => idx !== indexToPrimary);
    onChange([selected, ...filtered]);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between flex-wrap gap-1">
        <label className="text-[11px] font-semibold text-zinc-700">
          {label} ({images.length} photo{images.length > 1 ? 's' : ''})
        </label>
        {images.length > 0 && (
          <span className="text-[10px] text-zinc-400">
            La 1ère photo est la photo principale affichée en vitrine
          </span>
        )}
      </div>

      {/* Grid of existing images */}
      {images.length > 0 && (
        <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 p-2 rounded-xl bg-zinc-50 border border-zinc-200">
          {images.map((imgUrl, idx) => (
            <div
              key={idx}
              className={`group relative aspect-square rounded-lg overflow-hidden border ${
                idx === 0 ? 'border-[#25D366] ring-2 ring-[#25D366]/20' : 'border-zinc-200'
              } bg-white flex items-center justify-center`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imgUrl}
                alt={`Photo ${idx + 1}`}
                className="w-full h-full object-cover"
              />

              {idx === 0 && (
                <span className="absolute bottom-1 left-1 px-1 py-0.5 rounded text-[8px] font-black uppercase tracking-wider bg-[#25D366] text-white shadow-xs">
                  Principale
                </span>
              )}

              {/* Hover overlay with action buttons */}
              <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5 p-1">
                {idx !== 0 && (
                  <button
                    type="button"
                    onClick={() => handleSetPrimary(idx)}
                    className="p-1 rounded bg-white text-zinc-800 hover:text-emerald-600 transition-colors cursor-pointer"
                    title="Définir comme photo principale"
                  >
                    <Sparkles className="h-3 w-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleRemoveImage(idx)}
                  className="p-1 rounded bg-white text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                  title="Supprimer cette photo"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Upload button to add photos */}
      <div>
        <ImageUploadButton
          label={images.length === 0 ? 'Ajouter la photo principale' : 'Ajouter une photo supplémentaire'}
          value=""
          onChange={handleAddImage}
          placeholder="Téléverser une photo (JPG, PNG, WebP)"
        />
      </div>
    </div>
  );
}

export function ProductsClient({ initialProducts }: { initialProducts: ProductRow[] }) {
  const [products, setProducts] = useState<ProductRow[]>(initialProducts);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Form states for creation
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [comparePrice, setComparePrice] = useState('');
  const [stock, setStock] = useState('10');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [enableVariants, setEnableVariants] = useState(false);
  const [variantsList, setVariantsList] = useState<Array<{ title: string; priceXaf: number; stockQuantity: number }>>([]);
  const [newVarTitle, setNewVarTitle] = useState('');
  const [newVarPrice, setNewVarPrice] = useState('');
  const [newVarStock, setNewVarStock] = useState('10');

  // Edit Modal states
  const [editingProduct, setEditingProduct] = useState<ProductRow | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editComparePrice, setEditComparePrice] = useState('');
  const [editStock, setEditStock] = useState('0');
  const [editDescription, setEditDescription] = useState('');
  const [editImageUrl, setEditImageUrl] = useState('');
  const [editImages, setEditImages] = useState<string[]>([]);
  const [editIsFeatured, setEditIsFeatured] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete confirmation
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Expanded product ID for managing existing variants
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [inlineVarTitle, setInlineVarTitle] = useState('');
  const [inlineVarPrice, setInlineVarPrice] = useState('');
  const [inlineVarStock, setInlineVarStock] = useState('10');
  const [addingInlineVar, setAddingInlineVar] = useState(false);

  const showFeedback = (msg: string, isErr = false) => {
    if (isErr) {
      setError(msg);
      setTimeout(() => setError(null), 5000);
    } else {
      setSuccess(msg);
      setTimeout(() => setSuccess(null), 3000);
    }
  };

  const addVariantDraft = () => {
    if (!newVarTitle.trim()) return;
    const p = Number(newVarPrice || price || '0');
    const s = Number(newVarStock || '0');
    setVariantsList((prev) => [
      ...prev,
      { title: newVarTitle.trim(), priceXaf: p, stockQuantity: s },
    ]);
    setNewVarTitle('');
    setNewVarPrice('');
  };

  const removeVariantDraft = (index: number) => {
    setVariantsList((prev) => prev.filter((_, i) => i !== index));
  };

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const priceNum = Number(price);
    const stockNum = Number(stock);
    const compareNum = comparePrice ? Number(comparePrice) : null;

    if (!Number.isInteger(priceNum) || priceNum < 0) {
      showFeedback('Le prix de base doit être un entier positif en FCFA.', true);
      return;
    }
    if (!Number.isInteger(stockNum) || stockNum < 0) {
      showFeedback('Le stock doit être un entier positif.', true);
      return;
    }
    setCreating(true);
    try {
      const res = await callApi('POST', {
        title: title.trim(),
        description: description.trim() || null,
        basePriceXaf: priceNum,
        compareAtPriceXaf: compareNum,
        stockQuantity: stockNum,
        trackStock: true,
        imageUrl: images[0] || imageUrl.trim() || null,
        images: images.length > 0 ? images : imageUrl.trim() ? [imageUrl.trim()] : [],
        variants: enableVariants && variantsList.length > 0 ? variantsList : undefined,
      });

      const created = res.product as ProductRow;
      let finalVariants: ProductVariantRow[] = [];
      if (enableVariants && variantsList.length > 0) {
        const vRes = await fetch(`/api/store/products/${created.id}/variants`);
        const vJson = await vRes.json();
        if (vJson.success) finalVariants = vJson.variants;
      }

      setProducts((prev) => [{ ...created, product_variants: finalVariants }, ...prev]);
      setTitle('');
      setPrice('');
      setComparePrice('');
      setStock('10');
      setDescription('');
      setImageUrl('');
      setImages([]);
      setEnableVariants(false);
      setVariantsList([]);
      showFeedback('Produit ajouté avec succès au catalogue !');
    } catch (err: any) {
      showFeedback(err.message, true);
    } finally {
      setCreating(false);
    }
  }

  async function patch(id: string, changes: Record<string, unknown>) {
    setBusyId(id);
    setError(null);
    try {
      const res = await callApi('PATCH', { productId: id, ...changes });
      const updated = res.product as ProductRow;
      setProducts((prev) => prev.map((p) => (p.id === id ? { ...p, ...updated } : p)));
    } catch (err: any) {
      showFeedback(err.message, true);
    } finally {
      setBusyId(null);
    }
  }

  // Quick Stock Toggle: 1-click stock change
  async function handleQuickStockToggle(product: ProductRow) {
    const isOutOfStock = product.stock_quantity <= 0;
    const newStock = isOutOfStock ? 10 : 0;
    await patch(product.id, { stockQuantity: newStock, trackStock: true });
    showFeedback(
      newStock > 0
        ? `Stock réapprovisionné (10 unités) pour ${product.title}`
        : `Produit marqué en rupture de stock : ${product.title}`
    );
  }

  // Quick Stock Step (+1, -1)
  async function handleQuickStockAdjust(product: ProductRow, delta: number) {
    const current = product.stock_quantity ?? 0;
    const next = Math.max(0, current + delta);
    if (next !== current) {
      await patch(product.id, { stockQuantity: next, trackStock: true });
    }
  }

  // Open Edit Modal
  function openEditModal(product: ProductRow) {
    setEditingProduct(product);
    setEditTitle(product.title);
    setEditPrice(String(product.base_price_xaf));
    setEditComparePrice(product.compare_at_price_xaf ? String(product.compare_at_price_xaf) : '');
    setEditStock(String(product.stock_quantity));
    setEditDescription(product.description || '');
    setEditImageUrl(product.images?.[0] || '');
    setEditImages(product.images || []);
    setEditIsFeatured(product.is_featured ?? false);
  }

  // Save Edit Modal
  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingProduct) return;

    const pNum = Number(editPrice);
    const sNum = Number(editStock);
    const compNum = editComparePrice ? Number(editComparePrice) : null;

    if (!Number.isInteger(pNum) || pNum < 0) {
      showFeedback('Le prix de base doit être un entier positif.', true);
      return;
    }
    if (!Number.isInteger(sNum) || sNum < 0) {
      showFeedback('Le stock doit être un entier positif.', true);
      return;
    }

    setSavingEdit(true);
    try {
      const res = await callApi('PATCH', {
        productId: editingProduct.id,
        title: editTitle.trim(),
        description: editDescription.trim() || null,
        basePriceXaf: pNum,
        compareAtPriceXaf: compNum,
        stockQuantity: sNum,
        trackStock: true,
        imageUrl: editImages[0] || editImageUrl.trim() || null,
        images: editImages.length > 0 ? editImages : editImageUrl.trim() ? [editImageUrl.trim()] : [],
        isFeatured: editIsFeatured,
      });

      const updated = res.product as ProductRow;
      setProducts((prev) =>
        prev.map((p) => (p.id === editingProduct.id ? { ...p, ...updated } : p))
      );
      setEditingProduct(null);
      showFeedback('Article modifié avec succès.');
    } catch (err: any) {
      showFeedback(err.message, true);
    } finally {
      setSavingEdit(false);
    }
  }

  // Delete Product
  async function handleDeleteProduct(productId: string) {
    setBusyId(productId);
    try {
      await callApi('DELETE', undefined, `id=${productId}`);
      setProducts((prev) => prev.filter((p) => p.id !== productId));
      setDeletingId(null);
      showFeedback('Produit retiré du catalogue.');
    } catch (err: any) {
      showFeedback(err.message, true);
    } finally {
      setBusyId(null);
    }
  }

  async function handleAddVariantToProduct(productId: string) {
    if (!inlineVarTitle.trim()) return;
    const p = Number(inlineVarPrice);
    const s = Number(inlineVarStock);
    if (!Number.isInteger(p) || p < 0) {
      showFeedback('Prix de la variante invalide.', true);
      return;
    }
    setAddingInlineVar(true);
    try {
      const res = await fetch(`/api/store/products/${productId}/variants`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: inlineVarTitle.trim(),
          priceXaf: p,
          stockQuantity: s >= 0 ? s : 0,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Erreur');

      setProducts((prev) =>
        prev.map((prod) => {
          if (prod.id !== productId) return prod;
          const updatedVars = [...(prod.product_variants || []), data.variant];
          return {
            ...prod,
            has_variants: true,
            product_variants: updatedVars,
          };
        })
      );
      setInlineVarTitle('');
      setInlineVarPrice('');
      setInlineVarStock('10');
      showFeedback('Variante ajoutée.');
    } catch (err: any) {
      showFeedback(err.message, true);
    } finally {
      setAddingInlineVar(false);
    }
  }

  async function handleDeleteVariant(productId: string, variantId: string) {
    try {
      const res = await fetch(`/api/store/products/${productId}/variants?variantId=${variantId}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Erreur');

      setProducts((prev) =>
        prev.map((prod) => {
          if (prod.id !== productId) return prod;
          const updatedVars = (prod.product_variants || []).filter((v) => v.id !== variantId);
          return {
            ...prod,
            has_variants: updatedVars.length > 0,
            product_variants: updatedVars,
          };
        })
      );
    } catch (err: any) {
      showFeedback(err.message, true);
    }
  }

  const inputCls =
    'w-full px-3.5 py-2 text-xs rounded-xl border border-zinc-200 bg-white text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900 focus:border-transparent transition-shadow';

  return (
    <div className="space-y-6 antialiased max-w-7xl mx-auto w-full">
      {/* Toast Feedback */}
      {success && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2 animate-fade-in shadow-2xs">
          <Check className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{success}</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2 animate-fade-in shadow-2xs">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Product Creation Card */}
      <form onSubmit={handleCreate} className="p-5 sm:p-6 rounded-2xl bg-white border border-zinc-200 shadow-2xs space-y-4">
        <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
          <div>
            <h2 className="text-sm font-bold text-zinc-900">Ajouter un produit</h2>
            <p className="text-xs text-zinc-500">Ajoutez un article avec photo, prix en FCFA et stock disponible.</p>
          </div>
          <button
            type="button"
            onClick={() => setEnableVariants((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
              enableVariants
                ? 'bg-zinc-900 text-white border-zinc-900'
                : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>{enableVariants ? 'Variantes activées' : 'Gérer variantes'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-zinc-700 mb-1">Nom de l'article *</label>
            <input
              className={inputCls}
              required
              placeholder="Ex: Chaussure Sport Air Max"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={120}
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-zinc-700 mb-1">Prix de vente (FCFA) *</label>
            <input
              className={inputCls}
              required
              inputMode="numeric"
              placeholder="Ex: 15000"
              value={price}
              onChange={(e) => setPrice(e.target.value.replace(/[^0-9]/g, ''))}
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-zinc-700 mb-1">Prix barré (optionnel)</label>
            <input
              className={inputCls}
              inputMode="numeric"
              placeholder="Ex: 20000"
              value={comparePrice}
              onChange={(e) => setComparePrice(e.target.value.replace(/[^0-9]/g, ''))}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-zinc-700 mb-1">Description (utilisée par l'agent WhatsApp)</label>
            <textarea
              className={inputCls}
              rows={2}
              placeholder="Détails du produit, caractéristiques, tailles disponibles..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={2000}
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-zinc-700 mb-1">Stock initial *</label>
            <input
              className={inputCls}
              required
              inputMode="numeric"
              placeholder="Ex: 15"
              value={stock}
              onChange={(e) => setStock(e.target.value.replace(/[^0-9]/g, ''))}
            />
          </div>
        </div>

        {/* Multi-Image Upload Component */}
        <div className="pt-1">
          <MultiImageManager
            images={images}
            onChange={(imgs) => {
              setImages(imgs);
              setImageUrl(imgs[0] || '');
            }}
          />
        </div>

        {/* Variants Builder when creating */}
        {enableVariants && (
          <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200/80 space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold text-zinc-800">
              <span>Variantes (Tailles, Couleurs, Modèles)</span>
              <span className="text-[11px] text-zinc-500 font-normal">{variantsList.length} variante(s)</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
              <div className="sm:col-span-2">
                <input
                  className={inputCls}
                  placeholder="Intitulé (ex: Noir / 42, 128 Go)"
                  value={newVarTitle}
                  onChange={(e) => setNewVarTitle(e.target.value)}
                />
              </div>
              <div>
                <input
                  className={inputCls}
                  inputMode="numeric"
                  placeholder="Prix FCFA"
                  value={newVarPrice}
                  onChange={(e) => setNewVarPrice(e.target.value.replace(/[^0-9]/g, ''))}
                />
              </div>
              <div className="flex gap-2">
                <input
                  className={inputCls}
                  inputMode="numeric"
                  placeholder="Stock"
                  value={newVarStock}
                  onChange={(e) => setNewVarStock(e.target.value.replace(/[^0-9]/g, ''))}
                />
                <button
                  type="button"
                  onClick={addVariantDraft}
                  className="px-3 py-2 rounded-xl bg-zinc-900 text-white text-xs font-medium hover:bg-zinc-800 cursor-pointer shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {variantsList.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {variantsList.map((v, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-zinc-200 text-xs text-zinc-700 shadow-2xs"
                  >
                    <span className="font-medium">{v.title}</span>
                    <span className="text-zinc-400 font-mono">({fcfa(v.priceXaf)} - stock: {v.stockQuantity})</span>
                    <button
                      type="button"
                      onClick={() => removeVariantDraft(idx)}
                      className="text-zinc-400 hover:text-rose-600 p-0.5 rounded cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-bold hover:bg-zinc-800 shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
          >
            {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            <span>Ajouter au catalogue</span>
          </button>
        </div>
      </form>

      {/* Products Table Card */}
      <div className="rounded-2xl bg-white border border-zinc-200 shadow-2xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-zinc-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4 text-zinc-500" />
            <h2 className="text-sm font-bold text-zinc-900">Articles du catalogue</h2>
            <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-mono font-medium text-zinc-700">
              {products.length}
            </span>
          </div>
        </div>

        {products.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <Package className="h-8 w-8 text-zinc-300 mx-auto" />
            <p className="text-xs text-zinc-500">Aucun produit dans votre catalogue.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-zinc-400 border-b border-zinc-100 bg-zinc-50/60 uppercase tracking-wider text-[10px]">
                  <th className="px-4 py-3 font-semibold">Article</th>
                  <th className="px-4 py-3 font-semibold">Prix FCFA</th>
                  <th className="px-4 py-3 font-semibold">Gestion du Stock</th>
                  <th className="px-4 py-3 font-semibold">Variantes</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {products.map((p) => {
                  const vars = p.product_variants || [];
                  const isExpanded = expandedId === p.id;
                  const isOut = p.stock_quantity <= 0;
                  const firstImg = p.images?.[0];

                  return (
                    <React.Fragment key={p.id}>
                      <tr className="hover:bg-zinc-50/70 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <div className="relative h-10 w-10 rounded-lg bg-zinc-100 border border-zinc-200 overflow-hidden flex items-center justify-center shrink-0">
                              {firstImg ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={firstImg} alt={p.title} className="w-full h-full object-cover" />
                              ) : (
                                <ShoppingBag className="h-4 w-4 text-zinc-300" />
                              )}
                              {p.images && p.images.length > 1 && (
                                <span className="absolute bottom-0 right-0 bg-black/75 text-white font-mono text-[8px] font-bold px-1 rounded-tl">
                                  +{p.images.length - 1}
                                </span>
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-zinc-900 truncate max-w-xs">{p.title}</p>
                              <p className="text-[10px] text-zinc-400 font-mono truncate">{p.slug}</p>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="font-bold font-mono text-zinc-900">{fcfa(p.base_price_xaf)}</span>
                          {p.compare_at_price_xaf && (
                            <span className="ml-1.5 text-[10px] text-zinc-400 line-through font-mono">
                              {fcfa(p.compare_at_price_xaf)}
                            </span>
                          )}
                        </td>

                        {/* Quick Stock Toggle (1 click toggle + adjusters) */}
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleQuickStockToggle(p)}
                              title={isOut ? 'Cliquer pour remettre en stock (10 unités)' : 'Cliquer pour marquer en rupture'}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer shadow-2xs ${
                                isOut
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                                  : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  isOut ? 'bg-rose-500' : 'bg-emerald-500'
                                }`}
                              />
                              <span>{isOut ? 'Rupture' : `En stock (${p.stock_quantity})`}</span>
                            </button>

                            <div className="inline-flex items-center border border-zinc-200 rounded-lg overflow-hidden bg-white">
                              <button
                                type="button"
                                onClick={() => handleQuickStockAdjust(p, -1)}
                                className="px-2 py-0.5 text-xs text-zinc-600 hover:bg-zinc-100 cursor-pointer"
                                title="-1 unité"
                              >
                                -
                              </button>
                              <span className="px-2 py-0.5 text-[11px] font-mono text-zinc-800 font-bold">
                                {p.stock_quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleQuickStockAdjust(p, 1)}
                                className="px-2 py-0.5 text-xs text-zinc-600 hover:bg-zinc-100 cursor-pointer"
                                title="+1 unité"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : p.id)}
                            className="inline-flex items-center gap-1 text-xs text-zinc-700 hover:text-zinc-950 font-medium cursor-pointer"
                          >
                            <Layers className="h-3.5 w-3.5 text-zinc-400" />
                            <span>{vars.length > 0 ? `${vars.length} opt.` : 'Gérer'}</span>
                            {isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                          </button>
                        </td>

                        {/* Actions: Edit, Toggle Active, Delete */}
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              className="p-1.5 rounded-lg border border-zinc-200 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 transition-colors cursor-pointer"
                              title="Modifier l'article"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>

                            <button
                              type="button"
                              disabled={busyId === p.id}
                              onClick={() => patch(p.id, { isActive: !p.is_active })}
                              className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                                p.is_active
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                                  : 'bg-zinc-50 border-zinc-200 text-zinc-400 hover:bg-zinc-100'
                              }`}
                              title={p.is_active ? 'Article en ligne (cliquer pour masquer)' : 'Article masqué (cliquer pour activer)'}
                            >
                              {p.is_active ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                            </button>

                            <button
                              type="button"
                              onClick={() => setDeletingId(p.id)}
                              className="p-1.5 rounded-lg border border-zinc-200 text-zinc-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer"
                              title="Supprimer définitivement"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Expanded Variants Row */}
                      {isExpanded && (
                        <tr className="bg-zinc-50/80 border-b border-zinc-200">
                          <td colSpan={5} className="px-4 py-3 space-y-3">
                            <div className="flex items-center justify-between text-xs font-semibold text-zinc-800">
                              <span>Variantes de : {p.title}</span>
                              <span className="text-[11px] text-zinc-500 font-normal">
                                Tailles, couleurs et déclinaisons associées.
                              </span>
                            </div>

                            {vars.length > 0 ? (
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                {vars.map((v) => (
                                  <div
                                    key={v.id}
                                    className="p-2.5 rounded-xl bg-white border border-zinc-200 text-xs flex items-center justify-between gap-2 shadow-2xs"
                                  >
                                    <div className="min-w-0">
                                      <p className="font-semibold text-zinc-900 truncate">{v.title}</p>
                                      <p className="text-[11px] text-zinc-500 font-mono">
                                        {fcfa(v.price_xaf)} • Stock: {v.stock_quantity}
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteVariant(p.id, v.id)}
                                      className="text-zinc-400 hover:text-rose-600 p-1 rounded-md hover:bg-zinc-100 cursor-pointer"
                                      title="Supprimer"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p className="text-xs text-zinc-400 italic">Aucune variante configurée.</p>
                            )}

                            {/* Inline Add Variant */}
                            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-zinc-200/60">
                              <input
                                className="w-48 px-3 py-1.5 text-xs rounded-xl border border-zinc-200 bg-white"
                                placeholder="Intitulé (ex: Noir / 42)"
                                value={inlineVarTitle}
                                onChange={(e) => setInlineVarTitle(e.target.value)}
                              />
                              <input
                                className="w-28 px-3 py-1.5 text-xs rounded-xl border border-zinc-200 bg-white"
                                inputMode="numeric"
                                placeholder="Prix FCFA"
                                value={inlineVarPrice}
                                onChange={(e) => setInlineVarPrice(e.target.value.replace(/[^0-9]/g, ''))}
                              />
                              <input
                                className="w-24 px-3 py-1.5 text-xs rounded-xl border border-zinc-200 bg-white"
                                inputMode="numeric"
                                placeholder="Stock"
                                value={inlineVarStock}
                                onChange={(e) => setInlineVarStock(e.target.value.replace(/[^0-9]/g, ''))}
                              />
                              <button
                                type="button"
                                disabled={addingInlineVar}
                                onClick={() => handleAddVariantToProduct(p.id)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                              >
                                {addingInlineVar ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Plus className="h-3.5 w-3.5" />
                                )}
                                <span>Ajouter variante</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit Product Modal */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 bg-zinc-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-zinc-200 shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4 animate-scale-in">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <h3 className="text-sm font-bold text-zinc-900">Modifier l'article</h3>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 mb-1">Nom de l'article *</label>
                <input
                  className={inputCls}
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-700 mb-1">Prix de vente (FCFA) *</label>
                  <input
                    className={inputCls}
                    required
                    inputMode="numeric"
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value.replace(/[^0-9]/g, ''))}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-700 mb-1">Prix barré</label>
                  <input
                    className={inputCls}
                    inputMode="numeric"
                    placeholder="Ex: 20000"
                    value={editComparePrice}
                    onChange={(e) => setEditComparePrice(e.target.value.replace(/[^0-9]/g, ''))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-700 mb-1">Stock disponible *</label>
                  <input
                    className={inputCls}
                    required
                    inputMode="numeric"
                    value={editStock}
                    onChange={(e) => setEditStock(e.target.value.replace(/[^0-9]/g, ''))}
                  />
                </div>
                <div className="flex items-center pt-5">
                  <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold text-zinc-700">
                    <input
                      type="checkbox"
                      checked={editIsFeatured}
                      onChange={(e) => setEditIsFeatured(e.target.checked)}
                      className="rounded border-zinc-300 text-zinc-900 focus:ring-0"
                    />
                    <span>Mettre en avant</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 mb-1">Description</label>
                <textarea
                  className={inputCls}
                  rows={3}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                />
              </div>

              <div>
                <MultiImageManager
                  label="Photos de l'article"
                  images={editImages}
                  onChange={(imgs) => {
                    setEditImages(imgs);
                    setEditImageUrl(imgs[0] || '');
                  }}
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-100">
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-600 hover:bg-zinc-100 cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-900 text-white text-xs font-bold hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                >
                  {savingEdit ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  <span>Enregistrer les modifications</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      {deletingId && (
        <div className="fixed inset-0 z-50 bg-zinc-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-zinc-200 p-5 max-w-sm w-full space-y-4 animate-scale-in">
            <h3 className="text-sm font-bold text-zinc-900">Confirmer la suppression</h3>
            <p className="text-xs text-zinc-500 leading-relaxed">
              Êtes-vous sûr de vouloir supprimer cet article du catalogue ? Cette action est irréversible.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingId(null)}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-zinc-600 hover:bg-zinc-100 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => handleDeleteProduct(deletingId)}
                className="px-3.5 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
              >
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
