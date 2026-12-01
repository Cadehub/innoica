'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { Link, usePathname, useRouter } from '@/i18n/routing';
import { BrandLogo } from '@/components/brand-logo';
import { isStoreModuleEnabled } from '@/lib/feature-flags';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Bot,
  Check,
  ChevronDown,
  Globe,
  Lock,
  Menu,
  Mic,
  Pause,
  Play,
  ShoppingBag,
  Smartphone,
  UserCheck,
  Users,
  X,
} from 'lucide-react';

interface LandingClientProps {
  locale: 'fr' | 'en';
  isAuthenticated: boolean;
}

type PersonaKey = 'commerce' | 'agency' | 'booking' | 'restaurant';

const WAVEFORM_BARS = [6, 12, 18, 10, 14, 20, 8, 16, 22, 14, 8, 12, 18, 16, 10, 6];

function clamp(v: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, v));
}

function segmentProgress(p: number, start: number, end: number): number {
  if (end <= start) return 0;
  return clamp((p - start) / (end - start), 0, 1);
}

export function LandingClient({ locale, isAuthenticated }: LandingClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const isEn = locale === 'en';
  const storeEnabled = Boolean(isStoreModuleEnabled);

  const rootRef = useRef<HTMLDivElement>(null);
  const introStageRef = useRef<HTMLElement>(null);
  const reelStageRef = useRef<HTMLElement>(null);
  const deckCardRefs = useRef<(HTMLElement | null)[]>([]);

  // Scroll-driven states (desktop only; automatically disabled on mobile / prefers-reduced-motion)
  const [introProgress, setIntroProgress] = useState(0);
  const [reelProgress, setReelProgress] = useState(0);
  const [manualReelIdx, setManualReelIdx] = useState<number | null>(null);
  const [activeSection, setActiveSection] = useState<string>('scenes');
  const [revealArmed, setRevealArmed] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  // Interactive UI states
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  // Simulator & ROI state
  const [simPersona, setSimPersona] = useState<PersonaKey>('commerce');
  const [simMode, setSimMode] = useState<'ai' | 'takeover'>('ai');
  const [simAudioPlaying, setSimAudioPlaying] = useState(false);
  const [conversationsPerDay, setConversationsPerDay] = useState(45);
  const [minsPerConv] = useState(4);
  const [operatorMonthlyCost] = useState(120000);

  const switchLocale = () => {
    router.replace(pathname, { locale: isEn ? 'fr' : 'en' });
  };

  // Detect reduced motion & viewport size
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const mqMobile = window.matchMedia('(max-width: 767px)');

    const syncFlags = () => {
      setReducedMotion(mqReduce.matches);
      setIsMobile(mqMobile.matches);
    };
    syncFlags();

    mqReduce.addEventListener('change', syncFlags);
    mqMobile.addEventListener('change', syncFlags);
    return () => {
      mqReduce.removeEventListener('change', syncFlags);
      mqMobile.removeEventListener('change', syncFlags);
    };
  }, []);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  // Unified rAF scroll choreography controller (desktop + mobile, zero scroll-jacking, pure native scroll)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (reducedMotion) {
      setIntroProgress(0);
      setReelProgress(0);
      return;
    }

    let rafId = 0;

    const update = () => {
      rafId = 0;
      const vh = window.innerHeight || 900;

      // 1. Pinned Intro Stage progress (0 -> 1 over scrollable range)
      const introEl = introStageRef.current;
      if (introEl) {
        const rect = introEl.getBoundingClientRect();
        const scrollable = Math.max(1, introEl.offsetHeight - vh);
        const p = clamp(-rect.top / scrollable, 0, 1);
        setIntroProgress(p);
      }

      // 2. Sticky Deck subtle scale-down & dimming as following cards overlap
      const cards = deckCardRefs.current;
      for (let i = 0; i < cards.length; i++) {
        const card = cards[i];
        const nextCard = cards[i + 1];
        if (!card) continue;
        if (!nextCard) {
          card.style.setProperty('--deck-scale', '1');
          card.style.setProperty('--deck-br', '1');
          continue;
        }
        const nextRect = nextCard.getBoundingClientRect();
        const overlap = clamp((vh * 0.72 - nextRect.top) / (vh * 0.52), 0, 1);
        const scale = 1 - overlap * (isMobile ? 0.035 : 0.05);
        const br = 1 - overlap * (isMobile ? 0.08 : 0.1);
        card.style.setProperty('--deck-scale', scale.toFixed(4));
        card.style.setProperty('--deck-br', br.toFixed(4));
      }

      // 3. Pinned Showcase Reel progress (0 -> 1)
      const reelEl = reelStageRef.current;
      if (reelEl) {
        const rect = reelEl.getBoundingClientRect();
        const scrollable = Math.max(1, reelEl.offsetHeight - vh);
        const p = clamp(-rect.top / scrollable, 0, 1);
        setReelProgress(p);
      }
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [reducedMotion, isMobile]);

  // Progressive section reveal & active nav observer
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const rootEl = rootRef.current;
    if (!rootEl) return;

    const sections = Array.from(rootEl.querySelectorAll<HTMLElement>('section[id]'));
    if (reducedMotion) {
      const allVisible: Record<string, boolean> = {};
      sections.forEach((s) => {
        if (s.id) allVisible[s.id] = true;
      });
      setRevealedIds(allVisible);
      setRevealArmed(false);
      return;
    }

    setRevealArmed(true);
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const id = entry.target.getAttribute('id');
          if (!id) return;
          if (entry.isIntersecting) {
            setRevealedIds((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
            if (entry.intersectionRatio >= 0.15) {
              setActiveSection(id);
            }
          }
        });
      },
      { threshold: [0.05, 0.2], rootMargin: '0px 0px -8% 0px' }
    );

    sections.forEach((s) => io.observe(s));
    return () => io.disconnect();
  }, [reducedMotion]);

  // Derived intro beat animations (desktop + mobile; disabled only under prefers-reduced-motion)
  const useScrollChoreography = !reducedMotion;
  const heroExit = useScrollChoreography ? segmentProgress(introProgress, 0.04, 0.28) : 0;
  const beat1In = useScrollChoreography ? segmentProgress(introProgress, 0.18, 0.36) : 0;
  const beat1Out = useScrollChoreography ? segmentProgress(introProgress, 0.52, 0.64) : 0;
  const beat1Alpha = clamp(beat1In - beat1Out, 0, 1);

  const beat2In = useScrollChoreography ? segmentProgress(introProgress, 0.56, 0.72) : 0;
  const beat2Out = useScrollChoreography ? segmentProgress(introProgress, 0.88, 1.0) : 0;
  const beat2Alpha = clamp(beat2In - beat2Out, 0, 1);

  const bgScale = useScrollChoreography ? 1 + introProgress * 0.16 : 1;
  const bgTranslateY = useScrollChoreography ? -introProgress * 3.5 : 0;
  const entryProgress = useScrollChoreography ? segmentProgress(introProgress, 0.65, 1.0) : 1;

  // Reel active slide (0..3)
  const scrollReelIdx = Math.min(3, Math.floor(reelProgress * 4));
  const activeReelIdx = manualReelIdx !== null && !useScrollChoreography ? manualReelIdx : scrollReelIdx;

  const jumpToReelSlide = (idx: number) => {
    setManualReelIdx(idx);
    const reelEl = reelStageRef.current;
    if (!reelEl || reducedMotion) return;
    const vh = window.innerHeight || 900;
    const scrollable = Math.max(1, reelEl.offsetHeight - vh);
    const targetTop = reelEl.offsetTop + scrollable * (idx * 0.25 + 0.05);
    window.scrollTo({ top: targetTop, behavior: 'smooth' });
  };

  // Simulator personas
  const personas: Record<
    PersonaKey,
    {
      label: string;
      customerName: string;
      customerPhone: string;
      incoming: string;
      voiceDuration: string;
      aiReply: string;
      humanReply: string;
      contextTag: string;
    }
  > = {
    commerce: {
      label: isEn ? 'E-Commerce' : 'Boutique',
      customerName: 'Nadia M.',
      customerPhone: '+237 694 12 88 41',
      incoming: isEn
        ? 'Hello, is the Ndolé aux Crevettes in stock today? Can I order 2 for Douala Bonapriso?'
        : 'Bonjour, le Ndolé aux Crevettes est disponible aujourd’hui ? Je veux 2 plats pour Douala Bonapriso.',
      voiceDuration: '0:09',
      aiReply: isEn
        ? 'Yes, Ndolé aux Crevettes is in stock at 4 500 FCFA (total 9 000 FCFA for 2). Product link: innoica.cbservices.services/store/workspace-ethan/products/ndole-crevettes. Shall I confirm delivery to Bonapriso?'
        : 'Oui, le Ndolé aux Crevettes est en stock à 4 500 FCFA (9 000 FCFA pour 2). Lien direct : innoica.cbservices.services/store/workspace-ethan/products/ndole-crevettes. Je confirme votre commande pour Bonapriso ?',
      humanReply: isEn
        ? 'Hello Nadia, I am taking over personally. Your 2 dishes leave in 25 minutes with our Bonapriso courier.'
        : 'Bonjour Nadia, je prends le relais personnellement. Vos 2 plats partent dans 25 min avec notre livreur Bonapriso.',
      contextTag: isEn ? 'Catalog & Order Sync' : 'Catalogue & Commande',
    },
    agency: {
      label: isEn ? 'Agency' : 'Agence',
      customerName: 'Kévin T.',
      customerPhone: '+237 677 45 10 29',
      incoming: isEn
        ? 'Do you handle website creation and WhatsApp automation for a 3-person sales team?'
        : 'Vous créez des sites vitrines avec automatisation WhatsApp pour une équipe de 3 commerciaux ?',
      voiceDuration: '0:12',
      aiReply: isEn
        ? 'Yes. Innoica connects your showcase site and catalog to an autonomous WhatsApp agent with instant human takeover. Would you like a 15-minute slot tomorrow morning?'
        : 'Oui. Innoica relie votre site vitrine et votre catalogue à un agent WhatsApp autonome avec reprise humaine instantanée. Souhaitez-vous un créneau de 15 min demain matin ?',
      humanReply: isEn
        ? 'Hello Kévin, I just reviewed your brief. Let us schedule tomorrow at 10:00.'
        : 'Bonjour Kévin, je viens de lire votre besoin. On bloque demain à 10h00.',
      contextTag: isEn ? 'Lead Qualification' : 'Qualification Lead',
    },
    booking: {
      label: isEn ? 'Booking' : 'Réservation',
      customerName: 'Aïssatou B.',
      customerPhone: '+237 655 31 09 74',
      incoming: isEn
        ? 'Good evening, do you have a slot for Saturday at 11:00 AM?'
        : 'Bonsoir, avez-vous un créneau disponible samedi à 11h00 ?',
      voiceDuration: '0:07',
      aiReply: isEn
        ? 'Saturday at 11:00 AM is open. Please share your full name so I can lock your booking and send your confirmation.'
        : 'Le créneau de samedi à 11h00 est disponible. Communiquez-moi votre nom complet pour bloquer la réservation et envoyer la confirmation.',
      humanReply: isEn
        ? 'Hello Aïssatou, your Saturday 11:00 AM appointment is confirmed with our specialist.'
        : 'Bonjour Aïssatou, votre rendez-vous de samedi à 11h00 est confirmé avec notre spécialiste.',
      contextTag: isEn ? '24/7 Scheduling' : 'Prise de RDV 24h/24',
    },
    restaurant: {
      label: isEn ? 'Restaurant' : 'Restauration',
      customerName: 'Serge E.',
      customerPhone: '+237 699 20 44 18',
      incoming: isEn
        ? 'What is on the menu tonight and how much is grilled fish?'
        : 'Qu’est-ce qu’il y a au menu ce soir et combien coûte le poisson braisé ?',
      voiceDuration: '0:08',
      aiReply: isEn
        ? 'Tonight we have Poisson Braisé Complet (5 000 FCFA), Ndolé aux Crevettes (4 500 FCFA), and Plantains Frits (1 500 FCFA). Everything is live on our online menu.'
        : 'Ce soir nous avons Poisson Braisé Complet (5 000 FCFA), Ndolé aux Crevettes (4 500 FCFA) et Plantains Frits (1 500 FCFA). Tout est commandable en un clic sur notre carte en ligne.',
      humanReply: isEn
        ? 'Hello Serge, your grilled fish is on the grill right now. Ready in 20 minutes.'
        : 'Bonjour Serge, votre poisson braisé est sur le grill. Prêt dans 20 minutes.',
      contextTag: isEn ? 'Menu & Dispatch' : 'Menu & Livraison',
    },
  };

  const currentPersona = personas[simPersona];

  // ROI metrics
  const monthlyConversations = conversationsPerDay * 30;
  const savedHoursPerMonth = Math.round((monthlyConversations * minsPerConv * 0.85) / 60);
  const planCostFcfa = 6500;
  const grossSavingsFcfa = Math.round((savedHoursPerMonth / 160) * operatorMonthlyCost);
  const netGainFcfa = Math.max(0, grossSavingsFcfa - planCostFcfa);
  const efficiencyScore = Math.min(98, Math.round(52 + (conversationsPerDay / 120) * 46));

  const formatFcfa = (amount: number) =>
    new Intl.NumberFormat(isEn ? 'en-US' : 'fr-FR').format(amount).replace(/\u202f/g, ' ');

  // 5 Sticky Deck Product Scenes (real app screenshots + faithful Studio panels)
  const deckScenes = [
    {
      index: '01 / 05',
      kicker: isEn ? 'Live Storefront' : 'Vitrine en ligne',
      title: isEn
        ? 'A real e-commerce storefront ready in minutes'
        : 'Une vraie boutique en ligne prête en quelques minutes',
      summary: isEn
        ? 'Publish your custom banner, flash deals, delivery guarantees, and direct WhatsApp ordering bar without writing code.'
        : 'Publiez votre bannière personnalisée, vos ventes flash, vos garanties de livraison et la barre de commande WhatsApp directe sans écrire une ligne de code.',
      points: isEn
        ? ['Custom hero banner & theme color', 'Direct WhatsApp & cart checkout', 'Mobile-first catalog in FCFA']
        : ['Bannière personnalisée & identité couleur', 'Commande directe WhatsApp ou panier', 'Catalogue mobile-first en FCFA'],
      ctaLabel: isEn ? 'Open live demo store' : 'Voir la boutique réelle',
      ctaHref: '/store/workspace-ethan',
      visualType: 'image' as const,
      imageSrc: '/images/app-storefront.webp',
      imageAlt: isEn ? 'Real Innoica online storefront Workspace Ethan' : 'Capture réelle de la boutique en ligne Innoica Workspace Ethan',
    },
    {
      index: '02 / 05',
      kicker: isEn ? 'Product & Link Preview' : 'Fiche produit & aperçu lien',
      title: isEn
        ? 'Every product page converts straight into WhatsApp'
        : 'Chaque fiche produit convertit directement sur WhatsApp',
      summary: isEn
        ? 'Multi-image galleries, live stock counters, FCFA pricing, and OpenGraph previews so every link shared by your AI agent displays the product photo inside WhatsApp.'
        : 'Galeries multi-images, stock en temps réel, prix FCFA et métadonnées OpenGraph pour que chaque lien partagé par l’agent affiche la photo de l’article dans WhatsApp.',
      points: isEn
        ? ['Multi-image product gallery', 'Automatic OpenGraph WhatsApp preview', 'Choice of AI agent or direct merchant reply']
        : ['Galerie multi-images par article', 'Aperçu image automatique dans WhatsApp', 'Choix de réponse : Agent IA ou commerçant'],
      ctaLabel: isEn ? 'Inspect real product page' : 'Voir une fiche produit réelle',
      ctaHref: '/store/workspace-ethan/products/ndole-crevettes',
      visualType: 'image' as const,
      imageSrc: '/images/app-product.webp',
      imageAlt: isEn ? 'Real Innoica product detail page for Ndolé aux Crevettes' : 'Capture réelle de la fiche produit Ndolé aux Crevettes sur Innoica',
    },
    {
      index: '03 / 05',
      kicker: isEn ? 'Searchable Catalog' : 'Catalogue filtrable',
      title: isEn
        ? 'Categories, price ranges, and real-time inventory'
        : 'Catégories, filtres de prix et stock synchronisé',
      summary: isEn
        ? 'Customers browse by category, price bracket, and availability while your WhatsApp AI reads the exact same database to quote accurate stock and prices.'
        : 'Vos clients filtrent par catégorie, budget et disponibilité pendant que votre agent IA lit la même base de données pour annoncer les vrais prix et stocks.',
      points: isEn
        ? ['Instant search & category filters', 'Out-of-stock alternative recommendations', 'Single catalog for web & WhatsApp']
        : ['Recherche instantanée & filtres FCFA', 'Propositions d’alternatives hors stock', 'Catalogue unique web et WhatsApp'],
      ctaLabel: isEn ? 'Browse real catalog' : 'Explorer le catalogue réel',
      ctaHref: '/store/workspace-ethan/catalog',
      visualType: 'image' as const,
      imageSrc: '/images/app-catalog.webp',
      imageAlt: isEn ? 'Real Innoica filterable product catalog' : 'Capture réelle du catalogue filtrable Innoica',
    },
    {
      index: '04 / 05',
      kicker: isEn ? 'Pairing Code & Live Inbox' : 'Pairing Code & Inbox temps réel',
      title: isEn
        ? 'Connect WhatsApp without QR Code and supervise every chat'
        : 'Connectez WhatsApp sans QR Code et gardez la main en direct',
      summary: isEn
        ? 'Pair your phone number with an 8-character code. Pause the AI on any sensitive conversation with one click and reply personally from the studio.'
        : 'Associez votre numéro avec un code à 8 caractères. Mettez l’IA en pause sur n’importe quelle conversation sensible en un clic et répondez vous-même.',
      points: isEn
        ? ['8-character official Pairing Code', 'Atomic Human Takeover & pause mode', 'Automatic order forwarding to merchant']
        : ['Appairage par code 8 caractères (zéro QR)', 'Reprise humaine atomique & mode pause', 'Transmission automatique des commandes'],
      ctaLabel: isEn ? 'Open Agent Studio' : 'Accéder au Studio',
      ctaHref: isAuthenticated ? '/dashboard' : '/register',
      visualType: 'studio-inbox' as const,
    },
    {
      index: '05 / 05',
      kicker: isEn ? 'Groups, Voice & Vision' : 'Groupes, Vocaux & Vision IA',
      title: isEn
        ? 'Voice notes, product photos, and group moderation on autopilot'
        : 'Notes vocales, photos produits et modération de groupes',
      summary: isEn
        ? 'Your agent transcribes voice messages locally with Whisper INT8, identifies products sent as photos, and moderates your chosen WhatsApp groups with slash commands.'
        : 'Votre agent transcrit les vocaux localement via Whisper INT8, reconnaît les photos envoyées par les clients et anime uniquement les groupes WhatsApp que vous autorisez.',
      points: isEn
        ? ['Local Whisper INT8 voice understanding', 'Strict opt-in group moderation & /boost /goal', 'PDF & image document comprehension']
        : ['Transcription vocale locale Whisper INT8', 'Modération sur groupes autorisés & /boost /goal', 'Compréhension d’images et documents PDF'],
      ctaLabel: isEn ? 'Create your AI agent' : 'Déployer mon agent IA',
      ctaHref: isAuthenticated ? '/dashboard' : '/register',
      visualType: 'studio-groups' as const,
    },
  ];

  // 4 Showcase Reel items
  const reelItems = [
    {
      num: '01',
      label: isEn ? 'Online Storefront' : 'Vitrine E-Commerce',
      caption: isEn ? 'Real store running on innoica.cbservices.services' : 'Boutique réelle active sur innoica.cbservices.services',
      imageSrc: '/images/app-storefront.webp',
      xOffset: '-14%',
      yOffset: '-4%',
      rot: '-2.2deg',
    },
    {
      num: '02',
      label: isEn ? 'Product & WhatsApp CTA' : 'Fiche Produit & WhatsApp',
      caption: isEn ? 'Multi-image gallery, stock & direct order flow' : 'Galerie produit, stock temps réel et commande directe',
      imageSrc: '/images/app-product.webp',
      xOffset: '14%',
      yOffset: '2%',
      rot: '2deg',
    },
    {
      num: '03',
      label: isEn ? 'Filterable Catalog' : 'Catalogue Filtrable',
      caption: isEn ? 'Synchronized with your WhatsApp AI agent' : 'Synchronisé avec votre agent IA WhatsApp',
      imageSrc: '/images/app-catalog.webp',
      xOffset: '-10%',
      yOffset: '5%',
      rot: '-1.6deg',
    },
    {
      num: '04',
      label: isEn ? 'Storefront + AI Orders' : 'Boutique + Commandes IA',
      caption: isEn ? 'End-to-end conversion from click to delivery' : 'Conversion de bout en bout du clic à la livraison',
      imageSrc: '/images/app-storefront.webp',
      xOffset: '8%',
      yOffset: '-3%',
      rot: '1.4deg',
    },
  ];

  const capabilities = [
    {
      title: isEn ? 'Sovereign WhatsApp Pairing' : 'Connexion WhatsApp souveraine',
      items: isEn
        ? ['8-character Pairing Code', 'Zero QR Code required', 'Auto-reconnect watchdog', 'LID & phone normalization']
        : ['Pairing Code 8 caractères', 'Zéro QR Code requis', 'Watchdog reconnexion 24h/24', 'Résolution LID & numéros'],
    },
    {
      title: isEn ? 'Multimodal & Groups' : 'Multimodal & Groupes',
      items: isEn
        ? ['Whisper INT8 local voice', 'Product photo Vision AI', 'Opt-in group rules', 'Quoted contextual replies']
        : ['Vocaux Whisper INT8 local', 'Vision IA sur photos produits', 'Groupes sur autorisation stricte', 'Réponses citées contextuelles'],
    },
    {
      title: isEn ? 'Storefront & FCFA Commerce' : 'Boutique & Commerce FCFA',
      items: isEn
        ? ['Custom hero banner & CTA', 'Multi-image product cards', 'Order dashboard & alerts', 'OpenGraph link previews']
        : ['Bannière & CTA configurables', 'Produits multi-images', 'Suivi commandes & alertes', 'Aperçus liens OpenGraph'],
    },
    {
      title: isEn ? 'Human Control & Security' : 'Contrôle humain & Sécurité',
      items: isEn
        ? ['1-click Human Takeover', 'Per-chat pause mode', 'Row-Level Security (RLS)', 'Encrypted BYOK API keys']
        : ['Reprise humaine en 1 clic', 'Mode pause par conversation', 'Isolation RLS par espace', 'Clés BYOK chiffrées AES-256'],
    },
  ];

  const pricingPlans = [
    {
      name: isEn ? 'Discovery' : 'Découverte',
      monthly: 0,
      description: isEn
        ? 'Test your first WhatsApp AI agent and explore the studio.'
        : 'Testez votre premier agent WhatsApp IA et découvrez le studio.',
      features: isEn
        ? ['1 WhatsApp AI agent (Pairing Code)', '100 AI replies / month', 'Knowledge base (text & FAQ)', 'Real-time Inbox & Human Takeover']
        : ['1 agent IA WhatsApp (Pairing Code)', '100 réponses IA / mois', 'Base de connaissances (texte & FAQ)', 'Inbox temps réel & reprise humaine'],
      cta: isEn ? 'Start free' : 'Démarrer gratuitement',
      highlight: false,
    },
    {
      name: 'INNOICA Agent',
      monthly: 3500,
      description: isEn
        ? 'For active businesses automating customer replies, voice notes, and groups.'
        : 'Pour les entreprises qui automatisent leurs réponses, vocaux et groupes.',
      features: isEn
        ? ['Up to 3 WhatsApp AI agents', 'Unlimited BYOK AI replies', 'Local Whisper voice understanding', 'Opt-in WhatsApp group moderation']
        : ['Jusqu’à 3 agents IA WhatsApp', 'Réponses IA illimitées (BYOK)', 'Compréhension vocale Whisper locale', 'Modération groupes WhatsApp ciblée'],
      cta: isEn ? 'Choose Agent' : 'Choisir Agent',
      highlight: false,
    },
    {
      name: 'INNOICA Commerce',
      monthly: 6500,
      description: isEn
        ? 'Complete online store, catalog sync, automated order capture, and merchant alerts.'
        : 'Boutique en ligne complète, catalogue synchronisé, prise de commandes et alertes.',
      features: isEn
        ? ['Full online storefront & Site Builder', 'Unlimited multi-image products', 'AI order capture & WhatsApp forwarding', 'Vision AI + Voice + Group automation']
        : ['Boutique en ligne complète & Site Builder', 'Produits multi-images illimités', 'Prise de commande IA & transfert WhatsApp', 'Vision IA + Vocaux + Groupes inclus'],
      cta: isEn ? 'Launch my store' : 'Lancer ma boutique',
      highlight: true,
    },
  ];

  const faqs = [
    {
      q: isEn ? 'How does WhatsApp connection work without a QR Code?' : 'Comment fonctionne la connexion WhatsApp sans QR Code ?',
      a: isEn
        ? 'Enter your WhatsApp number in Innoica Studio to generate an 8-character Pairing Code. Type that code inside WhatsApp > Linked Devices > Link with phone number instead. Connection takes under 30 seconds.'
        : 'Saisissez votre numéro dans Innoica Studio pour obtenir un Pairing Code à 8 caractères. Entrez-le dans WhatsApp > Appareils connectés > Associer avec un numéro de téléphone. La connexion prend moins de 30 secondes.',
    },
    {
      q: isEn ? 'Can I stop the AI on personal or sensitive conversations?' : 'Puis-je mettre l’IA en pause sur des conversations personnelles ?',
      a: isEn
        ? 'Yes. Each conversation has an instant Pause / Human Takeover switch. When paused, the AI stays completely silent and sends no typing indicator.'
        : 'Oui. Chaque conversation dispose d’un bouton Pause / Reprise humaine instantané. En pause, l’IA reste totalement silencieuse et n’envoie aucun indicateur de frappe.',
    },
    {
      q: isEn ? 'Will the bot reply inside my personal WhatsApp groups?' : 'Le bot risque-t-il de répondre dans mes groupes WhatsApp personnels ?',
      a: isEn
        ? 'Never. Group automation is strictly opt-in: the agent only responds in the specific groups you explicitly activate in your dashboard.'
        : 'Jamais. L’automatisation de groupes fonctionne uniquement sur autorisation explicite : l’agent n’intervient que dans les groupes que vous activez dans votre tableau de bord.',
    },
    {
      q: isEn ? 'How do customers order from my Innoica online store?' : 'Comment les clients commandent-ils depuis ma boutique Innoica ?',
      a: isEn
        ? 'Each product page includes a cart and a direct WhatsApp button pre-filled with the product link and OpenGraph image preview. You choose whether your AI agent or your personal WhatsApp handles incoming orders.'
        : 'Chaque fiche produit propose le panier et un bouton WhatsApp pré-rempli avec le lien et l’aperçu photo du produit. Vous choisissez si c’est votre agent IA ou votre propre numéro qui répond au client.',
    },
  ];

  const navLinks = [
    { href: '#scenes', id: 'scenes', label: isEn ? 'Product' : 'Scènes' },
    { href: '#reel', id: 'reel', label: isEn ? 'Showcase' : 'Aperçu' },
    { href: '#simulator', id: 'simulator', label: isEn ? 'Simulator' : 'Simulateur' },
    { href: '#expertise', id: 'expertise', label: isEn ? 'Architecture' : 'Architecture' },
    { href: '#pricing', id: 'pricing', label: isEn ? 'Pricing' : 'Tarifs FCFA' },
  ];

  const activeReelItem = reelItems[activeReelIdx] || reelItems[0];

  return (
    <div
      ref={rootRef}
      data-reveal-armed={revealArmed ? 'true' : 'false'}
      className="min-h-screen overflow-x-clip bg-[#0E1211] text-[#F3F1EB] selection:bg-[#4ADE80] selection:text-[#0E1211]"
    >
      {/* =====================================================================
          CHAPTER 00 — PINNED CINEMATIC OPENING (300svh desktop, static mobile)
         ===================================================================== */}
      <section
        ref={introStageRef}
        aria-label={isEn ? 'Introduction' : 'Ouverture'}
        className="innoica-intro-stage"
      >
        <div className="innoica-intro-sticky flex flex-col justify-between">
          {/* Real Innoica Storefront Background with Editorial Scrim */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
            <div
              className="absolute inset-0 will-change-transform"
              style={{
                transform: `scale(${bgScale.toFixed(4)}) translate3d(0, ${bgTranslateY.toFixed(2)}%, 0)`,
              }}
            >
              <Image
                src="/images/app-storefront.webp"
                alt=""
                fill
                priority
                sizes="100vw"
                className="object-cover object-top opacity-35 saturate-[0.7]"
              />
            </div>
            {/* Directional editorial scrims for razor-sharp text legibility */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(96deg, rgba(14,18,17,0.97) 0%, rgba(14,18,17,0.88) 48%, rgba(14,18,17,0.58) 100%)',
              }}
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(180deg, rgba(14,18,17,0.75) 0%, rgba(14,18,17,0.18) 38%, rgba(14,18,17,0.94) 100%)',
              }}
            />
          </div>

          {/* Top quiet masthead inside opening stage */}
          <div className="relative z-20 mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-4 pt-4 sm:px-8 sm:pt-6">
            <Link href="/" className="min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4ADE80] rounded-lg">
              <BrandLogo tone="dark" subtitle="Agent Studio" />
            </Link>
            <div className="flex shrink-0 items-center gap-2 sm:gap-4">
              <button
                type="button"
                onClick={switchLocale}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-2.5 py-1.5 font-mono text-xs text-[#D6D3CB] transition-colors hover:border-white/30 hover:text-white sm:px-3"
              >
                <Globe className="h-3.5 w-3.5" strokeWidth={1.5} />
                {isEn ? 'FR' : 'EN'}
              </button>
              <Link
                href={isAuthenticated ? '/dashboard' : '/login'}
                className="hidden sm:inline-block text-sm text-[#D6D3CB] transition-colors hover:text-white"
              >
                {isAuthenticated ? (isEn ? 'Dashboard' : 'Tableau de bord') : isEn ? 'Sign in' : 'Connexion'}
              </Link>
              <Link
                href={isAuthenticated ? '/dashboard' : '/register'}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#F3F1EB] px-3.5 py-2 text-xs font-medium text-[#0E1211] transition-colors hover:bg-white sm:px-4 sm:text-sm"
              >
                {isEn ? 'Get started' : 'Démarrer'}
                <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={1.5} />
              </Link>
            </div>
          </div>

          {/* Opening Hero Content (Fades/blurs cleanly on scroll on both desktop and mobile) */}
          <div className="relative z-10 mx-auto my-auto w-full max-w-6xl px-4 py-4 sm:px-8 sm:py-12">
            <div
              className="grid items-center gap-5 sm:gap-10 lg:grid-cols-12"
              style={
                useScrollChoreography
                  ? {
                      opacity: 1 - heroExit,
                      transform: `translate3d(0, ${(-heroExit * 36).toFixed(1)}px, 0)`,
                      filter: heroExit > 0.02 ? `blur(${(heroExit * 10).toFixed(1)}px)` : 'none',
                      pointerEvents: heroExit > 0.7 ? 'none' : 'auto',
                    }
                  : undefined
              }
            >
              <div className="min-w-0 lg:col-span-7">
                <div className="mb-3 inline-flex items-center gap-2 font-mono text-[11px] text-[#A6ABA8] sm:mb-6 sm:text-xs">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#4ADE80]" />
                  <span className="truncate">
                    {isEn
                      ? 'Innoica Agent Studio · Storefront & WhatsApp AI'
                      : 'Innoica Agent Studio · Boutique & WhatsApp IA'}
                  </span>
                </div>

                <h1 className="animate-fade-in-up font-display text-[28px] font-semibold leading-[1.02] tracking-[-0.04em] text-[#F3F1EB] sm:text-[52px] lg:text-[68px]">
                  {isEn ? (
                    <>
                      Your online store, driven by an{' '}
                      <span className="text-[#6EE7B7]">autonomous WhatsApp agent</span>
                    </>
                  ) : (
                    <>
                      Votre boutique en ligne, pilotée par un{' '}
                      <span className="text-[#6EE7B7]">agent WhatsApp autonome</span>
                    </>
                  )}
                </h1>

                <p className="animate-fade-in-up animation-delay-75 mt-3 max-w-xl text-sm leading-relaxed text-[#C2C6C3] sm:mt-6 sm:text-lg">
                  {isEn
                    ? 'Launch your e-commerce storefront, sync your FCFA catalog, and let your AI agent answer voice notes, inspect photos, and take orders 24/7.'
                    : 'Lancez votre site e-commerce, synchronisez votre catalogue en FCFA et laissez votre agent IA écouter les vocaux, analyser les photos et prendre vos commandes 24h/24.'}
                </p>

                <div className="mt-5 flex flex-wrap items-center gap-3 sm:mt-8 sm:gap-4">
                  <Link
                    href={isAuthenticated ? '/dashboard' : '/register'}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#F3F1EB] px-4 py-2.5 text-xs font-medium text-[#0E1211] transition-colors hover:bg-white sm:px-6 sm:py-3 sm:text-sm"
                  >
                    {isEn ? 'Create my studio' : 'Créer mon studio'}
                    <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                  </Link>
                  <a
                    href="#scenes"
                    className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-4 py-2.5 text-xs font-medium text-[#F3F1EB] transition-colors hover:border-white/35 hover:bg-white/5 sm:px-5 sm:py-3 sm:text-sm"
                  >
                    {isEn ? 'Explore the real app' : 'Explorer l’app réelle'}
                  </a>
                </div>
              </div>

              {/* Real Application Framed Preview on the right (and compact below on mobile) */}
              <div className="min-w-0 lg:col-span-5">
                <div className="overflow-hidden rounded-xl border border-white/12 bg-[#161B19] p-1.5 shadow-2xl sm:rounded-2xl sm:p-2">
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 font-mono text-[10px] text-[#8E9490] sm:px-3 sm:py-2 sm:text-[11px]">
                    <span className="min-w-0 flex-1 truncate">innoica.cbservices.services/store/workspace-ethan</span>
                    <span className="inline-flex shrink-0 items-center gap-1.5 text-[#6EE7B7]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#4ADE80]" />
                      Live
                    </span>
                  </div>
                  <div className="relative aspect-[16/10] max-h-[210px] w-full overflow-hidden rounded-lg border border-white/10 sm:max-h-none sm:rounded-xl">
                    <Image
                      src="/images/app-storefront.webp"
                      alt={
                        isEn
                          ? 'Real Innoica online storefront interface'
                          : 'Capture réelle de la boutique en ligne Innoica'
                      }
                      fill
                      priority
                      sizes="(max-width: 1024px) 100vw, 44vw"
                      className="object-cover object-top"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Scroll Narrative Beat 1 (Desktop & Mobile) */}
            {useScrollChoreography && (
              <div
                aria-hidden={beat1Alpha < 0.1}
                className="pointer-events-none absolute inset-0 flex items-center justify-center px-5 text-center"
                style={{
                  opacity: beat1Alpha,
                  transform: `scale(${(0.94 + beat1Alpha * 0.06).toFixed(4)})`,
                  filter: beat1Alpha < 0.95 ? `blur(${((1 - beat1Alpha) * 10).toFixed(1)}px)` : 'none',
                }}
              >
                <div className="max-w-4xl">
                  <p className="mb-3 font-mono text-xs text-[#6EE7B7]">00 / 01</p>
                  <p className="font-display text-[28px] font-semibold leading-[1.06] tracking-[-0.04em] text-[#F3F1EB] sm:text-5xl lg:text-6xl">
                    {isEn
                      ? 'Your website. Your catalog. Your WhatsApp agent.'
                      : 'Votre site web. Votre catalogue. Votre agent WhatsApp.'}
                  </p>
                </div>
              </div>
            )}

            {/* Scroll Narrative Beat 2 (Desktop & Mobile) */}
            {useScrollChoreography && (
              <div
                aria-hidden={beat2Alpha < 0.1}
                className="pointer-events-none absolute inset-0 flex items-center justify-center px-5 text-center"
                style={{
                  opacity: beat2Alpha,
                  transform: `scale(${(0.94 + beat2Alpha * 0.06).toFixed(4)})`,
                  filter: beat2Alpha < 0.95 ? `blur(${((1 - beat2Alpha) * 10).toFixed(1)}px)` : 'none',
                }}
              >
                <div className="max-w-4xl">
                  <p className="mb-3 font-mono text-xs text-[#6EE7B7]">00 / 02</p>
                  <p className="font-display text-[28px] font-semibold leading-[1.06] tracking-[-0.04em] text-[#F3F1EB] sm:text-5xl lg:text-6xl">
                    {isEn
                      ? 'Voice notes, photo vision, and orders 24/7. Zero QR Code.'
                      : 'Vocaux, vision photo et commandes 24h/24. Sans QR Code.'}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Bottom scroll cue & chapter index */}
          <div className="relative z-20 mx-auto flex w-full max-w-6xl items-center justify-between px-4 pb-4 font-mono text-[11px] text-[#8E9490] sm:px-8 sm:pb-6 sm:text-xs">
            <a
              href="#scenes"
              className="inline-flex items-center gap-2 transition-colors hover:text-[#F3F1EB]"
            >
              <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>{isEn ? 'Scroll to explore' : 'Faire défiler'}</span>
            </a>
            <span className="tabular-nums">00 / 06 — Innoica</span>
          </div>
        </div>
      </section>

      {/* =====================================================================
          RISING WARM-PAPER EDITORIAL SHEET + ENTRY RAIL + STICKY NAV
         ===================================================================== */}
      <div className="innoica-sheet">
        {/* Entry Transition 1px Progress Rail */}
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-6 py-5 font-mono text-[11px] text-[#5B615D] sm:px-8">
          <span className="shrink-0">
            {isEn ? 'Enter Innoica Studio' : 'Entrer dans Innoica Studio'}
          </span>
          <div className="relative h-px flex-1 bg-[#121513]/15 overflow-hidden">
            <div
              className="absolute inset-y-0 left-0 bg-[#16A34A] origin-left"
              style={{
                width: '100%',
                transform: `scaleX(${entryProgress.toFixed(4)})`,
              }}
            />
          </div>
          <span className="shrink-0 tabular-nums">
            {isEn ? '01 / Product Scenes' : '01 / Scènes produit'}
          </span>
        </div>

        {/* Sticky Adaptive Header */}
        <header className="sticky top-0 z-50 border-y border-[#121513]/10 bg-[#F3F1EB]/95 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6 sm:px-8">
            <Link href="/" className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16A34A] rounded-lg">
              <BrandLogo tone="light" subtitle="Agent Studio" />
            </Link>

            <nav aria-label="Navigation principale" className="hidden md:flex items-center gap-7">
              {navLinks.map((item) => (
                <a
                  key={item.id}
                  href={item.href}
                  className={`text-sm transition-colors ${
                    activeSection === item.id
                      ? 'font-medium text-[#121513]'
                      : 'text-[#5B615D] hover:text-[#121513]'
                  }`}
                >
                  {item.label}
                </a>
              ))}
            </nav>

            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={switchLocale}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[#121513]/15 px-2.5 py-1.5 font-mono text-xs text-[#121513] transition-colors hover:bg-[#121513]/5"
              >
                <Globe className="h-3.5 w-3.5" strokeWidth={1.5} />
                {isEn ? 'FR' : 'EN'}
              </button>
              <Link
                href={isAuthenticated ? '/dashboard' : '/login'}
                className="hidden sm:inline-block text-sm text-[#5B615D] transition-colors hover:text-[#121513]"
              >
                {isAuthenticated ? (isEn ? 'Dashboard' : 'Dashboard') : isEn ? 'Sign in' : 'Connexion'}
              </Link>
              <Link
                href={isAuthenticated ? '/dashboard' : '/register'}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#121513] px-3.5 py-2 text-xs font-medium text-[#F3F1EB] transition-colors hover:bg-[#232825] sm:px-4 sm:text-sm"
              >
                {isEn ? 'Start' : 'Démarrer'}
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              </Link>
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label={mobileMenuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
                aria-expanded={mobileMenuOpen}
                className="inline-flex md:hidden items-center justify-center rounded-lg border border-[#121513]/15 p-2 text-[#121513]"
              >
                {mobileMenuOpen ? (
                  <X className="h-4 w-4" strokeWidth={1.5} />
                ) : (
                  <Menu className="h-4 w-4" strokeWidth={1.5} />
                )}
              </button>
            </div>
          </div>

          {/* Mobile Drawer */}
          {mobileMenuOpen && (
            <div className="border-t border-[#121513]/10 bg-[#F3F1EB] px-6 py-4 md:hidden">
              <div className="flex flex-col gap-3">
                {navLinks.map((item) => (
                  <a
                    key={item.id}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="py-1.5 text-sm font-medium text-[#121513]"
                  >
                    {item.label}
                  </a>
                ))}
                <div className="flex items-center justify-between border-t border-[#121513]/10 pt-3">
                  <Link
                    href={isAuthenticated ? '/dashboard' : '/login'}
                    onClick={() => setMobileMenuOpen(false)}
                    className="text-sm text-[#5B615D]"
                  >
                    {isAuthenticated ? (isEn ? 'Open Dashboard' : 'Ouvrir le tableau de bord') : isEn ? 'Sign in' : 'Connexion'}
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      switchLocale();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#121513]/15 px-2.5 py-1 font-mono text-xs text-[#121513]"
                  >
                    <Globe className="h-3.5 w-3.5" strokeWidth={1.5} />
                    {isEn ? 'FR' : 'EN'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </header>

        {/* =====================================================================
            CHAPTER 01 — STICKY PRODUCT CARD DECK (REAL APP SCREENSHOTS)
           ===================================================================== */}
        <section id="scenes" className="mx-auto max-w-6xl px-6 py-20 sm:px-8 sm:py-28">
          <div
            data-reveal={revealedIds.scenes ? 'visible' : 'pending'}
            className="mb-14 grid gap-6 md:grid-cols-12 md:items-end"
          >
            <div className="md:col-span-7">
              <p className="mb-3 font-mono text-xs text-[#0B6B32]">
                {isEn ? '01 / Product scenes' : '01 / Scènes produit'}
              </p>
              <h2 className="font-display text-3xl font-semibold leading-[1.04] tracking-[-0.04em] text-[#121513] sm:text-5xl">
                {isEn
                  ? 'Every module of your commerce, built as one system'
                  : 'Chaque module de votre activité, réuni dans un seul studio'}
              </h2>
            </div>
            <p className="md:col-span-5 text-sm leading-relaxed text-[#5B615D] sm:text-base">
              {isEn
                ? 'Scroll through real screens from Innoica: online storefront, multi-image product pages, synchronized catalog, Pairing Code inbox, and group automation.'
                : 'Parcourez les vrais écrans d’Innoica : vitrine en ligne, fiches produits multi-images, catalogue synchronisé, boîte de réception Pairing Code et automatisation de groupes.'}
            </p>
          </div>

          <div className="space-y-8 md:space-y-12">
            {deckScenes.map((scene, idx) => (
              <article
                key={scene.index}
                ref={(el) => {
                  deckCardRefs.current[idx] = el;
                }}
                style={
                  {
                    '--deck-top': `${84 + idx * 16}px`,
                    '--deck-top-mobile': `${72 + idx * 10}px`,
                  } as React.CSSProperties
                }
                className="innoica-deck-card overflow-hidden rounded-2xl border border-[#121513]/12 bg-[#FFFEFA] shadow-sm"
              >
                <div className="grid gap-5 p-4 sm:gap-8 sm:p-8 lg:grid-cols-12 lg:items-center lg:gap-10">
                  {/* Left Editorial Copy */}
                  <div className="flex flex-col justify-between lg:col-span-5">
                    <div>
                      <div className="mb-4 flex items-center justify-between font-mono text-xs text-[#5B615D]">
                        <span className="tabular-nums text-[#0B6B32]">{scene.index}</span>
                        <span>{scene.kicker}</span>
                      </div>
                      <h3 className="font-display text-2xl font-semibold leading-[1.1] tracking-[-0.03em] text-[#121513] sm:text-3xl">
                        {scene.title}
                      </h3>
                      <p className="mt-4 text-sm leading-relaxed text-[#5B615D] sm:text-[15px]">
                        {scene.summary}
                      </p>

                      <ul className="mt-6 space-y-2.5 border-t border-[#121513]/10 pt-5">
                        {scene.points.map((pt) => (
                          <li key={pt} className="flex items-start gap-2.5 text-sm text-[#121513]">
                            <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#0B6B32]" strokeWidth={1.5} />
                            <span>{pt}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="mt-7">
                      <Link
                        href={scene.ctaHref}
                        className="group inline-flex items-center gap-2 rounded-lg border border-[#121513]/15 px-4 py-2.5 text-sm font-medium text-[#121513] transition-colors hover:border-[#121513] hover:bg-[#121513] hover:text-[#F3F1EB]"
                      >
                        <span>{scene.ctaLabel}</span>
                        <ArrowUpRight
                          className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                          strokeWidth={1.5}
                        />
                      </Link>
                    </div>
                  </div>

                  {/* Right Real Visual / Studio Panel */}
                  <div className="lg:col-span-7">
                    {scene.visualType === 'image' && scene.imageSrc ? (
                      <div className="overflow-hidden rounded-xl border border-[#121513]/12 bg-[#E8E5DC] p-2">
                        <div className="relative aspect-[16/10] w-full overflow-hidden rounded-lg bg-white">
                          <Image
                            src={scene.imageSrc}
                            alt={scene.imageAlt || scene.title}
                            fill
                            sizes="(max-width: 1024px) 100vw, 56vw"
                            className="object-cover object-top"
                          />
                        </div>
                      </div>
                    ) : scene.visualType === 'studio-inbox' ? (
                      /* Faithful Innoica Studio Pairing Code + Live Inbox Panel */
                      <div className="overflow-hidden rounded-xl border border-[#121513]/15 bg-[#0E1211] p-5 text-[#F3F1EB]">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                          <div className="flex items-center gap-2.5">
                            <Smartphone className="h-4 w-4 text-[#6EE7B7]" strokeWidth={1.5} />
                            <span className="text-sm font-medium">
                              {isEn ? 'WhatsApp Pairing & Inbox' : 'Appairage WhatsApp & Inbox'}
                            </span>
                          </div>
                          <span className="inline-flex items-center gap-2 font-mono text-xs text-[#6EE7B7]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#4ADE80]" />
                            {isEn ? 'Connected · +237 695 92 36 04' : 'Connecté · +237 695 92 36 04'}
                          </span>
                        </div>

                        <div className="mt-4 grid gap-4 sm:grid-cols-12">
                          <div className="rounded-lg border border-white/10 bg-[#161B19] p-4 sm:col-span-5">
                            <p className="font-mono text-[11px] text-[#8E9490]">
                              {isEn ? 'Pairing Code (No QR)' : 'Pairing Code (Zéro QR)'}
                            </p>
                            <p className="mt-2 font-mono text-2xl font-medium tracking-[0.18em] text-[#F3F1EB] tabular-nums">
                              X8K2-M9P4
                            </p>
                            <p className="mt-3 text-xs leading-relaxed text-[#A6ABA8]">
                              {isEn
                                ? 'Official phone-number linking with automatic session recovery.'
                                : 'Association officielle par numéro avec reconnexion automatique.'}
                            </p>
                          </div>

                          <div className="rounded-lg border border-white/10 bg-[#161B19] p-4 sm:col-span-7">
                            <div className="flex items-center justify-between text-xs text-[#A6ABA8]">
                              <span className="font-medium text-[#F3F1EB]">Made Easy Tech</span>
                              <span className="font-mono text-[11px] text-[#6EE7B7]">ai_active</span>
                            </div>
                            <div className="mt-3 space-y-2.5 text-xs">
                              <div className="rounded-lg bg-white/5 px-3 py-2 text-[#D6D3CB]">
                                {isEn
                                  ? 'Hello, I want to order 1 Ndolé aux Crevettes for Ndogbong.'
                                  : 'Bonjour, je souhaite commander 1 Ndolé aux Crevettes pour Ndogbong.'}
                              </div>
                              <div className="rounded-lg border border-[#4ADE80]/25 bg-[#12261C] px-3 py-2 text-[#E8F5EE]">
                                {isEn
                                  ? 'Order #ORD-4821 recorded (4 500 FCFA) and forwarded to your dispatch team.'
                                  : 'Commande #ORD-4821 enregistrée (4 500 FCFA) et transmise à votre équipe.'}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      /* Faithful Innoica Groups + Multimodal Whisper/Vision Panel */
                      <div className="overflow-hidden rounded-xl border border-[#121513]/15 bg-[#0E1211] p-5 text-[#F3F1EB]">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                          <div className="flex items-center gap-2.5">
                            <Users className="h-4 w-4 text-[#6EE7B7]" strokeWidth={1.5} />
                            <span className="text-sm font-medium">
                              {isEn ? 'Groups, Voice & Vision AI' : 'Groupes, Vocaux & Vision IA'}
                            </span>
                          </div>
                          <span className="font-mono text-xs text-[#A6ABA8]">
                            {isEn ? 'Strict opt-in · Whisper INT8' : 'Opt-in strict · Whisper INT8'}
                          </span>
                        </div>

                        <div className="mt-4 grid gap-4 sm:grid-cols-2">
                          <div className="rounded-lg border border-white/10 bg-[#161B19] p-4">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-[#F3F1EB]">
                                {isEn ? 'Authorized Group' : 'Groupe autorisé'}
                              </span>
                              <span className="font-mono text-[11px] text-[#6EE7B7]">smart_needed</span>
                            </div>
                            <div className="mt-3 space-y-2 text-xs text-[#C2C6C3]">
                              <p className="rounded bg-white/5 px-2.5 py-1.5 font-mono text-[11px]">
                                /boost · /goal · /catalogue
                              </p>
                              <p className="leading-relaxed text-[#A6ABA8]">
                                {isEn
                                  ? 'Replies only when mentioned, greeted, or invoked. Unconfigured personal groups remain 100% silent.'
                                  : 'Répond uniquement sur mention, salutation autorisée ou commande. Vos groupes personnels non configurés restent 100 % silencieux.'}
                              </p>
                            </div>
                          </div>

                          <div className="rounded-lg border border-white/10 bg-[#161B19] p-4">
                            <div className="flex items-center justify-between text-xs">
                              <span className="inline-flex items-center gap-1.5 font-medium text-[#F3F1EB]">
                                <Mic className="h-3.5 w-3.5 text-[#6EE7B7]" strokeWidth={1.5} />
                                {isEn ? 'Local Voice & Photo' : 'Vocal local & Photo'}
                              </span>
                              <span className="font-mono text-[11px] text-[#A6ABA8]">0:09</span>
                            </div>
                            <div className="mt-3 flex h-8 items-end gap-1">
                              {WAVEFORM_BARS.slice(0, 14).map((h, barIdx) => (
                                <span
                                  key={barIdx}
                                  className="w-1.5 rounded-full bg-[#6EE7B7]/80"
                                  style={{ height: `${h}px` }}
                                />
                              ))}
                            </div>
                            <p className="mt-3 text-xs leading-relaxed text-[#A6ABA8]">
                              {isEn
                                ? 'Transcribed locally without per-minute external API fees.'
                                : 'Transcrit localement sur serveur sans coût externe à la minute.'}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* =====================================================================
            CHAPTER 02 — PINNED SHOWCASE REEL (360svh DARK THEATER, REAL SCREENS)
           ===================================================================== */}
        <section
          id="reel"
          ref={reelStageRef}
          className="innoica-reel-stage text-[#F3F1EB]"
        >
          <div className="innoica-reel-sticky flex flex-col justify-between py-16 sm:py-20">
            {/* Ambient blurred backdrop crossfading to match active real screenshot */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
              <Image
                src={activeReelItem.imageSrc}
                alt=""
                fill
                sizes="100vw"
                className="object-cover opacity-35 blur-[28px] brightness-50 saturate-110 transition-opacity duration-500"
              />
              <div className="absolute inset-0 bg-[#0E1211]/65" />
            </div>

            <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-wrap items-end justify-between gap-4 px-6 sm:px-8">
              <div>
                <p className="mb-2 font-mono text-xs text-[#6EE7B7]">
                  {isEn ? '02 / Live app showcase' : '02 / L’application en conditions réelles'}
                </p>
                <h2 className="font-display text-3xl font-semibold tracking-[-0.04em] text-[#F3F1EB] sm:text-5xl">
                  {isEn ? 'Real screens, zero mockups' : 'De vraies interfaces, zéro décor fictif'}
                </h2>
              </div>

              {/* Accessible step pills */}
              <div className="flex items-center gap-2">
                {reelItems.map((item, idx) => (
                  <button
                    key={item.num}
                    type="button"
                    onClick={() => jumpToReelSlide(idx)}
                    className={`rounded-lg border px-3 py-1.5 font-mono text-xs tabular-nums transition-colors ${
                      activeReelIdx === idx
                        ? 'border-[#6EE7B7] bg-[#6EE7B7]/15 text-[#F3F1EB]'
                        : 'border-white/15 text-[#A6ABA8] hover:border-white/30 hover:text-white'
                    }`}
                  >
                    {item.num}
                  </button>
                ))}
              </div>
            </div>

            {/* Pinned Sequential Showcase Collage (Desktop + Mobile responsive framing) */}
            <div className="relative z-10 mx-auto my-auto w-full max-w-6xl px-4 py-4 sm:px-8 sm:py-8">
              {useScrollChoreography ? (
                <div className="relative mx-auto h-[300px] max-w-4xl sm:h-[420px] lg:h-[470px]">
                  {reelItems.map((item, idx) => {
                    const segStart = idx * 0.24;
                    const segEnd = segStart + 0.22;
                    const localP = segmentProgress(reelProgress, segStart, segEnd);
                    const isActive = idx === activeReelIdx;
                    const isVisible = idx === 0 ? true : localP > 0.02;
                    const enterP = idx === 0 ? 1 : localP;
                    const xVal = isMobile ? '0%' : item.xOffset;
                    const yVal = isMobile ? `${(idx - 1.5) * 2}%` : item.yOffset;
                    const rotVal = isMobile ? (idx % 2 === 0 ? '-1.1deg' : '1.1deg') : item.rot;

                    return (
                      <figure
                        key={item.num}
                        style={{
                          opacity: isVisible ? (isActive ? 1 : 0.36) : 0,
                          transform: `translate3d(${xVal}, calc(${yVal} + ${(1 - enterP) * (isMobile ? 42 : 64)}px), 0) scale(${(0.9 + enterP * 0.1).toFixed(4)}) rotate(${rotVal})`,
                          zIndex: isActive ? 20 : 10 + idx,
                        }}
                        className="absolute inset-x-0 top-1/2 mx-auto w-[92%] -translate-y-1/2 overflow-hidden rounded-xl border-[4px] border-[#FFFEFA] bg-[#FFFEFA] shadow-2xl transition-opacity duration-300 will-change-transform sm:w-[78%] sm:border-[5px]"
                      >
                        <div className="relative aspect-[16/10] w-full overflow-hidden rounded-md bg-zinc-100">
                          <Image
                            src={item.imageSrc}
                            alt={item.label}
                            fill
                            sizes="(max-width: 1024px) 92vw, 680px"
                            className="object-cover object-top"
                          />
                        </div>
                        <figcaption className="flex items-center justify-between gap-2 px-3 py-2 font-mono text-[11px] text-[#121513]">
                          <span className="truncate font-medium">{item.num} — {item.label}</span>
                          <span className="hidden sm:inline shrink-0 text-[#5B615D]">{item.caption}</span>
                        </figcaption>
                      </figure>
                    );
                  })}
                </div>
              ) : (
                <div className="grid gap-6 sm:grid-cols-2">
                  {reelItems.slice(0, 3).map((item) => (
                    <figure
                      key={item.num}
                      className="overflow-hidden rounded-xl border-4 border-[#FFFEFA] bg-[#FFFEFA] shadow-xl"
                    >
                      <div className="relative aspect-[16/10] w-full overflow-hidden rounded bg-zinc-100">
                        <Image
                          src={item.imageSrc}
                          alt={item.label}
                          fill
                          sizes="(max-width: 768px) 100vw, 50vw"
                          className="object-cover object-top"
                        />
                      </div>
                      <figcaption className="flex items-center justify-between px-3 py-2 font-mono text-[11px] text-[#121513]">
                        <span className="font-medium">{item.num} — {item.label}</span>
                        <span className="text-[#5B615D]">{item.caption}</span>
                      </figcaption>
                    </figure>
                  ))}
                </div>
              )}
            </div>

            <div className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-6 font-mono text-xs text-[#A6ABA8] sm:px-8">
              <span>{activeReelItem.label}</span>
              <span className="tabular-nums">{activeReelItem.num} / 04</span>
            </div>
          </div>
        </section>

        {/* =====================================================================
            CHAPTER 03 — INTERACTIVE SIMULATOR & FCFA ROI (#121614 DARK EDITORIAL)
           ===================================================================== */}
        <section id="simulator" className="bg-[#121614] py-20 text-[#F3F1EB] sm:py-28">
          <div className="mx-auto max-w-6xl px-6 sm:px-8">
            <div className="mb-12 grid gap-6 md:grid-cols-12 md:items-end">
              <div className="md:col-span-7">
                <p className="mb-3 font-mono text-xs text-[#6EE7B7]">
                  {isEn ? '03 / Interactive proof & ROI' : '03 / Simulateur & rentabilité FCFA'}
                </p>
                <h2 className="font-display text-3xl font-semibold leading-[1.04] tracking-[-0.04em] text-[#F3F1EB] sm:text-5xl">
                  {isEn
                    ? 'Test the AI response and measure your monthly gain'
                    : 'Testez la réponse IA et mesurez votre gain mensuel'}
                </h2>
              </div>
              <p className="md:col-span-5 text-sm leading-relaxed text-[#A6ABA8] sm:text-base">
                {isEn
                  ? 'Switch industries, toggle instant human takeover, and adjust daily WhatsApp volume.'
                  : 'Changez de secteur, testez la reprise humaine instantanée et ajustez votre volume quotidien.'}
              </p>
            </div>

            <div className="grid gap-8 lg:grid-cols-12">
              {/* Left: WhatsApp Conversation Simulator */}
              <div className="rounded-2xl border border-white/12 bg-[#171C1A] p-6 lg:col-span-7">
                {/* Persona Tabs */}
                <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-4">
                  {(Object.keys(personas) as PersonaKey[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setSimPersona(key);
                        setSimAudioPlaying(false);
                      }}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                        simPersona === key
                          ? 'bg-[#F3F1EB] text-[#0E1211]'
                          : 'border border-white/10 text-[#C2C6C3] hover:border-white/25 hover:text-white'
                      }`}
                    >
                      {personas[key].label}
                    </button>
                  ))}
                </div>

                {/* Chat Header */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[#F3F1EB]">{currentPersona.customerName}</p>
                    <p className="font-mono text-xs text-[#8E9490] tabular-nums">
                      {currentPersona.customerPhone} · {currentPersona.contextTag}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSimMode((m) => (m === 'ai' ? 'takeover' : 'ai'))}
                    className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      simMode === 'ai'
                        ? 'border-[#4ADE80]/30 bg-[#12261C] text-[#6EE7B7] hover:bg-[#183325]'
                        : 'border-amber-400/35 bg-amber-950/40 text-amber-200 hover:bg-amber-950/60'
                    }`}
                  >
                    {simMode === 'ai' ? (
                      <>
                        <UserCheck className="h-3.5 w-3.5" strokeWidth={1.5} />
                        {isEn ? 'Simulate human takeover' : 'Simuler la reprise humaine'}
                      </>
                    ) : (
                      <>
                        <Bot className="h-3.5 w-3.5" strokeWidth={1.5} />
                        {isEn ? 'Return to AI mode' : 'Repasser en mode IA'}
                      </>
                    )}
                  </button>
                </div>

                {/* Chat Messages */}
                <div className="mt-5 space-y-4 rounded-xl border border-white/10 bg-[#0E1211] p-4">
                  {/* Incoming client message + optional voice toggle */}
                  <div className="max-w-[88%] rounded-xl border border-white/10 bg-[#1B221F] p-3.5">
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setSimAudioPlaying((v) => !v)}
                        className="inline-flex items-center gap-2 rounded-md border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[11px] text-[#D6D3CB] transition-colors hover:bg-white/10"
                      >
                        {simAudioPlaying ? (
                          <Pause className="h-3 w-3 text-[#6EE7B7]" strokeWidth={1.5} />
                        ) : (
                          <Play className="h-3 w-3 text-[#6EE7B7]" strokeWidth={1.5} />
                        )}
                        <span>{isEn ? 'Voice note' : 'Message vocal'} · {currentPersona.voiceDuration}</span>
                      </button>
                      <span className="font-mono text-[10px] text-[#8E9490]">Whisper INT8</span>
                    </div>
                    <p className="text-sm leading-relaxed text-[#E7E5DF]">{currentPersona.incoming}</p>
                  </div>

                  {/* Outgoing reply (AI or Human) */}
                  <div className="ml-auto max-w-[88%] rounded-xl border border-[#4ADE80]/25 bg-[#12261C] p-3.5">
                    <div className="mb-1.5 flex items-center justify-between font-mono text-[11px] text-[#6EE7B7]">
                      <span>
                        {simMode === 'ai'
                          ? isEn
                            ? 'Innoica AI Agent · 1.4s'
                            : 'Agent IA Innoica · 1,4 s'
                          : isEn
                            ? 'Human Operator (AI paused)'
                            : 'Opérateur humain (IA en pause)'}
                      </span>
                      <span className="tabular-nums">24/7</span>
                    </div>
                    <p className="break-words [overflow-wrap:anywhere] text-sm leading-relaxed text-[#F3F1EB]">
                      {simMode === 'ai' ? currentPersona.aiReply : currentPersona.humanReply}
                    </p>
                  </div>
                </div>
              </div>

              {/* Right: Hairline 2x2 ROI Metric Grid + Slider */}
              <div className="flex flex-col justify-between rounded-2xl border border-white/12 bg-[#171C1A] p-6 lg:col-span-5">
                <div>
                  <div className="flex items-center justify-between">
                    <label htmlFor="conv-slider" className="text-sm font-medium text-[#F3F1EB]">
                      {isEn ? 'Daily WhatsApp conversations' : 'Conversations WhatsApp / jour'}
                    </label>
                    <span className="font-mono text-lg font-medium text-[#6EE7B7] tabular-nums">
                      {conversationsPerDay}
                    </span>
                  </div>

                  <input
                    id="conv-slider"
                    type="range"
                    min={10}
                    max={120}
                    step={5}
                    value={conversationsPerDay}
                    onChange={(e) => setConversationsPerDay(Number(e.target.value))}
                    className="atelier-range mt-4 w-full"
                  />
                  <div className="mt-1.5 flex justify-between font-mono text-[11px] text-[#8E9490] tabular-nums">
                    <span>10 / j</span>
                    <span>60 / j</span>
                    <span>120 / j</span>
                  </div>

                  {/* 2x2 Hairline Metric Grid */}
                  <div className="mt-6 grid grid-cols-2 border-t border-l border-white/12">
                    <div className="border-r border-b border-white/12 p-4">
                      <p className="font-mono text-[11px] text-[#8E9490]">
                        {isEn ? 'Hours saved / mo' : 'Heures gagnées / mois'}
                      </p>
                      <p className="mt-2 font-display text-2xl font-semibold text-[#F3F1EB] tabular-nums">
                        {savedHoursPerMonth} h
                      </p>
                    </div>
                    <div className="border-r border-b border-white/12 p-4">
                      <p className="font-mono text-[11px] text-[#8E9490]">
                        {isEn ? 'Efficiency score' : 'Score efficacité'}
                      </p>
                      <p className="mt-2 font-display text-2xl font-semibold text-[#6EE7B7] tabular-nums">
                        {efficiencyScore}/100
                      </p>
                    </div>
                    <div className="border-r border-b border-white/12 p-4">
                      <p className="font-mono text-[11px] text-[#8E9490]">
                        {isEn ? 'Net monthly gain' : 'Gain net mensuel'}
                      </p>
                      <p className="mt-2 font-display text-xl font-semibold text-[#F3F1EB] tabular-nums">
                        +{formatFcfa(netGainFcfa)} FCFA
                      </p>
                    </div>
                    <div className="border-r border-b border-white/12 p-4">
                      <p className="font-mono text-[11px] text-[#8E9490]">
                        {isEn ? 'Plan compared' : 'Base comparée'}
                      </p>
                      <p className="mt-2 font-display text-xl font-semibold text-[#C2C6C3] tabular-nums">
                        6 500 FCFA
                      </p>
                    </div>
                  </div>
                </div>

                <p className="mt-5 text-xs leading-relaxed text-[#8E9490]">
                  {isEn
                    ? 'Estimate based on 4 min average handling time and 120 000 FCFA monthly operator benchmark.'
                    : 'Estimation basée sur 4 min par échange et un coût opérateur de référence de 120 000 FCFA/mois.'}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* =====================================================================
            CHAPTER 04 — ARCHITECTURE & CAPABILITIES (1/3 + 2/3 EDITORIAL GRID)
           ===================================================================== */}
        <section id="expertise" className="mx-auto max-w-6xl px-6 py-20 sm:px-8 sm:py-28">
          <div className="grid gap-12 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <p className="mb-3 font-mono text-xs text-[#0B6B32]">
                {isEn ? '04 / Architecture' : '04 / Architecture & savoir-faire'}
              </p>
              <h2 className="font-display text-3xl font-semibold leading-[1.06] tracking-[-0.04em] text-[#121513] sm:text-4xl">
                {isEn
                  ? 'Engineered for real WhatsApp traffic, not demos'
                  : 'Conçu pour le vrai trafic WhatsApp, pas pour des démos'}
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-[#5B615D]">
                {isEn
                  ? 'Isolated workers, PostgreSQL Row-Level Security, encrypted BYOK keys, and deterministic human takeover.'
                  : 'Workers isolés, sécurité PostgreSQL RLS, clés BYOK chiffrées et reprise humaine déterministe.'}
              </p>
            </div>

            <div className="grid gap-6 sm:grid-cols-2 lg:col-span-8">
              {capabilities.map((cap) => (
                <div
                  key={cap.title}
                  className="hover-card-lift rounded-2xl border border-[#121513]/12 bg-[#FFFEFA] p-6"
                >
                  <h3 className="font-display text-lg font-semibold text-[#121513]">{cap.title}</h3>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {cap.items.map((chip) => (
                      <span
                        key={chip}
                        className="rounded-md border border-[#121513]/15 px-2.5 py-1 text-xs text-[#121513] transition-colors hover:border-[#0B6B32] hover:bg-[#0B6B32] hover:text-[#F3F1EB]"
                      >
                        {chip}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* =====================================================================
            CHAPTER 05 — PRICING FCFA & FAQ
           ===================================================================== */}
        <section id="pricing" className="border-t border-[#121513]/10 py-20 sm:py-28">
          <div className="mx-auto max-w-6xl px-6 sm:px-8">
            <div className="mb-12 flex flex-wrap items-end justify-between gap-6">
              <div>
                <p className="mb-3 font-mono text-xs text-[#0B6B32]">
                  {isEn ? '05 / Transparent pricing' : '05 / Tarifs transparents en FCFA'}
                </p>
                <h2 className="font-display text-3xl font-semibold leading-[1.04] tracking-[-0.04em] text-[#121513] sm:text-5xl">
                  {isEn ? 'Simple plans for every stage' : 'Des forfaits clairs, sans frais cachés'}
                </h2>
              </div>

              <div className="inline-flex rounded-lg border border-[#121513]/15 bg-[#FFFEFA] p-1">
                <button
                  type="button"
                  onClick={() => setBillingCycle('monthly')}
                  className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    billingCycle === 'monthly'
                      ? 'bg-[#121513] text-[#F3F1EB]'
                      : 'text-[#5B615D] hover:text-[#121513]'
                  }`}
                >
                  {isEn ? 'Monthly' : 'Mensuel'}
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('yearly')}
                  className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    billingCycle === 'yearly'
                      ? 'bg-[#121513] text-[#F3F1EB]'
                      : 'text-[#5B615D] hover:text-[#121513]'
                  }`}
                >
                  {isEn ? 'Annual -10%' : 'Annuel -10%'}
                </button>
              </div>
            </div>

            <div className="grid gap-6 md:grid-cols-3">
              {pricingPlans.map((plan) => {
                const price =
                  billingCycle === 'yearly' ? Math.round(plan.monthly * 0.9) : plan.monthly;
                return (
                  <div
                    key={plan.name}
                    className={`flex flex-col justify-between rounded-2xl border p-6 ${
                      plan.highlight
                        ? 'border-[#121513] bg-[#121513] text-[#F3F1EB]'
                        : 'border-[#121513]/12 bg-[#FFFEFA] text-[#121513]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <h3 className="font-display text-lg font-semibold">{plan.name}</h3>
                        {plan.highlight && (
                          <span className="font-mono text-[11px] text-[#6EE7B7]">
                            {isEn ? 'Recommended' : 'Recommandé'}
                          </span>
                        )}
                      </div>
                      <p
                        className={`mt-2 text-sm leading-relaxed ${
                          plan.highlight ? 'text-[#A6ABA8]' : 'text-[#5B615D]'
                        }`}
                      >
                        {plan.description}
                      </p>

                      <div className="mt-6 flex items-baseline gap-1.5">
                        <span className="font-display text-3xl font-semibold tabular-nums">
                          {price === 0 ? '0 FCFA' : `${formatFcfa(price)} FCFA`}
                        </span>
                        {price > 0 && (
                          <span
                            className={`font-mono text-xs ${
                              plan.highlight ? 'text-[#8E9490]' : 'text-[#5B615D]'
                            }`}
                          >
                            /{isEn ? 'mo' : 'mois'}
                          </span>
                        )}
                      </div>

                      <ul
                        className={`mt-6 space-y-2.5 border-t pt-5 text-sm ${
                          plan.highlight ? 'border-white/10' : 'border-[#121513]/10'
                        }`}
                      >
                        {plan.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-2.5">
                            <Check
                              className={`mt-0.5 h-4 w-4 shrink-0 ${
                                plan.highlight ? 'text-[#6EE7B7]' : 'text-[#0B6B32]'
                              }`}
                              strokeWidth={1.5}
                            />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <Link
                      href={isAuthenticated ? '/dashboard' : '/register'}
                      className={`mt-8 inline-flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors ${
                        plan.highlight
                          ? 'bg-[#F3F1EB] text-[#0E1211] hover:bg-white'
                          : 'bg-[#121513] text-[#F3F1EB] hover:bg-[#232825]'
                      }`}
                    >
                      {plan.cta}
                      <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                    </Link>
                  </div>
                );
              })}
            </div>

            {/* FAQ */}
            <div id="faq" className="mt-24 grid gap-10 lg:grid-cols-12">
              <div className="lg:col-span-4">
                <p className="mb-3 font-mono text-xs text-[#0B6B32]">FAQ</p>
                <h2 className="font-display text-3xl font-semibold tracking-[-0.04em] text-[#121513]">
                  {isEn ? 'Frequently asked questions' : 'Questions fréquentes'}
                </h2>
              </div>

              <div className="divide-y divide-[#121513]/12 border-y border-[#121513]/12 lg:col-span-8">
                {faqs.map((item, idx) => {
                  const isOpen = openFaq === idx;
                  return (
                    <div key={item.q}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpenFaq(isOpen ? null : idx)}
                        className="flex w-full items-center justify-between gap-4 py-5 text-left text-sm font-medium text-[#121513] sm:text-base"
                      >
                        <span>{item.q}</span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-[#5B615D] transition-transform duration-150 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                          strokeWidth={1.5}
                        />
                      </button>
                      {isOpen && (
                        <p className="pb-5 text-sm leading-relaxed text-[#5B615D]">{item.a}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* =====================================================================
            CHAPTER 06 — CINEMATIC FINALE & EDITORIAL FOOTER (#0E1211)
           ===================================================================== */}
        <footer className="bg-[#0E1211] text-[#F3F1EB]">
          <div className="mx-auto max-w-6xl px-6 py-24 sm:px-8 sm:py-32">
            <p className="mb-4 font-mono text-xs text-[#6EE7B7]">
              {isEn ? '06 / Launch now' : '06 / Passer à l’action'}
            </p>
            <h2 className="max-w-4xl font-display text-4xl font-semibold leading-[0.98] tracking-[-0.045em] text-[#F3F1EB] sm:text-6xl">
              {isEn
                ? 'Launch your online store and WhatsApp AI agent today'
                : 'Lancez votre boutique en ligne et votre agent WhatsApp aujourd’hui'}
            </h2>

            <div className="mt-10 flex flex-wrap items-center gap-4">
              <Link
                href={isAuthenticated ? '/dashboard' : '/register'}
                className="inline-flex items-center gap-2 rounded-lg bg-[#F3F1EB] px-6 py-3.5 text-sm font-medium text-[#0E1211] transition-colors hover:bg-white"
              >
                {isEn ? 'Create my free studio' : 'Créer mon espace gratuit'}
                <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
              </Link>
              {storeEnabled && (
                <Link
                  href="/store/workspace-ethan"
                  className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-5 py-3.5 text-sm font-medium text-[#F3F1EB] transition-colors hover:border-white/35 hover:bg-white/5"
                >
                  <ShoppingBag className="h-4 w-4" strokeWidth={1.5} />
                  {isEn ? 'Visit a live Innoica store' : 'Visiter une boutique réelle'}
                </Link>
              )}
            </div>

            <div className="mt-20 flex flex-col justify-between gap-6 border-t border-white/10 pt-8 text-xs text-[#8E9490] sm:flex-row sm:items-center">
              <div className="flex items-center gap-4">
                <BrandLogo tone="dark" size="sm" subtitle="Agent Studio" />
                <span className="hidden sm:inline font-mono">·</span>
                <span className="inline-flex items-center gap-1.5 font-mono">
                  <Lock className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span>{isEn ? 'Sovereign Pairing · RLS' : 'Pairing Souverain · RLS'}</span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-5 font-mono">
                <Link href="/terms" className="transition-colors hover:text-[#F3F1EB]">
                  {isEn ? 'Terms' : 'Conditions'}
                </Link>
                <Link href="/privacy" className="transition-colors hover:text-[#F3F1EB]">
                  {isEn ? 'Privacy' : 'Confidentialité'}
                </Link>
                <button
                  type="button"
                  onClick={switchLocale}
                  className="transition-colors hover:text-[#F3F1EB]"
                >
                  {isEn ? 'Français' : 'English'}
                </button>
                <span className="tabular-nums">© 2026 INNOICA</span>
              </div>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
