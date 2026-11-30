'use client';

import React from 'react';
import { ArrowLeft, Sparkles, Sliders, Plus, Trash2, Layers } from 'lucide-react';
import { StoreBuilderSection } from '@innoica/shared';
import { ImageUploadButton } from '@/components/ui/image-upload-button';
import { ProductCardData } from '@/components/store/product-card';

interface SectionSettingsEditorProps {
  section: StoreBuilderSection;
  onUpdateSettings: (sectionId: string, newSettings: Record<string, unknown>) => void;
  onBack: () => void;
  availableProducts?: ProductCardData[];
  storeSlug?: string;
}

export function SectionSettingsEditor({
  section,
  onUpdateSettings,
  onBack,
  availableProducts = [],
  storeSlug = '',
}: SectionSettingsEditorProps) {
  const settings = section.settings || {};

  const handleFieldChange = (key: string, value: unknown) => {
    onUpdateSettings(section.id, {
      ...settings,
      [key]: value,
    });
  };

  return (
    <div className="space-y-4 antialiased">
      <div className="flex items-center gap-2 pb-2 border-b border-zinc-200">
        <button
          type="button"
          onClick={onBack}
          className="p-1 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 cursor-pointer"
          title="Retour aux sections"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div>
          <h3 className="text-xs font-bold text-zinc-900 uppercase tracking-wider">
            Paramètres : {section.type}
          </h3>
          <p className="text-[10px] text-zinc-500">Modifiez le contenu de ce bloc</p>
        </div>
      </div>

      {/* Hero Settings */}
      {section.type === 'hero' && (
        <div className="space-y-3">
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-zinc-700">Titre Principal</label>
            <input
              type="text"
              value={(settings.title as string) || ''}
              onChange={(e) => handleFieldChange('title', e.target.value)}
              placeholder="Ex: Bienvenue dans notre boutique"
              className="w-full px-3 py-1.5 text-xs rounded-xl border border-zinc-200 focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-zinc-700">Sous-titre / Accroche</label>
            <textarea
              rows={2}
              value={(settings.subtitle as string) || ''}
              onChange={(e) => handleFieldChange('subtitle', e.target.value)}
              placeholder="Ex: Découvrez nos articles et profitez d’une livraison express."
              className="w-full px-3 py-1.5 text-xs rounded-xl border border-zinc-200 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-zinc-700">Badge</label>
              <input
                type="text"
                value={(settings.badgeText as string) || ''}
                onChange={(e) => handleFieldChange('badgeText', e.target.value)}
                placeholder="Ex: Collection Officielle"
                className="w-full px-3 py-1.5 text-xs rounded-xl border border-zinc-200 focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-zinc-700">Icône du Badge</label>
              <select
                value={(settings.badgeIcon as string) || 'sparkles'}
                onChange={(e) => handleFieldChange('badgeIcon', e.target.value)}
                className="w-full px-3 py-1.5 text-xs rounded-xl border border-zinc-200 focus:outline-none bg-white text-zinc-800"
              >
                <option value="sparkles">Étoiles (Sparkles)</option>
                <option value="shield">Bouclier / Sécurité</option>
                <option value="zap">Éclair / Express</option>
                <option value="bag">Sac / Boutique</option>
                <option value="star">Étoile / Qualité</option>
                <option value="check">Coche / Vérifié</option>
                <option value="clock">Horloge / 24h</option>
                <option value="heart">Cœur / Coup de cœur</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-zinc-700">Texte du Bouton d'action</label>
              <input
                type="text"
                value={(settings.ctaText as string) || ''}
                onChange={(e) => handleFieldChange('ctaText', e.target.value)}
                placeholder="Ex: Commander maintenant"
                className="w-full px-3 py-1.5 text-xs rounded-xl border border-zinc-200 focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-zinc-700">Destination du Bouton d'action</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={
                    typeof settings.ctaLink === 'string' && settings.ctaLink.includes('/products/')
                      ? 'product'
                      : typeof settings.ctaLink === 'string' && settings.ctaLink.startsWith('#category-')
                      ? 'category'
                      : typeof settings.ctaLink === 'string' && settings.ctaLink === '#catalog'
                      ? 'catalog'
                      : 'custom'
                  }
                  onChange={(e) => {
                    const mode = e.target.value;
                    if (mode === 'catalog') {
                      handleFieldChange('ctaLink', '#catalog');
                    } else if (mode === 'product' && availableProducts && availableProducts.length > 0) {
                      handleFieldChange('ctaLink', `/store/${storeSlug || 'store'}/products/${availableProducts[0].slug}`);
                    } else if (mode === 'category') {
                      handleFieldChange('ctaLink', '#category-all');
                    } else {
                      handleFieldChange('ctaLink', '#catalog');
                    }
                  }}
                  className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-zinc-200 bg-white focus:outline-none"
                >
                  <option value="catalog">Catalogue (#catalog)</option>
                  {availableProducts && availableProducts.length > 0 && (
                    <option value="product">Un produit du catalogue</option>
                  )}
                  <option value="category">Une catégorie (#category-...)</option>
                  <option value="custom">Lien personnalisé</option>
                </select>

                {/* Sub-selector depending on mode */}
                {typeof settings.ctaLink === 'string' && settings.ctaLink.includes('/products/') && availableProducts && availableProducts.length > 0 ? (
                  <select
                    value={settings.ctaLink as string}
                    onChange={(e) => handleFieldChange('ctaLink', e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-zinc-200 bg-white focus:outline-none truncate"
                  >
                    {availableProducts.map((p) => (
                      <option key={p.id} value={`/store/${storeSlug || 'store'}/products/${p.slug}`}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={(settings.ctaLink as string) || ''}
                    onChange={(e) => handleFieldChange('ctaLink', e.target.value)}
                    placeholder="#catalog, #category-nom, ou URL"
                    className="w-full px-3 py-1.5 text-xs rounded-xl border border-zinc-200 focus:outline-none"
                  />
                )}
              </div>
            </div>
          </div>

          <div>
            <ImageUploadButton
              label="Image de fond de la bannière (Remplace l'arrière-plan par défaut)"
              value={(settings.imageUrl as string) || ''}
              onChange={(url) => handleFieldChange('imageUrl', url)}
              placeholder="Téléverser l'image de fond"
            />
          </div>
        </div>
      )}

      {/* Carousel Settings */}
      {section.type === 'carousel' && (
        <div className="space-y-4">
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-zinc-700">Titre de la Section Carrousel</label>
            <input
              type="text"
              value={(settings.title as string) || ''}
              onChange={(e) => handleFieldChange('title', e.target.value)}
              placeholder="Ex: Nos Promotions & Nouveautés"
              className="w-full px-3 py-1.5 text-xs rounded-xl border border-zinc-200 focus:outline-none"
            />
          </div>

          <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-zinc-800">
                Diapositives ({Array.isArray(settings.slides) ? (settings.slides as any[]).length : 0})
              </span>
              <button
                type="button"
                onClick={() => {
                  const currentSlides = Array.isArray(settings.slides) ? [...(settings.slides as any[])] : [];
                  currentSlides.push({
                    title: `Nouvelle offre ${currentSlides.length + 1}`,
                    subtitle: 'Description de la promotion...',
                    ctaText: 'Commander sur WhatsApp',
                    ctaLink: '#catalog',
                    badgeText: 'Promo',
                    imageUrl: '',
                  });
                  handleFieldChange('slides', currentSlides);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-900 text-white text-[11px] font-bold cursor-pointer"
              >
                <Plus className="h-3 w-3" />
                <span>Ajouter slide</span>
              </button>
            </div>

            {Array.isArray(settings.slides) &&
              (settings.slides as any[]).map((slide: any, sIdx: number) => (
                <div key={sIdx} className="p-3 rounded-xl bg-white border border-zinc-200 space-y-2 text-xs">
                  <div className="flex items-center justify-between pb-1 border-b border-zinc-100">
                    <span className="font-bold text-zinc-800">Slide {sIdx + 1}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const updated = (settings.slides as any[]).filter((_, i) => i !== sIdx);
                        handleFieldChange('slides', updated);
                      }}
                      className="text-zinc-400 hover:text-rose-600 p-1"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <input
                    type="text"
                    value={slide.title || ''}
                    onChange={(e) => {
                      const updated = [...(settings.slides as any[])];
                      updated[sIdx] = { ...updated[sIdx], title: e.target.value };
                      handleFieldChange('slides', updated);
                    }}
                    placeholder="Titre de la slide"
                    className="w-full px-2.5 py-1 text-xs rounded-lg border border-zinc-200"
                  />

                  <input
                    type="text"
                    value={slide.subtitle || ''}
                    onChange={(e) => {
                      const updated = [...(settings.slides as any[])];
                      updated[sIdx] = { ...updated[sIdx], subtitle: e.target.value };
                      handleFieldChange('slides', updated);
                    }}
                    placeholder="Sous-titre / Accroche"
                    className="w-full px-2.5 py-1 text-xs rounded-lg border border-zinc-200"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={slide.badgeText || ''}
                      onChange={(e) => {
                        const updated = [...(settings.slides as any[])];
                        updated[sIdx] = { ...updated[sIdx], badgeText: e.target.value };
                        handleFieldChange('slides', updated);
                      }}
                      placeholder="Badge (ex: Promo)"
                      className="w-full px-2.5 py-1 text-xs rounded-lg border border-zinc-200"
                    />
                    <input
                      type="text"
                      value={slide.ctaText || ''}
                      onChange={(e) => {
                        const updated = [...(settings.slides as any[])];
                        updated[sIdx] = { ...updated[sIdx], ctaText: e.target.value };
                        handleFieldChange('slides', updated);
                      }}
                      placeholder="Texte bouton"
                      className="w-full px-2.5 py-1 text-xs rounded-lg border border-zinc-200"
                    />
                  </div>

                  <ImageUploadButton
                    label="Image de la slide"
                    value={slide.imageUrl || ''}
                    onChange={(url) => {
                      const updated = [...(settings.slides as any[])];
                      updated[sIdx] = { ...updated[sIdx], imageUrl: url };
                      handleFieldChange('slides', updated);
                    }}
                    placeholder="Téléverser l'image du carrousel"
                  />
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Catalog Grid Settings */}
      {section.type === 'catalog_grid' && (
        <div className="space-y-3">
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-zinc-700">Titre de la Section</label>
            <input
              type="text"
              value={(settings.title as string) || ''}
              onChange={(e) => handleFieldChange('title', e.target.value)}
              placeholder="Ex: Nos Produits Populaires"
              className="w-full px-3 py-1.5 text-xs rounded-xl border border-zinc-200 focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-zinc-700">Sous-titre</label>
            <input
              type="text"
              value={(settings.subtitle as string) || ''}
              onChange={(e) => handleFieldChange('subtitle', e.target.value)}
              placeholder="Ex: Sélectionnés pour vous"
              className="w-full px-3 py-1.5 text-xs rounded-xl border border-zinc-200 focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-zinc-700">Nombre d'articles affichés</label>
            <input
              type="number"
              min={4}
              max={40}
              value={(settings.itemsLimit as number) || 12}
              onChange={(e) => handleFieldChange('itemsLimit', parseInt(e.target.value, 10) || 12)}
              className="w-full px-3 py-1.5 text-xs rounded-xl border border-zinc-200 focus:outline-none"
            />
          </div>

          <label className="flex items-center justify-between pt-1 cursor-pointer">
            <span className="text-[11px] font-bold text-zinc-700">Afficher les filtres & recherche</span>
            <input
              type="checkbox"
              checked={settings.showCategoriesFilter !== false}
              onChange={(e) => handleFieldChange('showCategoriesFilter', e.target.checked)}
              className="rounded border-zinc-300 text-zinc-900 focus:ring-zinc-900"
            />
          </label>
        </div>
      )}

      {/* About Settings */}
      {section.type === 'about' && (
        <div className="space-y-3">
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-zinc-700">Titre</label>
            <input
              type="text"
              value={(settings.title as string) || ''}
              onChange={(e) => handleFieldChange('title', e.target.value)}
              placeholder="Ex: À Propos de Notre Boutique"
              className="w-full px-3 py-1.5 text-xs rounded-xl border border-zinc-200 focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-zinc-700">Texte de Présentation</label>
            <textarea
              rows={3}
              value={(settings.body as string) || ''}
              onChange={(e) => handleFieldChange('body', e.target.value)}
              placeholder="Présentation de votre boutique, votre engagement qualité..."
              className="w-full px-3 py-1.5 text-xs rounded-xl border border-zinc-200 focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-zinc-700">Localisation / Ville</label>
            <input
              type="text"
              value={(settings.locationText as string) || ''}
              onChange={(e) => handleFieldChange('locationText', e.target.value)}
              placeholder="Ex: Douala, Akwa face Direction Orange"
              className="w-full px-3 py-1.5 text-xs rounded-xl border border-zinc-200 focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-zinc-700">Téléphone WhatsApp</label>
            <input
              type="text"
              value={(settings.contactPhone as string) || ''}
              onChange={(e) => handleFieldChange('contactPhone', e.target.value)}
              placeholder="+237 6XXXXXXXX"
              className="w-full px-3 py-1.5 text-xs rounded-xl border border-zinc-200 focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-zinc-700">Photo Boutique (URL HTTPS)</label>
            <input
              type="url"
              value={(settings.imageUrl as string) || ''}
              onChange={(e) => handleFieldChange('imageUrl', e.target.value)}
              placeholder="https://images.unsplash.com/..."
              className="w-full px-3 py-1.5 text-xs rounded-xl border border-zinc-200 focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* Footer Settings */}
      {section.type === 'footer' && (
        <div className="space-y-3">
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-zinc-700">Texte Copyright</label>
            <input
              type="text"
              value={(settings.copyright as string) || ''}
              onChange={(e) => handleFieldChange('copyright', e.target.value)}
              placeholder="© 2026 Tous droits réservés."
              className="w-full px-3 py-1.5 text-xs rounded-xl border border-zinc-200 focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-zinc-700">Adresse de Contact</label>
            <input
              type="text"
              value={(settings.contactAddress as string) || ''}
              onChange={(e) => handleFieldChange('contactAddress', e.target.value)}
              placeholder="Douala / Yaoundé, Cameroun"
              className="w-full px-3 py-1.5 text-xs rounded-xl border border-zinc-200 focus:outline-none"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-bold text-zinc-700">Téléphone de Contact</label>
            <input
              type="text"
              value={(settings.contactPhone as string) || ''}
              onChange={(e) => handleFieldChange('contactPhone', e.target.value)}
              placeholder="+237 6XXXXXXXX"
              className="w-full px-3 py-1.5 text-xs rounded-xl border border-zinc-200 focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* Features Banner Settings */}
      {section.type === 'features_banner' && (
        <div className="space-y-3">
          <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200 text-xs text-zinc-600">
            <p className="font-bold text-zinc-800">Badges de Confiance (4 max)</p>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              Personnalisez les garanties affichées sous votre bannière principale.
            </p>
          </div>
          {[0, 1, 2, 3].map((idx) => {
            const defaultItems = [
              { icon: 'truck', title: 'Livraison Rapide', description: 'Douala & Yaoundé sous 24h' },
              { icon: 'shield', title: 'Garantie Authentique', description: 'Articles neufs vérifiés' },
              { icon: 'payment', title: 'Paiement Flexible', description: 'Cash livraison ou Mobile Money' },
              { icon: 'whatsapp', title: 'Support WhatsApp 7j/7', description: 'Assistance client directe' },
            ];
            const currentItems = Array.isArray(settings.items) && settings.items.length > 0
              ? (settings.items as Array<{ icon?: string; title?: string; description?: string }>)
              : defaultItems;
            const item = currentItems[idx] || defaultItems[idx];

            const updateItem = (field: 'icon' | 'title' | 'description', value: string) => {
              const next = defaultItems.map((def, i) => ({ ...(currentItems[i] || def) }));
              next[idx] = { ...next[idx], [field]: value };
              handleFieldChange('items', next);
            };

            return (
              <div key={idx} className="p-2.5 rounded-xl border border-zinc-200 space-y-2 bg-white">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase text-zinc-400">Badge #{idx + 1}</span>
                  <select
                    value={item.icon || 'truck'}
                    onChange={(e) => updateItem('icon', e.target.value)}
                    className="px-2 py-1 text-[11px] rounded-lg border border-zinc-200 bg-zinc-50"
                  >
                    <option value="truck">Livraison (Camion)</option>
                    <option value="shield">Garantie (Bouclier)</option>
                    <option value="payment">Paiement (Billet)</option>
                    <option value="whatsapp">WhatsApp (Message)</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={item.title || ''}
                  onChange={(e) => updateItem('title', e.target.value)}
                  placeholder="Titre du badge"
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-zinc-200 focus:outline-none"
                />
                <input
                  type="text"
                  value={item.description || ''}
                  onChange={(e) => updateItem('description', e.target.value)}
                  placeholder="Courte description"
                  className="w-full px-2.5 py-1.5 text-[11px] rounded-lg border border-zinc-200 focus:outline-none"
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
