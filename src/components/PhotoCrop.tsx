// Crop a picked photo before it is saved: drag to move, pinch / scroll / slider to zoom, rotate.
// The result is a small square JPEG (320 px, squeezed to about 30 KB) so the server stores very little.
import { useEffect, useRef, useState, type PointerEvent as RPE } from 'react';
import { MAX_PHOTO_CHARS } from '../photos';
import { Icon, Modal } from '../ui';

const OUT = 320;
const TARGET = 45000; // characters of data URL, about 33 KB
const kb = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const urlBytes = (u: string) => Math.round(((u.length - u.indexOf(',') - 1) * 3) / 4);

const loadImg = (src: string) =>
    new Promise<HTMLImageElement>((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = () => rej(new Error("Couldn't read that photo. Try a JPG or PNG."));
        i.src = src;
    });

/**
 * Opens a picked photo as a normal image: turned the right way up (phone photos store their rotation
 * separately) and shrunk to at most 2000 px. The result is a data URL, so nothing needs cleaning up.
 */
const decodePhoto = async (file: File): Promise<HTMLImageElement> => {
    let src: CanvasImageSource | null = null;
    let w = 0;
    let h = 0;
    let url = '';
    try {
        if (typeof createImageBitmap === 'function') {
            try {
                const bm = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
                src = bm;
                w = bm.width;
                h = bm.height;
            } catch {
                src = null;
            }
        }
        if (!src) {
            url = URL.createObjectURL(file);
            const im = await loadImg(url);
            src = im;
            w = im.naturalWidth;
            h = im.naturalHeight;
        }
        if (!w || !h) throw new Error('empty');
        const k = Math.min(1, 2000 / Math.max(w, h));
        const c = document.createElement('canvas');
        c.width = Math.round(w * k);
        c.height = Math.round(h * k);
        const g = c.getContext('2d');
        if (!g) throw new Error('no canvas');
        g.fillStyle = '#fff';
        g.fillRect(0, 0, c.width, c.height);
        g.drawImage(src, 0, 0, c.width, c.height);
        if ('close' in src && typeof (src as ImageBitmap).close === 'function') (src as ImageBitmap).close();
        return await loadImg(c.toDataURL('image/jpeg', 0.92));
    } finally {
        if (url) URL.revokeObjectURL(url);
    }
};

/** A copy of the image turned 90° clockwise (and shrunk to at most 2000 px so phones keep up). */
const rotated = async (img: HTMLImageElement) => {
    const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * k);
    const h = Math.round(img.naturalHeight * k);
    const c = document.createElement('canvas');
    c.width = h;
    c.height = w;
    const g = c.getContext('2d')!;
    g.translate(h, 0);
    g.rotate(Math.PI / 2);
    g.drawImage(img, 0, 0, w, h);
    return loadImg(c.toDataURL('image/jpeg', 0.92));
};

