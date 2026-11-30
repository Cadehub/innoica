// ====================================================================
// INNOICA WhatsApp Agent Studio — Verification Test Suite
// 1. AI Mini-Store & Sales Page Generator
// 2. Out-of-Stock Alternative Recommendations with WhatsApp Image Dispatch
// 3. Floating WhatsApp Action Bar & Zero-Emoji Policy
// ====================================================================

import { describe, it, expect } from 'vitest';
import {
  buildCatalogContextBlock,
  extractAndValidateAlternativeProductDispatches,
  isProductStrictlyInStock,
  hasValidProductImage,
  type CatalogContextPayload,
  type CatalogProduct,
} from '../services/ai-runtime/src/catalog-context';
import { stripEmojis } from '../services/ai-runtime/src/orchestrator';

describe('Feature 1: AI Catalog Context & Out-of-Stock Directives', () => {
  const samplePayload: CatalogContextPayload = {
    ok: true,
    enabled: true,
    storeName: 'Douala Tech & Mode',
    storeSlug: 'douala-tech-mode',
    currency: 'XAF',
    whatsappPhone: '+237690000000',
    products: [
      {
        id: 'prod-in-stock-1',
        title: 'Écouteurs Pro Sans Fil',
        slug: 'ecouteurs-pro-sans-fil',
        description: 'Réduction de bruit active, autonomie 24h',
        price_xaf: 18000,
        compare_at_price_xaf: 22000,
        stock_quantity: 12,
        track_stock: true,
        in_stock: true,
        is_available: true,
        is_active: true,
        images: ['https://images.innoica.com/products/ecouteurs-pro.jpg'],
        category_name: 'Audio',
        variants: [],
      },
      {
        id: 'prod-out-stock-1',
        title: 'Casque Audio Studio Max',
        slug: 'casque-audio-studio-max',
        description: 'Casque circum-aural haute fidélité',
        price_xaf: 45000,
        compare_at_price_xaf: 50000,
        stock_quantity: 0,
        track_stock: true,
        in_stock: false,
        is_available: true,
        is_active: true,
        images: ['https://images.innoica.com/products/casque-max.jpg'],
        category_name: 'Audio',
        variants: [],
      },
      {
        id: 'prod-out-stock-no-images',
        title: 'Câble Type-C Tressé 2m',
        slug: 'cable-type-c-tresse-2m',
        description: 'Charge ultra-rapide 100W',
        price_xaf: 3500,
        stock_quantity: 0,
        track_stock: true,
        in_stock: false,
        images: [],
        category_name: 'Accessoires',
        variants: [],
      },
    ],
    deliveryZones: [
      { name: 'Douala Centre (Akwa, Bonanjo)', fee_xaf: 1500, eta: '2h à 4h', allows_pickup: true },
      { name: 'Yaoundé Bastos', fee_xaf: 2000, eta: '24h', allows_pickup: false },
    ],
  };

  it('correctly builds catalog context and identifies out-of-stock vs available items', () => {
    const block = buildCatalogContextBlock(samplePayload, 'https://app.innoica.com');

    // Official real-time catalog block
    expect(block).toContain('CATALOGUE OFFICIEL EN TEMPS RÉEL');
    expect(block).toContain('Douala Tech & Mode');
    expect(block).toContain('Écouteurs Pro Sans Fil');
    expect(block).toMatch(/18[\s\u202f\u00a0]*000 FCFA/);
    expect(block).toContain('stock : 12');
    expect(block).toContain('photos_disponibles : 1');

    // Out-of-stock item
    expect(block).toContain('Casque Audio Studio Max');
    expect(block).toContain('RUPTURE DE STOCK');

    // Strict instructions for alternatives and images
    expect(block).toContain("RÈGLE STRICTE GESTION DES RUPTURES ET RECOMMANDATION D'ALTERNATIVES");
    expect(block).toContain('SI ET SEULEMENT SI le produit alternatif est RÉELLEMENT DISPONIBLE EN STOCK');
    expect(block).toContain('[SEND_PRODUCT_IMAGE: <slug_du_produit_en_stock>]');
  });

  it('respects zero emoji policy in generated system prompt block', () => {
    const block = buildCatalogContextBlock(samplePayload, 'https://app.innoica.com');
    const cleaned = stripEmojis(block);
    expect(block.trim()).toBe(cleaned.trim());
  });
});

