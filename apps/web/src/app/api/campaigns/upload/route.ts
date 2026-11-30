import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getActiveWorkspaceContext } from '@/lib/workspace';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const ctx = await getActiveWorkspaceContext(supabase);

    if (!ctx) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get('file');

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: 'Fichier manquant ou invalide' }, { status: 400 });
    }

    // Limit to 15MB
    const MAX_FILE_BYTES = 15 * 1024 * 1024;
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { error: 'Le fichier ne doit pas dépasser 15 Mo.' },
        { status: 400 }
      );
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    const ext = path.extname(file.name).toLowerCase() || '.bin';
    const isImage = file.type.startsWith('image/') || ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext);
    const mediaType = isImage ? 'image' : 'document';

    // Unique filename
    const randHash = crypto.randomBytes(8).toString('hex');
    const safeBaseName = path.basename(file.name, ext).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 30);
    const uniqueFileName = `${safeBaseName}_${randHash}${ext}`;

    const uploadDir = path.join(process.cwd(), 'public', 'uploads', 'campaigns');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    const filePath = path.join(uploadDir, uniqueFileName);
    fs.writeFileSync(filePath, buffer);

    const publicUrl = `/uploads/campaigns/${uniqueFileName}`;

    return NextResponse.json({
      success: true,
      mediaUrl: publicUrl,
      mediaType,
      fileName: file.name,
      size: file.size,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err.message || 'Erreur lors du téléversement du média' },
      { status: 500 }
    );
  }
}