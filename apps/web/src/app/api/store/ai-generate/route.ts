// ====================================================================
// INNOICA WhatsApp Agent Studio — AI Store Generator API
// Generates complete, mobile-first sales pages & mini-catalogs
// From merchant prompt or uploaded document (PDF, TXT, CSV, DOCX)
// ====================================================================

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getActiveWorkspaceContext } from '@/lib/workspace';
import { DocumentService } from '@innoica/shared/server';
import { isReservedStoreSlug, slugRegex, hexColorRegex } from '@innoica/shared';
import { decryptSecret } from '@innoica/shared/server';

interface GeneratedCategory {
  name: string;
  slug: string;
  description: string;
}

interface GeneratedProduct {
  title: string;
  slug: string;
  description: string;
  basePriceXaf: number;
  compareAtPriceXaf?: number | null;
  categorySlug: string;
  stockQuantity: number;
  images: string[];
  isFeatured: boolean;
}

interface GeneratedDeliveryZone {
  name: string;
  feeXaf: number;
  estimatedDeliveryTime: string;
  allowsPickup: boolean;
}

export interface GeneratedStorePayload {
  storeName: string;
  storeSlug: string;
  tagline: string;
  description: string;
  themeColor: string;
  currency: 'XAF';
  whatsappPhone: string;
  announcement: string;
  categories: GeneratedCategory[];
  products: GeneratedProduct[];
  deliveryZones: GeneratedDeliveryZone[];
  hero: {
    title: string;
    subtitle: string;
    badgeText: string;
    ctaText: string;
  };
  about: {
    title: string;
    body: string;
    locationText: string;
  };
}

const documentService = new DocumentService();

/**
 * Intelligent deterministic fallback generator when no LLM API is available.
 * Extracts categories, products, prices in XAF and delivery zones reliably from text.
 */