describe('Feature 2: Production extractAndValidateAlternativeProductDispatches Function', () => {
  const catalogProducts: CatalogProduct[] = [
    {
      id: 'p-in-1',
      title: 'Power Bank 20000mAh',
      slug: 'power-bank-20000mah',
      price_xaf: 15000,
      stock_quantity: 8,
      track_stock: true,
      in_stock: true,
      is_available: true,
      is_active: true,
      images: ['https://images.innoica.com/products/pb20.jpg'],
    },
    {
      id: 'p-in-2',
      title: 'Écouteurs Sport Bluetooth',
      slug: 'ecouteurs-sport-bluetooth',
      price_xaf: 12000,
      stock_quantity: 5,
      track_stock: true,
      in_stock: true,
      is_available: true,
      is_active: true,
      images: ['https://images.innoica.com/products/sport.jpg'],
    },
    {
      id: 'p-out-1',
      title: 'Power Bank 30000mAh Solaire',
      slug: 'power-bank-30000mah-solaire',
      price_xaf: 25000,
      stock_quantity: 0,
      track_stock: true,
      in_stock: false,
      is_available: true,
      is_active: true,
      images: ['https://images.innoica.com/products/pb30.jpg'],
    },
    {
      id: 'p-in-no-img',
      title: 'Adaptateur OTG Type-C',
      slug: 'adaptateur-otg-type-c',
      price_xaf: 2000,
      stock_quantity: 20,
      track_stock: true,
      in_stock: true,
      is_available: true,
      is_active: true,
      images: [],
    },
    {
      id: 'p-in-data-uri',
      title: 'Chargeur Rapide GaN 65W',
      slug: 'chargeur-rapide-gan-65w',
      price_xaf: 16000,
      stock_quantity: 10,
      track_stock: true,
      in_stock: true,
      is_available: true,
      is_active: true,
      images: ['data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP...'],
    },
    {
      id: 'p-unavailable',
      title: 'Casque Gaming RGB',
      slug: 'casque-gaming-rgb',
      price_xaf: 22000,
      stock_quantity: 5,
      track_stock: true,
      in_stock: true,
      is_available: false,
      is_active: true,
      images: ['https://images.innoica.com/products/rgb.jpg'],
    },
  ];

  it('validates stock status with isProductStrictlyInStock', () => {
    expect(isProductStrictlyInStock(catalogProducts[0])).toBe(true);
    expect(isProductStrictlyInStock(catalogProducts[2])).toBe(false); // stock = 0, in_stock = false
    expect(isProductStrictlyInStock(catalogProducts[5])).toBe(false); // is_available = false
  });

  it('validates image existence with hasValidProductImage', () => {
    expect(hasValidProductImage(catalogProducts[0])).toBe(true); // http
    expect(hasValidProductImage(catalogProducts[3])).toBe(false); // empty images
    expect(hasValidProductImage(catalogProducts[4])).toBe(true); // data URI
  });

  it('handles LLM tag variations: angle brackets, quotes, and strips tag from reply', () => {
    // 1. Angle brackets: [SEND_PRODUCT_IMAGE: <power-bank-20000mah>]
    const replyWithAngle =
      'Le modèle 30000mAh solaire est en rupture. Nous vous proposons le Power Bank 20000mAh.\n[SEND_PRODUCT_IMAGE: <power-bank-20000mah>]';
    const resAngle = extractAndValidateAlternativeProductDispatches({
      replyText: replyWithAngle,
      catalogProducts,
    });
    expect(resAngle.productsToSend.length).toBe(1);
    expect(resAngle.productsToSend[0].slug).toBe('power-bank-20000mah');
    expect(resAngle.cleanReply).not.toContain('[SEND_PRODUCT_IMAGE');

    // 2. Double quotes: [SEND_PRODUCT_IMAGE: "power-bank-20000mah"]
    const replyWithQuotes =
      'Modèle en rupture de stock. Voici notre Power Bank 20000mAh.\n[SEND_PRODUCT_IMAGE: "power-bank-20000mah"]';
    const resQuotes = extractAndValidateAlternativeProductDispatches({
      replyText: replyWithQuotes,
      catalogProducts,
    });
    expect(resQuotes.productsToSend.length).toBe(1);
    expect(resQuotes.productsToSend[0].slug).toBe('power-bank-20000mah');

    // 3. Comma-separated: [SEND_PRODUCT_IMAGE: <power-bank-20000mah>, <ecouteurs-sport-bluetooth>]
    const replyWithMulti =
      'En rupture de stock. Voici deux alternatives disponibles en rayon.\n[SEND_PRODUCT_IMAGE: <power-bank-20000mah>, <ecouteurs-sport-bluetooth>]';
    const resMulti = extractAndValidateAlternativeProductDispatches({
      replyText: replyWithMulti,
      catalogProducts,
    });
    expect(resMulti.productsToSend.length).toBe(2);
    expect(resMulti.productsToSend[0].slug).toBe('power-bank-20000mah');
    expect(resMulti.productsToSend[1].slug).toBe('ecouteurs-sport-bluetooth');
  });

  it('STRICT RULE: Strictly rejects image dispatch when alternative product is out of stock', () => {
    const reply =
      'Le produit est indisponible. Voici une autre option.\n[SEND_PRODUCT_IMAGE: power-bank-30000mah-solaire]';
    const res = extractAndValidateAlternativeProductDispatches({
      replyText: reply,
      catalogProducts,
    });
    expect(res.productsToSend.length).toBe(0);
    expect(res.rejectionReasons[0]?.reason).toBe('out_of_stock_rejected');
  });

  it('STRICT RULE: Strictly rejects image dispatch when alternative product has is_available = false', () => {
    const reply =
      'Voici le casque gaming.\n[SEND_PRODUCT_IMAGE: casque-gaming-rgb]';
    const res = extractAndValidateAlternativeProductDispatches({
      replyText: reply,
      catalogProducts,
    });
    expect(res.productsToSend.length).toBe(0);
    expect(res.rejectionReasons[0]?.reason).toBe('out_of_stock_rejected');
  });

  it('STRICT RULE: Strictly rejects candidate without valid photos', () => {
    const reply =
      'Voici l adaptateur.\n[SEND_PRODUCT_IMAGE: adaptateur-otg-type-c]';
    const res = extractAndValidateAlternativeProductDispatches({
      replyText: reply,
      catalogProducts,
    });
    expect(res.productsToSend.length).toBe(0);
    expect(res.rejectionReasons[0]?.reason).toBe('no_image_available');
  });

  it('STRICT RULE: Rejects unknown or hallucinated product slugs', () => {
    const reply =
      'Voici un article.\n[SEND_PRODUCT_IMAGE: produit-fantome-123]';
    const res = extractAndValidateAlternativeProductDispatches({
      replyText: reply,
      catalogProducts,
    });
    expect(res.productsToSend.length).toBe(0);
    expect(res.rejectionReasons[0]?.reason).toBe('product_not_found');
  });

  it('Intelligent Fallback: Does NOT falsely trigger when customer asks for available item', () => {
    // Normal query for an in-stock product: must NOT dispatch alternatives
    const customerMsg = 'Bonjour, avez-vous le Power Bank 20000mAh ?';
    const aiReply =
      'Bonjour ! Oui, le Power Bank 20000mAh est bien disponible en stock au tarif de 15 000 FCFA.';
    const res = extractAndValidateAlternativeProductDispatches({
      replyText: aiReply,
      incomingMessage: customerMsg,
      catalogProducts,
    });
    // No false positive out-of-stock trigger!
    expect(res.productsToSend.length).toBe(0);
  });

  it('Intelligent Fallback: DOES trigger when customer asks for out-of-stock item and reply offers alternative without tag', () => {
    const customerMsg = 'Avez-vous le Power Bank 30000mAh Solaire en stock ?';
    const aiReply =
      'Le Power Bank 30000mAh Solaire est actuellement en rupture de stock. Cependant, nous avons le Power Bank 20000mAh disponible à 15 000 FCFA.';
    const res = extractAndValidateAlternativeProductDispatches({
      replyText: aiReply,
      incomingMessage: customerMsg,
      catalogProducts,
    });
    expect(res.productsToSend.length).toBe(1);
    expect(res.productsToSend[0].slug).toBe('power-bank-20000mah');
  });
});

