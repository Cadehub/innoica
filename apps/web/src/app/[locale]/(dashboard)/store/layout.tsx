import React from 'react';
import Link from 'next/link';
import { redirect } from '@/i18n/routing';
import { createClient } from '@/lib/supabase/server';
import { getActiveWorkspaceContext } from '@/lib/workspace';
import { hasCommerceCapability } from '@/lib/feature-gating';
import { isStoreModuleEnabled } from '@/lib/feature-flags';
import { Sparkles, ArrowRight } from 'lucide-react';
import { StoreTabsNav } from './store-tabs-nav';

interface StoreDashboardLayoutProps {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}

export default async function StoreDashboardLayout({
  children,
  params,
}: StoreDashboardLayoutProps) {
  const { locale } = await params;

  // Feature gate: if store module is explicitly disabled in current environment, redirect to dashboard
  if (!isStoreModuleEnabled) {
    redirect({ href: '/dashboard', locale });
  }
  const supabase = await createClient();
  const ctx = await getActiveWorkspaceContext(supabase);

  const isProPlan = Boolean(ctx && hasCommerceCapability(ctx));

  // Fetch or retrieve store slug for quick preview button
  const { data: store } = await supabase
    .from('store_settings')
    .select('store_slug, store_name, is_active')
    .eq('workspace_id', ctx?.workspace?.id || '')
    .maybeSingle();

  return (
    <div className="space-y-6 antialiased">
      {/* Discovery banner for free/starter plans */}
      {!isProPlan && (
        <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-emerald-50 via-white to-emerald-50/50 border border-emerald-200/80 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-zinc-900">
            <Sparkles className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>
              <strong>Créateur de Site Web & Boutique IA actif</strong> : Vous pouvez générer, modifier et tester votre vitrine web gratuitement.
            </span>
          </div>
          <Link
            href="/subscription"
            className="inline-flex items-center gap-1.5 font-bold text-emerald-700 hover:text-emerald-900 underline shrink-0 cursor-pointer"
          >
            <span>Passer à l'offre Commerce (Domaine personnalisé & Ventes illimitées)</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {/* Top Navigation Tabs Header */}
      <StoreTabsNav
        storeSlug={store?.store_slug || ''}
        storeName={store?.store_name || ctx?.workspace?.name || 'Ma Boutique'}
        isActive={store?.is_active ?? true}
        locale={locale === 'en' ? 'en' : 'fr'}
      />

      <div>{children}</div>
    </div>
  );
}
