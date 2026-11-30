'use client';

import React, { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Sparkles,
  Upload,
  X,
  FileText,
  Loader2,
  Check,
  AlertCircle,
  ExternalLink,
  Plus,
  Trash2,
  Image as ImageIcon,
  DollarSign,
  Truck,
  Layers,
  ShoppingBag,
  Store,
  ChevronRight,
  ArrowLeft,
  Settings,
} from 'lucide-react';
import type { GeneratedStorePayload } from '@/app/api/store/ai-generate/route';

interface AiStoreGeneratorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (storeSlug: string, publicUrl: string) => void;
}

const SAMPLE_PROMPTS = [
  {
    label: 'Restaurant Africain & Grillades',
    text: 'Restaurant Le Terroir à Yaoundé Bastos. Nous proposons du poisson braisé, ndolé crevettes, poulet DG, plantains frits et jus d’ananas naturel. Livraison express à Bastos et Omnisport.',
  },
  {
    label: 'Smartphones & High-Tech',
    text: 'Boutique TechPlus à Douala Akwa. Vente de smartphones récents, écouteurs sans fil, chargeurs rapides 65W et montres connectées avec garantie 12 mois. Retrait à Akwa et livraison Cameroun.',
  },
  {
    label: 'Mode & Prêt-à-Porter',
    text: 'Boutique Élégance Cameroun. Vêtements femmes et hommes, robes de soirée, chemises en lin, costumes sur mesure et accessoires en cuir véritable. Expédition rapide Douala et Yaoundé.',
  },
  {
    label: 'Pâtisserie & Salon de Thé',
    text: 'Pâtisserie Douceur Gourmande à Bonanjo. Gâteaux d’anniversaire personnalisés, viennoiseries chaudes, macarons assortis, cafés et smoothies frais pressés le matin.',
  },
];

const PRESET_COLORS = [
  { label: 'Vert Émeraude', hex: '#059669' },
  { label: 'Vert WhatsApp', hex: '#25D366' },
  { label: 'Noir Graphite', hex: '#18181B' },
  { label: 'Bleu Royal', hex: '#2563EB' },
  { label: 'Ambre Doré', hex: '#D97706' },
  { label: 'Rouge Rubis', hex: '#E11D48' },
  { label: 'Indigo', hex: '#4F46E5' },
];

