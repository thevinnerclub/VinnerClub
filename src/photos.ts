// Profile photos by name, so every <Avatar> in the app shows the person's photo without passing it around.
// Provided by the store; each person only receives the photos they may see (their own and their coach's).
import { createContext } from 'react';

export const PhotoCtx = createContext<Record<string, string>>({});

export const MAX_PHOTO_CHARS = 200000;
export const validPhoto = (v: unknown): v is string =>
    typeof v === 'string' && v.length <= MAX_PHOTO_CHARS && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v);

/** Square-crop, shrink and compress a picked image to a small JPEG data URL. */
export async function photoFromFile(file: File, size = 320): Promise<string> {
    if (!file.type.startsWith('image/')) throw new Error('Pick a photo (JPG, PNG or WebP).');
    if (file.size > 20 * 1024 * 1024) throw new Error('That photo is too big. Pick one under 20 MB.');
    const url = URL.createObjectURL(file);
    try {
        const img = await new Promise<HTMLImageElement>((res, rej) => {
            const i = new Image();
            i.onload = () => res(i);
            i.onerror = () => rej(new Error("Couldn't read that photo. Try a JPG or PNG."));
            i.src = url;
        });
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        if (!side) throw new Error("Couldn't read that photo. Try a JPG or PNG.");
        const c = document.createElement('canvas');
        c.width = c.height = size;
        const g = c.getContext('2d');
        if (!g) throw new Error("This browser can't resize photos.");
        g.fillStyle = '#fff';
        g.fillRect(0, 0, size, size);
        // Centre crop, a little above the middle so faces stay in frame
        const sx = (img.naturalWidth - side) / 2;
        const sy = Math.max(0, (img.naturalHeight - side) * 0.35);
        g.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        for (const q of [0.85, 0.75, 0.6, 0.45]) {
            const out = c.toDataURL('image/jpeg', q);
            if (out.length <= MAX_PHOTO_CHARS * 0.6) return out;
        }
        return c.toDataURL('image/jpeg', 0.35);
    } finally {
        URL.revokeObjectURL(url);
    }
}