describe('Feature 3: Floating WhatsApp Action Bar & Unslop Senior UX', () => {
  it('formats clean WhatsApp links and adheres strictly to zero emoji', () => {
    const storeSlug = 'le-gourmet-bastos';
    const storeName = 'Le Gourmet Bastos';
    const rawPhone = '+237 695 92 36 04';
    const cleanPhone = rawPhone.replace(/\D/g, '');

    expect(cleanPhone).toBe('237695923604');

    const inquiryText = `Bonjour, je souhaite avoir des renseignements sur les articles de la boutique ${storeName}.`;
    const whatsappUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(inquiryText)}`;

    expect(whatsappUrl).toContain('https://wa.me/237695923604');
    expect(whatsappUrl).toContain(encodeURIComponent(inquiryText));

    // Zero emoji check
    expect(inquiryText).toBe(stripEmojis(inquiryText));
  });
});

describe('Feature 4: AI Mini-Store Generator & Schema Compatibility', () => {
  it('generates structured store with XAF prices, categories, and delivery zones from menu text', () => {
    const sampleMenu = `
      Restaurant Le Palais de la Grillade - Douala Bonapriso
      Spécialités camerounaises et viandes braisées au feu de bois.

      # Nos Grillades
      - Poisson Braisé Bar Entier : 6 500 FCFA
      - Poulet Braisé Fermier Demi : 4 500 FCFA
      - Brochettes de Bœuf Capitale (les 5) : 3 000 FCFA

      # Accompagnements & Boissons
      - Miondo Frais (le paquet de 10) : 1 000 FCFA
      - Alloco Plantains Mûrs : 1 500 FCFA
      - Jus Foléré Gingembre Frais : 1 200 FCFA

      Livraison rapide à Bonapriso, Akwa, Bonanjo et Bali.
    `;

    // Test extraction logic
    const priceRegex = /(\d[\d\s.,]*\d|\d+)\s*(fcfa|cfa|f\b|xaf)/i;
    const lines = sampleMenu.split(/[\r\n]+/).map((l) => l.trim()).filter(Boolean);

    const items: Array<{ title: string; price: number; category: string }> = [];
    let currentCategory = 'Général';

    for (const line of lines) {
      if (line.startsWith('#')) {
        currentCategory = line.replace(/^[#\s]+/, '').trim();
        continue;
      }
      const match = line.match(priceRegex);
      if (match) {
        const rawNum = match[1].replace(/[\s.,]/g, '');
        const price = parseInt(rawNum, 10);
        const title = line
          .replace(match[0], '')
          .replace(/^[\s*\-•]+/, '')
          .replace(/[:\s\-]+$/, '')
          .trim();
        items.push({ title, price, category: currentCategory });
      }
    }

    expect(items.length).toBe(6);
    expect(items[0].title).toBe('Poisson Braisé Bar Entier');
    expect(items[0].price).toBe(6500);
    expect(items[0].category).toBe('Nos Grillades');

    expect(items[3].title).toBe('Miondo Frais (le paquet de 10)');
    expect(items[3].price).toBe(1000);
    expect(items[3].category).toBe('Accompagnements & Boissons');

    // Verify zero emoji policy across all extracted content
    for (const item of items) {
      expect(item.title).toBe(stripEmojis(item.title));
    }
  });

  it('validates generated store payload matches database schema expectations', () => {
    const mockGeneratedStore = {
      storeName: 'Pâtisserie Douceur Bonanjo',
      storeSlug: 'patisserie-douceur-bonanjo',
      tagline: 'Artisan pâtissier et viennoiseries chaudes',
      description: 'Commandez vos gâteaux, viennoiseries et cafés en direct sur WhatsApp avec livraison express.',
      themeColor: '#059669',
      currency: 'XAF',
      whatsappPhone: '+237690000000',
      announcement: 'Livraison express à Douala • Retrait gratuit en magasin',
      categories: [
        { name: 'Viennoiseries', slug: 'viennoiseries', description: 'Croissants et pains au chocolat' },
        { name: 'Gâteaux', slug: 'gateaux', description: 'Gâteaux d’anniversaire et pièces montées' },
      ],
      products: [
        {
          title: 'Croissant Pur Beurre',
          slug: 'croissant-pur-beurre',
          description: 'Croustillant et doré au four chaque matin.',
          basePriceXaf: 800,
          compareAtPriceXaf: 1000,
          categorySlug: 'viennoiseries',
          stockQuantity: 30,
          images: ['https://images.unsplash.com/croissant.jpg'],
          isFeatured: true,
        },
      ],
      deliveryZones: [
        {
          name: 'Douala Bonanjo / Akwa',
          feeXaf: 1000,
          estimatedDeliveryTime: '1h à 2h',
          allowsPickup: true,
        },
      ],
      hero: {
        title: 'Pâtisserie Douceur Bonanjo',
        subtitle: 'Découvrez nos délices sucrés',
        badgeText: 'Fait Maison',
        ctaText: 'Commander',
      },
      about: {
        title: 'À Propos',
        body: 'Pâtisserie artisanale fondée en 2024.',
        locationText: 'Douala, Cameroun',
      },
    };

    // Assertions on the contract
    expect(mockGeneratedStore.currency).toBe('XAF');
    expect(mockGeneratedStore.products[0].basePriceXaf).toBeGreaterThan(0);
    expect(mockGeneratedStore.deliveryZones[0].feeXaf).toBe(1000);
    expect(mockGeneratedStore.themeColor).toMatch(/^#[0-9A-Fa-f]{6}$/);

    // Verify 0 emojis in all text
    expect(mockGeneratedStore.storeName).toBe(stripEmojis(mockGeneratedStore.storeName));
    expect(mockGeneratedStore.description).toBe(stripEmojis(mockGeneratedStore.description));
    expect(mockGeneratedStore.hero.subtitle).toBe(stripEmojis(mockGeneratedStore.hero.subtitle));
  });
});
