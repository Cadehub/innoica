'use client';

import React, { useState, useRef } from 'react';
import { Upload, X, Loader2, Image as ImageIcon, Link as LinkIcon, Check } from 'lucide-react';
import { extractDominantColorFromImage } from '@/lib/color-extractor';

interface ImageUploadButtonProps {
  label?: string;
  value?: string;
  onChange: (url: string) => void;
  onColorExtracted?: (hexColor: string) => void;
  placeholder?: string;
  compact?: boolean;
}

export function ImageUploadButton({
  label,
  value,
  onChange,
  onColorExtracted,
  placeholder = 'Téléverser une image',
  compact = false,
}: ImageUploadButtonProps) {
  const [isUploading, setIsUploading] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [urlInput, setUrlInput] = useState(value || '');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [extractedHex, setExtractedHex] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMessage(null);
    setIsUploading(true);

    try {
      // If palette extraction requested (e.g. logo), extract color in parallel
      if (onColorExtracted) {
        try {
          const color = await extractDominantColorFromImage(file);
          if (color) {
            setExtractedHex(color);
            onColorExtracted(color);
          }
        } catch {
          // Non-blocking
        }
      }

      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Erreur lors du téléversement.');
      }

      onChange(data.url);
      setUrlInput(data.url);
    } catch (err: any) {
      setErrorMessage(err.message || 'Échec de l’envoi de l’image.');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleManualUrlSave = () => {
    if (urlInput.trim()) {
      onChange(urlInput.trim());
      setShowUrlInput(false);
    }
  };

  return (
    <div className="space-y-1.5 antialiased">
      {label && (
        <label className="text-xs font-semibold text-zinc-700 flex items-center justify-between">
          <span>{label}</span>
          {extractedHex && (
            <span className="flex items-center gap-1 text-[10px] font-mono font-medium text-zinc-600">
              <span
                className="h-2.5 w-2.5 rounded-full border border-zinc-300"
                style={{ backgroundColor: extractedHex }}
              />
              Charte : {extractedHex}
            </span>
          )}
        </label>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml"
        className="hidden"
        onChange={handleFileChange}
      />

      {value ? (
        <div className="flex items-center gap-3 p-2 rounded-xl border border-zinc-200 bg-zinc-50">
          <div className="h-12 w-12 rounded-lg bg-white border border-zinc-200/80 overflow-hidden flex items-center justify-center shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={value} alt="Aperçu" className="w-full h-full object-cover" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-zinc-800 truncate">{value}</p>
            <div className="flex items-center gap-2 mt-1">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="text-[11px] font-semibold text-zinc-600 hover:text-zinc-900 underline cursor-pointer"
              >
                Remplacer l'image
              </button>
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setUrlInput('');
                }}
                className="text-[11px] font-semibold text-rose-600 hover:text-rose-800 underline cursor-pointer"
              >
                Supprimer
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-zinc-300 hover:bg-zinc-50 text-zinc-800 shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
            >
              {isUploading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-500" />
                  <span>Téléversement...</span>
                </>
              ) : (
                <>
                  <Upload className="h-3.5 w-3.5 text-zinc-500" />
                  <span>{placeholder}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowUrlInput(!showUrlInput)}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs text-zinc-500 hover:text-zinc-800 hover:bg-zinc-100 transition-colors cursor-pointer"
              title="Saisir une URL"
            >
              <LinkIcon className="h-3.5 w-3.5" />
              <span className="text-[11px]">Coller un lien</span>
            </button>
          </div>

          {showUrlInput && (
            <div className="flex items-center gap-2 animate-fade-in">
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://..."
                className="flex-1 px-3 py-1.5 text-xs rounded-xl border border-zinc-300 focus:outline-none focus:ring-1 focus:ring-zinc-900"
              />
              <button
                type="button"
                onClick={handleManualUrlSave}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-zinc-900 text-white hover:bg-zinc-800 cursor-pointer"
              >
                Valider
              </button>
            </div>
          )}
        </div>
      )}

      {errorMessage && (
        <p className="text-[11px] text-rose-600 mt-1">{errorMessage}</p>
      )}
    </div>
  );
}
