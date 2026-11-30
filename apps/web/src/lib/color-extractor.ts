/**
 * INNOICA Brand Color Extractor
 * Extracts dominant vibrant brand color from an uploaded logo or banner image
 * using client-side Canvas pixel sampling without any external dependencies.
 */

export async function extractDominantColorFromImage(
  source: File | string
): Promise<string> {
  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.crossOrigin = 'Anonymous';

      let objectUrl: string | null = null;
      if (typeof source === 'string') {
        img.src = source;
      } else {
        objectUrl = URL.createObjectURL(source);
        img.src = objectUrl;
      }

      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            if (objectUrl) URL.revokeObjectURL(objectUrl);
            return resolve('#25D366');
          }

          const size = 64;
          canvas.width = size;
          canvas.height = size;
          ctx.drawImage(img, 0, 0, size, size);

          const imgData = ctx.getImageData(0, 0, size, size).data;
          if (objectUrl) URL.revokeObjectURL(objectUrl);

          const colorCounts: Record<string, { r: number; g: number; b: number; score: number }> = {};

          for (let i = 0; i < imgData.length; i += 4) {
            const r = imgData[i];
            const g = imgData[i + 1];
            const b = imgData[i + 2];
            const a = imgData[i + 3];

            // Filter out transparent, near-white, near-black, and washed-out greys
            if (a < 128) continue;
            if (r > 235 && g > 235 && b > 235) continue;
            if (r < 25 && g < 25 && b < 25) continue;

            const max = Math.max(r, g, b);
            const min = Math.min(r, g, b);
            const saturation = max === 0 ? 0 : (max - min) / max;
            if (saturation < 0.2) continue; // Skip grayish pixels

            // Quantize colors to buckets of 16 for clustering
            const qr = Math.round(r / 16) * 16;
            const qg = Math.round(g / 16) * 16;
            const qb = Math.round(b / 16) * 16;
            const key = `${qr},${qg},${qb}`;

            const vibrancyWeight = 1 + saturation * 2;
            if (!colorCounts[key]) {
              colorCounts[key] = { r: qr, g: qg, b: qb, score: vibrancyWeight };
            } else {
              colorCounts[key].score += vibrancyWeight;
            }
          }

          let bestColor: { r: number; g: number; b: number } | null = null;
          let highestScore = 0;

          for (const key of Object.keys(colorCounts)) {
            if (colorCounts[key].score > highestScore) {
              highestScore = colorCounts[key].score;
              bestColor = colorCounts[key];
            }
          }

          if (!bestColor) {
            return resolve('#25D366'); // Default brand green
          }

          const toHex = (n: number) => Math.min(255, Math.max(0, n)).toString(16).padStart(2, '0');
          const hex = `#${toHex(bestColor.r)}${toHex(bestColor.g)}${toHex(bestColor.b)}`;
          resolve(hex);
        } catch {
          if (objectUrl) URL.revokeObjectURL(objectUrl);
          resolve('#25D366');
        }
      };

      img.onerror = () => {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        resolve('#25D366');
      };
    } catch {
      resolve('#25D366');
    }
  });
}
