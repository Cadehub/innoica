// ====================================================================
// INNOICA WhatsApp Agents v2.2 — Document & File Understanding Service
// Formats: PDF, DOCX, XLSX, TXT, CSV
// Safe in-memory parsing, size limits, standalone preview generator
// ====================================================================

import zlib from 'node:zlib';
import type { SupportedDocumentFormat, DocumentExtractionResult } from '@innoica/shared';
import { extractTextFromPdfBuffer } from '@innoica/shared/server';

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 Mo
export const MAX_EXTRACTED_CHARS = 100000; // ~25k tokens max

export class DocumentService {
  /**
   * Détecte le format de document à partir du nom de fichier, du mime-type ou des magic bytes
   */
  public detectFormat(fileName?: string, mimeType?: string, buffer?: Buffer): SupportedDocumentFormat | null {
    const lowerName = (fileName || '').toLowerCase();
    const lowerMime = (mimeType || '').toLowerCase();

    if (lowerName.endsWith('.pdf') || lowerMime.includes('pdf')) return 'pdf';
    if (lowerName.endsWith('.docx') || lowerMime.includes('wordprocessingml')) return 'docx';
    if (lowerName.endsWith('.xlsx') || lowerMime.includes('spreadsheetml')) return 'xlsx';
    if (lowerName.endsWith('.csv') || lowerMime.includes('csv')) return 'csv';
    if (lowerName.endsWith('.txt') || lowerMime.includes('text/plain')) return 'txt';

    // Magic bytes check
    if (buffer && buffer.length >= 4) {
      if (buffer.subarray(0, 4).toString('ascii') === '%PDF') return 'pdf';
      if (buffer.readUInt32LE(0) === 0x04034b50) {
        // Zip archive - can be docx or xlsx
        return lowerName.includes('xls') ? 'xlsx' : 'docx';
      }
    }

    return null;
  }

  /**
   * Extrait le texte d'un fichier ZIP (DOCX ou XLSX)
   */
  private extractZipEntry(buffer: Buffer, targetSuffix: string): Buffer | null {
    let off = 0;
    while (off < buffer.length - 30) {
      if (buffer.readUInt32LE(off) !== 0x04034b50) {
        off++;
        continue;
      }
      const compMethod = buffer.readUInt16LE(off + 8);
      const compSize = buffer.readUInt32LE(off + 18);
      const fnLen = buffer.readUInt16LE(off + 26);
      const extraLen = buffer.readUInt16LE(off + 28);
      const fn = buffer.toString('utf8', off + 30, off + 30 + fnLen);
      const dataStart = off + 30 + fnLen + extraLen;

      if (fn.endsWith(targetSuffix)) {
        const slice = buffer.subarray(dataStart, dataStart + compSize);
        return compMethod === 8 ? zlib.inflateRawSync(slice) : slice;
      }
      off = dataStart + compSize;
    }
    return null;
  }

  /**
   * Parse un document DOCX et extrait le texte des balises <w:t>
   */
  public parseDocx(buffer: Buffer): { text: string; wordCount: number } {
    const docXml = this.extractZipEntry(buffer, 'word/document.xml');
    if (!docXml) {
      throw new Error('Fichier DOCX invalide ou corrompu (word/document.xml absent)');
    }

    const xmlString = docXml.toString('utf8');
    // Remplacer les fins de paragraphe </w:p> par des sauts de ligne
    const withParagraphs = xmlString.replace(/<\/w:p>/gi, '\n');
    // Extraire le texte dans <w:t>...</w:t>
    const matches = withParagraphs.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/gi) || [];
    const text = matches
      .map((m) => m.replace(/<[^>]+>/g, ''))
      .join(' ')
      .replace(/\n\s+/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    return {
      text,
      wordCount: text.split(/\s+/).filter(Boolean).length,
    };
  }

  /**
   * Parse un document XLSX et extrait les chaînes de texte et tableaux
   */
  public parseXlsx(buffer: Buffer): { text: string; rowCount: number; sheetNames: string[] } {
    const sharedStringsXml = this.extractZipEntry(buffer, 'sharedStrings.xml');
    const sheet1Xml = this.extractZipEntry(buffer, 'sheet1.xml');

    const sharedStrings: string[] = [];
    if (sharedStringsXml) {
      const xml = sharedStringsXml.toString('utf8');
      const matches = xml.match(/<t[^>]*>([\s\S]*?)<\/t>/gi) || [];
      for (const m of matches) {
        sharedStrings.push(m.replace(/<[^>]+>/g, '').trim());
      }
    }

    let extractedText = '';
    let rowCount = 0;

    if (sheet1Xml) {
      const xml = sheet1Xml.toString('utf8');
      const rows = xml.match(/<row[^>]*>([\s\S]*?)<\/row>/gi) || [];
      rowCount = rows.length;
      const parsedRows: string[] = [];

      for (const row of rows.slice(0, 200)) {
        // Limiter à 200 lignes pour éviter la saturation de tokens
        const cells = row.match(/<c[^>]*>([\s\S]*?)<\/c>/gi) || [];
        const cellVals: string[] = [];
        for (const cell of cells) {
          const isShared = /t="s"/i.test(cell);
          const valMatch = cell.match(/<v>([\s\S]*?)<\/v>/i);
          if (valMatch) {
            const raw = valMatch[1];
            if (isShared) {
              const idx = parseInt(raw, 10);
              cellVals.push(sharedStrings[idx] || raw);
            } else {
              cellVals.push(raw);
            }
          }
        }
        if (cellVals.length > 0) {
          parsedRows.push(cellVals.join(' | '));
        }
      }
      extractedText = parsedRows.join('\n');
    } else {
      extractedText = sharedStrings.join(' | ');
    }

    return {
      text: extractedText.trim(),
      rowCount,
      sheetNames: ['Feuille 1'],
    };
  }

