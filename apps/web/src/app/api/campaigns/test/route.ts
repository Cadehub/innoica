import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { getActiveWorkspaceContext } from '@/lib/workspace';
import { renderTemplateText } from '@innoica/shared';



const WHATSAPP_WORKER_URL = process.env.WHATSAPP_WORKER_URL || 'http://localhost:4001';

const testSchema = z.object({
  agentId: z.string().uuid(),
  testPhoneNumber: z.string().min(5),
  messageTemplate: z.string().min(1),
});

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const ctx = await getActiveWorkspaceContext(supabase);

    if (!ctx) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
    }

    const body = await req.json();
    const parsed = testSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Paramètres invalides', details: parsed.error.format() }, { status: 400 });
    }

    const { agentId, testPhoneNumber, messageTemplate } = parsed.data;

    // Render preview message
    const rendered = renderTemplateText(messageTemplate, {
      name: 'Client Test',
      company: 'Entreprise Partenaire',
    });

    const sendRes = await fetch(`${WHATSAPP_WORKER_URL}/api/sessions/${agentId}/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        toPhone: testPhoneNumber,
        text: `[TEST DE CAMPAGNE INNOICA]\n\n${rendered}`,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!sendRes.ok) {
      const err = await sendRes.json().catch(() => ({}));
      return NextResponse.json(
        { error: err?.error || `Échec envoi test (statut: ${sendRes.status})` },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      renderedMessage: rendered,
      recipient: testPhoneNumber,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erreur lors du test' }, { status: 500 });
  }
}
