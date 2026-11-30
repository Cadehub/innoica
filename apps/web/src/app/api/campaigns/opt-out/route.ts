import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { getActiveWorkspaceContext } from '@/lib/workspace';

const optOutSchema = z.object({
  phoneNumber: z.string().min(5),
  reason: z.string().default('manual_entry'),
});

export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient();
    const ctx = await getActiveWorkspaceContext(supabase);
    if (!ctx) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });

    const { data, error } = await supabase
      .from('opt_out_contacts')
      .select('*')
      .eq('workspace_id', ctx.workspace.id)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return NextResponse.json({ optOuts: data || [] });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const ctx = await getActiveWorkspaceContext(supabase);
    if (!ctx) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });

    const body = await req.json();
    const parsed = optOutSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: 'Paramètres invalides' }, { status: 400 });

    const { phoneNumber, reason } = parsed.data;
    const cleanPhone = phoneNumber.trim();

    const { data, error } = await supabase
      .from('opt_out_contacts')
      .upsert(
        {
          workspace_id: ctx.workspace.id,
          phone_number: cleanPhone,
          reason,
        },
        { onConflict: 'workspace_id,phone_number' }
      )
      .select()
      .single();

    if (error) throw error;
    return NextResponse.json({ success: true, optOut: data });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const supabase = await createClient();
    const ctx = await getActiveWorkspaceContext(supabase);
    if (!ctx) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'ID requis' }, { status: 400 });

    const { error } = await supabase
      .from('opt_out_contacts')
      .delete()
      .eq('id', id)
      .eq('workspace_id', ctx.workspace.id);

    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