export const PhotoCropModal = ({ file, onDone, onClose, onRepick }: { file: File; onDone: (dataUrl: string) => void; onClose: () => void; onRepick?: () => void }) => {
    const [img, setImg] = useState<HTMLImageElement | null>(null);
    const [err, setErr] = useState('');
    const [box, setBox] = useState(300);
    const [zoom, setZoom] = useState(1);
    const [pos, setPos] = useState({ x: 0, y: 0 });
    const [busy, setBusy] = useState(false);
    const [preview, setPreview] = useState('');
    const wrap = useRef<HTMLDivElement>(null);
    const pts = useRef(new Map<number, { x: number; y: number }>());
    const pinch = useRef<{ d: number; z: number } | null>(null);

    useEffect(() => {
        // React (dev) runs this twice; results from a run that was cleaned up are ignored
        let alive = true;
        setErr('');
        setImg(null);
        const name = file.name.toLowerCase();
        const heic = /\.(heic|heif)$/.test(name) || /hei[cf]/.test(file.type);
        if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/.test(name)) {
            setErr('Pick a photo (JPG, PNG or WebP).');
            return;
        }
        if (file.size > 25 * 1024 * 1024) {
            setErr('That photo is too big. Pick one under 25 MB.');
            return;
        }
        void decodePhoto(file)
            .then((i) => alive && setImg(i))
            .catch(() => {
                if (!alive) return;
                setErr(
                    heic
                        ? "This is an iPhone HEIC photo, which this browser can't open. Pick it from the Photos app on your phone, or save it as JPG first (on iPhone: Settings › Camera › Formats › Most Compatible)."
                        : "Couldn't open that photo. Try another one, or a JPG or PNG.",
                );
            });
        return () => {
            alive = false;
        };
    }, [file]);
    useEffect(() => {
        const f = () => setBox(Math.max(220, Math.min(320, (wrap.current?.clientWidth ?? 320) - 8)));
        f();
        window.addEventListener('resize', f);
        return () => window.removeEventListener('resize', f);
    }, [img]);

    const base = img ? box / Math.min(img.naturalWidth, img.naturalHeight) : 1;
    const s = base * zoom;
    const w = img ? img.naturalWidth * s : box;
    const h = img ? img.naturalHeight * s : box;
    const clamp = (p: { x: number; y: number }, ww = w, hh = h) => ({ x: Math.min(0, Math.max(box - ww, p.x)), y: Math.min(0, Math.max(box - hh, p.y)) });
    // Start centred, a little above the middle so faces stay in frame
    useEffect(() => {
        if (!img) return;
        const b = box / Math.min(img.naturalWidth, img.naturalHeight);
        setZoom(1);
        setPos({ x: (box - img.naturalWidth * b) / 2, y: Math.min(0, (box - img.naturalHeight * b) * 0.35) });
    }, [img, box]);

    const zoomTo = (z: number, cx = box / 2, cy = box / 2) => {
        if (!img) return;
        const nz = Math.min(4, Math.max(1, z));
        const ns = base * nz;
        // keep the point under the fingers / centre still
        const ix = (cx - pos.x) / s;
        const iy = (cy - pos.y) / s;
        setZoom(nz);
        setPos(clamp({ x: cx - ix * ns, y: cy - iy * ns }, img.naturalWidth * ns, img.naturalHeight * ns));
    };

    const local = (e: RPE) => {
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const down = (e: RPE) => {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        pts.current.set(e.pointerId, local(e));
        if (pts.current.size === 2) {
            const [a, b] = [...pts.current.values()];
            pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), z: zoom };
        }
    };
    const move = (e: RPE) => {
        const prev = pts.current.get(e.pointerId);
        if (!prev) return;
        const p = local(e);
        pts.current.set(e.pointerId, p);
        if (pts.current.size === 2 && pinch.current) {
            const [a, b] = [...pts.current.values()];
            const d = Math.hypot(a.x - b.x, a.y - b.y);
            zoomTo((pinch.current.z * d) / pinch.current.d, (a.x + b.x) / 2, (a.y + b.y) / 2);
        } else if (pts.current.size === 1) setPos((q) => clamp({ x: q.x + p.x - prev.x, y: q.y + p.y - prev.y }));
    };
    const up = (e: RPE) => {
        pts.current.delete(e.pointerId);
        if (pts.current.size < 2) pinch.current = null;
    };

    const render = () => {
        if (!img) return '';
        const c = document.createElement('canvas');
        c.width = c.height = OUT;
        const g = c.getContext('2d')!;
        g.fillStyle = '#fff';
        g.fillRect(0, 0, OUT, OUT);
        g.imageSmoothingQuality = 'high';
        g.drawImage(img, -pos.x / s, -pos.y / s, box / s, box / s, 0, 0, OUT, OUT);
        for (const q of [0.82, 0.74, 0.66, 0.56, 0.46, 0.36]) {
            const u = c.toDataURL('image/jpeg', q);
            if (u.length <= TARGET) return u;
        }
        const u = c.toDataURL('image/jpeg', 0.3);
        return u.length <= MAX_PHOTO_CHARS ? u : '';
    };
    // Live size of what will be saved (after a short pause in moving)
    useEffect(() => {
        if (!img) return;
        const t = window.setTimeout(() => setPreview(render()), 250);
        return () => window.clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [img, pos, zoom, box]);

    const save = () => {
        setBusy(true);
        const u = render();
        setBusy(false);
        if (!u) return setErr("Couldn't make the photo small enough. Try another one.");
        onDone(u);
    };
    const turn = async () => {
        if (!img) return;
        setBusy(true);
        try {
            setImg(await rotated(img));
        } finally {
            setBusy(false);
        }
    };

    return (
        <Modal
            title="Crop your photo"
            onClose={onClose}
            footer={
                <>
                    <button className="btn ghost" onClick={onClose}>
                        Cancel
                    </button>
                    <button className="btn primary" disabled={!img || busy} onClick={save}>
                        <Icon name="check" size={15} /> Use photo
                    </button>
                </>
            }
        >
            <style>{photoCropCss}</style>
            <div className="pcrop" ref={wrap}>
                {err ? (
                    <div className="pcerr">
                        <p className="photoerr" style={{ maxWidth: 'none' }}>{err}</p>
                        {onRepick && (
                            <button className="btn sm" onClick={onRepick}>
                                <Icon name="image" size={14} /> Pick another photo
                            </button>
                        )}
                    </div>
                ) : !img ? (
                    <div className="pcstage" style={{ width: box, height: box }}>
                        <span className="photospin" />
                    </div>
                ) : (
                    <>
                        <div
                            className="pcstage"
                            style={{ width: box, height: box }}
                            onPointerDown={down}
                            onPointerMove={move}
                            onPointerUp={up}
                            onPointerCancel={up}
                            onWheel={(e) => zoomTo(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08), e.nativeEvent.offsetX, e.nativeEvent.offsetY)}
                            role="img"
                            aria-label="Drag to move the photo"
                        >
                            <img src={img.src} alt="" draggable={false} style={{ width: w, height: h, transform: `translate(${pos.x}px, ${pos.y}px)` }} />
                            <span className="pcmask" aria-hidden />
                            <span className="pcgrid" aria-hidden />
                        </div>
                        <div className="pctools">
                            <Icon name="search" size={15} />
                            <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => zoomTo(Number(e.target.value))} aria-label="Zoom" />
                            <button className="btn sm ghost" onClick={() => void turn()} disabled={busy} title="Rotate">
                                <Icon name="repeat" size={14} /> Rotate
                            </button>
                        </div>
                        <div className="pcfoot">
                            {preview && <img className="pcthumb" src={preview} alt="Preview" />}
                            <small>
                                Drag to move, pinch or slide to zoom.
                                <br />
                                {preview ? (
                                    <>
                                        Saved small: <b>{kb(file.size)}</b> → <b>{kb(urlBytes(preview))}</b>
                                    </>
                                ) : (
                                    ' '
                                )}
                            </small>
                        </div>
                    </>
                )}
            </div>
        </Modal>
    );
};