  /**
   * Parse un document CSV (détection séparateur virgule ou point-virgule)
   */
  public parseCsv(buffer: Buffer): { text: string; rowCount: number } {
    const raw = buffer.toString('utf8').trim();
    const lines = raw.split(/\r?\n/);
    const rowCount = lines.length;
    // Prendre les 250 premières lignes
    const sample = lines.slice(0, 250).join('\n');
    return {
      text: sample,
      rowCount,
    };
  }

  /**
   * Extrait le contenu d'un document quelconque supporté
   */
  public async extractDocumentContent(
    buffer: Buffer,
    fileName: string,
    mimeType?: string
  ): Promise<DocumentExtractionResult> {
    if (!buffer || buffer.length === 0) {
      throw new Error('Le document est vide.');
    }
    if (buffer.length > MAX_DOCUMENT_BYTES) {
      throw new Error(`Le document dépasse la taille maximale autorisée de ${MAX_DOCUMENT_BYTES / (1024 * 1024)} Mo.`);
    }

    const format = this.detectFormat(fileName, mimeType, buffer);
    if (!format) {
      throw new Error(`Format de document non supporté. Formats acceptés : PDF, DOCX, XLSX, TXT, CSV.`);
    }

    let text = '';
    let pageCount: number | undefined;
    let rowCount: number | undefined;
    let sheetNames: string[] | undefined;
    let requiresVisionOcr = false;

    switch (format) {
      case 'pdf': {
        try {
          const pdfRes = await extractTextFromPdfBuffer(new Uint8Array(buffer));
          text = pdfRes.text;
          pageCount = pdfRes.totalPages;
        } catch (pdfErr: any) {
          if (pdfErr.message?.includes('scanné')) {
            requiresVisionOcr = true;
            text = '[Document PDF scanné ou image sans texte sélectionnable]';
          } else {
            throw pdfErr;
          }
        }
        break;
      }
      case 'docx': {
        const docxRes = this.parseDocx(buffer);
        text = docxRes.text;
        break;
      }
      case 'xlsx': {
        const xlsxRes = this.parseXlsx(buffer);
        text = xlsxRes.text;
        rowCount = xlsxRes.rowCount;
        sheetNames = xlsxRes.sheetNames;
        break;
      }
      case 'csv': {
        const csvRes = this.parseCsv(buffer);
        text = csvRes.text;
        rowCount = csvRes.rowCount;
        break;
      }
      case 'txt': {
        text = buffer.toString('utf8').trim();
        break;
      }
    }

    // Tronquer si supérieur à la limite de caractères
    if (text.length > MAX_EXTRACTED_CHARS) {
      text = text.slice(0, MAX_EXTRACTED_CHARS) + '\n\n[... contenu tronqué pour respecter la limite de contexte ...]';
    }

    const summary = text.slice(0, 300).replace(/\s+/g, ' ').trim();

    return {
      format,
      fileName,
      fileSizeBytes: buffer.length,
      text,
      summary,
      pageCount,
      rowCount,
      sheetNames,
      requiresVisionOcr,
    };
  }

  /**
   * Génère le message d'accueil / proposition d'aide lorsqu'un fichier est envoyé seul sans question
   */
  public generateStandaloneFilePrompt(
    extraction: DocumentExtractionResult,
    language: 'fr' | 'en' = 'fr'
  ): string {
    const { format, fileName, pageCount, rowCount, summary } = extraction;

    if (language === 'en') {
      const typeLabel =
        format === 'pdf'
          ? `PDF document (${pageCount || 1} page${(pageCount || 1) > 1 ? 's' : ''})`
          : format === 'docx'
            ? 'Word (DOCX) document'
            : format === 'xlsx'
              ? `Excel sheet (${rowCount || 0} rows)`
              : format === 'csv'
                ? `CSV file (${rowCount || 0} rows)`
                : 'Text file';

      const previewSnippet = summary ? ` Preview: "${summary.slice(0, 150)}..."` : '';
      return `I received your ${typeLabel} "${fileName}".${previewSnippet}\n\nWhat would you like me to do with this file? (e.g. summarize it, extract specific data, or answer your questions about it)`;
    }

    const typeLabel =
      format === 'pdf'
        ? `document PDF (${pageCount || 1} page${(pageCount || 1) > 1 ? 's' : ''})`
        : format === 'docx'
          ? 'document Word (DOCX)'
          : format === 'xlsx'
            ? `classeur Excel (${rowCount || 0} lignes)`
            : format === 'csv'
              ? `fichier CSV (${rowCount || 0} lignes)`
              : 'fichier texte';

    const previewSnippet = summary ? ` Aperçu : "${summary.slice(0, 150)}..."` : '';
    return `J'ai bien reçu votre ${typeLabel} "${fileName}".${previewSnippet}\n\nQue souhaitez-vous que j'en fasse ? (Par exemple : vous en faire un résumé, en extraire des informations précises, ou répondre à vos questions sur son contenu).`;
  }
}
