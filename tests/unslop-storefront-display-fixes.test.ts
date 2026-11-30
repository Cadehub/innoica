import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Storefront Visual & Responsiveness Fixes Suite (/unslop)', () => {
  const cartDrawerCode = fs.readFileSync(
    path.resolve('apps/web/src/components/store/cart-drawer.tsx'),
    'utf8'
  );
  const floatingBarCode = fs.readFileSync(
    path.resolve('apps/web/src/components/store/floating-whatsapp-action-bar.tsx'),
    'utf8'
  );
  const featuresBannerCode = fs.readFileSync(
    path.resolve('apps/web/src/components/storefront/features-banner-section.tsx'),
    'utf8'
  );
  const heroSectionCode = fs.readFileSync(
    path.resolve('apps/web/src/components/storefront/hero-section.tsx'),
    'utf8'
  );
  const footerSectionCode = fs.readFileSync(
    path.resolve('apps/web/src/components/storefront/footer-section.tsx'),
    'utf8'
  );

  const emojiRegex = /\p{Extended_Pictographic}/u;

  it('1. CART DRAWER: fixes enormous image bug with compact square thumbnail & full-width mobile sheet', () => {
    // Thumbnail strictly constrained to compact 64px square with object-cover
    expect(cartDrawerCode).toContain('w-16 h-16 min-w-[64px] min-h-[64px]');
    expect(cartDrawerCode).toContain('object-cover rounded-lg');
    expect(cartDrawerCode).not.toContain('h-18 w-18'); // Invalid Tailwind class that caused stretch

    // Mobile sheet covers cleanly without awkward left gap
    expect(cartDrawerCode).toContain('w-full sm:max-w-md');
    expect(cartDrawerCode).not.toContain('pl-10'); // Awkward mobile gap removed
    expect(cartDrawerCode).toContain('bg-black/60');

    // Title allows 2 lines for readability instead of premature 1-line truncation
    expect(cartDrawerCode).toContain('line-clamp-2 leading-tight');
    // Mobile safe-area bottom padding
    expect(cartDrawerCode).toContain('safe-area-inset-bottom');
  });

  it('2. FLOATING WHATSAPP BAR: prevents text truncation on mobile and shows price fully', () => {
    // Shows compact "Commander ({formattedTotal} F)" on mobile to guarantee price is never cut off
    expect(floatingBarCode).toContain('Commander ({formattedTotal} F)');
    expect(floatingBarCode).toContain('sm:hidden');
    expect(floatingBarCode).toContain('hidden sm:inline');
    expect(floatingBarCode).toContain('Discuter');

    // WhatsApp inquiry button is shrink-0 on mobile so it does not hog 50% width and starve the order button
    expect(floatingBarCode).toContain('shrink-0 sm:flex-1');
    expect(floatingBarCode).toContain('whitespace-nowrap');

    // Clean cart badge anchored neatly without obscuring text
    expect(floatingBarCode).toContain('-top-2 -right-2');
    expect(floatingBarCode).toContain('min-w-[15px]');

    // Mobile safe-area bottom padding
    expect(floatingBarCode).toContain('safe-area-inset-bottom');
  });

  it('3. FEATURES BANNER: removes premature truncation on titles and descriptions', () => {
    // Titles wrap naturally without premature truncate ellipsis
    expect(featuresBannerCode).not.toContain('truncate">{title}</h2>');
    expect(featuresBannerCode).not.toContain('truncate">{title}</h3>');
    expect(featuresBannerCode).toContain('leading-tight');
    expect(featuresBannerCode).toContain('break-words');

    // Concise copy without truncation
    expect(featuresBannerCode).toContain('Expédition soignée dans tout le Cameroun');
    expect(featuresBannerCode).toContain('Articles vérifiés et conformes aux normes');
    expect(featuresBannerCode).toContain('À la livraison ou par Mobile Money');

    // Responsive icon dimensions providing 100px+ space for text
    expect(featuresBannerCode).toContain('h-8 w-8 sm:h-10 sm:w-10');
  });

  it('4. HERO SECTION: compact layout without giant empty box and unslop refinements', () => {
    // Fallback box with "Articles 100% Authentiques" placeholder removed
    expect(heroSectionCode).not.toContain('Articles 100% Authentiques');
    expect(heroSectionCode).not.toContain('aspect-16/10 sm:aspect-square max-h-48 sm:max-h-64 rounded-2xl bg-zinc-900/60');

    // Sparkles slop icon and color blur blobs removed
    expect(heroSectionCode).not.toContain('Sparkles');
    expect(heroSectionCode).not.toContain('blur-3xl');

    // Clean badges and compact typography banner
    expect(heroSectionCode).toContain('BadgeCheck');
    expect(heroSectionCode).toContain('ShieldCheck');
    expect(heroSectionCode).toContain('Truck');

    // Centered balanced layout when no custom image is configured
    expect(heroSectionCode).toContain('isCentered');
    expect(heroSectionCode).toContain('mx-auto max-w-2xl');
  });

  it('5. STRICT RULE: ZERO EMOJIS in all affected storefront files', () => {
    expect(emojiRegex.test(cartDrawerCode)).toBe(false);
    expect(emojiRegex.test(floatingBarCode)).toBe(false);
    expect(emojiRegex.test(featuresBannerCode)).toBe(false);
    expect(emojiRegex.test(heroSectionCode)).toBe(false);
    expect(emojiRegex.test(footerSectionCode)).toBe(false);
  });
});
