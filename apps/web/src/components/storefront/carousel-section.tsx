'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, ArrowRight, Sparkles } from 'lucide-react';
import { sanitizeText, sanitizeUrl } from '@/lib/sanitize-builder';

export interface CarouselSlide {
  id?: string;
  title: string;
  subtitle?: string;
  imageUrl?: string;
  ctaText?: string;
  ctaLink?: string;
  badgeText?: string;
}

export interface CarouselSettings {
  title?: string;
  autoPlay?: boolean;
  intervalMs?: number;
  slides?: CarouselSlide[];
}

interface CarouselSectionProps {
  settings?: CarouselSettings;
  themeColor?: string;
}

const DEFAULT_SLIDES: CarouselSlide[] = [
  {
    title: 'Offres Spéciales de la Semaine',
    subtitle: 'Profitez de remises exclusives sur notre sélection d’articles en direct sur WhatsApp.',
    ctaText: 'Voir les promotions',
    ctaLink: '#catalog',
    badgeText: 'Promotion',
  },
  {
    title: 'Livraison Rapide Partout au Cameroun',
    subtitle: 'Commandez en un clic et faites-vous livrer directement chez vous à Douala, Yaoundé et environs.',
    ctaText: 'Commander sur WhatsApp',
    ctaLink: '#catalog',
    badgeText: 'Livraison Express',
  },
];

export function CarouselSection({
  settings = {},
  themeColor = '#25D366',
}: CarouselSectionProps) {
  const slides: CarouselSlide[] =
    Array.isArray(settings.slides) && settings.slides.length > 0
      ? settings.slides
      : DEFAULT_SLIDES;

  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartXRef = useRef<number | null>(null);

  const total = slides.length;

  const nextSlide = useCallback(() => {
    setCurrentIndex((prev) => (prev + 1) % total);
  }, [total]);

  const prevSlide = useCallback(() => {
    setCurrentIndex((prev) => (prev - 1 + total) % total);
  }, [total]);

  useEffect(() => {
    if (settings.autoPlay === false || isPaused || total <= 1) return;
    const interval = setInterval(nextSlide, settings.intervalMs || 5000);
    return () => clearInterval(interval);
  }, [nextSlide, isPaused, total, settings.autoPlay, settings.intervalMs]);

  // Touch swipe handling for mobile
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null) return;
    const touchEndX = e.changedTouches[0].clientX;
    const diff = touchStartXRef.current - touchEndX;
    if (diff > 45) {
      nextSlide();
    } else if (diff < -45) {
      prevSlide();
    }
    touchStartXRef.current = null;
  };

  const current = slides[currentIndex];
  if (!current) return null;

  const title = sanitizeText(current.title);
  const subtitle = sanitizeText(current.subtitle || '');
  const badgeText = sanitizeText(current.badgeText || '');
  const ctaText = sanitizeText(current.ctaText || 'Découvrir');
  const ctaLink = sanitizeUrl(current.ctaLink || '#catalog');
  const imageUrl = sanitizeUrl(current.imageUrl || '', '');

  return (
    <section
      aria-label="Carrousel de promotions"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="relative overflow-hidden rounded-2xl md:rounded-3xl mx-3 sm:mx-6 lg:mx-8 2xl:mx-auto max-w-7xl my-3 sm:my-5 bg-zinc-950 text-white border border-zinc-800 shadow-md select-none"
    >
      <div className="relative px-4 py-6 sm:px-8 sm:py-8 md:py-10 flex flex-col md:flex-row items-center justify-between gap-5 sm:gap-8 max-w-7xl mx-auto min-h-[220px] sm:min-h-[260px]">
        {/* Slide Content */}
        <div className="flex-1 text-center md:text-left space-y-2.5 max-w-2xl min-w-0">
          {badgeText && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold tracking-wide uppercase bg-white/10 backdrop-blur-md border border-white/15 text-white">
              <Sparkles className="h-3 w-3 shrink-0" style={{ color: themeColor }} />
              <span>{badgeText}</span>
            </div>
          )}

          <h2 className="text-lg sm:text-2xl md:text-3xl font-black tracking-tight leading-snug break-words">
            {title}
          </h2>

          {subtitle && (
            <p className="text-xs sm:text-sm text-zinc-300 max-w-xl leading-relaxed line-clamp-2">
              {subtitle}
            </p>
          )}

          <div className="pt-1.5 flex flex-wrap gap-2.5 justify-center md:justify-start">
            <Link
              href={ctaLink}
              className="inline-flex items-center gap-2 px-4 py-2 sm:px-5 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold text-zinc-950 shadow-md hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer"
              style={{ backgroundColor: themeColor }}
            >
              <span>{ctaText}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* Slide Image */}
        {imageUrl ? (
          <div className="shrink-0 w-full sm:w-64 md:w-72 aspect-16/10 sm:aspect-square max-h-48 sm:max-h-60 rounded-xl overflow-hidden bg-zinc-900 border border-zinc-800 flex items-center justify-center p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageUrl}
              alt={title}
              className="w-full h-full object-contain"
              loading="lazy"
            />
          </div>
        ) : null}
      </div>

      {/* Navigation Controls (when more than 1 slide) */}
      {total > 1 && (
        <>
          <button
            type="button"
            onClick={prevSlide}
            aria-label="Diapositive précédente"
            className="absolute left-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-full bg-black/40 hover:bg-black/70 backdrop-blur-xs text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={nextSlide}
            aria-label="Diapositive suivante"
            className="absolute right-2 top-1/2 -translate-y-1/2 h-8 w-8 rounded-full bg-black/40 hover:bg-black/70 backdrop-blur-xs text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          {/* Dots Indicator */}
          <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-1.5">
            {slides.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setCurrentIndex(idx)}
                aria-label={`Aller à la diapositive ${idx + 1}`}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  idx === currentIndex
                    ? 'w-6 bg-white'
                    : 'w-1.5 bg-white/40 hover:bg-white/70'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
