// ====================================================================
// INNOICA WhatsApp Agents — Server-Side Feature Gating
// Gating helper for commercial capabilities (e-commerce, store builder)
// ====================================================================

import { ActiveWorkspaceContext } from '@/lib/workspace';
import { NextResponse } from 'next/server';

export class FeatureGateError extends Error {
  statusCode: number;
  code: string;

  constructor(
    message: string = 'Cette fonctionnalité nécessite le forfait INNOICA Commerce (6 500 FCFA/mois).',
    statusCode: number = 403,
    code: string = 'COMMERCE_PLAN_REQUIRED'
  ) {
    super(message);
    this.name = 'FeatureGateError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

/**
 * Maximum products allowed per plan tier
 */
export function getMaxProductsForPlan(planSlug?: string): number {
  if (planSlug === 'commerce') return 10000;
  if (planSlug === 'agent' || planSlug === 'starter') return 50;
  return 5; // Free plan discovery limit
}

/**
 * Returns true if the active workspace has the 'ecommerce_store' capability.
 * Full commerce tier features (unlimited products, advanced builder) require the Commerce plan.
 */
export function hasCommerceCapability(ctx: ActiveWorkspaceContext | null | undefined): boolean {
  if (!ctx || !ctx.quota) {
    return false;
  }
  const explicit = ctx.quota.capabilities?.ecommerce_store;
  if (typeof explicit === 'boolean') {
    return explicit;
  }
  const slug = (ctx.quota.planSlug || 'free').toLowerCase();
  const status = (ctx.quota.subscriptionStatus || 'active').toLowerCase();
  if (!['active', 'trialing'].includes(status)) {
    return false;
  }
  return slug === 'commerce';
}

/**
 * Asserts that the active workspace has the 'ecommerce_store' capability.
 * Throws FeatureGateError (HTTP 403) if not allowed.
 */
export function requireCommerceCapability(ctx: ActiveWorkspaceContext | null | undefined): boolean {
  if (!hasCommerceCapability(ctx)) {
    throw new FeatureGateError(
      'Accès refusé : la boutique en ligne et les fonctionnalités e-commerce requièrent l’offre INNOICA Commerce (6 500 FCFA/mois).',
      403,
      'COMMERCE_PLAN_REQUIRED'
    );
  }
  return true;
}

/**
 * API route helper: returns a 403 Response if commerce capability is missing, or null if allowed.
 */
export function assertCommerceApiAccess(ctx: ActiveWorkspaceContext | null | undefined): NextResponse | null {
  if (!hasCommerceCapability(ctx)) {
    return NextResponse.json(
      {
        success: false,
        error: 'Cette ressource requiert le forfait INNOICA Commerce (6 500 FCFA/mois).',
        code: 'COMMERCE_PLAN_REQUIRED',
        upgradeUrl: '/subscription',
      },
      { status: 403 }
    );
  }
  return null;
}
