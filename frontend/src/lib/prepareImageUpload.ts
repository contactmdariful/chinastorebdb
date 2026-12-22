export const IMAGE_UPLOAD_MAX_SIDE = 1600;
export const IMAGE_UPLOAD_WEBP_QUALITY = 0.8;

export interface ImageUploadOptions {
  /** Limit the longest side (default IMAGE_UPLOAD_MAX_SIDE). */
  maxSide?: number;
  /** Limit only the width (description images: 1200 px). */
  maxWidth?: number;
  /** Starting WebP quality (default 0.8). */
  quality?: number;
  /** Step quality down (to 0.5 at most) until the file is under this size. */
  targetBytes?: number;
  /** Upload a GIF or animated WebP as it is: redrawing it on a canvas would keep only the first frame. */
  keepAnimation?: boolean;
}

export const ANIMATED_UPLOAD_MAX_MB = 10;

async function isAnimated(file: File): Promise<boolean> {
  if (file.type === 'image/gif') return true;
  if (file.type !== 'image/webp') return false;
  // An animated WebP names its ANIM chunk right after the header.
  const head = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  return String.fromCharCode(...head).includes('ANIM');
}

export function imageUploadDimensions(width: number, height: number, options: ImageUploadOptions = {}) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('Invalid image dimensions');
  }
  const scale = options.maxWidth
    ? Math.min(1, options.maxWidth / width)
    : Math.min(1, (options.maxSide ?? IMAGE_UPLOAD_MAX_SIDE) / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Convert only a newly selected file; never fetch or rewrite stored images. */
export async function prepareImageUpload(file: File, options: ImageUploadOptions = {}): Promise<File> {
  if (!file.type.startsWith('image/')) throw new Error('Please select an image file');
  if (options.keepAnimation && (await isAnimated(file))) {
    if (file.size > ANIMATED_UPLOAD_MAX_MB * 1024 * 1024) throw new Error(`GIF ${ANIMATED_UPLOAD_MAX_MB} MB-এর কম হতে হবে`);
    return file;
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Unable to read image. Please choose another file.'));
      image.src = url;
    });
    const { width, height } = imageUploadDimensions(image.naturalWidth, image.naturalHeight, options);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Image compression is unavailable in this browser');
    context.drawImage(image, 0, 0, width, height);
    const encode = (quality: number) => new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => {
        if (!result || result.type !== 'image/webp') {
          reject(new Error('WebP conversion failed. Please try another browser.'));
          return;
        }
        resolve(result);
      }, 'image/webp', quality);
    });
    let quality = options.quality ?? IMAGE_UPLOAD_WEBP_QUALITY;
    let blob = await encode(quality);
    while (options.targetBytes && blob.size > options.targetBytes && quality > 0.5 + 1e-9) {
      quality = Math.max(0.5, Math.round((quality - 0.1) * 10) / 10);
      blob = await encode(quality);
    }
    const name = `${file.name.replace(/\.[^.]+$/, '') || 'image'}.webp`;
    return new File([blob], name, { type: 'image/webp', lastModified: file.lastModified });
  } finally {
    URL.revokeObjectURL(url);
  }
}