// ====================================================================
// INNOICA WhatsApp Agents v2.2 — Document & Vision Types
// ====================================================================

export type SupportedDocumentFormat = 'pdf' | 'docx' | 'xlsx' | 'txt' | 'csv';

export interface DocumentMessageMetadata {
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  format: SupportedDocumentFormat;
  pageCount?: number;
  extractedSnippet?: string;
  fullText?: string;
  isScanned?: boolean;
  processingStatus: 'queued' | 'completed' | 'failed' | 'unsupported';
  errorCode?: string | null;
  dataUrl?: string | null;
  mediaUrl?: string | null;
}

export interface VisionAnalysisResult {
  provider: 'cloudflare' | 'gemini' | 'openai';
  model: string;
  description: string;
  detectedText?: string;
  detectedObjects?: string[];
  isDocumentPhoto?: boolean;
  tokensUsed?: number;
  processingMs?: number;
}

export interface DocumentExtractionResult {
  format: SupportedDocumentFormat;
  fileName: string;
  fileSizeBytes: number;
  text: string;
  summary: string;
  pageCount?: number;
  rowCount?: number;
  sheetNames?: string[];
  requiresVisionOcr?: boolean;
}
