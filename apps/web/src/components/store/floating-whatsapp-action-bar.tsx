'use client';

import React from 'react';
import { ShoppingBag, MessageCircle } from 'lucide-react';
import { useCart } from './cart-context';

interface FloatingWhatsAppActionBarProps {
  storeSlug: string;
  storeName: string;
  whatsappPhone?: string | null;
  themeColor?: string;
  orderMode?: string;
}

export function FloatingWhatsAppActionBar({
  storeSlug,
  storeName,
  whatsappPhone,
  themeColor = '#25D366',
  orderMode = 'whatsapp_direct',
}: FloatingWhatsAppActionBarProps) {
  const { totalCount, subtotalXaf, openCart, items } = useCart();

  // Clean phone number for WhatsApp link (digits only, e.g. 237690000000)
  const rawDigits = (whatsappPhone || '').replace(/\D/g, '');
  const cleanPhone =
    rawDigits.length === 9 && (rawDigits.startsWith('6') || rawDigits.startsWith('2'))
      ? `237${rawDigits}`
      : rawDigits;
  const origin = typeof window !== 'undefined' ? window.location.origin : (process.env.NEXT_PUBLIC_APP_URL || 'https://innoica.cbservices.services');
  const storeUrl = `${origin}/store/${storeSlug}`;
  const inquiryText = `Bonjour, je visite votre boutique ${storeName} (${storeUrl}) et je souhaite avoir des renseignements sur vos articles.`;
  const whatsappUrl = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(inquiryText)}`
    : `https://wa.me/?text=${encodeURIComponent(inquiryText)}`;

  const formattedTotal = Math.round(subtotalXaf).toLocaleString('fr-FR');

  const handleOrderAction = () => {
    if (orderMode === 'whatsapp_direct' && totalCount > 0) {
      const itemsList = items
        .map((it) => {
          const directLink = it.slug ? `\n  Lien : ${origin}/store/${storeSlug}/products/${it.slug}` : '';
          return `- ${it.title}${it.variantTitle ? ` (${it.variantTitle})` : ''} x${it.quantity} (${Math.round(
            it.priceXaf * it.quantity
          ).toLocaleString('fr-FR')} FCFA)${directLink}`;
        })
        .join('\n');
      const orderMsg = `Bonjour ${storeName}, je souhaite commander sur votre boutique :\n${itemsList}\n\nTotal : ${formattedTotal} FCFA\n${storeUrl}\n\nPouvez-vous enregistrer ma commande ?`;
      const waUrl = cleanPhone
        ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(orderMsg)}`
        : `https://wa.me/?text=${encodeURIComponent(orderMsg)}`;
      window.open(waUrl, '_blank');
      return;
    }
    openCart();
  };

  return (
    <aside
      aria-label="Actions boutique et commande"
      className="fixed bottom-0 left-0 right-0 z-40 px-2.5 py-2 sm:px-4 sm:py-2.5 bg-white/95 backdrop-blur-md border-t border-zinc-200/90 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <div className="max-w-4xl mx-auto flex items-center justify-between gap-2 sm:gap-3">
        {/* WhatsApp Chat Inquiry Button: intrinsic width on mobile, balanced flex on desktop */}
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 sm:flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-2 sm:py-2.5 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-800 text-[11px] sm:text-xs font-bold transition-all shadow-2xs active:scale-[0.98] select-none text-center"
        >
          <MessageCircle className="h-4 w-4 text-[#25D366] shrink-0" />
          <span className="truncate hidden sm:inline">Discuter sur WhatsApp</span>
          <span className="truncate sm:hidden">Discuter</span>
        </a>

        {/* Order Action Button: takes remaining width on mobile with guaranteed visible price */}
        <button
          type="button"
          onClick={handleOrderAction}
          className="flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-2 sm:py-2.5 rounded-xl text-white text-[11px] sm:text-xs font-bold transition-all shadow-sm hover:brightness-105 active:scale-[0.98] cursor-pointer select-none"
          style={{ backgroundColor: themeColor }}
        >
          <div className="relative shrink-0 flex items-center">
            {orderMode === 'whatsapp_direct' ? (
              <MessageCircle className="h-4 w-4 shrink-0" />
            ) : (
              <ShoppingBag className="h-4 w-4 shrink-0" />
            )}
            {totalCount > 0 && (
              <span className="absolute -top-2 -right-2 min-w-[15px] h-[15px] px-0.5 rounded-full bg-white text-zinc-950 text-[9px] font-black flex items-center justify-center ring-1 ring-black/10 tabular-nums">
                {totalCount}
              </span>
            )}
          </div>
          <span className="min-w-0 text-center leading-tight">
            {totalCount > 0 ? (
              <>
                <span className="sm:hidden whitespace-nowrap text-[11px] font-bold">Commander ({formattedTotal} F)</span>
                <span className="hidden sm:inline">
                  {orderMode === 'whatsapp_direct' ? 'Commander sur WhatsApp' : 'Commander et Payer'}{' '}
                  ({formattedTotal} FCFA)
                </span>
              </>
            ) : (
              <>
                <span className="sm:hidden text-[11px] font-bold">Commander</span>
                <span className="hidden sm:inline">
                  {orderMode === 'whatsapp_direct' ? 'Commander sur WhatsApp' : 'Commander et Payer'}
                </span>
              </>
            )}
          </span>
        </button>
      </div>
    </aside>
  );
}
