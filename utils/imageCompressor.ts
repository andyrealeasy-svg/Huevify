/**
 * Image compressor and thumbnail generator utility using HTML5 Canvas.
 * Resizes images to reasonable dimensions and compresses them to WebP/JPEG
 * so full covers stay compact and lists/cards use tiny (~12-25 KB) thumbnails.
 */

function loadHtmlImage(input: File | string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (typeof input === 'string' && /^https?:\/\//i.test(input)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);

    if (typeof input === 'string') {
      img.src = input;
    } else {
      const reader = new FileReader();
      reader.onload = (e) => {
        img.src = (e.target?.result as string) || '';
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(input);
    }
  });
}

function encodeCanvasBestFormat(
  canvas: HTMLCanvasElement,
  quality: number,
  preferWebP = true
): string {
  if (preferWebP) {
    try {
      const webp = canvas.toDataURL('image/webp', quality);
      if (webp && webp.startsWith('data:image/webp')) {
        return webp;
      }
    } catch {
      // fallback to JPEG
    }
  }
  return canvas.toDataURL('image/jpeg', quality);
}

export async function compressImage(
  input: File | string,
  maxWidth = 800,
  maxHeight = 800,
  quality = 0.85
): Promise<string> {
  const img = await loadHtmlImage(input);
  if (!img) return typeof input === 'string' ? input : '';

  try {
    let { width, height } = img;
    if (width > maxWidth || height > maxHeight) {
      const ratio = Math.min(maxWidth / width, maxHeight / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return typeof input === 'string' ? input : '';
    }

    // Fill with dark background in case of transparent PNG being converted to JPEG
    ctx.fillStyle = '#121212';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    return encodeCanvasBestFormat(canvas, quality, false);
  } catch (err) {
    console.warn('Image compression canvas error, using fallback', err);
    return typeof input === 'string' ? input : '';
  }
}

/**
 * Generates a lightweight 256x256 WebP (with JPEG fallback) thumbnail for newly uploaded covers & avatars.
 */
export async function createThumbnailDataUrl(
  input: File | string,
  maxWidth = 256,
  maxHeight = 256,
  quality = 0.8
): Promise<string | null> {
  const img = await loadHtmlImage(input);
  if (!img) return null;

  try {
    let { width, height } = img;
    if (!width || !height) return null;
    if (width > maxWidth || height > maxHeight) {
      const ratio = Math.min(maxWidth / width, maxHeight / height);
      width = Math.max(1, Math.round(width * ratio));
      height = Math.max(1, Math.round(height * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#121212';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    return encodeCanvasBestFormat(canvas, quality, true);
  } catch (err) {
    console.warn('Thumbnail generation error:', err);
    return null;
  }
}
