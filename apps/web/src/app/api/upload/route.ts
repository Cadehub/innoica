import { NextResponse } from 'next/server';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';

export const runtime = 'nodejs';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/svg+xml',
]);

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get('file');

    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { success: false, error: 'Fichier image requis.' },
        { status: 400 }
      );
    }

    if (!ALLOWED_MIME_TYPES.has(file.type.toLowerCase())) {
      return NextResponse.json(
        {
          success: false,
          error: 'Format non supporté. Formats acceptés : JPG, PNG, WebP, GIF, SVG.',
        },
        { status: 400 }
      );
    }

    if (file.size <= 0 || file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        {
          success: false,
          error: 'La taille du fichier ne doit pas dépasser 10 Mo.',
        },
        { status: 400 }
      );
    }

    // Determine upload directory: prioritize persistent UPLOAD_DIR env, else cwd/uploads
    const uploadDir = process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads');
    await fs.promises.mkdir(uploadDir, { recursive: true });

    // Sanitize extension and build safe unique name
    const rawExt = path.extname(file.name).toLowerCase();
    const safeExt = rawExt && rawExt.length <= 6 ? rawExt : '.jpg';
    const uniqueId = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
    const filename = `${uniqueId}${safeExt}`;
    const destinationPath = path.join(uploadDir, filename);

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    await fs.promises.writeFile(destinationPath, buffer);

    const publicUrl = `/api/uploads/${filename}`;

    return NextResponse.json({
      success: true,
      url: publicUrl,
      filename,
      size: file.size,
      mimeType: file.type,
    });
  } catch (err: any) {
    return NextResponse.json(
      {
        success: false,
        error: err.message || 'Erreur lors du téléversement de l’image.',
      },
      { status: 500 }
    );
  }
}
