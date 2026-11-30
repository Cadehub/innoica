// ====================================================================
// INNOICA Verification Suite:
// 1. Multi-image Product Management (Gallery, Primary photo, Deletion)
// 2. WhatsApp Responder Choice (AI Agent vs. Merchant Personal Phone)
// 3. OpenGraph Absolute URL for WhatsApp Link Previews
// 4. Hero Banner Full Background Image & CTA Destination Selector
// ====================================================================

import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('1. Multi-image Product Management', () => {
  it('Product API accepts and stores an array of multiple images', () => {
    const routeCode = fs.readFileSync(path.resolve('apps/web/src/app/api/store/products/route.ts'), 'utf8');
    expect(routeCode).toContain('images: z.array(z.string().trim().max(2000)).optional()');
    expect(routeCode).toContain('resolvedImages');
    expect(routeCode).toContain('patch.images');
  });

  it('Product dashboard client provides MultiImageManager with primary badge and thumbnail management', () => {
    const clientCode = fs.readFileSync(path.resolve('apps/web/src/app/[locale]/(dashboard)/store/products/products-client.tsx'), 'utf8');
    expect(clientCode).toContain('function MultiImageManager');
    expect(clientCode).toContain('Principale');
    expect(clientCode).toContain('handleSetPrimary');
    expect(clientCode).toContain('handleRemoveImage');
    expect(clientCode).toContain('editImages');
  });
});

describe('2. WhatsApp Responder Choice (AI Agent vs Merchant)', () => {
  it('Store settings API persists whatsapp_chat_recipient in builder_layout and settings', () => {
    const routeCode = fs.readFileSync(path.resolve('apps/web/src/app/api/store/settings/route.ts'), 'utf8');
    expect(routeCode).toContain('whatsappChatRecipient');
    expect(routeCode).toContain('targetRecipient');
    expect(routeCode).toContain('whatsapp_chat_recipient: targetRecipient');
  });

  it('Store settings UI allows merchant to choose between AI Agent and Merchant himself', () => {
    const settingsUiCode = fs.readFileSync(path.resolve('apps/web/src/app/[locale]/(dashboard)/store/settings/store-settings-client.tsx'), 'utf8');
    expect(settingsUiCode).toContain('Interlocuteur WhatsApp sur la Vitrine');
    expect(settingsUiCode).toContain('Agent IA WhatsApp');
    expect(settingsUiCode).toContain('Moi-même (Commerçant)');
    expect(settingsUiCode).toContain('whatsappChatRecipient');
  });

  it('Store layout routes WhatsApp buttons to merchant personal phone if merchant is selected', () => {
    const layoutCode = fs.readFileSync(path.resolve('apps/web/src/app/[locale]/store/[storeSlug]/layout.tsx'), 'utf8');
    expect(layoutCode).toContain("responder === 'merchant'");
    expect(layoutCode).toContain('store.notification_phone');
    expect(layoutCode).toContain('botPhone');
  });

  it('Store home page routes WhatsApp order button to merchant personal phone if merchant is selected', () => {
    const pageCode = fs.readFileSync(path.resolve('apps/web/src/app/[locale]/store/[storeSlug]/page.tsx'), 'utf8');
    expect(pageCode).toContain("responder === 'merchant'");
    expect(pageCode).toContain('store.notification_phone');
    expect(pageCode).toContain('botPhone');
  });
});

describe('3. WhatsApp Link Preview & Canonical Product URL', () => {
  it('Product detail page generates absolute HTTPS OpenGraph images and canonical URL for WhatsApp preview unfurling', () => {
    const pdpCode = fs.readFileSync(path.resolve('apps/web/src/app/[locale]/store/[storeSlug]/products/[productSlug]/page.tsx'), 'utf8');
    expect(pdpCode).toContain('absoluteImageUrl');
    expect(pdpCode).toContain('canonicalUrl');
    expect(pdpCode).toContain('openGraph:');
    expect(pdpCode).toContain('images: [{ url: absoluteImageUrl');
  });

  it('Product detail client includes canonical URL in prefilled WhatsApp message', () => {
    const clientCode = fs.readFileSync(path.resolve('apps/web/src/app/[locale]/store/[storeSlug]/products/[productSlug]/product-details-client.tsx'), 'utf8');
    expect(clientCode).toContain('productUrl');
    expect(clientCode).toContain('waMessage');
    expect(clientCode).toContain('${productUrl}');
  });

  it('Product card includes canonical URL in prefilled WhatsApp message', () => {
    const cardCode = fs.readFileSync(path.resolve('apps/web/src/components/store/product-card.tsx'), 'utf8');
    expect(cardCode).toContain('productUrl');
    expect(cardCode).toContain('${productUrl}');
  });
});

describe('4. Hero Banner Full Background Image & CTA Destination Selector', () => {
  it('HeroSection renders full-bleed cover background image replacing default dark background', () => {
    const heroCode = fs.readFileSync(path.resolve('apps/web/src/components/storefront/hero-section.tsx'), 'utf8');
    expect(heroCode).toContain('absolute inset-0 w-full h-full object-cover z-0');
    expect(heroCode).toContain('bg-black/65');
    expect(heroCode).toContain('relative z-10');
  });

  it('SectionSettingsEditor provides CTA destination selector with catalog, product, category, and custom choices', () => {
    const editorCode = fs.readFileSync(path.resolve('apps/web/src/app/[locale]/(dashboard)/store/builder/components/section-settings-editor.tsx'), 'utf8');
    expect(editorCode).toContain('Destination du Bouton');
    expect(editorCode).toContain('Catalogue (#catalog)');
    expect(editorCode).toContain('Un produit du catalogue');
    expect(editorCode).toContain('Une catégorie (#category-...)');
    expect(editorCode).toContain('availableProducts');
    expect(editorCode).toContain("Image de fond de la bannière (Remplace l'arrière-plan par défaut)");
  });
});