export const photoCropCss = `
.pcerr{display:flex;flex-direction:column;align-items:center;gap:10px;padding:20px 0;text-align:center}
.pcrop{display:flex;flex-direction:column;align-items:center;gap:12px}
.pcstage{position:relative;overflow:hidden;border-radius:16px;background:#111;touch-action:none;cursor:grab;user-select:none;display:grid;place-items:center}
.pcstage:active{cursor:grabbing}
.pcstage img{position:absolute;left:0;top:0;max-width:none;transform-origin:0 0;pointer-events:none}
.pcmask{position:absolute;inset:0;border-radius:50%;box-shadow:0 0 0 999px rgba(0,0,0,.55);pointer-events:none}
.pcgrid{position:absolute;inset:0;border-radius:50%;border:2px solid rgba(255,255,255,.85);pointer-events:none}
.pctools{display:flex;align-items:center;gap:10px;width:100%;max-width:320px;color:var(--muted)}
.pctools input{flex:1;accent-color:var(--accent)}
.pcfoot{display:flex;align-items:center;gap:10px;width:100%;max-width:320px}
.pcfoot small{color:var(--muted);font-size:12.5px;line-height:1.45}
.pcthumb{width:44px;height:44px;border-radius:50%;flex:none;border:2px solid var(--line)}
`;
