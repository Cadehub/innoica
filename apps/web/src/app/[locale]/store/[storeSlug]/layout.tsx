import React from 'react';
import type { Metadata, ResolvingMetadata } from 'next';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { CartProvider } from '@/components/store/cart-context';
import { CartDrawer } from '@/components/store/cart-drawer';
import { StoreHeader } from '@/components/store/store-header';
import { FloatingWhatsAppActionBar } from '@/components/store/floating-whatsapp-action-bar';
import { AnnouncementBar } from '@/components/storefront/announcement-bar';
import { FooterSection } from '@/components/storefront/footer-section';

import { getActiveBotPhoneNumber } from '@/lib/bot-phone';

interface StoreLayoutProps {
  children: React.ReactNode;
  params: Promise<{ locale: string; storeSlug: string }>;
}

export async function generateMetadata(
  { params }: { params: Promise<{ locale: string; storeSlug: string }> },
  parent: ResolvingMetadata
): Promise<Metadata> {
  const { locale, storeSlug } = await params;
  const supabase = await createClient();

  const { data: store } = await supabase
    .from('store_settings')
    .select('workspace_id, store_name, description, logo_url, banner_url, theme_color')
    .eq('store_slug', storeSlug)
    .eq('is_active', true)
    .maybeSingle();

  if (!store) {
    return {
      title: 'Boutique introuvable — INNOICA Commerce',
      robots: { index: false, follow: false },
    };
  }

  const title = `${store.store_name} | Boutique officielle`;
  const description =
    store.description ||
    `Découvrez les articles de ${store.store_name} et commandez en direct sur WhatsApp. Livraison rapide au Cameroun.`;

  // Select image: banner > logo > first product image > default brand asset
  let selectedImage = store.banner_url || store.logo_url;
  if (!selectedImage && store.workspace_id) {
    const { data: firstProd } = await supabase
      .from('products')
      .select('images')
      .eq('workspace_id', store.workspace_id)
      .eq('is_active', true)
      .limit(1)
      .maybeSingle();

    if (firstProd?.images && Array.isArray(firstProd.images) && firstProd.images[0]) {
      selectedImage = firstProd.images[0];
    }
  }

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://innoica.cbservices.services';
  const absoluteOgImage = selectedImage
    ? selectedImage.startsWith('http')
      ? selectedImage
      : `${baseUrl}${selectedImage.startsWith('/') ? '' : '/'}${selectedImage}`
    : `${baseUrl}/images/innoica-logo.jpg`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url: `${baseUrl}/store/${storeSlug}`,
      siteName: store.store_name,
      images: [{ url: absoluteOgImage, width: 1200, height: 630, alt: store.store_name }],
      type: 'website',
      locale: locale === 'en' ? 'en_US' : 'fr_FR',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [absoluteOgImage],
    },
    icons: {
      icon: absoluteOgImage,
      apple: absoluteOgImage,
    },
    alternates: {
      canonical: `/store/${storeSlug}`,
      languages: {
        fr: `/fr/store/${storeSlug}`,
        en: `/en/store/${storeSlug}`,
      },
    },
  };
}

export default async function StoreLayout({
  children,
  params,
}: StoreLayoutProps) {
  const { storeSlug } = await params;
  const supabase = await createClient();

  // RLS: Anonymous user will only read active store_settings
  const { data: store } = await supabase
    .from('store_settings')
    .select('*')
    .eq('store_slug', storeSlug)
    .eq('is_active', true)
    .maybeSingle();

  if (!store) {
    notFound();
  }

  const layout = (store.builder_layout as Record<string, unknown>) || {};

  // Choix de l'interlocuteur WhatsApp configuré par le commerçant (Agent IA vs Commerçant direct)
  const responder =
    store.whatsapp_chat_recipient ||
    layout.whatsapp_chat_recipient ||
    'ai_agent';

  const botPhone = await getActiveBotPhoneNumber();

  let storeWhatsappPhone: string | null = null;
  if (responder === 'merchant') {
    storeWhatsappPhone =
      store.notification_phone ||
      (layout.order_notification_phone as string) ||
      botPhone;
  } else {
    storeWhatsappPhone =
      botPhone ||
      store.whatsapp_phone ||
      (layout.whatsapp_phone as string) ||
      store.notification_phone ||
      null;
  }

  if (storeWhatsappPhone) {
    const d = storeWhatsappPhone.replace(/\D/g, '');
    storeWhatsappPhone = d.length === 9 && (d.startsWith('6') || d.startsWith('2')) ? `237${d}` : d;
  }

  const themeColor = store.theme_color || '#25D366';
  const announcement = (layout.announcement as any) || { enabled: true, text: '' };
  const orderMode = store.order_mode || (layout.order_mode as string) || 'whatsapp_direct';

  return (
    <CartProvider storeSlug={storeSlug}>
      <div
        className="min-h-screen bg-[#fafafb] text-zinc-900 flex flex-col antialiased selection:bg-zinc-900 selection:text-white w-full overflow-x-clip"
        style={{ '--store-theme': themeColor } as React.CSSProperties}
      >
        {/* Sticky Announcement Bar */}
        {announcement.enabled !== false && (
          <AnnouncementBar
            enabled={true}
            text={announcement.text || 'Livraison express à Douala & Yaoundé • Retrait gratuit en boutique'}
            themeColor={themeColor}
          />
        )}

        {/* Global Storefront Header */}
        <StoreHeader
          storeSlug={storeSlug}
          storeName={store.store_name}
          logoUrl={store.logo_url}
          themeColor={themeColor}
        />

        {/* Main Store Viewport */}
        <main className="flex-1 w-full pb-20 sm:pb-24">{children}</main>

        {/* Storefront Footer */}
        <FooterSection
          storeName={store.store_name}
          storeSlug={storeSlug}
          themeColor={themeColor}
          settings={
            (Array.isArray(layout.sections) ? layout.sections : []).find((s: any) => s.type === 'footer')?.settings || {
              copyright: `© ${new Date().getFullYear()} ${store.store_name}. Tous droits réservés.`,
              contactPhone: '',
              contactAddress: 'Cameroun',
            }
          }
        />

        {/* Floating WhatsApp Action Bar ("Commander sur WhatsApp" & "Discuter sur WhatsApp") */}
        <FloatingWhatsAppActionBar
          storeSlug={storeSlug}
          storeName={store.store_name}
          whatsappPhone={storeWhatsappPhone}
          themeColor={themeColor}
          orderMode={orderMode}
        />

        {/* Slide-out Cart Drawer */}
        <CartDrawer
          storeSlug={storeSlug}
          themeColor={themeColor}
          orderMode={orderMode}
          whatsappPhone={storeWhatsappPhone}
          storeName={store.store_name}
        />
      </div>
    </CartProvider>
  );
}