function generateFallbackStore(
  text: string,
  workspaceName?: string
): GeneratedStorePayload {
  const lines = text.split(/[\r\n]+/).map((l) => l.trim()).filter(Boolean);
  const detectedProducts: GeneratedProduct[] = [];
  const detectedCategories: GeneratedCategory[] = [];
  const catSet = new Set<string>();

  // Extract candidate products from lines containing price patterns (e.g. "15 000 FCFA", "5000 F", "25000", "12000XAF")
  const priceRegex = /(\d[\d\s.,]*\d|\d+)\s*(fcfa|cfa|f\b|xaf)/i;

  let currentCategory = 'Général';
  catSet.add(currentCategory);

  for (const line of lines) {
    // Check if line looks like a category header
    if (line.startsWith('#') || line.startsWith('==') || line.endsWith(':') || line.length < 25 && !priceRegex.test(line)) {
      const cleanCat = line.replace(/^[#=:\s-]+|[#=:\s-]+$/g, '').trim();
      if (cleanCat.length >= 3 && cleanCat.length <= 40) {
        currentCategory = cleanCat;
        catSet.add(currentCategory);
        continue;
      }
    }

    const priceMatch = line.match(priceRegex);
    if (priceMatch) {
      const rawPriceStr = priceMatch[1].replace(/[\s.,]/g, '');
      const priceVal = parseInt(rawPriceStr, 10);
      if (!isNaN(priceVal) && priceVal >= 100 && priceVal <= 10000000) {
        const titleCandidate = line
          .replace(priceMatch[0], '')
          .replace(/^[\s*\-•\d.)]+/, '')
          .replace(/[:\s\-–—]+$/, '')
          .trim();

        if (titleCandidate.length >= 2 && titleCandidate.length <= 100) {
          const prodSlug = titleCandidate
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 50);

          detectedProducts.push({
            title: titleCandidate,
            slug: prodSlug || `produit-${detectedProducts.length + 1}`,
            description: `Produit sélectionné avec soin : ${titleCandidate}. Qualité garantie.`,
            basePriceXaf: priceVal,
            compareAtPriceXaf: Math.round(priceVal * 1.15),
            categorySlug: currentCategory
              .toLowerCase()
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .replace(/[^a-z0-9]+/g, '-')
              .slice(0, 40) || 'general',
            stockQuantity: 15,
            images: [
              'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=800&auto=format&fit=crop&q=80',
            ],
            isFeatured: detectedProducts.length < 3,
          });
        }
      }
    }
  }

  // If few or no products detected, provide default catalog tailored to context
  if (detectedProducts.length === 0) {
    const isFood = /restaurant|menu|burger|plat|cuisine|boisson|poulet|poisson|ndole|grillade/i.test(text);
    const isFashion = /mode|habit|robe|chaussure|vetement|chemise|pantalon|sac|montre/i.test(text);

    if (isFood) {
      currentCategory = 'Nos Spécialités';
      catSet.add('Nos Spécialités');
      catSet.add('Boissons Fraîches');
      detectedProducts.push(
        {
          title: 'Plat Signature du Chef',
          slug: 'plat-signature-du-chef',
          description: 'Cuisiné le jour même avec des ingrédients frais du terroir.',
          basePriceXaf: 4500,
          compareAtPriceXaf: 5000,
          categorySlug: 'nos-specialites',
          stockQuantity: 20,
          images: ['https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=800&auto=format&fit=crop&q=80'],
          isFeatured: true,
        },
        {
          title: 'Grillade Mixte & Garniture',
          slug: 'grillade-mixte-garniture',
          description: 'Assortiment de viandes braisées parfumées, accompagnées de frites ou plantains mûrs.',
          basePriceXaf: 6000,
          compareAtPriceXaf: 7000,
          categorySlug: 'nos-specialites',
          stockQuantity: 15,
          images: ['https://images.unsplash.com/photo-1544025162-d76694265947?w=800&auto=format&fit=crop&q=80'],
          isFeatured: true,
        },
        {
          title: 'Jus Naturel Frais 50cl',
          slug: 'jus-naturel-frais-50cl',
          description: 'Pur jus d’ananas, gingembre et menthe fraîche pressé à froid.',
          basePriceXaf: 1500,
          compareAtPriceXaf: 1800,
          categorySlug: 'boissons-fraiches',
          stockQuantity: 30,
          images: ['https://images.unsplash.com/photo-1613478223719-2ab802602423?w=800&auto=format&fit=crop&q=80'],
          isFeatured: false,
        }
      );
    } else if (isFashion) {
      currentCategory = 'Vêtements';
      catSet.add('Vêtements');
      catSet.add('Accessoires');
      detectedProducts.push(
        {
          title: 'Chemise Coupe Élégante',
          slug: 'chemise-coupe-elegante',
          description: 'Coton de qualité supérieure, finitions impeccables.',
          basePriceXaf: 18000,
          compareAtPriceXaf: 22000,
          categorySlug: 'vetements',
          stockQuantity: 12,
          images: ['https://images.unsplash.com/photo-1602810318383-e386cc2a3ccf?w=800&auto=format&fit=crop&q=80'],
          isFeatured: true,
        },
        {
          title: 'Sacoche Bandoulière Premium',
          slug: 'sacoche-bandouliere-premium',
          description: 'Pratique et moderne pour tous vos déplacements professionnels ou personnels.',
          basePriceXaf: 14000,
          compareAtPriceXaf: 17500,
          categorySlug: 'accessoires',
          stockQuantity: 8,
          images: ['https://images.unsplash.com/photo-1548036328-c9fa89d128fa?w=800&auto=format&fit=crop&q=80'],
          isFeatured: true,
        }
      );
    } else {
      catSet.add('Nouveautés');
      catSet.add('Meilleures Ventes');
      detectedProducts.push(
        {
          title: 'Article Vedette Sélection Pro',
          slug: 'article-vedette-selection-pro',
          description: 'Notre produit le plus demandé, certifié et garanti.',
          basePriceXaf: 12500,
          compareAtPriceXaf: 15000,
          categorySlug: 'nouveautes',
          stockQuantity: 25,
          images: ['https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=800&auto=format&fit=crop&q=80'],
          isFeatured: true,
        },
        {
          title: 'Pack Découverte Essentiel',
          slug: 'pack-decouverte-essentiel',
          description: 'L’assortiment idéal pour découvrir notre savoir-faire au meilleur tarif.',
          basePriceXaf: 8500,
          compareAtPriceXaf: 10000,
          categorySlug: 'meilleures-ventes',
          stockQuantity: 18,
          images: ['https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?w=800&auto=format&fit=crop&q=80'],
          isFeatured: true,
        }
      );
    }
  }

  // Build categories array
  for (const catName of catSet) {
    const slug = catName
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'general';

    if (!detectedCategories.some((c) => c.slug === slug)) {
      detectedCategories.push({
        name: catName,
        slug,
        description: `Articles sélectionnés dans la catégorie ${catName}`,
      });
    }
  }

  const baseName = workspaceName || lines[0]?.slice(0, 40) || 'Boutique Officielle';
  const cleanStoreName = baseName.replace(/[^\w\sÀ-ÿ'-]/g, '').trim() || 'Ma Boutique';
  const rawSlug = cleanStoreName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 45);

  const safeSlug = isReservedStoreSlug(rawSlug) || !rawSlug ? `boutique-${Date.now().toString().slice(-6)}` : rawSlug;

  return {
    storeName: cleanStoreName,
    storeSlug: safeSlug,
    tagline: 'Vos commandes simples et rapides, livrées directement chez vous',
    description: `Bienvenue chez ${cleanStoreName}. Commandez en quelques clics et échangez en direct avec nous sur WhatsApp pour une livraison express au Cameroun.`,
    themeColor: '#059669',
    currency: 'XAF',
    whatsappPhone: '',
    announcement: 'Livraison express à Douala & Yaoundé • Paiement sécurisé à la livraison ou Mobile Money',
    categories: detectedCategories,
    products: detectedProducts,
    deliveryZones: [
      {
        name: 'Douala (Akwa, Bonanjo, Deido, Bonapriso, Bali)',
        feeXaf: 1500,
        estimatedDeliveryTime: '2h à 4h',
        allowsPickup: true,
      },
      {
        name: 'Douala Périphérie (Makepe, Logpom, Bonamoussadi, Yassa)',
        feeXaf: 2000,
        estimatedDeliveryTime: '3h à 5h',
        allowsPickup: false,
      },
      {
        name: 'Yaoundé Centre (Bastos, Centre-ville, Omnisport, Nlongkak)',
        feeXaf: 2000,
        estimatedDeliveryTime: '24h',
        allowsPickup: false,
      },
      {
        name: 'Expédition Autres Villes du Cameroun (Bafoussam, Kribi, Bamenda)',
        feeXaf: 3500,
        estimatedDeliveryTime: '24h à 48h',
        allowsPickup: false,
      },
    ],
    hero: {
      title: cleanStoreName,
      subtitle: 'Commandez en direct en toute confiance. Articles authentiques et service client réactif sur WhatsApp.',
      badgeText: 'Vitrine Officielle 2026',
      ctaText: 'Découvrir le catalogue',
    },
    about: {
      title: `À Propos de ${cleanStoreName}`,
      body: `Fondée avec l'exigence de la qualité, notre entreprise vous propose le meilleur de ses produits au Cameroun. Notre équipe reste à votre écoute en direct sur WhatsApp pour vous accompagner dans chacun de vos achats.`,
      locationText: 'Douala & Yaoundé, Cameroun',
    },
  };
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const ctx = await getActiveWorkspaceContext(supabase);

  if (!ctx) {
    return NextResponse.json({ error: 'Non authentifié ou workspace introuvable' }, { status: 401 });
  }

  try {
    let prompt = '';
    let extractedFileText = '';

    const contentType = request.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      prompt = String(formData.get('prompt') || '').trim();
      const file = formData.get('file') as File | null;

      if (file && typeof file.arrayBuffer === 'function') {
        const buffer = Buffer.from(await file.arrayBuffer());
        const format = documentService.detectFormat(file.name, file.type, buffer);
        if (format) {
          const res = await documentService.extractDocumentContent(buffer, format, file.name);
          extractedFileText = res.text || '';
        }
      }
    } else {
      const json = await request.json();
      prompt = String(json.prompt || '').trim();
      if (json.fileBase64 && json.fileName) {
        const buffer = Buffer.from(json.fileBase64, 'base64');
        const format = documentService.detectFormat(json.fileName, json.mimeType, buffer);
        if (format) {
          const res = await documentService.extractDocumentContent(buffer, format, json.fileName);
          extractedFileText = res.text || '';
        }
      } else if (json.fileText) {
        extractedFileText = String(json.fileText).trim();
      }
    }

    const combinedSourceText = [prompt, extractedFileText].filter(Boolean).join('\n\n');

    if (!combinedSourceText || combinedSourceText.trim().length < 5) {
      return NextResponse.json(
        { error: 'Veuillez saisir une description de votre activité ou importer un document (menu, catalogue, tarifs).' },
        { status: 400 }
      );
    }

    // Try calling BYOK LLM if configured
    let generatedStore: GeneratedStorePayload | null = null;

    // Check if workspace has an active BYOK credential
    const { data: creds } = await supabase
      .from('ai_credentials')
      .select('provider, encrypted_api_key, is_valid')
      .eq('workspace_id', ctx.workspace.id)
      .eq('is_valid', true)
      .limit(1)
      .maybeSingle();

    let apiKey = '';
    let provider = '';

    if (creds?.encrypted_api_key) {
      try {
        apiKey = decryptSecret(creds.encrypted_api_key);
        provider = creds.provider;
      } catch (e) {
        console.warn('[AI-Store-Gen] Impossible de déchiffrer la clé BYOK:', e);
      }
    }

    if (!apiKey) {
      apiKey = process.env.GROQ_API_KEY || process.env.OPENROUTER_API_KEY || '';
      provider = process.env.GROQ_API_KEY ? 'groq' : (process.env.OPENROUTER_API_KEY ? 'openrouter' : '');
    }

    if (apiKey && provider) {
      try {
        const systemPrompt = `Tu es le Générateur Expert de Boutiques et Catalogues E-commerce INNOICA Studio pour le Cameroun et l'Afrique centrale.
RÈGLE ABSOLUE : 0 émoji. Aucun émoji dans tes réponses, textes ou slogans.
Génère une boutique mobile-first complète et attractive en JSON strict respectant exactement le schéma suivant :
{
  "storeName": "Nom commercial percutant",
  "storeSlug": "slug-kebab-case-sans-espaces-ni-accents",
  "tagline": "Slogan commercial court et professionnel",
  "description": "Description commerciale rassurante et élégante (2-3 phrases)",
  "themeColor": "#059669" ou couleur hex harmonieuse,
  "currency": "XAF",
  "whatsappPhone": "",
  "announcement": "Bannière d'annonce (ex: Livraison express à Douala et Yaoundé)",
  "categories": [
    { "name": "Nom de catégorie", "slug": "slug-categorie", "description": "Description" }
  ],
  "products": [
    {
      "title": "Nom du produit",
      "slug": "slug-produit",
      "description": "Description attrayante avec atouts clés",
      "basePriceXaf": 15000,
      "compareAtPriceXaf": 18000,
      "categorySlug": "slug-categorie",
      "stockQuantity": 15,
      "images": ["https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=800&auto=format&fit=crop&q=80"],
      "isFeatured": true
    }
  ],
  "deliveryZones": [
    {
      "name": "Douala (Akwa, Bonanjo, Deido)",
      "feeXaf": 1500,
      "estimatedDeliveryTime": "2h à 4h",
      "allowsPickup": true
    },
    {
      "name": "Yaoundé (Bastos, Omnisport, Centre)",
      "feeXaf": 2000,
      "estimatedDeliveryTime": "24h",
      "allowsPickup": false
    }
  ],
  "hero": {
    "title": "Titre principal de la boutique",
    "subtitle": "Sous-titre invitant à la commande",
    "badgeText": "Boutique Officielle",
    "ctaText": "Commander maintenant"
  },
  "about": {
    "title": "À Propos de Nous",
    "body": "Histoire et engagement qualité de l'entreprise",
    "locationText": "Douala & Yaoundé, Cameroun"
  }
}
Tu dois extraire ou concevoir au moins 3 à 8 produits avec des prix réalistes en Francs CFA (XAF), des catégories claires et des zones de livraison adaptées.
Renvoie UNIQUEMENT le bloc JSON valide, sans balises markdown ni texte périphérique.`;

        let endpoint = '';
        let headers: Record<string, string> = { 'Content-Type': 'application/json' };
        let body: any = {};

        if (provider === 'groq') {
          endpoint = 'https://api.groq.com/openai/v1/chat/completions';
          headers['Authorization'] = `Bearer ${apiKey}`;
          body = {
            model: 'qwen/qwen3.8-27b',
            temperature: 0.3,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: `Voici les informations de mon entreprise / menu / catalogue :\n${combinedSourceText.slice(0, 8000)}` },
            ],
          };
        } else if (provider === 'openrouter') {
          endpoint = 'https://openrouter.ai/api/v1/chat/completions';
          headers['Authorization'] = `Bearer ${apiKey}`;
          body = {
            model: 'google/gemini-2.0-flash-exp:free',
            temperature: 0.3,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: `Voici les informations de mon entreprise / menu / catalogue :\n${combinedSourceText.slice(0, 8000)}` },
            ],
          };
        }

        if (endpoint) {
          const res = await fetch(endpoint, {
            method: 'POST',
            headers,
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(30000),
          });

          if (res.ok) {
            const data = await res.json();
            const content = data.choices?.[0]?.message?.content;
            if (content) {
              const parsed = JSON.parse(content);
              if (parsed.storeName && Array.isArray(parsed.products) && parsed.products.length > 0) {
                generatedStore = parsed as GeneratedStorePayload;
              }
            }
          }
        }
      } catch (err: any) {
        console.warn('[AI-Store-Gen] Appel LLM a échoué, passage au fallback déterministe:', err?.message);
      }
    }

    if (!generatedStore) {
      generatedStore = generateFallbackStore(combinedSourceText, ctx.workspace.name);
    }

    // Prefill whatsapp phone from store_settings or connected whatsapp if empty
    if (!generatedStore.whatsappPhone) {
      const { data: existingStore } = await supabase
        .from('store_settings')
        .select('whatsapp_phone')
        .eq('workspace_id', ctx.workspace.id)
        .maybeSingle();

      const { data: conn } = await supabase
        .from('whatsapp_connections')
        .select('phone_number')
        .eq('workspace_id', ctx.workspace.id)
        .eq('status', 'connected')
        .limit(1)
        .maybeSingle();

      generatedStore.whatsappPhone = existingStore?.whatsapp_phone || conn?.phone_number || '';
    }

    // Sanitize slug
    let rawSlug = (generatedStore.storeSlug || ctx.workspace.slug || 'boutique')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);

    if (!rawSlug || rawSlug.length < 2 || isReservedStoreSlug(rawSlug)) {
      rawSlug = `boutique-${Date.now().toString().slice(-6)}`;
    }
    generatedStore.storeSlug = rawSlug;
    generatedStore.currency = 'XAF';

    return NextResponse.json({
      success: true,
      generatedStore,
    });
  } catch (err: any) {
    console.error('[AI-Store-Gen] Erreur:', err);
    return NextResponse.json({ error: err?.message || 'Erreur lors de la génération de la boutique' }, { status: 500 });
  }
}
