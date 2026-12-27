// Profile photo with Change and Remove. On phones the picker also offers the camera.
import { useRef, useState } from 'react';
import { PhotoCropModal } from './PhotoCrop';
import { Avatar, Icon, PhotoLightbox } from '../ui';

export const PhotoPicker = ({ name, photo, onChange, size = 72, compact }: { name: string; photo?: string; onChange: (p: string | undefined) => void; size?: number; compact?: boolean }) => {
    const ref = useRef<HTMLInputElement>(null);
    const [file, setFile] = useState<File | null>(null);
    const [menu, setMenu] = useState(false);
    const [sure, setSure] = useState(false);
    const pickNew = () => {
        setMenu(false);
        ref.current?.click();
    };
    // Pick, then crop and shrink in a window before anything is saved
    const pick = (f?: File) => {
        if (ref.current) ref.current.value = '';
        if (f) setFile(f);
    };
    const remove = () => {
        setMenu(false);
        setSure(false);
        onChange(undefined);
    };
    return (
        <div className="photopick">
            <button
                type="button"
                className="photobtn"
                onClick={() => (photo ? setMenu((m) => !m) : pickNew())}
                aria-label={photo ? 'See, update or remove the photo' : 'Add a profile photo'}
                aria-expanded={photo ? menu : undefined}
            >
                <Avatar name={name} size={size} tone="var(--accent)" photo={photo ?? ''} />
                <span className="photocam" aria-hidden>
                    <Icon name={photo ? 'edit' : 'plus'} size={13} />
                </span>
            </button>
            {menu && photo && (
                <PhotoLightbox src={photo} name={name} onClose={() => (setMenu(false), setSure(false))}>
                    {!sure ? (
                        <>
                            <button type="button" className="btn primary" onClick={pickNew}>
                                <Icon name="image" size={15} /> Update photo
                            </button>
                            <button type="button" className="btn danger" onClick={() => setSure(true)}>
                                <Icon name="trash" size={15} /> Remove
                            </button>
                        </>
                    ) : (
                        <>
                            <small>Remove this photo? Your initials show instead.</small>
                            <button type="button" className="btn danger" onClick={remove}>
                                <Icon name="trash" size={15} /> Yes, remove
                            </button>
                            <button type="button" className="btn" onClick={() => setSure(false)}>
                                Keep it
                            </button>
                        </>
                    )}
                </PhotoLightbox>
            )}
            <input ref={ref} type="file" accept="image/*,.heic,.heif" hidden onChange={(e) => pick(e.target.files?.[0])} />
            {file && (
                <PhotoCropModal
                    file={file}
                    onClose={() => setFile(null)}
                    onRepick={() => (setFile(null), window.setTimeout(() => ref.current?.click(), 50))}
                    onDone={(u) => {
                        setFile(null);
                        onChange(u);
                    }}
                />
            )}
            {!compact && (
                <span className="photoacts">
                    <button type="button" className="btn sm ghost" onClick={pickNew}>
                        {photo ? 'Change photo' : 'Add photo'}
                    </button>
                    {photo && (
                        <button type="button" className="btn sm ghost danger" onClick={() => onChange(undefined)}>
                            Remove
                        </button>
                    )}
                </span>
            )}
        </div>
    );
};

export const photoCss = `
.photopick{position:relative;display:flex;flex-direction:column;align-items:center;gap:4px;flex:none}
.photoback{position:fixed;inset:0;z-index:40}
.photomenu{position:absolute;top:calc(100% + 6px);left:0;z-index:41;display:flex;flex-direction:column;gap:2px;min-width:190px;padding:6px;border-radius:14px;background:var(--surface);border:1px solid var(--line);box-shadow:0 14px 34px rgba(10,14,30,.2);color:var(--ink)}
.photomenu button{display:flex;align-items:center;gap:8px;padding:9px 10px;border:0;border-radius:10px;background:none;font:inherit;font-size:14px;font-weight:600;color:inherit;cursor:pointer;text-align:left}
.photomenu button:hover{background:var(--line2)}
.photomenu button.danger{color:var(--bad)}
.photomenu small{padding:6px 10px 4px;font-size:12.5px;color:var(--muted);max-width:220px}
.photobtn{position:relative;padding:0;border:0;background:none;border-radius:50%;cursor:pointer}
.photobtn:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
.photocam{position:absolute;right:-2px;bottom:-2px;width:26px;height:26px;border-radius:50%;display:grid;place-items:center;background:var(--accent);color:#fff;border:2px solid var(--surface);box-shadow:0 2px 6px rgba(0,0,0,.2)}
.photospin{width:12px;height:12px;border-radius:50%;border:2px solid rgba(255,255,255,.35);border-top-color:#fff;animation:lbSpin .8s linear infinite}
.photoacts{display:flex;gap:2px}
.photoacts .btn{height:28px;padding:0 8px;font-size:12.5px}
.cfphoto{display:flex;align-items:center;gap:14px;margin-bottom:14px;padding:10px 12px;border-radius:14px;background:var(--line2)}
.photoerr{max-width:200px;text-align:center;font-size:12px;color:var(--bad)}
@keyframes lbSpin{to{transform:rotate(360deg)}}
`;
