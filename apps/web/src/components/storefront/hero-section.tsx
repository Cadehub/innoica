import React from 'react';
import Link from 'next/link';
import {
  BadgeCheck,
  ShieldCheck,
  Truck,
  ArrowRight,
  Zap,
  ShoppingBag,
  Star,
  CheckCircle2,
  Clock,
  Heart,
  MessageCircle,
} from 'lucide-react';
import { sanitizeText, sanitizeUrl } from '@/lib/sanitize-builder';

export interface HeroSettings {
  title?: string;
  subtitle?: string;
  badgeText?: string;
  badgeIcon?: string;
  ctaText?: string;
  ctaLink?: string;
  imageUrl?: string;
  alignment?: 'left' | 'center' | 'right';
  compact?: boolean;
}

interface HeroSectionProps {
  settings?: HeroSettings;
  themeColor?: string;
  storeSlug?: string;
}

const ICON_MAP: Record<string, React.ElementType> = {
  badge: BadgeCheck,
  shield: ShieldCheck,
  truck: Truck,
  bag: ShoppingBag,
  star: Star,
  check: CheckCircle2,
  clock: Clock,
  heart: Heart,
  zap: Zap,
  message: MessageCircle,
};

export function HeroSection({
  settings = {},
  themeColor = '#25D366',
}: HeroSectionProps) {
  const title = sanitizeText(settings.title || 'Bienvenue dans notre boutique');
  const subtitle = sanitizeText(
    settings.subtitle || 'Articles sélectionnés et expédition rapide dans tout le Cameroun.'
  );
  const badgeText = sanitizeText(settings.badgeText || 'Boutique Officielle');
  const ctaText = sanitizeText(settings.ctaText || 'Commander maintenant');
  const ctaLink = sanitizeUrl(settings.ctaLink || '#catalog');
  const imageUrl = sanitizeUrl(settings.imageUrl || '', '');

  const IconComponent =
    (settings.badgeIcon && ICON_MAP[settings.badgeIcon.toLowerCase()]) || BadgeCheck;

  const isCentered =
    settings.alignment === 'center' || (!imageUrl && settings.alignment !== 'left' && settings.alignment !== 'right');
  const isRight = settings.alignment === 'right';

  return (
    <section className="relative overflow-hidden bg-zinc-950 text-white rounded-2xl md:rounded-3xl mx-3 sm:mx-6 lg:mx-8 2xl:mx-auto max-w-7xl my-3 sm:my-4 border border-zinc-800 shadow-md">
      <div
        className={`px-4 py-5 sm:px-8 sm:py-7 md:py-8 flex flex-col ${
          imageUrl ? 'md:flex-row items-center justify-between gap-5 sm:gap-8' : 'items-center justify-center'
        } max-w-7xl mx-auto`}
      >
        <div
          className={`flex-1 space-y-2.5 sm:space-y-3 min-w-0 ${
            isCentered
              ? 'text-center mx-auto max-w-2xl'
              : isRight
              ? 'text-right ml-auto max-w-2xl'
              : imageUrl
              ? 'text-center md:text-left max-w-2xl'
              : 'text-left mr-auto max-w-2xl'
          }`}
        >
          {badgeText && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] sm:text-xs font-medium bg-white/10 border border-white/10 text-zinc-200">
              <IconComponent className="h-3.5 w-3.5 shrink-0" style={{ color: themeColor }} />
              <span className="truncate">{badgeText}</span>
            </div>
          )}

          <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold tracking-tight leading-snug break-words">
            {title}
          </h1>

          <p className="text-xs sm:text-sm text-zinc-300 max-w-xl leading-relaxed">
            {subtitle}
          </p>

          <div
            className={`pt-1 flex flex-wrap items-center gap-3 sm:gap-4 ${
              isCentered
                ? 'justify-center'
                : isRight
                ? 'justify-end'
                : imageUrl
                ? 'justify-center md:justify-start'
                : 'justify-start'
            }`}
          >
            <Link
              href={ctaLink}
              className="inline-flex items-center gap-2 px-4 py-2 sm:px-5 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold text-zinc-950 shadow-sm hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer select-none"
              style={{ backgroundColor: themeColor }}
            >
              <span>{ctaText}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>

            <div className="flex items-center gap-3.5 text-[11px] text-zinc-400">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span>Articles vérifiés</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <Truck className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                <span>Livraison express</span>
              </span>
            </div>
          </div>
        </div>

        {imageUrl && (
          <div className="shrink-0 w-full sm:w-64 md:w-72 lg:w-80 aspect-16/10 sm:aspect-square max-h-48 sm:max-h-60 rounded-xl overflow-hidden bg-zinc-900 border border-zinc-800 flex items-center justify-center p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageUrl}
              alt={title}
              className="w-full h-full object-contain"
              loading="lazy"
            />
          </div>
        )}
      </div>
    </section>
  );
}
