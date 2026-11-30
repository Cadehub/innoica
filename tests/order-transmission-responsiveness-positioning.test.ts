import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { normalizePhoneNumberForBaileys, PLAN_CATALOG } from '@innoica/shared';

describe('Evolution Requirements Verification Suite', () => {
  it('1. PHONE NORMALIZATION: converts Cameroon 9-digit numbers starting with 6 to 237 prefix', () => {
    expect(normalizePhoneNumberForBaileys('695923604')).toBe('237695923604');
    expect(normalizePhoneNumberForBaileys('677123456')).toBe('237677123456');
    expect(normalizePhoneNumberForBaileys('+237 695 92 36 04')).toBe('237695923604');
    expect(normalizePhoneNumberForBaileys('00237695923604')).toBe('237695923604');
  });

  it('2. FREE PLAN QUOTA: strictly 10 bot replies per day total, no conversation limit', () => {
    const freePlan = PLAN_CATALOG.free;
    expect(freePlan.maxDailyNewConversations).toBeNull();
    expect(freePlan.maxDailyBotRepliesPerConv).toBe(10);
    expect(freePlan.featuresFr).toContain('10 réponses du bot IA / jour');
    expect(freePlan.featuresFr.some((f) => f.includes('5 nouvelles conversations'))).toBe(false);
  });

  it('3. DIRECT ORDER RECORDING: /api/store/[storeSlug]/direct-order route exists and handles orders without premature alerts', () => {
    const routePath = path.resolve('apps/web/src/app/api/store/[storeSlug]/direct-order/route.ts');
    expect(fs.existsSync(routePath)).toBe(true);

    const routeCode = fs.readFileSync(routePath, 'utf8');
    expect(routeCode).toContain('store_orders');
    expect(routeCode).toContain('store_order_items');
    expect(routeCode).toContain('order_notification_phone');
    expect(routeCode).not.toContain('fetch(`${workerUrl}/api/sessions');
  });

  it('4. STOREFRONT ACTIONS & CONVERSATION ORDER PROTOCOL: orders are only transmitted upon full customer confirmation', () => {
    const productCardCode = fs.readFileSync(path.resolve('apps/web/src/components/store/product-card.tsx'), 'utf8');
    // Clicking commander directly starts WhatsApp conversation without premature server notification
    expect(productCardCode).toContain('wa.me');
    expect(productCardCode).not.toContain('/api/store/${storeSlug}/direct-order');

    const floatingBarCode = fs.readFileSync(path.resolve('apps/web/src/components/store/floating-whatsapp-action-bar.tsx'), 'utf8');
    expect(floatingBarCode).toContain('wa.me');
    expect(floatingBarCode).not.toContain('/api/store/${storeSlug}/direct-order');

    const catalogContextCode = fs.readFileSync(path.resolve('services/ai-runtime/src/catalog-context.ts'), 'utf8');
    expect(catalogContextCode).toContain('COMMANDE CONCLUE UNIQUEMENT');
    expect(catalogContextCode).toContain('Confirmez-vous cette commande');
    expect(catalogContextCode).toContain('INTERDICTION ABSOLUE');

    const orchestratorCode = fs.readFileSync(path.resolve('services/ai-runtime/src/orchestrator.ts'), 'utf8');
    expect(orchestratorCode).toContain('invalidNamePatterns');
    expect(orchestratorCode).toContain('isPlaceholderName');
    expect(orchestratorCode).toContain('[INNOICA COMMANDE VALIDÉE]');
  });

  it('5. BOT CONVERSATION PRIORITY: storefront chat links route to active AI bot, NOT to order reception phone', () => {
    const layoutCode = fs.readFileSync(path.resolve('apps/web/src/app/[locale]/store/[storeSlug]/layout.tsx'), 'utf8');
    expect(layoutCode).toContain('getActiveBotPhoneNumber');
    expect(layoutCode).not.toContain('store.order_notification_phone');
    expect(layoutCode).toContain('overflow-x-clip');

    const pageCode = fs.readFileSync(path.resolve('apps/web/src/app/[locale]/store/[storeSlug]/page.tsx'), 'utf8');
    expect(pageCode).toContain('getActiveBotPhoneNumber');
    expect(pageCode).not.toContain('store.order_notification_phone');
    expect(pageCode).toContain('whatsappPhone={resolvedOrderPhone}');

    const pdpCode = fs.readFileSync(path.resolve('apps/web/src/app/[locale]/store/[storeSlug]/products/[productSlug]/page.tsx'), 'utf8');
    expect(pdpCode).toContain('getActiveBotPhoneNumber');
    expect(pdpCode).not.toContain('store.order_notification_phone');
  });

  it('6. REPOSITIONING & WEBSITE CREATOR ON LANDING: prominently displays web & store creation', () => {
    const landingCode = fs.readFileSync(path.resolve('apps/web/src/components/landing-client.tsx'), 'utf8');
    expect(landingCode).toContain('Créez votre Site Web & Boutique en Ligne, propulsés par des Agents IA WhatsApp autonomes.');
    expect(landingCode).toContain('Créateur de Sites Web & E-Commerce');
    expect(landingCode).toContain('Site Web & E-Commerce');
    expect(landingCode).toContain('flex-wrap'); // Simulator persona wrap
  });

  it('7. CAMPAIGNS REMOVAL: removed from nav items and landing page', () => {
    const shellCode = fs.readFileSync(path.resolve('apps/web/src/app/[locale]/(dashboard)/dashboard-shell.tsx'), 'utf8');
    expect(shellCode).not.toContain("href: '/campaigns'");

    const landingCode = fs.readFileSync(path.resolve('apps/web/src/components/landing-client.tsx'), 'utf8');
    expect(landingCode).not.toContain('Diffusion Groupée');
  });

  it('8. DATABASE MIGRATION: 20261129000024 migration file exists and configures 10 bot replies quota', () => {
    const migrationPath = path.resolve('packages/database/migrations/20261129000024_free_plan_10_daily_replies_and_remove_campaigns.sql');
    expect(fs.existsSync(migrationPath)).toBe(true);

    const sql = fs.readFileSync(migrationPath, 'utf8');
    expect(sql).toContain('daily_workspace_replies_quota_reached');
    expect(sql).toContain('max_daily_new_conversations = NULL');
  });
});
