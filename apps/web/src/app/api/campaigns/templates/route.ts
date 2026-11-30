import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getActiveWorkspaceContext } from '@/lib/workspace';
import { messageTemplateSchema } from '@innoica/shared';

export async function GET(req: NextRequest) {
  try {
    const supabase = await createClient();
    const ctx = await getActiveWorkspaceContext(supabase);
    if (!ctx) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });

    const { data: templates, error } = await supabase
      .from('message_templates')
      .select('*')
      .eq('workspace_id', ctx.workspace.id)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return NextResponse.json({ templates: templates || [] });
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
    const parse = messageTemplateSchema.safeParse(body);
    if (!parse.success) {
      return NextResponse.json({ error: 'Données invalides', details: parse.error.format() }, { status: 400 });
    }

    const { title, content, variables } = parse.data;
    const templateId = body.id;

    if (templateId) {
      const { data, error } = await supabase
        .from('message_templates')
        .update({
          title,
          content,
          variables,
          updated_at: new Date().toISOString(),
        })
        .eq('id', templateId)
        .eq('workspace_id', ctx.workspace.id)
        .select()
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, template: data });
    } else {
      const { data, error } = await supabase
        .from('message_templates')
        .insert({
          workspace_id: ctx.workspace.id,
          title,
          content,
          variables,
        })
        .select()
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, template: data });
    }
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
      .from('message_templates')
      .delete()
      .eq('id', id)
      .eq('workspace_id', ctx.workspace.id);

    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
