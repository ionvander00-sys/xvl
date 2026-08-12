const ALLOWED = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_BYTES = 2_500_000; // above this we re-encode
const MAX_DIM = 1920; // above this we downscale
const TARGET_DIM = 1600;

export function isAllowedImage(file: File): boolean {
  return ALLOWED.includes(file.type);
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read the image file.')); };
    img.src = url;
  });
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('Could not read the image file.'));
    reader.readAsDataURL(file);
  });
}

export interface PreparedUpload {
  fileBase64: string;
  contentType: string;
  fileName: string;
}

/**
 * Validates the file and, when it is large, downscales/re-encodes it to WebP
 * so uploads stay comfortably under the serverless body limit.
 */
export async function prepareImageUpload(file: File): Promise<PreparedUpload> {
  if (!isAllowedImage(file)) throw new Error('Only PNG, JPG or WebP images are supported.');

  const img = await loadImage(file);
  const oversized = file.size > MAX_BYTES || img.naturalWidth > MAX_DIM || img.naturalHeight > MAX_DIM;

  if (!oversized) {
    const fileBase64 = await fileToBase64(file);
    return { fileBase64, contentType: file.type, fileName: file.name || 'chart.png' };
  }

  const scale = Math.min(1, TARGET_DIM / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not process the image in this browser.');
  ctx.drawImage(img, 0, 0, w, h);

  const dataUrl = canvas.toDataURL('image/webp', 0.85);
  const fileBase64 = dataUrl.split(',')[1];
  if (!fileBase64) throw new Error('Could not compress the image.');
  const base = (file.name || 'chart').replace(/\.[a-zA-Z0-9]+$/, '');
  return { fileBase64, contentType: 'image/webp', fileName: `${base}.webp` };
}
