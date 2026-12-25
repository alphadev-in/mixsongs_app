/**
 * Client-side image preparation for Spotify playlist covers.
 * Spotify accepts base64-encoded JPEG images up to 256 KB for
 * PUT /playlists/{id}/images (ugc-image-upload scope).
 */

const MAX_COVER_BYTES = 256 * 1024;
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;

async function loadImageSource(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file);
    } catch {
      // Fall through to <img> decoding (e.g. SVG or unsupported formats).
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('That file could not be read as an image.'));
      image.src = url;
    });
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function drawSquare(source: ImageBitmap | HTMLImageElement, dimension: number): HTMLCanvasElement {
  const sourceWidth = 'width' in source ? source.width : 0;
  const sourceHeight = 'height' in source ? source.height : 0;
  const side = Math.min(sourceWidth, sourceHeight);
  const sx = (sourceWidth - side) / 2;
  const sy = (sourceHeight - side) / 2;
  const canvas = document.createElement('canvas');
  canvas.width = dimension;
  canvas.height = dimension;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Your browser could not process images for upload.');
  context.fillStyle = '#090909';
  context.fillRect(0, 0, dimension, dimension);
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, sx, sy, side, side, 0, 0, dimension, dimension);
  return canvas;
}

export interface PreparedCover {
  /** Base64 JPEG without the data URL prefix. */
  base64: string;
  /** Data URL for local preview. */
  previewUrl: string;
  bytes: number;
  width: number;
}

/**
 * Crop to a square, scale down and compress to a JPEG under Spotify's 256 KB
 * limit. Throws a user-readable error when the image cannot be processed.
 */
export async function preparePlaylistCover(file: File): Promise<PreparedCover> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Choose an image file (JPEG, PNG, WebP or GIF).');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('That image is larger than 12 MB. Choose a smaller file.');
  }
  const source = await loadImageSource(file);
  try {
    let dimension = 640;
    while (dimension >= 160) {
      const canvas = drawSquare(source, dimension);
      for (const quality of [0.9, 0.82, 0.74, 0.66, 0.58, 0.5]) {
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
        const bytes = Math.floor((base64.length * 3) / 4);
        if (bytes <= MAX_COVER_BYTES) {
          return { base64, previewUrl: dataUrl, bytes, width: dimension };
        }
      }
      dimension = Math.floor(dimension * 0.8);
    }
    throw new Error("This image could not be compressed below Spotify's 256 KB cover limit. Try a simpler image.");
  } finally {
    if ('close' in source && typeof source.close === 'function') source.close();
  }
}

export { MAX_COVER_BYTES };
