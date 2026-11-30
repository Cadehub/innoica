'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Save,
  Check,
  AlertCircle,
  Globe,
  Loader2,
  Power,
  MessageCircle,
  Sparkles,
  ShoppingBag,
  Palette,
  ShieldCheck,
  UserCheck,
  Bot,
} from 'lucide-react';
import { slugRegex, isReservedStoreSlug } from '@innoica/shared';
import { ImageUploadButton } from '@/components/ui/image-upload-button';

interface StoreSettingsClientProps {
  initialStore: {
    store_name: string;
    store_slug: string;
    description: string | null;
    logo_url?: string | null;
    banner_url?: string | null;
    currency: string;
    is_active: boolean;
    theme_color?: string | null;
    order_mode?: string | null;
    order_fields?: string[] | null;
    order_notification_phone?: string | null;
    order_escalation_enabled?: boolean | null;
    whatsapp_chat_recipient?: 'ai_agent' | 'merchant' | null;
    notification_phone?: string | null;
    notify_on_new_order?: boolean;
  };
  locale: 'fr' | 'en';
}

export function StoreSettingsClient({
  initialStore,
  locale,
}: StoreSettingsClientProps) {
  const router = useRouter();

  const [storeName, setStoreName] = useState(initialStore.store_name);
  const [storeSlug, setStoreSlug] = useState(initialStore.store_slug);
  const [description, setDescription] = useState(initialStore.description || '');
  const [logoUrl, setLogoUrl] = useState(initialStore.logo_url || '');
  const [bannerUrl, setBannerUrl] = useState(initialStore.banner_url || '');
  const [currency, setCurrency] = useState(initialStore.currency || 'XAF');
  const [isActive, setIsActive] = useState(initialStore.is_active);
  const [themeColor, setThemeColor] = useState(initialStore.theme_color || '#25D366');
  const [orderMode, setOrderMode] = useState(initialStore.order_mode || 'whatsapp_direct');
  const [orderNotificationPhone, setOrderNotificationPhone] = useState(
    initialStore.order_notification_phone || initialStore.notification_phone || ''
  );
  const [orderEscalationEnabled, setOrderEscalationEnabled] = useState(
    initialStore.order_escalation_enabled ?? true
  );
  const [whatsappChatRecipient, setWhatsappChatRecipient] = useState<'ai_agent' | 'merchant'>(
    initialStore.whatsapp_chat_recipient === 'merchant' ? 'merchant' : 'ai_agent'
  );
  const [orderFields, setOrderFields] = useState<string[]>(
    initialStore.order_fields || ['name', 'phone', 'city_address', 'notes']
  );

  const [isSaving, setIsSaving] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSlugChange = (val: string) => {
    const formatted = val
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9-]/g, '');
    setStoreSlug(formatted);
  };

  const toggleOrderField = (fieldKey: string) => {
    setOrderFields((prev) =>
      prev.includes(fieldKey) ? prev.filter((k) => k !== fieldKey) : [...prev, fieldKey]
    );
  };

  const handleLogoColorExtracted = (extractedHex: string) => {
    setThemeColor(extractedHex);
    setSuccessMessage(`Charte graphique extraite de votre logo : ${extractedHex} appliquée !`);
    setTimeout(() => setSuccessMessage(null), 4000);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMessage(null);
    setErrorMessage(null);

    if (!storeName.trim() || storeName.trim().length < 2) {
      setErrorMessage('Le nom de la boutique doit comporter au moins 2 caractères.');
      return;
    }

    if (!storeSlug.trim() || storeSlug.trim().length < 2) {
      setErrorMessage('Le slug de la boutique doit comporter au moins 2 caractères.');
      return;
    }

    if (!slugRegex.test(storeSlug)) {
      setErrorMessage('Le slug ne doit comporter que des lettres minuscules, chiffres et tirets.');
      return;
    }

    if (isReservedStoreSlug(storeSlug)) {
      setErrorMessage('Ce slug est réservé par la plateforme INNOICA.');
      return;
    }

    setIsSaving(true);

    try {
      const res = await fetch('/api/store/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeName: storeName.trim(),
          storeSlug: storeSlug.trim(),
          description: description.trim() || null,
          logoUrl: logoUrl.trim() || null,
          bannerUrl: bannerUrl.trim() || null,
          currency,
          isActive,
          themeColor,
          orderMode,
          orderFields,
          whatsappChatRecipient,
          orderNotificationPhone: orderNotificationPhone.trim() || null,
          orderEscalationEnabled,
          notificationPhone: orderNotificationPhone.trim() || null,
          notifyOnNewOrder: Boolean(orderNotificationPhone.trim()),
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Erreur lors de la sauvegarde des paramètres.');
      }

      setSuccessMessage('Paramètres de la boutique enregistrés avec succès !');
      router.refresh();
      setTimeout(() => setSuccessMessage(null), 3000);
    } catch (err: any) {
      setErrorMessage(err.message || 'Une erreur est survenue.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6 antialiased">
      <div>
        <h2 className="text-lg font-bold text-zinc-900">Paramètres de la Boutique & Commandes</h2>
        <p className="text-xs text-zinc-500 mt-0.5">
          Configurez l’identité de votre vitrine, la méthode de commande WhatsApp et les notifications.
        </p>
      </div>

      {successMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2 animate-fade-in shadow-2xs">
          <Check className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{successMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2 animate-fade-in shadow-2xs">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-5">
        {/* Identity & Branding */}
        <div className="p-5 rounded-2xl bg-white border border-zinc-200 shadow-2xs space-y-4">
          <h3 className="text-xs font-bold text-zinc-900 uppercase tracking-wider">Identité & Adresse</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-zinc-700">
                Nom de la Boutique <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder="Ex: Mode & Style Cameroun"
                className="w-full px-3.5 py-2 text-xs rounded-xl border border-zinc-200 focus:outline-none focus:ring-2 focus:ring-zinc-900"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-zinc-700">
                Lien de la Boutique (Slug unique) <span className="text-rose-500">*</span>
              </label>
              <div className="flex items-center rounded-xl border border-zinc-200 overflow-hidden focus-within:ring-2 focus-within:ring-zinc-900">
                <span className="px-3 py-2 bg-zinc-50 text-[11px] font-mono text-zinc-400 border-r border-zinc-200 select-none">
                  innoica.com/store/
                </span>
                <input
                  type="text"
                  required
                  value={storeSlug}
                  onChange={(e) => handleSlugChange(e.target.value)}
                  placeholder="ma-boutique"
                  className="flex-1 px-3 py-2 text-xs font-mono lowercase focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-zinc-700">Description / Bio</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Présentation de votre activité et vos produits..."
              className="w-full px-3.5 py-2 text-xs rounded-xl border border-zinc-200 focus:outline-none focus:ring-2 focus:ring-zinc-900"
            />
          </div>

          {/* Logo Upload with Auto Palette Extraction */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200/80 space-y-2">
              <ImageUploadButton
                label="Logo Officiel de la Boutique"
                value={logoUrl}
                onChange={setLogoUrl}
                onColorExtracted={handleLogoColorExtracted}
                placeholder="Téléverser le logo"
              />
              <p className="text-[10px] text-zinc-500 leading-relaxed">
                Astuce : L'IA extrait automatiquement la charte graphique principale de votre logo pour harmoniser le site.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200/80 space-y-2">
              <ImageUploadButton
                label="Bannière de partage (OpenGraph)"
                value={bannerUrl}
                onChange={setBannerUrl}
                placeholder="Téléverser la bannière"
              />
              <p className="text-[10px] text-zinc-500 leading-relaxed">
                Image affichée lors des partages de votre lien sur WhatsApp, Facebook et Twitter.
              </p>
            </div>
          </div>

          {/* Theme Color Picker */}
          <div className="space-y-1 pt-1">
            <label className="text-xs font-semibold text-zinc-700 flex items-center justify-between">
              <span>Couleur Thématique Principale</span>
              <span className="font-mono text-[11px] text-zinc-500">{themeColor}</span>
            </label>
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={themeColor}
                onChange={(e) => setThemeColor(e.target.value)}
                className="h-9 w-14 rounded-lg border border-zinc-200 p-0.5 cursor-pointer bg-white"
              />
              <input
                type="text"
                value={themeColor}
                onChange={(e) => setThemeColor(e.target.value)}
                placeholder="#25D366"
                className="w-28 px-3 py-1.5 text-xs font-mono rounded-xl border border-zinc-200 uppercase"
              />
              <span className="text-xs text-zinc-500">Boutons, badges et accents visuels</span>
            </div>
          </div>
        </div>

        {/* Order Mode Configuration */}
        <div className="p-5 rounded-2xl bg-white border border-zinc-200 shadow-2xs space-y-4">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-4 w-4 text-zinc-700" />
            <h3 className="text-xs font-bold text-zinc-900 uppercase tracking-wider">
              Mode de Commande & Passerelle WhatsApp
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label
              className={`p-4 rounded-xl border-2 cursor-pointer transition-all flex flex-col justify-between space-y-2 ${
                orderMode === 'whatsapp_direct'
                  ? 'border-emerald-600 bg-emerald-50/40 shadow-2xs'
                  : 'border-zinc-200 hover:border-zinc-300'
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <MessageCircle className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span className="text-xs font-bold text-zinc-900">Commande Directe WhatsApp</span>
                  </div>
                  <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-600 text-white uppercase tracking-wider">
                    Recommandé Afrique
                  </span>
                </div>
                <input
                  type="radio"
                  name="orderMode"
                  value="whatsapp_direct"
                  checked={orderMode === 'whatsapp_direct'}
                  onChange={() => setOrderMode('whatsapp_direct')}
                  className="text-emerald-600 focus:ring-0"
                />
              </div>
              <p className="text-[11px] text-zinc-500 leading-relaxed">
                Le visiteur clique sur « Commander » et bascule directement sur WhatsApp avec l'article présélectionné. L'agent IA prend les informations nécessaires et crée la commande.
              </p>
            </label>

            <label
              className={`p-4 rounded-xl border-2 cursor-pointer transition-all flex flex-col justify-between space-y-2 ${
                orderMode === 'checkout_cart'
                  ? 'border-emerald-600 bg-emerald-50/40 shadow-2xs'
                  : 'border-zinc-200 hover:border-zinc-300'
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <ShoppingBag className="h-4 w-4 text-zinc-700 shrink-0" />
                    <span className="text-xs font-bold text-zinc-900">Panier Web & Paiement</span>
                  </div>
                  <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-bold bg-zinc-200 text-zinc-700 uppercase tracking-wider">
                    Classique E-commerce
                  </span>
                </div>
                <input
                  type="radio"
                  name="orderMode"
                  value="checkout_cart"
                  checked={orderMode === 'checkout_cart'}
                  onChange={() => setOrderMode('checkout_cart')}
                  className="text-emerald-600 focus:ring-0"
                />
              </div>
              <p className="text-[11px] text-zinc-500 leading-relaxed">
                Le client remplit son panier sur la vitrine puis saisit ses coordonnées et valide le paiement (Livraison ou Mobile Money).
              </p>
            </label>
          </div>

          {/* Required order information checkboxes */}
          <div className="pt-2 border-t border-zinc-100 space-y-2">
            <label className="text-xs font-semibold text-zinc-800 block">
              Informations nécessaires demandées au client pour la commande
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {[
                { key: 'name', label: 'Nom complet' },
                { key: 'phone', label: 'Téléphone WhatsApp' },
                { key: 'city_address', label: 'Ville / Quartier' },
                { key: 'notes', label: 'Précisions / Tailles' },
              ].map((f) => (
                <label
                  key={f.key}
                  className="flex items-center gap-2 p-2 rounded-lg bg-zinc-50 border border-zinc-200 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={orderFields.includes(f.key)}
                    onChange={() => toggleOrderField(f.key)}
                    className="rounded text-zinc-900 focus:ring-0"
                  />
                  <span className="text-zinc-700 font-medium">{f.label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Staff Order Reception & Smart Escalation */}
        <div className="p-5 rounded-2xl bg-white border border-zinc-200 shadow-2xs space-y-3.5">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-zinc-700" />
            <h3 className="text-xs font-bold text-zinc-900 uppercase tracking-wider">
              Réception des Commandes & Escalade Client
            </h3>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-zinc-700">
              Numéro WhatsApp de la personne en charge des commandes
            </label>
            <input
              type="tel"
              inputMode="tel"
              value={orderNotificationPhone}
              onChange={(e) => setOrderNotificationPhone(e.target.value)}
              placeholder="+237690000000"
              className="w-full px-3.5 py-2 text-xs rounded-xl border border-zinc-200 focus:outline-none focus:ring-2 focus:ring-zinc-900"
            />
            <p className="text-[10px] text-zinc-500">
              Ce numéro recevra un message WhatsApp immédiat pour chaque nouvelle commande passée sur la boutique.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200 space-y-2">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={orderEscalationEnabled}
                onChange={(e) => setOrderEscalationEnabled(e.target.checked)}
                className="mt-0.5 rounded text-zinc-900 focus:ring-0"
              />
              <div>
                <span className="text-xs font-bold text-zinc-900 block">
                  Escalade intelligente en cas de demande particulière
                </span>
                <span className="text-[11px] text-zinc-500 leading-relaxed block mt-0.5">
                  Si un client pose une question spécifique sur une commande non comprise par l'IA, le bot rassure le client (sans jamais dire qu'il ne sait pas), notifie le responsable par WhatsApp, et relaie ensuite sa réponse exacte avec <code>@reponse</code>.
                </span>
              </div>
            </label>
          </div>
        </div>

        {/* WhatsApp Interlocutor Choice: AI Agent vs Merchant */}
        <div className="p-5 rounded-2xl bg-white border border-zinc-200 shadow-2xs space-y-4">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-zinc-700" />
            <h3 className="text-xs font-bold text-zinc-900 uppercase tracking-wider">
              Interlocuteur WhatsApp sur la Vitrine
            </h3>
          </div>
          <p className="text-[11px] text-zinc-500">
            Définissez qui accueille et répond à vos clients lorsqu'ils cliquent pour commander ou discuter sur WhatsApp depuis votre site.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label
              className={`p-4 rounded-xl border-2 cursor-pointer transition-all flex flex-col justify-between space-y-2 ${
                whatsappChatRecipient === 'ai_agent'
                  ? 'border-emerald-600 bg-emerald-50/40 shadow-2xs'
                  : 'border-zinc-200 hover:border-zinc-300'
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Bot className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span className="text-xs font-bold text-zinc-900">Agent IA WhatsApp</span>
                  </div>
                  <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-600 text-white uppercase tracking-wider">
                    Automatique 24h/24
                  </span>
                </div>
                <input
                  type="radio"
                  name="whatsappChatRecipient"
                  value="ai_agent"
                  checked={whatsappChatRecipient === 'ai_agent'}
                  onChange={() => setWhatsappChatRecipient('ai_agent')}
                  className="text-emerald-600 focus:ring-0"
                />
              </div>
              <p className="text-[11px] text-zinc-500 leading-relaxed">
                L'agent IA gère la conversation avec le client, vérifie les stocks, prend les coordonnées et enregistre la commande avant de vous la transmettre.
              </p>
            </label>

            <label
              className={`p-4 rounded-xl border-2 cursor-pointer transition-all flex flex-col justify-between space-y-2 ${
                whatsappChatRecipient === 'merchant'
                  ? 'border-emerald-600 bg-emerald-50/40 shadow-2xs'
                  : 'border-zinc-200 hover:border-zinc-300'
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <UserCheck className="h-4 w-4 text-zinc-700 shrink-0" />
                    <span className="text-xs font-bold text-zinc-900">Moi-même (Commerçant)</span>
                  </div>
                  <span className="inline-block px-1.5 py-0.5 rounded text-[9px] font-bold bg-zinc-200 text-zinc-700 uppercase tracking-wider">
                    Humain Direct
                  </span>
                </div>
                <input
                  type="radio"
                  name="whatsappChatRecipient"
                  value="merchant"
                  checked={whatsappChatRecipient === 'merchant'}
                  onChange={() => setWhatsappChatRecipient('merchant')}
                  className="text-emerald-600 focus:ring-0"
                />
              </div>
              <p className="text-[11px] text-zinc-500 leading-relaxed">
                Les clics WhatsApp du site s'ouvrent directement vers votre numéro personnel enregistré ci-dessus, sans intervention de l'agent IA.
              </p>
            </label>
          </div>
        </div>

        {/* Store Active Toggle */}
        <div className="p-5 rounded-2xl bg-white border border-zinc-200 shadow-2xs flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <span className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
              <Power className="h-4 w-4 text-emerald-600" />
              Statut de la Vitrine Publique
            </span>
            <span className="text-[11px] text-zinc-500 block">
              {isActive
                ? 'Votre vitrine est en ligne et accessible aux acheteurs.'
                : 'Votre vitrine est temporairement désactivée.'}
            </span>
          </div>

          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-zinc-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
          </label>
        </div>

        {/* Submit */}
        <div>
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-white text-xs font-bold bg-zinc-900 hover:bg-zinc-800 shadow-2xs cursor-pointer transition-colors disabled:opacity-50"
          >
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Enregistrement...</span>
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                <span>Enregistrer les paramètres</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
