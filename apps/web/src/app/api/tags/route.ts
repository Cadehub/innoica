import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { getActiveWorkspaceContext } from '@/lib/workspace';

const postTagSchema = z.object({
  action: z.enum(['create', 'assign', 'unassign']),
  type: z.enum(['contact', 'message']),
  name: z.string().min(1).max(50).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  tagId: z.string().uuid().optional(),
  contactId: z.string().uuid().optional(),
  messageId: z.string().uuid().optional(),
});

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const ctx = await getActiveWorkspaceContext(supabase);
    if (!ctx) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type') || 'contact';
    const contactId = searchParams.get('contactId');
    const messageId = searchParams.get('messageId');

    if (type === 'contact') {
      const { data: tags, error: tErr } = await supabase
        .from('contact_tags')
        .select('*')
        .eq('workspace_id', ctx.workspace.id)
        .order('name');

      if (tErr) throw tErr;

      let mappingsQuery = supabase
        .from('contact_tag_mappings')
        .select('*, contact_tags(*)')
        .eq('workspace_id', ctx.workspace.id);

      if (contactId) {
        mappingsQuery = mappingsQuery.eq('contact_id', contactId);
      }

      const { data: mappings, error: mErr } = await mappingsQuery;
      if (mErr) throw mErr;

      return NextResponse.json({ tags: tags || [], mappings: mappings || [] });
    } else {
      const { data: tags, error: tErr } = await supabase
        .from('message_tags')
        .select('*')
        .eq('workspace_id', ctx.workspace.id)
        .order('name');

      if (tErr) throw tErr;

      let mappingsQuery = supabase
        .from('message_tag_mappings')
        .select('*, message_tags(*)')
        .eq('workspace_id', ctx.workspace.id);

      if (messageId) {
        mappingsQuery = mappingsQuery.eq('message_id', messageId);
      }

      const { data: mappings, error: mErr } = await mappingsQuery;
      if (mErr) throw mErr;

      return NextResponse.json({ tags: tags || [], mappings: mappings || [] });
    }
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erreur chargement tags' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const ctx = await getActiveWorkspaceContext(supabase);
    if (!ctx) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    }

    const body = await request.json();
    const parse = postTagSchema.safeParse(body);
    if (!parse.success) {
      return NextResponse.json({ error: 'Paramètres invalides', details: parse.error.format() }, { status: 400 });
    }

    const { action, type, name, color, tagId, contactId, messageId } = parse.data;

    if (type === 'contact') {
      if (action === 'create') {
        if (!name) return NextResponse.json({ error: 'Nom requis' }, { status: 400 });
        const { data: tag, error } = await supabase
          .from('contact_tags')
          .insert({
            workspace_id: ctx.workspace.id,
            name: name.trim(),
            color: color || '#3b82f6',
          })
          .select()
          .single();

        if (error) throw error;

        if (contactId) {
          await supabase.from('contact_tag_mappings').insert({
            workspace_id: ctx.workspace.id,
            contact_id: contactId,
            tag_id: tag.id,
          });
        }

        return NextResponse.json({ success: true, tag });
      }

      if (action === 'assign') {
        if (!tagId || !contactId) return NextResponse.json({ error: 'tagId et contactId requis' }, { status: 400 });
        const { data, error } = await supabase
          .from('contact_tag_mappings')
          .upsert(
            {
              workspace_id: ctx.workspace.id,
              contact_id: contactId,
              tag_id: tagId,
            },
            { onConflict: 'contact_id,tag_id' }
          )
          .select()
          .single();

        if (error) throw error;
        return NextResponse.json({ success: true, mapping: data });
      }

      if (action === 'unassign') {
        if (!tagId || !contactId) return NextResponse.json({ error: 'tagId et contactId requis' }, { status: 400 });
        const { error } = await supabase
          .from('contact_tag_mappings')
          .delete()
          .eq('contact_id', contactId)
          .eq('tag_id', tagId);

        if (error) throw error;
        return NextResponse.json({ success: true });
      }
    } else {
      // message tags
      if (action === 'create') {
        if (!name) return NextResponse.json({ error: 'Nom requis' }, { status: 400 });
        const { data: tag, error } = await supabase
          .from('message_tags')
          .insert({
            workspace_id: ctx.workspace.id,
            name: name.trim(),
            color: color || '#ef4444',
          })
          .select()
          .single();

        if (error) throw error;

        if (messageId) {
          await supabase.from('message_tag_mappings').insert({
            workspace_id: ctx.workspace.id,
            message_id: messageId,
            tag_id: tag.id,
          });
        }

        return NextResponse.json({ success: true, tag });
      }

      if (action === 'assign') {
        if (!tagId || !messageId) return NextResponse.json({ error: 'tagId et messageId requis' }, { status: 400 });
        const { data, error } = await supabase
          .from('message_tag_mappings')
          .upsert(
            {
              workspace_id: ctx.workspace.id,
              message_id: messageId,
              tag_id: tagId,
            },
            { onConflict: 'message_id,tag_id' }
          )
          .select()
          .single();

        if (error) throw error;
        return NextResponse.json({ success: true, mapping: data });
      }

      if (action === 'unassign') {
        if (!tagId || !messageId) return NextResponse.json({ error: 'tagId et messageId requis' }, { status: 400 });
        const { error } = await supabase
          .from('message_tag_mappings')
          .delete()
          .eq('message_id', messageId)
          .eq('tag_id', tagId);

        if (error) throw error;
        return NextResponse.json({ success: true });
      }
    }

    return NextResponse.json({ error: 'Action non reconnue' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erreur tag' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const supabase = await createClient();
    const ctx = await getActiveWorkspaceContext(supabase);
    if (!ctx) {
      return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type') || 'contact';
    const tagId = searchParams.get('tagId');

    if (!tagId) {
      return NextResponse.json({ error: 'tagId requis' }, { status: 400 });
    }

    const table = type === 'contact' ? 'contact_tags' : 'message_tags';
    const { error } = await supabase
      .from(table)
      .delete()
      .eq('id', tagId)
      .eq('workspace_id', ctx.workspace.id);

    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Erreur suppression tag' }, { status: 500 });
  }
}
