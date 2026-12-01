'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { Link, usePathname, useRouter } from '@/i18n/routing';
import { BrandLogo } from '@/components/brand-logo';
import { isStoreModuleEnabled } from '@/lib/feature-flags';
import {
  ArrowRight,
  Bot,
  Check,
  ChevronDown,
  Eye,
  FileSpreadsheet,
  Globe,
  Layers,
  Lock,
  Menu,
  MessageSquare,
  Mic,
  Pause,
  Play,
  ShieldCheck,
  ShoppingBag,
  Sliders,
  Smartphone,
  Terminal,
  UserCheck,
  Users,
  X,
} from 'lucide-react';

interface LandingClientProps {
  locale: 'fr' | 'en';
  isAuthenticated: boolean;
}

type StudioTab = 'inbox' | 'groups' | 'store' | 'vision';
type PersonaKey = 'commerce' | 'agency' | 'booking' | 'restaurant';
type PipelineStageKey = 'pairing' | 'multimodal' | 'groups' | 'commerce';

const WAVEFORM_BARS = [6, 12, 18, 10, 14, 20, 8, 16, 22, 14, 8, 12, 18, 16, 10, 6];

export function LandingClient({ locale, isAuthenticated }: LandingClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const isEn = locale === 'en';

  const rootRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLElement>(null);

  const [isPastHero, setIsPastHero] = useState(false);
  const [activeSection, setActiveSection] = useState<string>('');
  const [revealArmed, setRevealArmed] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});

  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [activePipelineStage, setActivePipelineStage] = useState<PipelineStageKey>('pairing');
  const [activeStudioTab, setActiveStudioTab] = useState<StudioTab>('inbox');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Simulator & ROI State
  const [simPersona, setSimPersona] = useState<PersonaKey>('commerce');
  const [simMode, setSimMode] = useState<'ai' | 'takeover'>('ai');
  const [simAudioPlaying, setSimAudioPlaying] = useState(false);
  const [simBenchAudioPlaying, setSimBenchAudioPlaying] = useState(false);
  const [conversationsPerDay, setConversationsPerDay] = useState(45);
  const [minsPerConv, setMinsPerConv] = useState(4);
  const [operatorMonthlyCost] = useState(120000);

  // Verification milestones inside simulator
  const [unlockedBadges, setUnlockedBadges] = useState<{
    testedVocal: boolean;
    testedTakeover: boolean;
  }>({
    testedVocal: false,
    testedTakeover: false,
  });

  const switchLocale = () => {
    router.replace(pathname, { locale: isEn ? 'fr' : 'en' });
  };

  // Adaptive header transition when scrolling past the nocturnal hero
  useEffect(() => {
    const updateScrollState = () => {
      const heroEl = heroRef.current;
      if (!heroEl) return;
      const threshold = Math.max(120, heroEl.offsetHeight - 96);
      setIsPastHero(window.scrollY > threshold);
    };

    updateScrollState();
    window.addEventListener('scroll', updateScrollState, { passive: true });
    window.addEventListener('resize', updateScrollState, { passive: true });
    return () => {
      window.removeEventListener('scroll', updateScrollState);
      window.removeEventListener('resize', updateScrollState);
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

  // Progressive scroll-reveal & active section observer (respects prefers-reduced-motion)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const rootEl = rootRef.current;
    if (!rootEl) return;

    const sectionNodes = Array.from(rootEl.querySelectorAll<HTMLElement>('section[id]'));
    const sectionObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveSection(entry.target.id);
          }
        }
      },
      { rootMargin: '-30% 0px -55% 0px', threshold: 0 }
    );
    sectionNodes.forEach((node) => sectionObserver.observe(node));

    if (prefersReduced) {
      return () => sectionObserver.disconnect();
    }

    const revealNodes = Array.from(rootEl.querySelectorAll<HTMLElement>('[data-reveal-id]'));
    const initialVisible: Record<string, boolean> = {};
    revealNodes.forEach((node) => {
      const id = node.dataset.revealId;
      if (!id) return;
      const rect = node.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.92) {
        initialVisible[id] = true;
      }
    });
    setRevealedIds(initialVisible);
    setRevealArmed(true);

    const revealObserver = new IntersectionObserver(
      (entries) => {
        setRevealedIds((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const entry of entries) {
            if (entry.isIntersecting) {
              const id = (entry.target as HTMLElement).dataset.revealId;
              if (id && !next[id]) {
                next[id] = true;
                changed = true;
              }
              revealObserver.unobserve(entry.target);
            }
          }
          return changed ? next : prev;
        });
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 }
    );

    revealNodes.forEach((node) => {
      const id = node.dataset.revealId;
      if (id && !initialVisible[id]) {
        revealObserver.observe(node);
      }
    });

    return () => {
      sectionObserver.disconnect();
      revealObserver.disconnect();
    };
  }, []);

  const revealState = (id: string) => (revealedIds[id] ? 'visible' : 'pending');

  // ROI Math (strictly formatted in FCFA with tabular figures)
  const monthlyConvs = conversationsPerDay * 30;
  const hoursSavedPerMonth = Math.round((monthlyConvs * minsPerConv) / 60);
  const hourlyRate = operatorMonthlyCost / 160;
  const monthlySavingsXaf = Math.round(hoursSavedPerMonth * hourlyRate);
  const agentPrice = billingCycle === 'yearly' ? 3150 : 3500;
  const netSavingsXaf = Math.max(0, monthlySavingsXaf - agentPrice);
  const efficiencyScore = Math.min(
    99,
    Math.round(46 + (conversationsPerDay / 160) * 30 + (hoursSavedPerMonth / 110) * 23)
  );
  const costComparisonRatio = Math.max(
    4,
    Math.min(100, Math.round((agentPrice / Math.max(agentPrice, monthlySavingsXaf)) * 100))
  );

  const formatXaf = (val: number) =>
    val.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

  const navItems = [
    { id: 'solution', label: isEn ? 'Atelier' : 'Pourquoi Innoica' },
    { id: 'architecture', label: isEn ? 'Pipeline' : 'Pipeline Souverain' },
    { id: 'simulator', label: isEn ? 'Simulator' : 'Simulateur' },
    { id: 'studio-tour', label: isEn ? 'Studio' : 'Interface' },
    { id: 'pricing', label: isEn ? 'Pricing' : 'Tarifs FCFA' },
    { id: 'faq', label: 'FAQ' },
  ];

  const pipelineStages: Record<
    PipelineStageKey,
    {
      index: string;
      shortLabel: string;
      title: string;
      summary: string;
      engine: string;
      latency: string;
      security: string;
      inboundLabel: string;
      inboundSample: string;
      processSteps: string[];
      outboundSample: string;
    }
  > = {
    pairing: {
      index: '01',
      shortLabel: 'Pairing Code',
      title: isEn ? 'Baileys 8-character Pairing Code' : 'Connexion Pairing Code Baileys',
      summary: isEn
        ? 'Link your business WhatsApp number directly from your phone with an 8-character pairing code. Zero QR code, no second screen required, automatic session recovery.'
        : 'Jumelage direct sur votre téléphone par code à 8 caractères, sans aucun QR code ni second écran. Maintien actif et reconnexion automatique 24/7.',
      engine: 'Baileys Socket • Auto-keepalive',
      latency: '< 180 ms',
      security: 'Session isolée par agent',
      inboundLabel: isEn ? 'Phone number submitted' : 'Numéro professionnel saisi',
      inboundSample: '+237 695 92 36 04  →  Code généré : INNO-8492',
      processSteps: isEn
        ? [
            '8-character code entered directly inside WhatsApp on the same phone',
            'Persistent multi-device credentials stored on isolated worker volume',
            'Automatic presence control: zero typing indicator when conversation is paused',
          ]
        : [
            'Validation du code à 8 caractères directement dans WhatsApp sur le même mobile',
            'Session multi-appareils persistante isolée sur le worker dédié',
            'Contrôle strict de présence : aucun indicateur d’écriture si la discussion est en pause',
          ],
      outboundSample: 'status: connected • Africa/Douala UTC+1 • 0 rupture',
    },
    multimodal: {
      index: '02',
      shortLabel: isEn ? 'Voice & Vision' : 'Vocaux & Vision',
      title: isEn ? 'Local Whisper INT8, Vision & RAG Documents' : 'Vision IA, Documents & Vocaux Whisper',
      summary: isEn
        ? 'Voice notes are transcribed locally via Faster-Whisper INT8 with zero per-minute billing. Receipts and product photos are read via Llama 3.2 11B & Gemini alongside PDF, Word, and Excel catalogs.'
        : 'Transcription locale des notes vocales par Faster-Whisper INT8 sans facturation à la minute. Lecture d’images (Llama 3.2 11B & Gemini) et indexation vectorielle PDF, DOCX et XLSX.',
      engine: 'Faster-Whisper INT8 + Llama 3.2 11B',
      latency: '0.9 s — 1.4 s',
      security: 'BYOK chiffré AES-256-GCM',
      inboundLabel: isEn ? 'Inbound WhatsApp media' : 'Média entrant sur WhatsApp',
      inboundSample: 'Message Vocal (0:14) + recu_orange_money.jpg',
      processSteps: isEn
        ? [
            'Audio decoded locally on CPU INT8 worker in French or English',
            'Receipt amount & transaction reference verified by multimodal vision',
            'Semantic lookup across vectorized PDF/XLSX price sheets (< 80 ms)',
          ]
        : [
            'Décodage vocal local sur worker CPU INT8 en français et en anglais',
            'Extraction du montant et de la référence sur photo ou reçu Mobile Money',
            'Recherche sémantique dans vos grilles PDF, Word et Excel en moins de 80 ms',
          ],
      outboundSample: 'Réf CI260312.1840 • 35 000 FCFA vérifiés • Réponse citée prête',
    },
    groups: {
      index: '03',
      shortLabel: isEn ? 'Groups & Shield' : 'Groupes & Filtre',
      title: isEn ? 'Opt-in Group Intelligence & Anti-Link Shield' : 'Groupes WhatsApp & Modération Anti-Liens',
      summary: isEn
        ? 'Strict opt-in per group with three intervention modes (Smart, Mention-only, Silent) plus automated external link removal, domain whitelists, and infraction logging.'
        : 'Activation stricte groupe par groupe selon 3 modes (Intelligent, Sur invitation, Silencieux), suppression automatique des liens non autorisés et journal d’infractions.',
      engine: 'Rule Engine + Cited Replies',
      latency: '< 120 ms',
      security: 'Whitelist de domaines vérifiée',
      inboundLabel: isEn ? 'Group message inspected' : 'Message inspecté dans le groupe',
      inboundSample: 'Club Entrepreneurs Douala • lien externe t.me/... détecté',
      processSteps: isEn
        ? [
            'Unconfigured or inactive groups are ignored before any AI call',
            'Unauthorized links deleted instantly while whitelisted store links pass',
            'Relevant member questions receive a contextual quoted reply in group',
          ]
        : [
            'Les groupes non activés sont ignorés en amont sans consommer de requêtes IA',
            'Suppression immédiate des liens suspects hors domaines autorisés',
            'Réponse citée uniquement lorsque la question concerne votre catalogue',
          ],
      outboundSample: 'Lien supprimé • Avertissement ciblé • 0 faux positif',
    },
    commerce: {
      index: '04',
      shortLabel: isEn ? 'Web & Store' : 'Boutique & Vente',
      title: isEn ? 'Synchronized Online Store & Verified Orders' : 'Créateur de Sites Web & E-Commerce Synchronisé',
      summary: isEn
        ? 'Generate your mobile-first storefront in seconds. Product stock, alternatives when an item sells out, and confirmed WhatsApp orders stay synchronized with your Studio dashboard.'
        : 'Votre boutique en ligne et votre agent partagent le même stock en direct : proposition d’articles similaires en cas de rupture et enregistrement des commandes confirmées.',
      engine: 'Storefront Sync + Order Ledger',
      latency: '< 250 ms',
      security: 'Validation client avant alerte',
      inboundLabel: isEn ? 'Customer confirms order' : 'Confirmation finale du client',
      inboundSample: 'FreePods 4 ANC × 1 • Livraison Akwa • Paiement OM',
      processSteps: isEn
        ? [
            'Catalog & visual theme generated from your brand logo and product photos',
            'Agent collects item, quantity, delivery area, and explicit confirmation',
            'Numbered order saved to Studio + instant WhatsApp alert sent to manager',
          ]
        : [
            'Charte visuelle extraite de votre logo, carrousels tactiles et fiches produits',
            'Qualification complète dans la discussion avant création de la commande',
            'Enregistrement CMD numéroté au dashboard et alerte WhatsApp au responsable',
          ],
      outboundSample: 'CMD-2026-0418 enregistrée • Alerte gérant envoyée',
    },
  };

  const personaScenarios: Record<
    PersonaKey,
    {
      label: string;
      title: string;
      contactPhone: string;
      clientMessage: string;
      isAudio: boolean;
      audioDuration?: string;
      botReply: string;
      takeoverReply: string;
      model: string;
      ragSources: string;
      orderStamp: string;
    }
  > = {
    commerce: {
      label: isEn ? 'Retail' : 'Commerce',
      title: isEn ? 'Retail & Boutique' : 'Commerce & Boutique',
      contactPhone: '+237 695 92 36 04',
      clientMessage: isEn
        ? 'Hello, do you have the white linen shirt in size L and how fast can you deliver to Akwa?'
        : 'Bonjour, avez-vous la chemise en lin blanc en taille L et quel est le délai de livraison à Akwa ?',
      isAudio: false,
      botReply: isEn
        ? 'Hello, size L is in stock at 14 500 FCFA (6 pieces left). Express courier delivery to Akwa takes 2 hours (1 500 FCFA). Would you like me to confirm your order?'
        : 'Bonjour, la taille L est en stock à 14 500 FCFA (6 pièces disponibles). Livraison coursier sur Akwa sous 2h (1 500 FCFA). Souhaitez-vous confirmer cette commande ?',
      takeoverReply: isEn
        ? 'Sales desk here — I set aside the size L shirt at the counter for you. You can settle via Orange Money or upon delivery.'
        : 'Service client en ligne : je viens de mettre la taille L de côté au comptoir. Règlement possible par Orange Money ou à la livraison.',
      model: 'BYOK Gemini / Groq',
      ragSources: 'Catalogue_Boutique_2026.pdf',
      orderStamp: 'CMD-2026-0812 • 16 000 FCFA',
    },
    agency: {
      label: isEn ? 'Agency' : 'Agence',
      title: isEn ? 'Web Agency & B2B' : 'Agence Web & B2B',
      contactPhone: '+237 677 41 08 22',
      clientMessage: isEn
        ? 'Voice note (0:15) — "Hello, we need a showcase website for our firm in Bonanjo, what are your packages?"'
        : 'Message Vocal (0:15) — « Bonjour, nous souhaitons un devis pour un site vitrine professionnel à Bonanjo, quels sont vos forfaits ? »',
      isAudio: true,
      audioDuration: '0:15',
      botReply: isEn
        ? 'Hello, our Showcase Website package starts at 40 000 FCFA (3 to 7 mobile-first pages, SEO structure, and direct WhatsApp integration), delivered within 5 business days.'
        : 'Bonjour, notre forfait Site Vitrine démarre à 40 000 FCFA (3 à 7 pages mobile, référencement SEO et bouton WhatsApp), livré sous 5 jours ouvrés.',
      takeoverReply: isEn
        ? 'Project lead taking over — are you free tomorrow at 10:00 AM for a 15-minute scoping call on your pages?'
        : 'Chef de projet en direct : seriez-vous disponible demain à 10h00 pour un point de 15 minutes sur l’arborescence souhaitée ?',
      model: 'Whisper INT8 Local + BYOK',
      ragSources: 'Grille_Tarifaire_Services.pdf',
      orderStamp: 'DEVIS-2026-0194 • 40 000 FCFA',
    },
    booking: {
      label: isEn ? 'Clinic' : 'Clinique',
      title: isEn ? 'Medical Practice & Appointments' : 'Clinique & Rendez-vous',
      contactPhone: '+237 691 18 54 09',
      clientMessage: isEn
        ? 'Hello, is there an ultrasound slot open tomorrow morning at the Akwa clinic?'
        : 'Bonjour, reste-t-il un créneau pour une échographie demain matin au centre d’Akwa ?',
      isAudio: false,
      botReply: isEn
        ? 'Hello, Dr. Kamga has two slots open tomorrow morning at the Akwa center: 09:30 and 11:15. Which time should we reserve for you?'
        : 'Bonjour, deux créneaux sont ouverts demain matin au centre d’Akwa avec le Dr. Kamga : 09h30 et 11h15. Quel horaire préférez-vous réserver ?',
      takeoverReply: isEn
        ? 'Reception desk: your 09:30 slot is confirmed. Please bring your prescription 10 minutes ahead.'
        : 'Accueil médical : votre rendez-vous de 09h30 est enregistré. Merci de vous munir de votre ordonnance 10 minutes avant.',
      model: 'BYOK OpenRouter / GPT-4o',
      ragSources: 'Planning_Praticiens.xlsx',
      orderStamp: 'RDV-09H30 • Dr. Kamga',
    },
    restaurant: {
      label: isEn ? 'Restaurant' : 'Restaurant',
      title: isEn ? 'Dining & Catering' : 'Restaurant & Traiteur',
      contactPhone: '+237 655 30 91 74',
      clientMessage: isEn
        ? 'Voice note (0:10) — "Good evening, can we book a table for 4 on the terrace tonight at 8 PM?"'
        : 'Message Vocal (0:10) — « Bonsoir, peut-on réserver une table de 4 personnes en terrasse ce soir pour 20h ? »',
      isAudio: true,
      audioDuration: '0:10',
      botReply: isEn
        ? 'Good evening, a terrace table for 4 is available tonight at 20:00. Tonight’s specials include charcoal-grilled sea bass and plantains. Shall I lock the reservation under your name?'
        : 'Bonsoir, une table de 4 en terrasse est disponible ce soir à 20h00. Le bar braisé est à l’ardoise du soir. À quel nom devons-nous enregistrer la réservation ?',
      takeoverReply: isEn
        ? 'Floor manager here: Table 12 on the quiet corner of the terrace is set for 20:00.'
        : 'Responsable de salle : la table 12 côté jardin est dressée pour 20h00 à votre nom.',
      model: 'Whisper INT8 Local + BYOK',
      ragSources: 'Carte_du_Soir.pdf',
      orderStamp: 'TABLE-12 • 20h00 • 4 couverts',
    },
  };

  const currentScenario = personaScenarios[simPersona];
  const currentPipeline = pipelineStages[activePipelineStage];

  const faqs = isEn
    ? [
        {
          q: 'Do I need to scan a QR code to connect WhatsApp?',
          a: 'No. INNOICA uses the official 8-character Pairing Code method. You enter your business phone number and confirm the code directly inside WhatsApp on the same smartphone, with zero QR code and no second screen needed.',
        },
        {
          q: 'How do website creation and live WhatsApp orders work together?',
          a: 'INNOICA generates your mobile-first online store with your product photos, brand palette, and FCFA pricing. Whenever a shopper orders or asks a question on WhatsApp, your AI agent qualifies the request, records a numbered order in your dashboard, and alerts your manager phone.',
        },
        {
          q: 'How does the agent behave inside WhatsApp groups?',
          a: 'Groups are strictly opt-in. Each configured group supports three modes: Smart (answers relevant catalog questions with quoted replies), Mention-only (@Agent or slash command), and Silent (anti-link moderation only, deleting unauthorized external URLs while allowing whitelisted domains).',
        },
        {
          q: 'Can the agent understand voice notes, payment receipts, and Excel catalogs?',
          a: 'Yes. Voice notes in French and English are transcribed locally via Faster-Whisper INT8 with zero per-minute fees. Multimodal vision (Llama 3.2 11B and Gemini) reads photos and receipts, while PDF, Word DOCX, and Excel XLSX files are vectorized for sub-second answers.',
        },
        {
          q: 'Can a human operator step into a live conversation at any moment?',
          a: 'Yes. One click in the unified inbox pauses the AI on that specific thread so you or your team can reply directly, with zero typing indicator interference from the bot.',
        },
        {
          q: 'Which payment methods are accepted for subscriptions?',
          a: 'Subscriptions are billed in FCFA with no lock-in via Orange Money, MTN Mobile Money, or Visa/Mastercard. Annual billing applies an immediate 10% reduction (37 800 FCFA/year for Agent, 70 200 FCFA/year for Commerce).',
        },
      ]
    : [
        {
          q: 'Faut-il un deuxième écran pour connecter son numéro WhatsApp ?',
          a: 'Non. INNOICA utilise le couplage par Pairing Code à 8 caractères : vous saisissez votre numéro professionnel et validez le code directement dans WhatsApp sur le même smartphone, sans aucun QR code.',
        },
        {
          q: 'Comment fonctionnent la création de boutique en ligne et le suivi des commandes ?',
          a: 'En quelques instants, INNOICA génère votre site vitrine ou boutique e-commerce avec vos photos, votre logo et vos prix en FCFA. Votre agent IA WhatsApp partage le même catalogue en temps réel, confirme les coordonnées du client, enregistre la commande numérotée dans le dashboard et notifie le gérant.',
        },
        {
          q: 'Comment l’agent intervient-il dans les groupes WhatsApp ?',
          a: 'Chaque groupe s’active individuellement selon 3 modes : Intelligent (répond en citant le message lorsqu’une question porte sur votre activité), Sur invitation (@Agent), ou Silencieux (modération seule). Le filtre anti-liens supprime les URL non autorisées tout en respectant votre liste blanche.',
        },
        {
          q: 'L’agent comprend-il les notes vocales, les reçus photo et les fichiers Excel ?',
          a: 'Oui. Les messages vocaux en français et en anglais sont transcrits localement par Faster-Whisper INT8 sans facturation à la minute. La vision multimodale (Llama 3.2 11B et Gemini) lit les photos et reçus, et vos fichiers PDF, Word DOCX et Excel XLSX sont indexés.',
        },
        {
          q: 'Puis-je reprendre la main en direct sur une conversation client ?',
          a: 'Oui. Depuis la boîte de réception unifiée, un bouton met l’agent en pause sur la discussion choisie afin que vous répondiez vous-même, sans interférence ni indicateur de frappe automatique.',
        },
        {
          q: 'Quels moyens de paiement acceptez-vous pour les forfaits ?',
          a: 'Les abonnements se règlent en FCFA sans engagement par Orange Money, MTN Mobile Money ou carte bancaire (Visa, Mastercard). Le règlement annuel applique une remise immédiate de 10% (37 800 FCFA/an pour Agent, 70 200 FCFA/an pour Commerce).',
        },
      ];

  return (
    <div
      ref={rootRef}
      data-reveal-armed={revealArmed ? 'true' : 'false'}
      className="min-h-screen bg-[#f7f4ee] text-[#181613] overflow-x-clip font-sans antialiased selection:bg-[#081111] selection:text-[#f2ede4]"
    >
      {/* Accessible Skip Link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-lg focus:bg-[#f2ede4] focus:px-4 focus:py-2 focus:text-xs focus:font-medium focus:text-[#081111] focus:shadow-md"
      >
        {isEn ? 'Skip to main content' : 'Aller au contenu principal'}
      </a>

      {/* Adaptive Sticky Navigation */}
      <header
        className={`sticky top-0 z-50 backdrop-blur-md transition-colors duration-200 ease-atelier ${
          isPastHero
            ? 'border-b border-[#181613]/10 bg-[#fdfbf7]/95 text-[#181613]'
            : 'border-b border-[#f2ede4]/10 bg-[#081111]/85 text-[#f2ede4]'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <Link
            href="/"
            className="shrink-0 flex items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f6e52]"
          >
            <BrandLogo tone={isPastHero ? 'light' : 'dark'} />
          </Link>

          <nav
            aria-label={isEn ? 'Primary navigation' : 'Navigation principale'}
            className="hidden md:flex items-center gap-7 text-[14px] font-normal"
          >
            {navItems.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  className={`relative py-1 transition-colors duration-150 ease-atelier focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f6e52] rounded ${
                    isPastHero
                      ? isActive
                        ? 'text-[#181613] font-medium'
                        : 'text-[#575046] hover:text-[#181613]'
                      : isActive
                        ? 'text-[#f2ede4] font-medium'
                        : 'text-[#b5aea2] hover:text-[#f2ede4]'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      className={`absolute inset-x-0 -bottom-0.5 h-[1.5px] rounded-full ${
                        isPastHero ? 'bg-[#0f6e52]' : 'bg-[#f2ede4]'
                      }`}
                    />
                  )}
                </a>
              );
            })}
          </nav>

          {/* Quiet Chrome Actions: Locale switch + quiet Sign in link + ONE primary button */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={switchLocale}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 h-8 text-xs font-mono transition-colors duration-150 ease-atelier cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f6e52] ${
                isPastHero
                  ? 'border border-[#181613]/[0.12] bg-[#fdfbf7] text-[#575046] hover:text-[#181613] hover:bg-[#efe9df]'
                  : 'border border-[#f2ede4]/[0.14] bg-[#101918] text-[#b5aea2] hover:text-[#f2ede4] hover:bg-[#16211f]'
              }`}
              aria-label={isEn ? 'Switch language to French' : 'Passer le site en anglais'}
            >
              <Globe className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>{isEn ? 'FR' : 'EN'}</span>
            </button>

            {isAuthenticated ? (
              <Link
                href="/dashboard"
                className={`inline-flex items-center gap-2 rounded-[9px] px-4 h-9 text-[13px] font-medium transition-colors duration-150 ease-atelier cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f6e52] ${
                  isPastHero
                    ? 'bg-[#181613] text-[#fdfbf7] hover:bg-[#2a2621]'
                    : 'bg-[#f2ede4] text-[#081111] shadow-[inset_0_1px_0_rgba(255,255,255,0.5)] hover:bg-white'
                }`}
              >
                <span>{isEn ? 'Open Studio' : 'Accéder au Studio'}</span>
                <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className={`hidden sm:inline-flex items-center px-2 h-9 text-[13px] font-normal transition-colors duration-150 ease-atelier cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f6e52] rounded ${
                    isPastHero
                      ? 'text-[#575046] hover:text-[#181613]'
                      : 'text-[#b5aea2] hover:text-[#f2ede4]'
                  }`}
                >
                  {isEn ? 'Sign in' : 'Connexion'}
                </Link>
                <Link
                  href="/register"
                  className={`inline-flex items-center gap-2 rounded-[9px] px-4 h-9 text-[13px] font-medium transition-colors duration-150 ease-atelier cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f6e52] ${
                    isPastHero
                      ? 'bg-[#181613] text-[#fdfbf7] hover:bg-[#2a2621]'
                      : 'bg-[#f2ede4] text-[#081111] shadow-[inset_0_1px_0_rgba(255,255,255,0.5)] hover:bg-white'
                  }`}
                >
                  <span>{isEn ? 'Start free' : 'Démarrer'}</span>
                  <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                </Link>
              </>
            )}

            {/* Mobile Menu Toggle Button */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-drawer"
              aria-label={mobileMenuOpen ? (isEn ? 'Close menu' : 'Fermer le menu') : isEn ? 'Open menu' : 'Ouvrir le menu'}
              className={`md:hidden flex h-9 w-9 items-center justify-center rounded-lg transition-colors duration-150 ease-atelier cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f6e52] ${
                isPastHero
                  ? 'border border-[#181613]/[0.12] text-[#181613] hover:bg-[#efe9df]'
                  : 'border border-[#f2ede4]/15 text-[#f2ede4] hover:bg-[#16211f]'
              }`}
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" strokeWidth={1.5} />
              ) : (
                <Menu className="h-4 w-4" strokeWidth={1.5} />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div
          id="mobile-nav-drawer"
          className="fixed inset-x-0 top-16 z-40 border-b border-[#f2ede4]/[0.12] bg-[#0c1514] text-[#f2ede4] p-5 shadow-xl md:hidden space-y-4 animate-fade-in-up"
        >
          <nav aria-label={isEn ? 'Mobile navigation' : 'Navigation mobile'} className="flex flex-col space-y-1">
            {navItems.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={() => setMobileMenuOpen(false)}
                className="py-2.5 px-2 rounded-lg flex items-center justify-between text-[14px] text-[#f2ede4] hover:bg-[#16211f] transition-colors"
              >
                <span>{item.label}</span>
                <ArrowRight className="h-4 w-4 text-[#8a8378]" strokeWidth={1.5} />
              </a>
            ))}
          </nav>
          {!isAuthenticated && (
            <div className="pt-3 border-t border-[#f2ede4]/10 flex items-center justify-between gap-3">
              <Link
                href="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="text-[13px] text-[#b5aea2] hover:text-[#f2ede4] py-2"
              >
                {isEn ? 'Sign in' : 'Connexion'}
              </Link>
              <Link
                href="/register"
                onClick={() => setMobileMenuOpen(false)}
                className="px-4 py-2.5 rounded-[9px] bg-[#f2ede4] text-[#081111] text-[13px] font-medium"
              >
                {isEn ? 'Start free (0 FCFA)' : 'Démarrer gratuitement'}
              </Link>
            </div>
          )}
        </div>
      )}

      <main id="main-content">
        {/* =====================================================================
            HERO SCENE: Nocturnal Merchant Counter + Rising Live Atelier Console
           ===================================================================== */}
        <section
          ref={heroRef}
          className="relative bg-[#081111] text-[#f2ede4] pt-10 sm:pt-14 lg:pt-20 pb-16 sm:pb-20 lg:pb-24 border-b border-[#181613]/10"
        >
          {/* Edge-blended Nocturnal Atelier Scene (Desktop & Tablet full-bleed right composition) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[580px] lg:h-[640px] overflow-hidden hidden md:block"
          >
            <div className="relative h-full w-full max-w-[1640px] mx-auto">
              <div className="absolute inset-y-0 right-0 w-[74%] lg:w-[68%]">
                <Image
                  src="/images/hero-atelier.webp"
                  alt=""
                  fill
                  priority
                  unoptimized
                  sizes="(min-width: 1024px) 68vw, 74vw"
                  className="object-cover object-right-bottom opacity-95"
                />
                {/* Seamless directional masks into #081111 so zero hard image edge ever appears */}
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(90deg, #081111 0%, rgba(8,17,17,0.88) 22%, rgba(8,17,17,0.16) 52%, rgba(8,17,17,0) 100%)',
                  }}
                />
                <div
                  className="absolute inset-x-0 bottom-0 h-36"
                  style={{
                    background: 'linear-gradient(180deg, rgba(8,17,17,0) 0%, #081111 94%)',
                  }}
                />
                <div
                  className="absolute inset-x-0 top-0 h-20"
                  style={{
                    background: 'linear-gradient(180deg, rgba(8,17,17,0.5) 0%, rgba(8,17,17,0) 100%)',
                  }}
                />
              </div>
            </div>
          </div>

          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            {/* Upper Hero Optical Composition: Headline on calm left space */}
            <div className="max-w-2xl lg:max-w-[600px] space-y-6 pt-2 sm:pt-4 lg:pt-6 pb-10 sm:pb-12 lg:pb-14">
              <div className="inline-flex items-center gap-2.5 text-[12px] font-mono text-[#b5aea2] animate-fade-in-up">
                <span className="h-2 w-2 rounded-full bg-[#34d399]" />
                <span>
                  {isEn
                    ? 'Online Store Creator • Autonomous WhatsApp Agents • 24/7'
                    : 'Créateur de Sites Web & E-Commerce • Agents WhatsApp 24/7'}
                </span>
              </div>

              <h1 className="text-[34px] sm:text-[46px] lg:text-[54px] font-medium tracking-[-0.025em] text-[#f2ede4] leading-[1.06] animate-fade-in-up animation-delay-75">
                {isEn
                  ? 'Create your Website & Online Store, powered by autonomous WhatsApp AI Agents'
                  : 'Créez votre Site Web & Boutique en Ligne, propulsés par des Agents IA WhatsApp autonomes.'}
              </h1>

              <p className="text-[16px] sm:text-[18px] text-[#b5aea2] leading-[1.6] max-w-[36rem] font-normal animate-fade-in-up animation-delay-150">
                {isEn
                  ? 'Launch your mobile storefront in seconds, keep stock synchronized in real time, and let your WhatsApp agent handle orders, voice notes, and support day and night—with one-click human takeover.'
                  : 'Ouvrez votre site vitrine ou boutique e-commerce en quelques secondes, synchronisez votre catalogue et laissez votre agent WhatsApp qualifier les commandes, écouter les vocaux et répondre 24h/24.'}
              </p>

              {/* Strict Unslop CTA Rule: One primary action and one secondary action, nothing stacked directly beneath */}
              <div className="flex flex-wrap items-center gap-3 pt-2 animate-fade-in-up animation-delay-225">
                <Link
                  href={isAuthenticated ? '/dashboard' : '/register'}
                  className="inline-flex items-center gap-2.5 rounded-[10px] bg-[#f2ede4] px-5 h-12 text-[14px] font-medium text-[#081111] shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] hover:bg-white active:scale-[0.98] transition-[background-color,transform] duration-150 ease-atelier cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]"
                >
                  <span>
                    {isAuthenticated
                      ? isEn
                        ? 'Open my Studio'
                        : 'Ouvrir mon Studio'
                      : isEn
                        ? 'Start free — 0 FCFA'
                        : 'Démarrer gratuitement — 0 FCFA'}
                  </span>
                  <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                </Link>

                <a
                  href="#simulator"
                  className="inline-flex items-center gap-2 rounded-[10px] border border-[#f2ede4]/[0.14] bg-[#101918]/90 px-5 h-12 text-[14px] font-normal text-[#f2ede4] hover:bg-[#16211f] active:scale-[0.98] transition-[background-color,transform] duration-150 ease-atelier cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]"
                >
                  <Sliders className="h-4 w-4 text-[#8a8378]" strokeWidth={1.5} />
                  <span>{isEn ? 'Test live simulator' : 'Essayer le simulateur'}</span>
                </a>
              </div>
            </div>

            {/* Mobile-specific Intentional Scene Frame (shown cleanly between CTAs and live console on < md) */}
            <div className="md:hidden mb-6 rounded-[14px] overflow-hidden border border-[#f2ede4]/10 bg-[#0c1514] relative aspect-[16/10]">
              <Image
                src="/images/hero-atelier.webp"
                alt={
                  isEn
                    ? 'Merchant counter at night with a packed order parcel, smartphone, and warm brass desk lamp'
                    : 'Comptoir d’atelier nocturne avec colis préparé, smartphone WhatsApp et lampe en laiton'
                }
                width={1376}
                height={768}
                priority
                unoptimized
                sizes="100vw"
                className="h-full w-full object-cover object-right"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0"
                style={{
                  background: 'linear-gradient(180deg, rgba(8,17,17,0.12) 0%, rgba(8,17,17,0.78) 100%)',
                }}
              />
              <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-[11px] font-mono text-[#f2ede4]/90">
                <span>Douala • Africa/Douala UTC+1</span>
                <span className="text-[#34d399]">Actif 24/7</span>
              </div>
            </div>

            {/* Rising Product Preview: Live Synchronized Atelier Console (innoica.studio) */}
            <div className="rounded-[18px] border border-[#f2ede4]/[0.12] bg-[#0e1716]/95 backdrop-blur-md p-3 sm:p-4 shadow-[0_24px_60px_rgba(0,0,0,0.45)] animate-fade-in-up animation-delay-300">
              {/* Console Top Chrome */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-2 pb-3 border-b border-[#f2ede4]/[0.08] text-[12px]">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex items-center gap-1.5" aria-hidden="true">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#f2ede4]/15" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#f2ede4]/15" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#f2ede4]/15" />
                  </div>
                  <span className="font-mono text-[#b5aea2] truncate">
                    innoica.studio — {isEn ? 'Live Store & WhatsApp Desk' : 'Comptoir Boutique & WhatsApp'}
                  </span>
                </div>

                <div className="flex items-center gap-4 text-[11px] font-mono text-[#8a8378]">
                  <span className="hidden sm:inline">Douala • UTC+1</span>
                  <span className="inline-flex items-center gap-1.5 text-[#34d399]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#34d399]" />
                    <span>{isEn ? 'Baileys session live' : 'Session Baileys active'}</span>
                  </span>
                </div>
              </div>

              {/* Console 3-Pane Coherent Story: Pairing -> Voice Note -> Synchronized Order */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-3">
                {/* Pane 1: Session & Pairing Telemetry (3 cols) */}
                <div className="lg:col-span-3 rounded-[10px] border border-[#f2ede4]/[0.08] bg-[#131e1c] p-4 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-[11px] font-mono text-[#8a8378]">
                      <span>Pairing Code</span>
                      <span className="text-[#f2ede4]">8 chars</span>
                    </div>
                    <div className="rounded-[6px] border border-[#f2ede4]/10 bg-[#091110] px-3 py-2.5 font-mono text-[15px] tracking-[0.14em] text-[#f2ede4] text-center tabular-nums">
                      INNO-8492
                    </div>
                    <p className="text-[12px] text-[#b5aea2] leading-relaxed">
                      {isEn
                        ? 'Linked on +237 695 92 36 04 with zero QR code.'
                        : 'Jumelé sur +237 695 92 36 04 sans aucun QR code.'}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[#f2ede4]/[0.08] space-y-1.5 text-[11px] font-mono text-[#8a8378]">
                    <div className="flex items-center justify-between">
                      <span>BYOK</span>
                      <span className="text-[#b5aea2]">AES-256-GCM</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Audio</span>
                      <span className="text-[#b5aea2]">Whisper INT8</span>
                    </div>
                  </div>
                </div>

                {/* Pane 2: Live WhatsApp Voice Thread (5 cols) */}
                <div className="lg:col-span-5 rounded-[10px] border border-[#f2ede4]/[0.08] bg-[#131e1c] p-4 space-y-3">
                  <div className="flex items-center justify-between text-[11px] font-mono text-[#8a8378]">
                    <span>{isEn ? 'Inbound WhatsApp (+237)' : 'Contact WhatsApp (+237)'}</span>
                    <span>22:48</span>
                  </div>

                  {/* Customer Voice Note Bubble */}
                  <div className="rounded-[10px] bg-[#1a2725] border border-[#f2ede4]/[0.08] p-3 space-y-2">
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSimAudioPlaying((v) => !v);
                          setUnlockedBadges((b) => ({ ...b, testedVocal: true }));
                        }}
                        className="h-8 w-8 rounded-full bg-[#f2ede4] text-[#081111] flex items-center justify-center shrink-0 cursor-pointer hover:bg-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#34d399]"
                        aria-label={
                          simAudioPlaying
                            ? isEn
                              ? 'Pause voice note'
                              : 'Mettre en pause le message vocal'
                            : isEn
                              ? 'Play voice note preview'
                              : 'Écouter l’aperçu du message vocal'
                        }
                      >
                        {simAudioPlaying ? (
                          <Pause className="h-3.5 w-3.5" strokeWidth={1.5} />
                        ) : (
                          <Play className="h-3.5 w-3.5 translate-x-[0.5px]" strokeWidth={1.5} />
                        )}
                      </button>

                      <div className="flex items-end gap-[3px] h-5 flex-1" aria-hidden="true">
                        {WAVEFORM_BARS.map((h, i) => (
                          <div
                            key={i}
                            className={`w-[3px] rounded-full bg-[#34d399]/85 ${
                              simAudioPlaying ? 'animate-wave-bar' : ''
                            }`}
                            style={{
                              height: `${h}px`,
                              animationDelay: simAudioPlaying ? `${i * 45}ms` : undefined,
                            }}
                          />
                        ))}
                      </div>

                      <span className="text-[11px] font-mono text-[#b5aea2] tabular-nums">
                        Message Vocal • 0:14
                      </span>
                    </div>

                    <p className="text-[12px] text-[#b5aea2] border-t border-[#f2ede4]/[0.08] pt-2 leading-relaxed">
                      {isEn
                        ? '“Good evening, how much is your showcase website package and can we pay by Orange Money?”'
                        : '« Bonsoir, quel est votre tarif pour un site vitrine avec boutique et acceptez-vous Orange Money ? »'}
                    </p>
                  </div>

                  {/* Autonomous Cited Reply */}
                  <div className="rounded-[10px] bg-[#0f2922] border border-[#34d399]/25 p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono text-[#34d399]">
                      <span>{isEn ? 'Innoica Agent • Cited reply' : 'Agent Innoica • Réponse citée'}</span>
                      <span className="tabular-nums">1.1 s</span>
                    </div>
                    <p className="text-[12px] text-[#f2ede4] leading-relaxed">
                      {isEn
                        ? 'Good evening, the Showcase & Store pack is 40 000 FCFA (mobile-first, SEO, WhatsApp sync), payable via Orange Money. Shall I open order CMD-2026-0418?'
                        : 'Bonsoir, le forfait Site Vitrine & Boutique est à 40 000 FCFA (mobile, SEO, synchro WhatsApp), réglable par Orange Money. Souhaitez-vous valider le bon CMD-2026-0418 ?'}
                    </p>
                  </div>
                </div>

                {/* Pane 3: Synchronized Store Order Ledger Ticket (4 cols) */}
                <div className="lg:col-span-4 rounded-[10px] border border-[#f2ede4]/[0.08] bg-[#131e1c] p-4 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="text-[#8a8378]">
                        {isEn ? 'Synchronized Order' : 'Commande Synchronisée'}
                      </span>
                      <span className="text-[#b88446]">CMD-2026-0418</span>
                    </div>

                    <div className="rounded-[8px] border border-[#f2ede4]/[0.08] bg-[#091110] p-3 space-y-2 text-[12px]">
                      <div className="flex items-center justify-between">
                        <span className="text-[#b5aea2]">
                          {isEn ? 'Showcase & Store Pack' : 'Forfait Site & Boutique'}
                        </span>
                        <span className="font-mono text-[#f2ede4] tabular-nums">40 000 FCFA</span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[#8a8378] border-t border-[#f2ede4]/[0.08] pt-2">
                        <span>{isEn ? 'Manager alert' : 'Alerte responsable'}</span>
                        <span className="font-mono text-[#34d399]">
                          {isEn ? 'Sent on WhatsApp' : 'Transmise sur WhatsApp'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#f2ede4]/[0.08] flex items-center justify-between text-[12px]">
                    <span className="text-[#8a8378]">
                      {isEn ? 'Agent subscription' : 'Forfait Agent'}
                    </span>
                    <span className="font-mono font-medium text-[#f2ede4] tabular-nums">
                      3 500 FCFA / {isEn ? 'mo' : 'mois'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* =====================================================================
            SECTION 1 (#solution): Editorial Thesis & Operational Specification
           ===================================================================== */}
        <section
          id="solution"
          className="py-20 sm:py-24 lg:py-28 border-b border-[#181613]/10 bg-[#f7f4ee] scroll-mt-16"
        >
          <div
            data-reveal-id="solution"
            data-reveal={revealState('solution')}
            className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-start"
          >
            <div className="lg:col-span-5 space-y-5">
              <div className="text-[12px] font-mono text-[#756c60]">
                {isEn ? '01 — Why merchants switch to Innoica' : '01 — Pourquoi les équipes choisissent Innoica'}
              </div>
              <h2 className="font-display text-[30px] sm:text-[36px] font-normal tracking-[-0.015em] text-[#181613] leading-[1.15]">
                {isEn
                  ? 'Your storefront displays the catalog; WhatsApp closes the sale at midnight.'
                  : 'Votre site expose le catalogue ; WhatsApp conclut la vente à minuit comme à midi.'}
              </h2>
              <p className="text-[15px] text-[#575046] leading-[1.65]">
                {isEn
                  ? 'In Douala, Yaoundé, Abidjan, or Dakar, buyers browse a link and immediately ask a voice question or negotiate delivery on WhatsApp. Innoica unifies both sides into one sovereign system—without foreign card barriers or per-minute voice fees.'
                  : 'À Douala, Yaoundé, Abidjan ou Dakar, un client parcourt votre lien puis envoie aussitôt une note vocale ou demande le tarif de livraison sur WhatsApp. Innoica réunit la vitrine web et l’agent conversationnel dans un seul outil, payable en FCFA.'}
              </p>
            </div>

            {/* Clean Architectural Specification Rows (replaces multi-colored badge grid) */}
            <div className="lg:col-span-7 rounded-[16px] border border-[#181613]/10 bg-[#fdfbf7] divide-y divide-[#181613]/[0.08]">
              {[
                {
                  icon: Smartphone,
                  title: 'Pairing Code',
                  meta: isEn ? 'Zero QR code' : 'Sans aucun QR code',
                  desc: isEn
                    ? 'Direct 8-character pairing on a single smartphone with continuous session keepalive.'
                    : 'Jumelage à 8 caractères sur un seul téléphone avec reconnexion automatique 24/7.',
                },
                {
                  icon: ShoppingBag,
                  title: isEn ? 'Web & E-Commerce Creator' : 'Créateur de Sites Web & E-Commerce',
                  meta: isEn ? 'Live catalog sync' : 'Catalogue synchronisé',
                  desc: isEn
                    ? 'Storefront generated in seconds with stock control, out-of-stock alternatives, and numbered orders.'
                    : 'Boutique générée avec charte du logo, alternatives automatiques si rupture et commandes numérotées.',
                },
                {
                  icon: Eye,
                  title: isEn ? 'Voice, Vision & Documents' : 'Vocaux, Vision IA & Documents',
                  meta: 'Whisper INT8 • Llama 3.2 11B',
                  desc: isEn
                    ? 'Local French/English voice note decoding, Mobile Money receipt reading, and PDF/DOCX/XLSX vector search.'
                    : 'Décodage vocal FR/EN sans surcoût, lecture de reçus photo et indexation PDF, Word et Excel.',
                },
                {
                  icon: Users,
                  title: isEn ? 'WhatsApp Groups & Human Takeover' : 'Groupes WhatsApp & Reprise Humaine',
                  meta: isEn ? '3 modes + 1-click pause' : '3 modes + reprise 1 clic',
                  desc: isEn
                    ? 'Opt-in group moderation with anti-link shield, plus instant human takeover on any private chat.'
                    : 'Modération anti-liens sur vos groupes actifs et passage immédiat en réponse humaine au besoin.',
                },
              ].map((row, idx) => {
                const Icon = row.icon;
                return (
                  <div
                    key={idx}
                    className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover-card-lift"
                  >
                    <div className="flex items-start gap-3.5 max-w-xl">
                      <div className="h-9 w-9 rounded-[8px] border border-[#181613]/10 bg-[#efe9df]/70 flex items-center justify-center shrink-0 text-[#575046] mt-0.5">
                        <Icon className="h-4 w-4" strokeWidth={1.5} />
                      </div>
                      <div className="space-y-1">
                        <h3 className="text-[15px] font-medium text-[#181613]">{row.title}</h3>
                        <p className="text-[13px] text-[#575046] leading-relaxed">{row.desc}</p>
                      </div>
                    </div>
                    <div className="sm:text-right pl-12 sm:pl-0 shrink-0">
                      <span className="inline-block font-mono text-[12px] text-[#756c60]">
                        {row.meta}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* =====================================================================
            SECTION 2 (#architecture): Interactive Sovereign Telemetry Pipeline
           ===================================================================== */}
        <section
          id="architecture"
          className="py-20 sm:py-24 lg:py-28 border-b border-[#181613]/10 bg-[#fdfbf7] scroll-mt-16"
        >
          <div
            data-reveal-id="architecture"
            data-reveal={revealState('architecture')}
            className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12"
          >
            <div className="max-w-2xl space-y-3">
              <div className="inline-flex items-center gap-2 text-[12px] font-mono text-[#756c60]">
                <Layers className="h-4 w-4 text-[#756c60]" strokeWidth={1.5} />
                <span>Pipeline Technologique Souverain</span>
              </div>
              <h2 className="text-[28px] sm:text-[34px] font-medium tracking-[-0.02em] text-[#181613] leading-[1.15]">
                {isEn
                  ? 'Inspect every step from inbound message to confirmed order'
                  : 'Inspectez chaque étape, du message entrant à la commande validée'}
              </h2>
              <p className="text-[15px] text-[#575046] leading-relaxed">
                {isEn
                  ? 'Zero third-party audio markups, server-side AES-256 BYOK encryption, and sub-second human handoff.'
                  : 'Zéro facturation vocale tierce, clés BYOK chiffrées en AES-256 côté serveur et passage de relais humain immédiat.'}
              </p>
            </div>

            {/* Asymmetric Interactive Stage Selector + Live Blueprint Inspector */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
              {/* Left Rail: 4 Stage Controls */}
              <div
                role="tablist"
                aria-label={isEn ? 'Pipeline stages' : 'Étapes du pipeline'}
                className="lg:col-span-5 flex flex-col gap-2.5"
              >
                {(Object.keys(pipelineStages) as PipelineStageKey[]).map((key) => {
                  const stage = pipelineStages[key];
                  const isSelected = activePipelineStage === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      aria-controls={`pipeline-panel-${key}`}
                      id={`pipeline-tab-${key}`}
                      onClick={() => setActivePipelineStage(key)}
                      className={`text-left rounded-[12px] p-4 sm:p-5 border transition-[background-color,border-color,transform] duration-150 ease-atelier cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f6e52] ${
                        isSelected
                          ? 'bg-[#081111] text-[#f2ede4] border-[#081111]'
                          : 'bg-[#f7f4ee] text-[#181613] border-[#181613]/10 hover:bg-[#efe9df]/75'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3 mb-1.5">
                        <span
                          className={`font-mono text-[12px] tabular-nums ${
                            isSelected ? 'text-[#34d399]' : 'text-[#756c60]'
                          }`}
                        >
                          {stage.index} — {stage.shortLabel}
                        </span>
                        <span
                          className={`font-mono text-[11px] tabular-nums ${
                            isSelected ? 'text-[#b5aea2]' : 'text-[#756c60]'
                          }`}
                        >
                          {stage.latency}
                        </span>
                      </div>
                      <div className="text-[15px] font-medium leading-snug">{stage.title}</div>
                    </button>
                  );
                })}
              </div>

              {/* Right Panel: Selected Stage Telemetry Blueprint */}
              <div
                role="tabpanel"
                id={`pipeline-panel-${activePipelineStage}`}
                aria-labelledby={`pipeline-tab-${activePipelineStage}`}
                className="lg:col-span-7 rounded-[16px] border border-[#181613]/[0.12] bg-[#f7f4ee] p-6 sm:p-8 flex flex-col justify-between gap-6"
              >
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#181613]/10">
                    <div className="flex items-center gap-2.5">
                      <Terminal className="h-4 w-4 text-[#575046]" strokeWidth={1.5} />
                      <span className="font-mono text-[12px] text-[#181613] font-medium">
                        {currentPipeline.engine}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-[#0f6e52]">
                      <Lock className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>{currentPipeline.security}</span>
                    </span>
                  </div>

                  <p className="text-[15px] text-[#575046] leading-relaxed">
                    {currentPipeline.summary}
                  </p>

                  {/* Inbound Sample Box */}
                  <div className="rounded-[10px] border border-[#181613]/10 bg-[#fdfbf7] p-4 space-y-1">
                    <span className="block text-[11px] font-mono text-[#756c60]">
                      {currentPipeline.inboundLabel}
                    </span>
                    <p className="font-mono text-[13px] text-[#181613] break-words">
                      {currentPipeline.inboundSample}
                    </p>
                  </div>

                  {/* Execution Trace Steps */}
                  <ol className="space-y-2.5">
                    {currentPipeline.processSteps.map((step, idx) => (
                      <li key={idx} className="flex items-start gap-3 text-[13px] text-[#181613]">
                        <span className="font-mono text-[11px] text-[#756c60] mt-0.5 tabular-nums w-5 shrink-0">
                          0{idx + 1}
                        </span>
                        <span className="leading-relaxed">{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                {/* Outbound Result Strip */}
                <div className="rounded-[10px] bg-[#081111] text-[#f2ede4] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[12px] font-mono">
                  <span className="inline-flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-[#34d399]" />
                    <span>{currentPipeline.outboundSample}</span>
                  </span>
                  <span className="text-[#8a8378] tabular-nums">{currentPipeline.latency}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* =====================================================================
            SECTION 3 (#simulator): Live WhatsApp Bench & FCFA Ledger
           ===================================================================== */}
        <section
          id="simulator"
          className="py-20 sm:py-24 lg:py-28 border-b border-[#181613]/10 bg-[#f7f4ee] scroll-mt-16"
        >
          <div
            data-reveal-id="simulator"
            data-reveal={revealState('simulator')}
            className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12"
          >
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div className="max-w-2xl space-y-3">
                <div className="inline-flex items-center gap-2 text-[12px] font-mono text-[#756c60]">
                  <Sliders className="h-4 w-4 text-[#756c60]" strokeWidth={1.5} />
                  <span>
                    {isEn
                      ? '03 — Interactive Agent Bench & ROI Ledger'
                      : '03 — Simulateur d’Agent & Calculateur de Rentabilité'}
                  </span>
                </div>
                <h2 className="text-[28px] sm:text-[34px] font-medium tracking-[-0.02em] text-[#181613] leading-[1.15]">
                  {isEn
                    ? 'Test a real conversation and measure your monthly savings in FCFA'
                    : 'Testez un agent en direct et mesurez vos gains nets en FCFA'}
                </h2>
              </div>

              {/* Quiet Verification Stamps */}
              <div className="flex flex-wrap items-center gap-4 text-[12px] font-mono text-[#756c60]">
                <span className={unlockedBadges.testedVocal ? 'text-[#0f6e52] font-medium' : ''}>
                  [{unlockedBadges.testedVocal ? '✓' : '·'}{' '}
                  {isEn ? 'Voice note tested' : ' Audio Whisper testé'}]
                </span>
                <span className={unlockedBadges.testedTakeover ? 'text-[#0f6e52] font-medium' : ''}>
                  [{unlockedBadges.testedTakeover ? '✓' : '·'}{' '}
                  {isEn ? 'Human takeover tested' : ' Reprise humaine testée'}]
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left (7 cols): Live Conversation Simulator */}
              <div className="lg:col-span-7 rounded-[16px] border border-[#181613]/[0.12] bg-[#fdfbf7] p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#181613]/10 pb-4">
                  <span className="text-[13px] font-medium text-[#181613]">
                    {isEn ? 'Select a business profile' : 'Profil métier'}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['commerce', 'agency', 'booking', 'restaurant'] as const).map((key) => {
                      const active = simPersona === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => {
                            setSimPersona(key);
                            setSimMode('ai');
                            setSimBenchAudioPlaying(false);
                            if (personaScenarios[key].isAudio) {
                              setUnlockedBadges((b) => ({ ...b, testedVocal: true }));
                            }
                          }}
                          className={`px-3 py-1.5 rounded-[8px] text-[13px] font-medium cursor-pointer transition-colors duration-150 ease-atelier focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f6e52] ${
                            active
                              ? 'bg-[#181613] text-[#fdfbf7]'
                              : 'bg-[#efe9df]/70 text-[#575046] hover:text-[#181613] hover:bg-[#efe9df]'
                          }`}
                        >
                          {personaScenarios[key].label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Context Metadata Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] font-mono text-[#756c60]">
                  <span>
                    {currentScenario.title} • {currentScenario.contactPhone}
                  </span>
                  <span>Source : {currentScenario.ragSources}</span>
                </div>

                {/* Thread Surface */}
                <div className="rounded-[12px] bg-[#efe9df]/65 border border-[#181613]/10 p-4 sm:p-5 space-y-4">
                  {/* Inbound Client Message */}
                  <div className="flex justify-start">
                    <div className="max-w-[88%] rounded-[12px] rounded-tl-[4px] bg-[#fdfbf7] border border-[#181613]/10 p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-4 text-[11px] font-mono text-[#756c60]">
                        <span>{isEn ? 'WhatsApp Customer' : 'Client WhatsApp'}</span>
                        {currentScenario.isAudio && (
                          <span className="tabular-nums">{currentScenario.audioDuration}</span>
                        )}
                      </div>

                      {currentScenario.isAudio && (
                        <div className="flex items-center gap-2.5 py-1">
                          <button
                            type="button"
                            onClick={() => {
                              setSimBenchAudioPlaying((v) => !v);
                              setUnlockedBadges((b) => ({ ...b, testedVocal: true }));
                            }}
                            className="h-7 w-7 rounded-full bg-[#181613] text-[#fdfbf7] flex items-center justify-center shrink-0 cursor-pointer hover:bg-[#2a2621] transition-colors"
                            aria-label={
                              simBenchAudioPlaying
                                ? isEn
                                  ? 'Stop audio simulation'
                                  : 'Arrêter la lecture vocale'
                                : isEn
                                  ? 'Play voice message'
                                  : 'Écouter le message vocal'
                            }
                          >
                            {simBenchAudioPlaying ? (
                              <Pause className="h-3 w-3" strokeWidth={1.5} />
                            ) : (
                              <Mic className="h-3.5 w-3.5" strokeWidth={1.5} />
                            )}
                          </button>
                          <div className="flex items-end gap-[2px] h-4 flex-1" aria-hidden="true">
                            {WAVEFORM_BARS.map((h, idx) => (
                              <div
                                key={idx}
                                className={`w-[3px] rounded-full bg-[#0f6e52] ${
                                  simBenchAudioPlaying ? 'animate-wave-bar' : ''
                                }`}
                                style={{ height: `${Math.max(4, Math.round(h * 0.75))}px` }}
                              />
                            ))}
                          </div>
                        </div>
                      )}

                      <p className="text-[13px] text-[#181613] leading-relaxed">
                        {currentScenario.clientMessage}
                      </p>
                    </div>
                  </div>

                  {/* Outbound AI or Human Takeover Message */}
                  <div className="flex justify-end">
                    <div
                      className={`max-w-[90%] rounded-[12px] rounded-tr-[4px] p-3.5 space-y-1.5 border transition-colors duration-150 ease-atelier ${
                        simMode === 'ai'
                          ? 'bg-[#e3f3eb] border-[#0f6e52]/25 text-[#181613]'
                          : 'bg-[#081111] border-[#081111] text-[#f2ede4]'
                      }`}
                    >
                      <div
                        className={`flex items-center justify-between gap-4 text-[11px] font-mono ${
                          simMode === 'ai' ? 'text-[#0f6e52]' : 'text-[#34d399]'
                        }`}
                      >
                        <span>
                          {simMode === 'ai'
                            ? isEn
                              ? 'Autonomous AI Reply'
                              : 'Réponse Agent IA autonome'
                            : isEn
                              ? 'Human Operator Takeover'
                              : 'Reprise en main humaine'}
                        </span>
                        <span className="tabular-nums">
                          {simMode === 'ai' ? '1.1 s' : isEn ? 'Live desk' : 'En direct'}
                        </span>
                      </div>
                      <p className="text-[13px] leading-relaxed">
                        {simMode === 'ai'
                          ? currentScenario.botReply
                          : currentScenario.takeoverReply}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Simulator Controls Footer */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2 text-[12px] font-mono text-[#575046]">
                    <span>{currentScenario.model}</span>
                    <span className="text-[#756c60]">•</span>
                    <span className="text-[#181613]">{currentScenario.orderStamp}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSimMode((m) => (m === 'ai' ? 'takeover' : 'ai'));
                      setUnlockedBadges((b) => ({ ...b, testedTakeover: true }));
                    }}
                    className="inline-flex items-center gap-2 px-3.5 h-9 rounded-[8px] border border-[#181613]/15 bg-[#fdfbf7] hover:bg-[#efe9df] text-[13px] font-medium text-[#181613] transition-colors duration-150 ease-atelier cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f6e52]"
                  >
                    <UserCheck className="h-4 w-4 text-[#575046]" strokeWidth={1.5} />
                    <span>
                      {simMode === 'ai'
                        ? isEn
                          ? 'Simulate human takeover'
                          : 'Simuler la reprise humaine'
                        : isEn
                          ? 'Return to autonomous AI'
                          : 'Repasser en mode IA'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Right (5 cols): Profitability Ledger + Comparative Bar Chart */}
              <div className="lg:col-span-5 rounded-[16px] border border-[#181613]/[0.12] bg-[#fdfbf7] p-5 sm:p-6 space-y-6">
                <div className="flex items-baseline justify-between border-b border-[#181613]/10 pb-4">
                  <h3 className="text-[14px] font-medium text-[#575046]">
                    {isEn ? 'Operational Efficiency Score' : "Score d'Efficacité Opérationnelle"}
                  </h3>
                  <span className="font-mono text-[20px] font-medium text-[#0f6e52] tabular-nums">
                    {efficiencyScore} / 100
                  </span>
                </div>

                {/* Tactile Sliders */}
                <div className="space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[13px]">
                      <label htmlFor="conv-range" className="text-[#575046]">
                        {isEn ? 'Daily WhatsApp conversations' : 'Conversations WhatsApp par jour'}
                      </label>
                      <span className="font-mono font-medium text-[#181613] tabular-nums">
                        {conversationsPerDay} / {isEn ? 'day' : 'jour'}
                      </span>
                    </div>
                    <input
                      id="conv-range"
                      type="range"
                      min="5"
                      max="200"
                      step="5"
                      value={conversationsPerDay}
                      onChange={(e) => setConversationsPerDay(Number(e.target.value))}
                      className="w-full atelier-range"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[13px]">
                      <label htmlFor="mins-range" className="text-[#575046]">
                        {isEn ? 'Average minutes per thread' : 'Temps moyen par échange'}
                      </label>
                      <span className="font-mono font-medium text-[#181613] tabular-nums">
                        {minsPerConv} min
                      </span>
                    </div>
                    <input
                      id="mins-range"
                      type="range"
                      min="2"
                      max="10"
                      step="1"
                      value={minsPerConv}
                      onChange={(e) => setMinsPerConv(Number(e.target.value))}
                      className="w-full atelier-range"
                    />
                  </div>
                </div>

                {/* Single-Accent Comparative Bar Chart (Unslop Pass 7 Chart Rule) */}
                <div className="rounded-[12px] border border-[#181613]/10 bg-[#f7f4ee] p-4 space-y-3.5">
                  <div className="text-[11px] font-mono text-[#756c60]">
                    {isEn
                      ? 'Monthly comparison (tabular FCFA)'
                      : 'Comparatif mensuel (FCFA tabulaire)'}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[12px]">
                      <span className="text-[#575046]">
                        {isEn
                          ? `Operator time (${hoursSavedPerMonth} h)`
                          : `Temps opérateur (${hoursSavedPerMonth} h)`}
                      </span>
                      <span className="font-mono text-[#181613] tabular-nums">
                        {formatXaf(monthlySavingsXaf)} FCFA
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#e5dfd3] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#8a8378] transition-transform duration-200 ease-atelier origin-left"
                        style={{ transform: 'scaleX(1)' }}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[12px]">
                      <span className="text-[#181613] font-medium">INNOICA Agent</span>
                      <span className="font-mono font-medium text-[#0f6e52] tabular-nums">
                        {formatXaf(agentPrice)} FCFA
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#e5dfd3] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#0f6e52] transition-transform duration-200 ease-atelier origin-left"
                        style={{ transform: `scaleX(${costComparisonRatio / 100})` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Net Monthly Gain */}
                <div className="pt-2 border-t border-[#181613]/10 flex items-baseline justify-between gap-2">
                  <span className="text-[13px] text-[#575046]">
                    {isEn ? 'Estimated net monthly gain' : 'Gain net mensuel estimé'}
                  </span>
                  <span className="text-[26px] font-medium font-mono text-[#181613] tabular-nums">
                    +{formatXaf(netSavingsXaf)} FCFA
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* =====================================================================
            SECTION 4 (#studio-tour): Full-Scale Desktop Window Shell (innoica.studio)
           ===================================================================== */}
        <section
          id="studio-tour"
          className="py-20 sm:py-24 lg:py-28 border-b border-[#181613]/10 bg-[#fdfbf7] scroll-mt-16"
        >
          <div
            data-reveal-id="studio-tour"
            data-reveal={revealState('studio-tour')}
            className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10"
          >
            <div className="space-y-6">
              <div className="max-w-2xl space-y-3">
                <div className="text-[12px] font-mono text-[#756c60]">
                  {isEn ? '04 — Inside Innoica Studio' : '04 — À l’intérieur d’Innoica Studio'}
                </div>
                <h2 className="text-[28px] sm:text-[34px] font-medium tracking-[-0.02em] text-[#181613] leading-[1.15]">
                  {isEn
                    ? 'One calm workspace for conversations, groups, store, and documents'
                    : 'Un seul poste de travail pour vos discussions, groupes, boutique et documents'}
                </h2>
              </div>

              {/* Interactive Tab Switcher (keeps exact test-verified tab labels, full width without desktop scrollbar) */}
              <div className="flex overflow-x-auto pb-1 studio-scroll max-w-full">
                <div
                  role="tablist"
                  aria-label="Innoica Studio views"
                  className="inline-flex items-center gap-1 p-1 rounded-[10px] bg-[#efe9df] text-[13px] shrink-0"
                >
                  {(
                    [
                      { key: 'inbox', label: 'Inbox & Réponses Citées' },
                      { key: 'groups', label: 'Groupes & Modération' },
                      { key: 'store', label: 'Site Web & E-Commerce' },
                      { key: 'vision', label: 'Vision IA & Documents' },
                    ] as const
                  ).map((tab) => {
                    const active = activeStudioTab === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActiveStudioTab(tab.key)}
                        className={`px-3.5 py-2 rounded-[8px] cursor-pointer transition-colors duration-150 ease-atelier focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f6e52] ${
                          active
                            ? 'bg-[#fdfbf7] text-[#181613] font-medium shadow-2xs'
                            : 'text-[#575046] hover:text-[#181613]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Real App Proportions Shell (Sidebar + Main Workspace, Unslop Pass 6 & 7) */}
            <div className="rounded-[18px] border border-[#181613]/[0.12] bg-[#f7f4ee] overflow-hidden shadow-[0_12px_36px_rgba(24,22,19,0.06)]">
              {/* Window Titlebar */}
              <div className="px-4 sm:px-6 h-12 border-b border-[#181613]/10 bg-[#efe9df]/70 flex items-center justify-between gap-4 text-[12px] font-mono text-[#575046]">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex items-center gap-1.5" aria-hidden="true">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#181613]/20" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#181613]/20" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#181613]/20" />
                  </div>
                  <span className="truncate text-[#181613]">innoica.studio</span>
                </div>
                <span className="inline-flex items-center gap-1.5 text-[#0f6e52]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#0f6e52]" />
                  <span>{isEn ? 'Realtime connected' : 'Synchronisation temps réel'}</span>
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12">
                {/* Desktop Studio Sidebar (hidden on compact mobile to avoid zoomed-down clutter) */}
                <aside className="hidden lg:flex lg:col-span-3 border-r border-[#181613]/10 bg-[#f2ede4]/60 p-4 flex-col justify-between gap-6">
                  <div className="space-y-5">
                    <div className="px-2 pt-1">
                      <div className="text-[13px] font-medium text-[#181613]">Atelier Douala</div>
                      <div className="text-[11px] font-mono text-[#756c60]">Plan Commerce • 2 agents</div>
                    </div>

                    <div className="space-y-1">
                      {(
                        [
                          { key: 'inbox', icon: MessageSquare, label: isEn ? 'Unified Inbox' : 'Boîte de réception', count: '8' },
                          { key: 'groups', icon: Users, label: isEn ? 'WhatsApp Groups' : 'Groupes WhatsApp', count: '3' },
                          { key: 'store', icon: ShoppingBag, label: isEn ? 'Online Store' : 'Boutique en ligne', count: '54' },
                          { key: 'vision', icon: FileSpreadsheet, label: isEn ? 'Knowledge & Vision' : 'Base documentaire', count: '4' },
                        ] as const
                      ).map((nav) => {
                        const Icon = nav.icon;
                        const active = activeStudioTab === nav.key;
                        return (
                          <button
                            key={nav.key}
                            type="button"
                            onClick={() => setActiveStudioTab(nav.key)}
                            className={`w-full h-9 px-2.5 rounded-[8px] flex items-center justify-between text-[13px] cursor-pointer transition-colors duration-150 ease-atelier ${
                              active
                                ? 'bg-[#fdfbf7] text-[#181613] font-medium border border-[#181613]/10'
                                : 'text-[#575046] hover:text-[#181613] hover:bg-[#efe9df]/60'
                            }`}
                          >
                            <span className="flex items-center gap-2.5">
                              <Icon className="h-4 w-4 text-[#756c60]" strokeWidth={1.5} />
                              <span>{nav.label}</span>
                            </span>
                            <span className="font-mono text-[11px] text-[#756c60] tabular-nums">
                              {nav.count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="rounded-[10px] border border-[#181613]/10 bg-[#fdfbf7] p-3 text-[11px] font-mono text-[#575046] space-y-1">
                    <div className="flex justify-between">
                      <span>WhatsApp</span>
                      <span className="text-[#0f6e52]">+237 695 92 36 04</span>
                    </div>
                    <div className="flex justify-between text-[#756c60]">
                      <span>Pairing Code</span>
                      <span>Actif</span>
                    </div>
                  </div>
                </aside>

                {/* Active Studio Pane */}
                <div className="lg:col-span-9 p-5 sm:p-7 bg-[#fdfbf7]">
                  {activeStudioTab === 'inbox' && (
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
                      <div className="md:col-span-5 space-y-2.5">
                        <div className="text-[12px] font-mono text-[#756c60] pb-1">
                          {isEn ? 'Active threads (8)' : 'Discussions actives (8)'}
                        </div>

                        <div className="p-3.5 rounded-[10px] bg-[#081111] text-[#f2ede4] space-y-1.5">
                          <div className="flex items-center justify-between text-[12px]">
                            <span className="font-mono">+237 695 92 36 04</span>
                            <span className="font-mono text-[11px] text-[#34d399]">IA active</span>
                          </div>
                          <p className="text-[12px] text-[#b5aea2] truncate">
                            {isEn
                              ? '“Do you offer a wholesale discount for 5 units?”'
                              : '« Proposez-vous une remise à partir de 5 pièces ? »'}
                          </p>
                          <div className="flex items-center justify-between text-[11px] font-mono text-[#8a8378] pt-1">
                            <span>Client régulier</span>
                            <span className="tabular-nums">14:31</span>
                          </div>
                        </div>

                        <div className="p-3.5 rounded-[10px] bg-[#f7f4ee] border border-[#181613]/10 space-y-1.5">
                          <div className="flex items-center justify-between text-[12px]">
                            <span className="font-medium text-[#181613]">Club Entrepreneurs Douala</span>
                            <span className="font-mono text-[11px] text-[#756c60] tabular-nums">14:15</span>
                          </div>
                          <p className="text-[12px] text-[#575046] truncate">
                            Marc : « Quelqu’un connaît les horaires de livraison ? »
                          </p>
                          <span className="inline-block font-mono text-[11px] text-[#756c60]">
                            Groupe • Mode intelligent
                          </span>
                        </div>

                        <div className="p-3.5 rounded-[10px] bg-[#f7f4ee] border border-[#181613]/10 space-y-1.5">
                          <div className="flex items-center justify-between text-[12px]">
                            <span className="font-mono text-[#181613]">+237 671 44 01 19</span>
                            <span className="font-mono text-[11px] text-[#575046]">
                              {isEn ? 'Human desk' : 'Reprise humaine'}
                            </span>
                          </div>
                          <p className="text-[12px] text-[#575046] truncate">
                            « Je souhaite valider un devis sur mesure avec le gérant »
                          </p>
                        </div>
                      </div>

                      <div className="md:col-span-7 rounded-[12px] bg-[#efe9df]/60 border border-[#181613]/10 p-4 sm:p-5 flex flex-col justify-between gap-4">
                        <div className="flex items-center justify-between border-b border-[#181613]/10 pb-3 text-[12px]">
                          <div>
                            <div className="font-mono font-medium text-[#181613]">+237 695 92 36 04</div>
                            <div className="text-[11px] font-mono text-[#756c60]">
                              {isEn ? '1-click human takeover ready' : 'Reprise humaine disponible en 1 clic'}
                            </div>
                          </div>
                          <span className="px-2.5 py-1 rounded-[6px] bg-[#fdfbf7] border border-[#181613]/10 font-mono text-[11px] text-[#0f6e52]">
                            IA autonome
                          </span>
                        </div>

                        <div className="space-y-3 text-[13px]">
                          <div className="max-w-[88%] rounded-[10px] bg-[#fdfbf7] border border-[#181613]/10 p-3 space-y-1">
                            <span className="text-[11px] font-mono text-[#756c60]">Client • 14:30</span>
                            <p className="text-[#181613]">
                              {isEn
                                ? 'Hello, do you apply a wholesale rate when ordering 5 units?'
                                : 'Bonjour, appliquez-vous un tarif de gros pour une commande de 5 unités ?'}
                            </p>
                          </div>

                          <div className="ml-auto max-w-[90%] rounded-[10px] bg-[#e3f3eb] border border-[#0f6e52]/25 p-3 space-y-2">
                            <div className="border-l-2 border-[#0f6e52] pl-2.5 py-0.5 text-[11px] text-[#575046]">
                              <span className="font-mono text-[#0f6e52] block">
                                {isEn ? 'Cited customer message' : 'Réponse citée au client'}
                              </span>
                              « Bonjour, appliquez-vous un tarif de gros... »
                            </div>
                            <p className="text-[#181613] leading-relaxed">
                              {isEn
                                ? 'Yes, from 5 units upward a 15% wholesale reduction applies automatically. Would you like me to prepare the order summary?'
                                : 'Oui, à partir de 5 unités une remise de gros de 15% s’applique. Souhaitez-vous que je prépare le récapitulatif de commande ?'}
                            </p>
                            <div className="text-right font-mono text-[11px] text-[#756c60] tabular-nums">
                              14:31 • 1.1 s
                            </div>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-[#181613]/10 flex items-center justify-between text-[11px] font-mono text-[#756c60]">
                          <span>Baileys Quoted Message</span>
                          <span className="text-[#181613]">0 message manqué</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {activeStudioTab === 'groups' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      <div className="rounded-[12px] border border-[#181613]/10 bg-[#f7f4ee] p-5 space-y-4">
                        <div className="flex items-center justify-between border-b border-[#181613]/10 pb-3">
                          <div className="flex items-center gap-2">
                            <Users className="h-4 w-4 text-[#575046]" strokeWidth={1.5} />
                            <span className="text-[14px] font-medium text-[#181613]">
                              Club Entrepreneurs Douala
                            </span>
                          </div>
                          <span className="font-mono text-[11px] text-[#0f6e52]">Actif</span>
                        </div>

                        <div className="space-y-2 text-[13px]">
                          <div className="p-3 rounded-[8px] bg-[#fdfbf7] border border-[#181613]/[0.12] flex items-center justify-between gap-3">
                            <div>
                              <div className="font-medium text-[#181613]">
                                {isEn ? 'Smart intervention' : 'Mode intelligent'}
                              </div>
                              <div className="text-[12px] text-[#575046]">
                                {isEn
                                  ? 'Replies only when a question matches your knowledge base'
                                  : 'Répond uniquement aux questions liées à votre base documentaire'}
                              </div>
                            </div>
                            <Check className="h-4 w-4 text-[#0f6e52] shrink-0" strokeWidth={1.5} />
                          </div>

                          <div className="p-3 rounded-[8px] bg-[#efe9df]/50 border border-[#181613]/[0.08] text-[#575046]">
                            <div className="font-medium">
                              {isEn ? 'Mention only (@Agent)' : 'Sur invitation (@Agent)'}
                            </div>
                            <div className="text-[12px]">
                              {isEn ? 'Triggered strictly on explicit mention' : 'Intervention sur mention explicite'}
                            </div>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-[#181613]/10 text-[12px] font-mono text-[#575046] space-y-1">
                          <div className="flex justify-between">
                            <span>{isEn ? 'Anti-link filter' : 'Filtre anti-liens'}</span>
                            <span className="text-[#0f6e52]">{isEn ? 'Enabled' : 'Activé'}</span>
                          </div>
                          <div className="text-[11px] text-[#756c60]">
                            Whitelist : innoica.cbservices.services
                          </div>
                        </div>
                      </div>

                      <div className="rounded-[12px] border border-[#181613]/10 bg-[#fdfbf7] p-5 flex flex-col justify-between gap-4">
                        <div className="space-y-3">
                          <div className="flex items-center justify-between border-b border-[#181613]/10 pb-3">
                            <span className="text-[14px] font-medium text-[#181613]">
                              {isEn ? 'Moderation log' : 'Journal de modération'}
                            </span>
                            <span className="font-mono text-[11px] text-[#756c60]">Temps réel</span>
                          </div>

                          <div className="p-3.5 rounded-[8px] border border-[#dc2626]/20 bg-[#dc2626]/[0.04] space-y-1">
                            <div className="flex items-center justify-between text-[12px]">
                              <span className="font-medium text-[#991b1b] flex items-center gap-1.5">
                                <ShieldCheck className="h-4 w-4" strokeWidth={1.5} />
                                <span>
                                  {isEn
                                    ? 'Unauthorized link removed'
                                    : 'Lien externe supprimé automatiquement'}
                                </span>
                              </span>
                              <span className="font-mono text-[11px] text-[#991b1b] tabular-nums">14:18</span>
                            </div>
                            <p className="font-mono text-[11px] text-[#575046]">
                              +237 655 89 21 10 • URL t.me/crypto-gain retirée • Avertissement envoyé
                            </p>
                          </div>

                          <div className="p-3.5 rounded-[8px] border border-[#0f6e52]/20 bg-[#e3f3eb]/60 space-y-1">
                            <div className="flex items-center justify-between text-[12px]">
                              <span className="font-medium text-[#0f6e52] flex items-center gap-1.5">
                                <Bot className="h-4 w-4" strokeWidth={1.5} />
                                <span>
                                  {isEn ? 'Contextual group reply' : 'Réponse communautaire citée'}
                                </span>
                              </span>
                              <span className="font-mono text-[11px] text-[#0f6e52] tabular-nums">13:50</span>
                            </div>
                            <p className="font-mono text-[11px] text-[#575046]">
                              Horaires de livraison communiqués en citant la question de Frank
                            </p>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-[#181613]/10 flex justify-between text-[11px] font-mono text-[#756c60]">
                          <span>Groupes non configurés</span>
                          <span className="text-[#181613]">Ignorés par défaut (opt-in strict)</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {activeStudioTab === 'store' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      <div className="rounded-[12px] border border-[#181613]/10 bg-[#f7f4ee] p-5 space-y-4">
                        <div className="flex items-center justify-between border-b border-[#181613]/10 pb-3">
                          <span className="text-[14px] font-medium text-[#181613]">
                            Oraimo Douala Express
                          </span>
                          <span className="font-mono text-[11px] text-[#0f6e52]">En ligne</span>
                        </div>

                        <div className="rounded-[8px] bg-[#fdfbf7] border border-[#181613]/10 p-3.5 space-y-2 text-[12px]">
                          <div className="flex justify-between">
                            <span className="text-[#575046]">{isEn ? 'Public URL' : 'Adresse boutique'}</span>
                            <span className="font-mono text-[#181613]">/store/oraimo-douala</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[#575046]">{isEn ? 'Order routing' : 'Canal de commande'}</span>
                            <span className="font-mono text-[#0f6e52]">Agent WhatsApp actif</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[#575046]">{isEn ? 'Manager alert phone' : 'Numéro d’alerte gérant'}</span>
                            <span className="font-mono text-[#181613] tabular-nums">+237 695 92 36 04</span>
                          </div>
                        </div>

                        <p className="text-[12px] text-[#575046] leading-relaxed">
                          {isEn
                            ? 'Shoppers start on your storefront and finalize in WhatsApp; once confirmed, the order is logged in Studio and sent to the manager.'
                            : 'Le client démarre depuis la fiche produit et confirme sur WhatsApp ; la commande numérotée est alors enregistrée au dashboard et transmise au responsable.'}
                        </p>
                      </div>

                      {/* Clean Storefront Preview Card */}
                      <div className="rounded-[12px] border border-[#181613]/10 bg-[#fdfbf7] p-5 flex flex-col justify-between gap-4">
                        <div className="space-y-3">
                          <div className="flex items-center justify-between text-[12px] font-mono text-[#756c60]">
                            <span>{isEn ? 'Mobile storefront preview' : 'Aperçu vitrine mobile'}</span>
                            <span className="tabular-nums">375 px</span>
                          </div>

                          <div className="rounded-[10px] border border-[#181613]/10 bg-[#f7f4ee] p-3.5 space-y-3">
                            <div className="rounded-[8px] bg-[#081111] text-[#f2ede4] p-3.5 space-y-1">
                              <span className="text-[11px] font-mono text-[#34d399]">Oraimo Douala</span>
                              <div className="text-[14px] font-medium">
                                {isEn ? 'Original Audio & Power Accessories' : 'Écouteurs & Accessoires Originaux'}
                              </div>
                              <p className="text-[12px] text-[#b5aea2]">
                                {isEn ? 'Express delivery in Douala within 2 to 4h' : 'Livraison rapide Douala sous 2h à 4h'}
                              </p>
                            </div>

                            <div className="rounded-[8px] bg-[#fdfbf7] border border-[#181613]/10 p-3 flex items-center justify-between gap-3">
                              <div>
                                <div className="text-[13px] font-medium text-[#181613]">FreePods 4 ANC</div>
                                <div className="font-mono text-[12px] text-[#0f6e52] tabular-nums">
                                  18 000 FCFA • 14 en stock
                                </div>
                              </div>
                              <span className="px-3 py-1.5 rounded-[6px] bg-[#181613] text-[#fdfbf7] text-[12px] font-medium shrink-0">
                                {isEn ? 'Order' : 'Commander'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex justify-between text-[11px] font-mono text-[#756c60]">
                          <span>OpenGraph & Carrousel inclus</span>
                          <span className="text-[#0f6e52]">Mobile-first</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {activeStudioTab === 'vision' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      {/* Zero purple slop: clean neutral ramp + emerald verification */}
                      <div className="rounded-[12px] border border-[#181613]/10 bg-[#f7f4ee] p-5 space-y-4">
                        <div className="flex items-center justify-between border-b border-[#181613]/10 pb-3">
                          <div className="flex items-center gap-2">
                            <Eye className="h-4 w-4 text-[#575046]" strokeWidth={1.5} />
                            <span className="text-[14px] font-medium text-[#181613]">
                              {isEn ? 'WhatsApp Image Analysis' : 'Lecture d’image WhatsApp'}
                            </span>
                          </div>
                          <span className="font-mono text-[11px] text-[#756c60]">Llama 3.2 11B</span>
                        </div>

                        <div className="rounded-[8px] bg-[#fdfbf7] border border-[#181613]/10 p-3.5 space-y-2.5 text-[12px]">
                          <div className="font-mono text-[11px] text-[#756c60]">
                            recu_paiement_orange_money.jpg
                          </div>
                          <div className="rounded-[6px] bg-[#f7f4ee] border border-[#181613]/[0.08] p-2.5 font-mono text-[11px] text-[#181613] space-y-1">
                            <div className="flex justify-between">
                              <span className="text-[#756c60]">Document :</span>
                              <span>Reçu transaction OM</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-[#756c60]">Montant lu :</span>
                              <span className="tabular-nums">35 000 FCFA</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-[#756c60]">Référence :</span>
                              <span>CI260312.1840.A19</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 text-[#0f6e52] font-medium">
                            <Check className="h-4 w-4" strokeWidth={1.5} />
                            <span>
                              {isEn
                                ? 'Matched with pending order automatically'
                                : 'Rapproché de la commande en attente'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="rounded-[12px] border border-[#181613]/10 bg-[#fdfbf7] p-5 flex flex-col justify-between gap-4">
                        <div className="space-y-3">
                          <div className="flex items-center justify-between border-b border-[#181613]/10 pb-3">
                            <div className="flex items-center gap-2">
                              <FileSpreadsheet className="h-4 w-4 text-[#575046]" strokeWidth={1.5} />
                              <span className="text-[14px] font-medium text-[#181613]">
                                {isEn ? 'Vectorized Business Files' : 'Base documentaire vectorisée'}
                              </span>
                            </div>
                            <span className="font-mono text-[11px] text-[#756c60]">PDF • DOCX • XLSX</span>
                          </div>

                          <div className="space-y-2 text-[12px]">
                            <div className="p-3 rounded-[8px] bg-[#f7f4ee] border border-[#181613]/[0.08] flex items-center justify-between gap-2">
                              <div>
                                <div className="font-medium text-[#181613]">Catalogue_Produits_2026.pdf</div>
                                <div className="font-mono text-[11px] text-[#756c60]">32 pages • 140 références</div>
                              </div>
                              <span className="font-mono text-[11px] text-[#0f6e52]">Indexé</span>
                            </div>

                            <div className="p-3 rounded-[8px] bg-[#f7f4ee] border border-[#181613]/[0.08] flex items-center justify-between gap-2">
                              <div>
                                <div className="font-medium text-[#181613]">Grille_Tarifs_Grossiste.xlsx</div>
                                <div className="font-mono text-[11px] text-[#756c60]">580 lignes tabulaires</div>
                              </div>
                              <span className="font-mono text-[11px] text-[#0f6e52]">Indexé</span>
                            </div>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-[#181613]/10 flex justify-between text-[11px] font-mono text-[#756c60]">
                          <span>Recherche cosinus</span>
                          <span className="text-[#0f6e52] tabular-nums">&lt; 80 ms</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* =====================================================================
            SECTION 5 (#pricing): Calm Editorial FCFA Pricing Matrix
           ===================================================================== */}
        <section
          id="pricing"
          className="py-20 sm:py-24 lg:py-28 border-b border-[#181613]/10 bg-[#f7f4ee] scroll-mt-16"
        >
          <div
            data-reveal-id="pricing"
            data-reveal={revealState('pricing')}
            className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12"
          >
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
              <div className="max-w-xl space-y-3">
                <div className="text-[12px] font-mono text-[#756c60]">
                  {isEn ? '05 — Transparent FCFA Pricing' : '05 — Tarification en FCFA'}
                </div>
                <h2 className="text-[28px] sm:text-[34px] font-medium tracking-[-0.02em] text-[#181613] leading-[1.15]">
                  {isEn
                    ? 'Simple pricing in FCFA, with zero lock-in'
                    : 'Tarification claire en FCFA, sans engagement'}
                </h2>
                <p className="text-[15px] text-[#575046]">
                  {isEn
                    ? 'Pay with Orange Money, MTN MoMo, or bank card.'
                    : 'Réglez par Orange Money, MTN MoMo ou carte bancaire.'}
                </p>
              </div>

              {/* Billing Cycle Switcher */}
              <div className="inline-flex items-center rounded-[10px] bg-[#efe9df] p-1 text-[13px] self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setBillingCycle('monthly')}
                  className={`px-4 py-2 rounded-[8px] transition-colors duration-150 ease-atelier cursor-pointer ${
                    billingCycle === 'monthly'
                      ? 'bg-[#fdfbf7] text-[#181613] font-medium shadow-2xs'
                      : 'text-[#575046] hover:text-[#181613]'
                  }`}
                >
                  {isEn ? 'Monthly' : 'Mensuel'}
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle('yearly')}
                  className={`px-4 py-2 rounded-[8px] transition-colors duration-150 ease-atelier cursor-pointer flex items-center gap-2 ${
                    billingCycle === 'yearly'
                      ? 'bg-[#fdfbf7] text-[#181613] font-medium shadow-2xs'
                      : 'text-[#575046] hover:text-[#181613]'
                  }`}
                >
                  <span>{isEn ? 'Yearly' : 'Annuel'}</span>
                  <span className="font-mono text-[11px] text-[#0f6e52]">-10%</span>
                </button>
              </div>
            </div>

            <div
              className={`grid grid-cols-1 ${
                isStoreModuleEnabled ? 'md:grid-cols-3' : 'md:grid-cols-2 max-w-4xl'
              } gap-6 lg:gap-8 items-stretch`}
            >
              {/* Plan 1: Free / Découverte */}
              <div className="rounded-[16px] border border-[#181613]/[0.12] bg-[#fdfbf7] p-6 sm:p-8 flex flex-col justify-between gap-8 hover-card-lift">
                <div className="space-y-5">
                  <div>
                    <h3 className="text-[17px] font-medium text-[#181613]">
                      {isEn ? 'Discovery' : 'Découverte'}
                    </h3>
                    <p className="text-[13px] text-[#575046] mt-1">
                      {isEn
                        ? 'Test WhatsApp pairing and your first storefront.'
                        : 'Pour tester la connexion WhatsApp et votre première vitrine.'}
                    </p>
                  </div>

                  <div className="pt-1">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-[32px] font-medium font-mono text-[#181613] tabular-nums leading-none">
                        0 FCFA
                      </span>
                      <span className="text-[13px] text-[#756c60]">/ {isEn ? 'month' : 'mois'}</span>
                    </div>
                    <div className="mt-2 text-[12px] font-mono text-[#756c60]">
                      {isEn ? 'Free forever • No card required' : 'Gratuit sans limite de durée • Sans carte'}
                    </div>
                  </div>

                  <ul className="space-y-3 text-[13px] text-[#575046] pt-4 border-t border-[#181613]/10">
                    {[
                      isEn ? '1 WhatsApp agent & 1 phone number' : '1 agent WhatsApp & 1 numéro',
                      isEn ? '10 AI bot replies per day' : '10 réponses du bot IA / jour',
                      isEn ? 'Web storefront up to 5 products' : 'Vitrine Web & Boutique IA (jusqu’à 5 produits)',
                      isEn ? 'Direct WhatsApp order button' : 'Bouton de commande directe WhatsApp',
                      isEn ? '8-character Pairing Code (zero QR)' : 'Connexion Pairing Code sans aucun QR code',
                      isEn ? 'Discrete INNOICA signature on replies' : 'Signature INNOICA sur chaque réponse',
                    ].map((feat, i) => (
                      <li key={i} className="flex items-start gap-2.5">
                        <Check className="h-4 w-4 text-[#756c60] shrink-0 mt-0.5" strokeWidth={1.5} />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  href="/register"
                  className="w-full h-11 px-4 rounded-[10px] border border-[#181613]/15 bg-[#fdfbf7] hover:bg-[#efe9df] text-[13px] font-medium text-[#181613] flex items-center justify-center transition-colors duration-150 ease-atelier"
                >
                  {isEn ? 'Start free' : 'Démarrer gratuitement'}
                </Link>
              </div>

              {/* Plan 2: INNOICA Agent */}
              <div
                className={`rounded-[16px] p-6 sm:p-8 flex flex-col justify-between gap-8 hover-card-lift ${
                  !isStoreModuleEnabled
                    ? 'bg-[#081111] text-[#f2ede4] border border-[#081111]'
                    : 'bg-[#fdfbf7] text-[#181613] border border-[#181613]/[0.12]'
                }`}
              >
                <div className="space-y-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-[17px] font-medium">INNOICA Agent</h3>
                      <p
                        className={`text-[13px] mt-1 ${
                          !isStoreModuleEnabled ? 'text-[#b5aea2]' : 'text-[#575046]'
                        }`}
                      >
                        {isEn
                          ? 'For teams automating daily WhatsApp inquiries and orders.'
                          : 'Pour les professionnels automatisant leurs ventes et leur support.'}
                      </p>
                    </div>
                    {!isStoreModuleEnabled && (
                      <span className="font-mono text-[11px] text-[#34d399] shrink-0">
                        {isEn ? 'Recommended' : 'Recommandé'}
                      </span>
                    )}
                  </div>

                  <div className="pt-1">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-[32px] font-medium font-mono tabular-nums leading-none">
                        {billingCycle === 'yearly' ? '3 150 FCFA' : '3 500 FCFA'}
                      </span>
                      <span
                        className={`text-[13px] ${
                          !isStoreModuleEnabled ? 'text-[#8a8378]' : 'text-[#756c60]'
                        }`}
                      >
                        / {isEn ? 'month' : 'mois'}
                      </span>
                    </div>
                    <div
                      className={`mt-2 text-[12px] font-mono ${
                        !isStoreModuleEnabled ? 'text-[#8a8378]' : 'text-[#756c60]'
                      }`}
                    >
                      {billingCycle === 'yearly'
                        ? isEn
                          ? 'Billed 37 800 FCFA / year (save 4 200 FCFA)'
                          : 'Facturé 37 800 FCFA / an (4 200 FCFA économisés)'
                        : isEn
                          ? '3 500 FCFA / month • or 37 800 FCFA / year (-10%)'
                          : '3 500 FCFA / mois • ou 37 800 FCFA / an (-10%)'}
                    </div>
                  </div>

                  <ul
                    className={`space-y-3 text-[13px] pt-4 border-t ${
                      !isStoreModuleEnabled
                        ? 'border-[#f2ede4]/10 text-[#b5aea2]'
                        : 'border-[#181613]/10 text-[#575046]'
                    }`}
                  >
                    {[
                      isEn ? 'Up to 2 WhatsApp agents & 2 numbers' : 'Jusqu’à 2 agents IA WhatsApp & 2 numéros',
                      isEn ? 'Unlimited daily conversations & replies' : 'Conversations et réponses quotidiennes illimitées',
                      isEn ? 'Local FR & EN voice note comprehension' : 'Compréhension vocale FR & EN incluse (Whisper)',
                      isEn ? 'Online store up to 50 products' : 'Boutique Web & Site de vente (jusqu’à 50 articles)',
                      isEn ? 'Confirmed WhatsApp orders + manager alerts' : 'Commandes validées + alertes WhatsApp au responsable',
                      isEn ? 'WhatsApp groups & anti-link moderation' : 'Groupes WhatsApp & modération anti-liens',
                      isEn ? 'Multimodal vision & PDF/DOCX/XLSX RAG' : 'Vision multimodale & documents PDF, Word, Excel',
                      isEn ? 'Zero INNOICA watermark on replies' : 'Aucune signature publicitaire INNOICA',
                    ].map((feat, i) => (
                      <li key={i} className="flex items-start gap-2.5">
                        <Check
                          className={`h-4 w-4 shrink-0 mt-0.5 ${
                            !isStoreModuleEnabled ? 'text-[#34d399]' : 'text-[#0f6e52]'
                          }`}
                          strokeWidth={1.5}
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  href="/register?plan=agent"
                  className={`w-full h-11 px-4 rounded-[10px] text-[13px] font-medium flex items-center justify-center transition-colors duration-150 ease-atelier ${
                    !isStoreModuleEnabled
                      ? 'bg-[#f2ede4] text-[#081111] hover:bg-white'
                      : 'bg-[#181613] text-[#fdfbf7] hover:bg-[#2a2621]'
                  }`}
                >
                  {isEn ? 'Choose INNOICA Agent' : 'Choisir INNOICA Agent'}
                </Link>
              </div>

              {/* Plan 3: INNOICA Commerce (Nocturnal Featured Surface) */}
              {isStoreModuleEnabled && (
                <div className="rounded-[16px] border border-[#081111] bg-[#081111] text-[#f2ede4] p-6 sm:p-8 flex flex-col justify-between gap-8 hover-card-lift">
                  <div className="space-y-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-[17px] font-medium text-[#f2ede4]">INNOICA Commerce</h3>
                        <p className="text-[13px] text-[#b5aea2] mt-1">
                          {isEn
                            ? 'Full online store and multi-number WhatsApp operations.'
                            : 'Pour les marchands voulant une boutique complète et plusieurs numéros.'}
                        </p>
                      </div>
                      <span className="font-mono text-[11px] text-[#34d399] shrink-0">
                        {isEn ? 'Recommended' : 'Recommandé'}
                      </span>
                    </div>

                    <div className="pt-1">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-[32px] font-medium font-mono text-[#f2ede4] tabular-nums leading-none">
                          {billingCycle === 'yearly' ? '5 850 FCFA' : '6 500 FCFA'}
                        </span>
                        <span className="text-[13px] text-[#8a8378]">
                          / {isEn ? 'month' : 'mois'}
                        </span>
                      </div>
                      <div className="mt-2 text-[12px] font-mono text-[#8a8378]">
                        {billingCycle === 'yearly'
                          ? isEn
                            ? 'Billed 70 200 FCFA / year (save 7 800 FCFA)'
                            : 'Facturé 70 200 FCFA / an (7 800 FCFA économisés)'
                          : isEn
                            ? '6 500 FCFA / month • or 70 200 FCFA / year (-10%)'
                            : '6 500 FCFA / mois • ou 70 200 FCFA / an (-10%)'}
                      </div>
                    </div>

                    <ul className="space-y-3 text-[13px] text-[#b5aea2] pt-4 border-t border-[#f2ede4]/10">
                      {[
                        isEn ? 'Everything in INNOICA Agent included' : 'Tout le plan INNOICA Agent inclus',
                        isEn ? 'Up to 5 WhatsApp agents & 5 phone numbers' : 'Jusqu’à 5 agents IA WhatsApp & 5 numéros',
                        isEn ? 'Unlimited store products & full catalog CRUD' : 'Boutique en ligne & produits illimités',
                        isEn ? 'Touch carousels & visual storefront builder' : 'Carrousels tactiles & constructeur visuel de vitrine',
                        isEn ? 'Automatic brand palette extraction from logo' : 'Extraction automatique de la charte depuis votre logo',
                        isEn ? 'Similar item photo suggestions when sold out' : 'Envoi de photos d’articles similaires si rupture',
                        isEn ? 'Smart manager escalation via WhatsApp' : 'Escalade intelligente au responsable sur WhatsApp',
                        isEn ? 'Rich OpenGraph store & product link previews' : 'Aperçus riches OpenGraph de vos liens produits',
                      ].map((feat, i) => (
                        <li key={i} className="flex items-start gap-2.5">
                          <Check className="h-4 w-4 text-[#34d399] shrink-0 mt-0.5" strokeWidth={1.5} />
                          <span className={i === 0 ? 'text-[#f2ede4] font-medium' : ''}>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <Link
                    href="/register?plan=commerce"
                    className="w-full h-11 px-4 rounded-[10px] bg-[#f2ede4] hover:bg-white text-[13px] font-medium text-[#081111] shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] flex items-center justify-center transition-colors duration-150 ease-atelier"
                  >
                    {isEn ? 'Choose INNOICA Commerce' : 'Choisir INNOICA Commerce'}
                  </Link>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* =====================================================================
            SECTION 6 (#faq): Asymmetric Editorial Accordion
           ===================================================================== */}
        <section
          id="faq"
          className="py-20 sm:py-24 lg:py-28 bg-[#fdfbf7] scroll-mt-16"
        >
          <div
            data-reveal-id="faq"
            data-reveal={revealState('faq')}
            className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-start"
          >
            <div className="lg:col-span-4 space-y-4">
              <div className="text-[12px] font-mono text-[#756c60]">06 — FAQ</div>
              <h2 className="text-[28px] sm:text-[32px] font-medium tracking-[-0.02em] text-[#181613] leading-[1.15]">
                {isEn ? 'Frequently asked questions' : 'Questions fréquentes'}
              </h2>
              <p className="text-[14px] text-[#575046] leading-relaxed">
                {isEn
                  ? 'Clear answers on WhatsApp pairing, voice notes, group moderation, and FCFA billing.'
                  : 'Tout ce qu’il faut savoir sur le Pairing Code, les vocaux, les groupes et la facturation en FCFA.'}
              </p>
            </div>

            <div className="lg:col-span-8 divide-y divide-[#181613]/10 border-y border-[#181613]/10">
              {faqs.map((faq, idx) => {
                const isOpen = openFaq === idx;
                const panelId = `faq-panel-${idx}`;
                const btnId = `faq-btn-${idx}`;
                return (
                  <div key={idx}>
                    <button
                      id={btnId}
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full py-5 text-left flex items-center justify-between gap-6 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f6e52] rounded"
                    >
                      <span className="text-[15px] font-medium text-[#181613] group-hover:text-[#0f6e52] transition-colors duration-150">
                        {faq.q}
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 text-[#756c60] shrink-0 transition-transform duration-200 ease-atelier ${
                          isOpen ? 'rotate-180 text-[#181613]' : ''
                        }`}
                        strokeWidth={1.5}
                      />
                    </button>
                    {isOpen && (
                      <div
                        id={panelId}
                        role="region"
                        aria-labelledby={btnId}
                        className="pb-5 pr-8 text-[14px] text-[#575046] leading-[1.65] animate-fade-in"
                      >
                        {faq.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* =====================================================================
            CLOSING NOCTURNAL HORIZON: Bookending the Atelier World
           ===================================================================== */}
        <section className="bg-[#081111] text-[#f2ede4] py-20 sm:py-24 border-t border-[#f2ede4]/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
            <div className="max-w-xl space-y-3">
              <div className="inline-flex items-center gap-2 text-[12px] font-mono text-[#34d399]">
                <span className="h-2 w-2 rounded-full bg-[#34d399]" />
                <span>
                  {isEn ? 'Ready in under 3 minutes' : 'Opérationnel en moins de 3 minutes'}
                </span>
              </div>
              <h2 className="font-display text-[30px] sm:text-[38px] font-normal tracking-[-0.015em] text-[#f2ede4] leading-[1.12]">
                {isEn
                  ? 'Put a calm, tireless desk behind your WhatsApp number tonight.'
                  : 'Confiez votre numéro WhatsApp et votre boutique à un comptoir qui veille toute la nuit.'}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                href={isAuthenticated ? '/dashboard' : '/register'}
                className="inline-flex items-center gap-2.5 rounded-[10px] bg-[#f2ede4] px-5 h-12 text-[14px] font-medium text-[#081111] shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] hover:bg-white transition-colors duration-150 ease-atelier"
              >
                <span>
                  {isAuthenticated
                    ? isEn
                      ? 'Open Studio'
                      : 'Ouvrir mon Studio'
                    : isEn
                      ? 'Create free account'
                      : 'Créer un compte gratuit'}
                </span>
                <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
              </Link>
              {!isAuthenticated && (
                <Link
                  href="/login"
                  className="inline-flex items-center px-4 h-12 rounded-[10px] border border-[#f2ede4]/[0.14] text-[14px] text-[#b5aea2] hover:text-[#f2ede4] hover:bg-[#16211f] transition-colors duration-150 ease-atelier"
                >
                  {isEn ? 'Sign in' : 'Connexion'}
                </Link>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="py-10 bg-[#060d0d] text-[#8a8378] border-t border-[#f2ede4]/[0.08]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-6 text-[13px]">
          <div className="flex items-center gap-3">
            <span className="font-medium text-[#f2ede4]">INNOICA</span>
            <span aria-hidden="true">•</span>
            <span>Douala, Cameroun</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-6">
            <Link href="/privacy" className="hover:text-[#f2ede4] transition-colors">
              {isEn ? 'Privacy Policy' : 'Politique de confidentialité'}
            </Link>
            <Link href="/terms" className="hover:text-[#f2ede4] transition-colors">
              {isEn ? 'Terms of Use' : 'Conditions d’utilisation'}
            </Link>
            <Link href="/legal" className="hover:text-[#f2ede4] transition-colors">
              {isEn ? 'Legal Notice' : 'Mentions légales'}
            </Link>
          </div>

          <p className="text-[12px] font-mono tabular-nums">
            © {new Date().getFullYear()} INNOICA
          </p>
        </div>
      </footer>
    </div>
  );
}