export function AiStoreGeneratorModal({
  isOpen,
  onClose,
  onSuccess,
}: AiStoreGeneratorModalProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Step state: 1 = input, 2 = review & edit
  const [step, setStep] = useState<1 | 2>(1);
  const [activeTab, setActiveTab] = useState<'brand' | 'categories' | 'products' | 'delivery'>('products');

  // Input state
  const [prompt, setPrompt] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Generated Store State
  const [storeData, setStoreData] = useState<GeneratedStorePayload | null>(null);
  const [appliedUrl, setAppliedUrl] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (file.size > 10 * 1024 * 1024) {
        setErrorMessage('Le fichier ne doit pas dépasser 10 Mo.');
        return;
      }
      setSelectedFile(file);
      setErrorMessage(null);
    }
  };

  const handleGenerate = async () => {
    if (!prompt.trim() && !selectedFile) {
      setErrorMessage('Veuillez décrire votre activité ou importer un document de catalogue.');
      return;
    }

    setIsGenerating(true);
    setErrorMessage(null);

    try {
      let res: Response;

      if (selectedFile) {
        const formData = new FormData();
        formData.append('prompt', prompt);
        formData.append('file', selectedFile);

        res = await fetch('/api/store/ai-generate', {
          method: 'POST',
          body: formData,
        });
      } else {
        res = await fetch('/api/store/ai-generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt }),
        });
      }

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Erreur lors de la génération de la boutique.');
      }

      setStoreData(data.generatedStore);
      setStep(2);
    } catch (err: any) {
      setErrorMessage(err.message || 'Une erreur est survenue lors de la génération.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleApply = async () => {
    if (!storeData) return;
    setIsApplying(true);
    setErrorMessage(null);

    try {
      const res = await fetch('/api/store/ai-generate/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ store: storeData, publish: true }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Erreur lors de l’enregistrement de la boutique.');
      }

      setAppliedUrl(data.publicStoreUrl);
      if (onSuccess) {
        onSuccess(data.storeSlug, data.publicStoreUrl);
      }
      router.refresh();
    } catch (err: any) {
      setErrorMessage(err.message || 'Impossible d’appliquer la boutique.');
    } finally {
      setIsApplying(false);
    }
  };

  // Product editing helpers
  const updateProduct = (index: number, updates: Partial<GeneratedStorePayload['products'][0]>) => {
    if (!storeData) return;
    setStoreData({
      ...storeData,
      products: storeData.products.map((p, i) => (i === index ? { ...p, ...updates } : p)),
    });
  };

  const handleProductImageUpload = (productIndex: number, file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      setErrorMessage('L’image ne doit pas dépasser 5 Mo.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      if (dataUrl) {
        updateProduct(productIndex, { images: [dataUrl] });
      }
    };
    reader.readAsDataURL(file);
  };

  const deleteProduct = (index: number) => {
    if (!storeData) return;
    setStoreData({
      ...storeData,
      products: storeData.products.filter((_, i) => i !== index),
    });
  };

  const addProduct = () => {
    if (!storeData) return;
    const defaultCat = storeData.categories[0]?.slug || 'general';
    const newProd = {
      title: 'Nouvel article',
      slug: `article-${Date.now().toString().slice(-4)}`,
      description: 'Description détaillée de l’article.',
      basePriceXaf: 5000,
      compareAtPriceXaf: 6000,
      categorySlug: defaultCat,
      stockQuantity: 10,
      images: ['https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=800&auto=format&fit=crop&q=80'],
      isFeatured: false,
    };
    setStoreData({
      ...storeData,
      products: [newProd, ...storeData.products],
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-zinc-950/60 backdrop-blur-xs antialiased animate-fade-in">
      <div className="relative w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl bg-white border border-zinc-200/90 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200/80 bg-zinc-50/50">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-zinc-900 text-[#25D366] flex items-center justify-center shadow-2xs">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-black text-zinc-900 tracking-tight flex items-center gap-2">
                <span>Générateur de Boutique et Catalogue IA</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-zinc-100 text-zinc-600 border border-zinc-200">
                  Mobile-First
                </span>
              </h2>
              <p className="text-xs text-zinc-500">
                {step === 1
                  ? 'Créez votre vitrine de vente complète en quelques secondes à partir d’un texte ou d’un fichier.'
                  : 'Vérifiez, ajustez vos tarifs et publiez votre boutique en direct sur WhatsApp.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Error Alert */}
        {errorMessage && (
          <div className="mx-5 mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center gap-2.5 text-xs text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <p className="flex-1">{errorMessage}</p>
          </div>
        )}

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 studio-scroll">
          {/* SUCCESS SCREEN */}
          {appliedUrl ? (
            <div className="py-8 text-center space-y-4">
              <div className="mx-auto h-14 w-14 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shadow-xs">
                <Check className="h-7 w-7" />
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-black text-zinc-900">Boutique publiée avec succès !</h3>
                <p className="text-xs text-zinc-500 max-w-md mx-auto">
                  Votre vitrine mobile et catalogue complet sont immédiatement accessibles en ligne avec la barre d'action WhatsApp.
                </p>
              </div>

              <div className="p-3 max-w-md mx-auto rounded-xl bg-zinc-50 border border-zinc-200 text-xs font-mono text-zinc-800 break-all select-all">
                {appliedUrl}
              </div>

              <div className="flex items-center justify-center gap-3 pt-2">
                <a
                  href={appliedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold bg-[#25D366] text-white hover:brightness-105 shadow-2xs transition-all cursor-pointer"
                >
                  <span>Voir la boutique en ligne</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 transition-colors cursor-pointer"
                >
                  Fermer
                </button>
              </div>
            </div>
          ) : step === 1 ? (
            /* STEP 1: INPUT & UPLOAD */
            <div className="space-y-5">
              {/* Prompt Textarea */}
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-wider text-zinc-600">
                  Description de votre activité ou liste de produits
                </label>
                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  rows={5}
                  placeholder="Décrivez vos articles, vos tarifs en FCFA, votre ville et vos zones de livraison... Vous pouvez aussi coller directement une carte de restaurant, un menu ou un inventaire."
                  className="w-full rounded-xl border border-zinc-200 bg-white p-3.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900 transition-all resize-none shadow-2xs"
                />
              </div>

              {/* Sample Prompts */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider">
                  Exemples rapides :
                </span>
                <div className="flex flex-wrap gap-2">
                  {SAMPLE_PROMPTS.map((sample) => (
                    <button
                      key={sample.label}
                      type="button"
                      onClick={() => setPrompt(sample.text)}
                      className="px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-zinc-700 text-[11px] font-medium transition-colors text-left cursor-pointer"
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* File Upload Dropzone */}
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase tracking-wider text-zinc-600">
                  Ou importer un document (PDF, TXT, CSV, DOCX)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.txt,.csv,.docx,application/pdf,text/plain,text/csv,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={handleFileChange}
                  className="hidden"
                />

                {selectedFile ? (
                  <div className="flex items-center justify-between p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/50 text-xs text-emerald-900">
                    <div className="flex items-center gap-2.5 truncate">
                      <FileText className="h-4 w-4 text-emerald-600 shrink-0" />
                      <div className="truncate">
                        <p className="font-bold truncate">{selectedFile.name}</p>
                        <p className="text-[11px] text-emerald-700">
                          {(selectedFile.size / 1024).toFixed(1)} Ko
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedFile(null)}
                      className="p-1 rounded-lg text-emerald-600 hover:bg-emerald-100 transition-colors"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full flex flex-col items-center justify-center p-6 rounded-xl border border-dashed border-zinc-300 hover:border-zinc-400 bg-zinc-50/50 hover:bg-zinc-50 text-center transition-all cursor-pointer group"
                  >
                    <Upload className="h-6 w-6 text-zinc-400 group-hover:text-zinc-600 transition-colors mb-2" />
                    <span className="text-xs font-bold text-zinc-700">
                      Cliquez pour importer un menu, catalogue ou liste de prix
                    </span>
                    <span className="text-[11px] text-zinc-400 mt-0.5">
                      Formats supportés : PDF, DOCX, TXT, CSV (Max 10 Mo)
                    </span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* STEP 2: REVIEW & EDIT */
            storeData && (
              <div className="space-y-4">
                {/* Sub-tabs Nav */}
                <div className="flex items-center gap-1 border-b border-zinc-200 pb-2 overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => setActiveTab('brand')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      activeTab === 'brand' ? 'bg-zinc-900 text-white' : 'text-zinc-600 hover:bg-zinc-100'
                    }`}
                  >
                    <Store className="h-3.5 w-3.5" />
                    <span>Marque & Vitrine</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('categories')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      activeTab === 'categories' ? 'bg-zinc-900 text-white' : 'text-zinc-600 hover:bg-zinc-100'
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5" />
                    <span>Rayons ({storeData.categories.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('products')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      activeTab === 'products' ? 'bg-zinc-900 text-white' : 'text-zinc-600 hover:bg-zinc-100'
                    }`}
                  >
                    <ShoppingBag className="h-3.5 w-3.5" />
                    <span>Articles ({storeData.products.length})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('delivery')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      activeTab === 'delivery' ? 'bg-zinc-900 text-white' : 'text-zinc-600 hover:bg-zinc-100'
                    }`}
                  >
                    <Truck className="h-3.5 w-3.5" />
                    <span>Livraison ({storeData.deliveryZones.length})</span>
                  </button>
                </div>

                {/* TAB 1: BRAND */}
                {activeTab === 'brand' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-bold text-zinc-700">Nom commercial de la boutique</label>
                      <input
                        type="text"
                        value={storeData.storeName}
                        onChange={(e) => setStoreData({ ...storeData, storeName: e.target.value })}
                        className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-xs font-bold text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-bold text-zinc-700">Identifiant public (Slug URL)</label>
                      <input
                        type="text"
                        value={storeData.storeSlug}
                        onChange={(e) => setStoreData({ ...storeData, storeSlug: e.target.value })}
                        className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-xs font-mono text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                      />
                    </div>

                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-xs font-bold text-zinc-700">Slogan d'accroche</label>
                      <input
                        type="text"
                        value={storeData.tagline}
                        onChange={(e) => setStoreData({ ...storeData, tagline: e.target.value })}
                        className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-xs text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                      />
                    </div>

                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-xs font-bold text-zinc-700">Numéro WhatsApp pour les commandes</label>
                      <input
                        type="text"
                        value={storeData.whatsappPhone || ''}
                        onChange={(e) => setStoreData({ ...storeData, whatsappPhone: e.target.value })}
                        placeholder="Ex: +237690000000"
                        className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-xs font-mono text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900"
                      />
                    </div>

                    <div className="space-y-1.5 sm:col-span-2">
                      <label className="text-xs font-bold text-zinc-700">Couleur thématique de la boutique</label>
                      <div className="flex items-center gap-2 flex-wrap">
                        {PRESET_COLORS.map((c) => (
                          <button
                            key={c.hex}
                            type="button"
                            onClick={() => setStoreData({ ...storeData, themeColor: c.hex })}
                            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                              storeData.themeColor === c.hex ? 'border-zinc-900 ring-2 ring-zinc-900/20' : 'border-zinc-200'
                            }`}
                          >
                            <span className="h-3.5 w-3.5 rounded-full shrink-0 shadow-2xs" style={{ backgroundColor: c.hex }} />
                            <span>{c.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 2: CATEGORIES */}
                {activeTab === 'categories' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                        Rayons de classement actifs
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const newCat = {
                            name: 'Nouveau Rayon',
                            slug: `rayon-${Date.now().toString().slice(-4)}`,
                            description: 'Articles sélectionnés',
                          };
                          setStoreData({ ...storeData, categories: [...storeData.categories, newCat] });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 transition-colors cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Ajouter un rayon</span>
                      </button>
                    </div>

                    <div className="space-y-2">
                      {storeData.categories.map((cat, idx) => (
                        <div key={idx} className="flex items-center gap-2 p-2.5 rounded-xl border border-zinc-200 bg-zinc-50/50">
                          <input
                            type="text"
                            value={cat.name}
                            onChange={(e) => {
                              const updated = [...storeData.categories];
                              updated[idx].name = e.target.value;
                              setStoreData({ ...storeData, categories: updated });
                            }}
                            className="flex-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-bold text-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900"
                            placeholder="Nom du rayon"
                          />
                          <input
                            type="text"
                            value={cat.slug}
                            onChange={(e) => {
                              const updated = [...storeData.categories];
                              updated[idx].slug = e.target.value;
                              setStoreData({ ...storeData, categories: updated });
                            }}
                            className="w-36 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-mono text-zinc-600 focus:outline-none focus:ring-1 focus:ring-zinc-900"
                            placeholder="slug"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const updated = storeData.categories.filter((_, i) => i !== idx);
                              setStoreData({ ...storeData, categories: updated });
                            }}
                            className="p-1.5 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* TAB 3: PRODUCTS */}
                {activeTab === 'products' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                        Articles du catalogue ({storeData.products.length})
                      </span>
                      <button
                        type="button"
                        onClick={addProduct}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-zinc-900 text-white hover:bg-zinc-800 transition-colors shadow-2xs cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Ajouter un article</span>
                      </button>
                    </div>

                    <div className="space-y-3">
                      {storeData.products.map((prod, idx) => (
                        <div
                          key={idx}
                          className="p-3.5 rounded-2xl border border-zinc-200 bg-white shadow-2xs space-y-3"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-3">
                              {/* Thumbnail preview with click-to-upload */}
                              <label className="relative h-12 w-12 rounded-xl border border-zinc-200 overflow-hidden bg-zinc-100 shrink-0 cursor-pointer group hover:border-zinc-400 transition-colors">
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => {
                                    if (e.target.files?.[0]) {
                                      handleProductImageUpload(idx, e.target.files[0]);
                                    }
                                  }}
                                />
                                {prod.images?.[0] ? (
                                  <img
                                    src={prod.images[0]}
                                    alt={prod.title}
                                    className="h-full w-full object-cover group-hover:opacity-75 transition-opacity"
                                  />
                                ) : (
                                  <div className="h-full w-full flex items-center justify-center text-zinc-400 group-hover:text-zinc-700">
                                    <ImageIcon className="h-5 w-5" />
                                  </div>
                                )}
                                <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                                  <Upload className="h-3.5 w-3.5" />
                                </div>
                              </label>

                              <div className="space-y-1">
                                <input
                                  type="text"
                                  value={prod.title}
                                  onChange={(e) => updateProduct(idx, { title: e.target.value })}
                                  className="text-xs font-bold text-zinc-950 px-2 py-1 border border-transparent hover:border-zinc-200 focus:border-zinc-900 rounded-lg focus:outline-none"
                                  placeholder="Titre de l'article"
                                />
                                <div className="flex items-center gap-2">
                                  <select
                                    value={prod.categorySlug}
                                    onChange={(e) => updateProduct(idx, { categorySlug: e.target.value })}
                                    className="text-[11px] font-medium text-zinc-600 bg-zinc-50 border border-zinc-200 rounded-lg px-2 py-0.5 focus:outline-none"
                                  >
                                    {storeData.categories.map((c) => (
                                      <option key={c.slug} value={c.slug}>
                                        {c.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => deleteProduct(idx)}
                              className="p-1.5 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>

                          {/* Price & Stock & Image URL Grid */}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                            <div className="space-y-0.5">
                              <span className="text-[10px] font-bold uppercase text-zinc-400">Prix de vente (FCFA)</span>
                              <input
                                type="number"
                                min={0}
                                step={100}
                                value={prod.basePriceXaf}
                                onChange={(e) => updateProduct(idx, { basePriceXaf: Number(e.target.value) })}
                                className="w-full rounded-xl border border-zinc-200 px-2.5 py-1 text-xs font-black text-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900"
                              />
                            </div>

                            <div className="space-y-0.5">
                              <span className="text-[10px] font-bold uppercase text-zinc-400">Stock disponible</span>
                              <input
                                type="number"
                                min={0}
                                value={prod.stockQuantity}
                                onChange={(e) => updateProduct(idx, { stockQuantity: Number(e.target.value) })}
                                className="w-full rounded-xl border border-zinc-200 px-2.5 py-1 text-xs font-bold text-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900"
                              />
                            </div>

                            <div className="space-y-0.5">
                              <div className="flex items-center justify-between">
                                <span className="text-[10px] font-bold uppercase text-zinc-400">Image Produit</span>
                                <label className="text-[10px] font-bold text-emerald-600 hover:text-emerald-700 cursor-pointer inline-flex items-center gap-1">
                                  <Upload className="h-2.5 w-2.5" />
                                  <span>Téléverser</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={(e) => {
                                      if (e.target.files?.[0]) {
                                        handleProductImageUpload(idx, e.target.files[0]);
                                      }
                                    }}
                                  />
                                </label>
                              </div>
                              <input
                                type="text"
                                value={prod.images?.[0] || ''}
                                onChange={(e) => updateProduct(idx, { images: [e.target.value] })}
                                placeholder="https://... ou téléverser"
                                className="w-full rounded-xl border border-zinc-200 px-2.5 py-1 text-xs text-zinc-700 focus:outline-none focus:ring-1 focus:ring-zinc-900 truncate"
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* TAB 4: DELIVERY */}
                {activeTab === 'delivery' && (
                  <div className="space-y-3">
                    <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                      Zones et frais de livraison au Cameroun
                    </span>

                    <div className="space-y-2">
                      {storeData.deliveryZones.map((zone, idx) => (
                        <div key={idx} className="p-3 rounded-xl border border-zinc-200 bg-zinc-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <input
                            type="text"
                            value={zone.name}
                            onChange={(e) => {
                              const updated = [...storeData.deliveryZones];
                              updated[idx].name = e.target.value;
                              setStoreData({ ...storeData, deliveryZones: updated });
                            }}
                            className="flex-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-bold text-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900"
                          />

                          <div className="flex items-center gap-2">
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min={0}
                                step={500}
                                value={zone.feeXaf}
                                onChange={(e) => {
                                  const updated = [...storeData.deliveryZones];
                                  updated[idx].feeXaf = Number(e.target.value);
                                  setStoreData({ ...storeData, deliveryZones: updated });
                                }}
                                className="w-24 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-black text-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900 text-right"
                              />
                              <span className="text-xs font-bold text-zinc-500">FCFA</span>
                            </div>

                            <input
                              type="text"
                              value={zone.estimatedDeliveryTime}
                              onChange={(e) => {
                                const updated = [...storeData.deliveryZones];
                                updated[idx].estimatedDeliveryTime = e.target.value;
                                setStoreData({ ...storeData, deliveryZones: updated });
                              }}
                              placeholder="Délai (ex: 2h à 4h)"
                              className="w-28 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-600 focus:outline-none focus:ring-1 focus:ring-zinc-900"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )
          )}
        </div>

        {/* Footer Actions */}
        {!appliedUrl && (
          <div className="flex items-center justify-between px-5 py-4 border-t border-zinc-200/80 bg-zinc-50/50">
            {step === 1 ? (
              <div className="flex items-center justify-end w-full gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 transition-colors cursor-pointer"
                >
                  Annuler
                </button>

                <button
                  type="button"
                  onClick={handleGenerate}
                  disabled={isGenerating}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-zinc-900 hover:bg-zinc-800 text-white shadow-xs transition-all disabled:opacity-60 cursor-pointer"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-[#25D366]" />
                      <span>Génération par l'IA en cours...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4 text-[#25D366]" />
                      <span>Générer ma boutique avec l'IA</span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between w-full gap-2.5">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Modifier la description</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 transition-colors cursor-pointer"
                  >
                    Fermer
                  </button>

                  <button
                    type="button"
                    onClick={handleApply}
                    disabled={isApplying}
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-bold bg-[#25D366] text-white hover:brightness-105 shadow-2xs transition-all disabled:opacity-60 cursor-pointer"
                  >
                    {isApplying ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Publication en cours...</span>
                      </>
                    ) : (
                      <>
                        <Check className="h-4 w-4" />
                        <span>Appliquer et Mettre en Ligne</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
