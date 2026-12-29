const MAX_AVATAR_INPUT_BYTES = 10 * 1024 * 1024;
const MAX_GIF_PASSTHROUGH_BYTES = 2 * 1024 * 1024;
const AVATAR_SIZE_PX = 512;

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read the selected image.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

/**
 * Validates, center-crops to a square, and resizes a user-selected image
 * so profile photos stay crisp on retina screens and upload quickly.
 */
export async function prepareAvatarFile(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please select an image file (JPEG, PNG, WebP, or GIF).');
  }
  if (file.size === 0) {
    throw new Error('The selected image file is empty.');
  }
  if (file.size > MAX_AVATAR_INPUT_BYTES) {
    throw new Error('Profile photo must be 10 MB or smaller.');
  }

  // Keep small GIFs intact to preserve animation.
  if (file.type === 'image/gif' && file.size <= MAX_GIF_PASSTHROUGH_BYTES) {
    return file;
  }

  const img = await loadImageElement(file);
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;
  if (!srcWidth || !srcHeight) {
    throw new Error('Invalid image dimensions.');
  }

  const side = Math.min(srcWidth, srcHeight);
  const sx = Math.floor((srcWidth - side) / 2);
  const sy = Math.floor((srcHeight - side) / 2);
  const targetSize = Math.min(AVATAR_SIZE_PX, side);

  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return file;
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);

  const baseName = (file.name || 'avatar').replace(/\.[^.]+$/, '').replace(/[^\w\-]+/g, '_') || 'avatar';
  const webpBlob = await canvasToBlob(canvas, 'image/webp', 0.88);
  if (webpBlob && webpBlob.type === 'image/webp') {
    return new File([webpBlob], `${baseName}.webp`, { type: 'image/webp' });
  }

  const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', 0.9);
  if (jpegBlob) {
    return new File([jpegBlob], `${baseName}.jpg`, { type: 'image/jpeg' });
  }

  return file;
}
