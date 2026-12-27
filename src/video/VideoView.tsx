import { useEffect, useRef, useState } from 'react';

export type VideoShape = 'landscape' | 'portrait' | 'square';
const shapeOf = (w: number, h: number): VideoShape => (!w || !h ? 'landscape' : h > w * 1.08 ? 'portrait' : w > h * 1.08 ? 'landscape' : 'square');

/**
 * fit 'auto': wide video fills the tile; tall video (a phone held upright) is shown whole, with a blurred
 * copy behind it filling the sides, instead of being cropped to a strip across the middle.
 * Follows the sender turning their phone (the video's size changes).
 */
export const VideoView = ({
    stream,
    muted = true,
    mirror = false,
    fit = 'cover',
    onShape,
}: {
    stream: MediaStream;
    muted?: boolean;
    mirror?: boolean;
    fit?: 'cover' | 'contain' | 'auto';
    onShape?: (s: VideoShape) => void;
}) => {
    const ref = useRef<HTMLVideoElement>(null);
    const back = useRef<HTMLVideoElement>(null);
    const [shape, setShape] = useState<VideoShape>('landscape');
    const shapeCb = useRef(onShape);
    shapeCb.current = onShape;
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        el.muted = muted;
        if (el.srcObject !== stream) el.srcObject = stream;
        el.play().catch(() => undefined);
    }, [stream, muted]);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const f = () => {
            const s = shapeOf(el.videoWidth, el.videoHeight);
            setShape((p) => (p === s ? p : s));
            shapeCb.current?.(s);
        };
        f();
        el.addEventListener('loadedmetadata', f);
        el.addEventListener('resize', f);
        return () => {
            el.removeEventListener('loadedmetadata', f);
            el.removeEventListener('resize', f);
        };
    }, [stream]);
    const tall = fit === 'auto' && shape !== 'landscape';
    useEffect(() => {
        const b = back.current;
        if (!b || !tall) return;
        b.muted = true;
        if (b.srcObject !== stream) b.srcObject = stream;
        b.play().catch(() => undefined);
    }, [tall, stream]);
    const objectFit = fit === 'auto' ? (tall ? 'contain' : 'cover') : fit;
    const flip = mirror ? 'scaleX(-1)' : undefined;
    const main = (
        <video
            ref={ref}
            autoPlay
            playsInline
            muted={muted}
            style={{
                position: tall ? 'relative' : undefined,
                width: '100%',
                height: '100%',
                objectFit,
                transform: flip,
                display: 'block',
                background: tall ? 'transparent' : '#1B2026',
            }}
        />
    );
    if (fit !== 'auto') return main;
    return (
        <span className={`vview ${shape}`}>
            {tall && (
                // A tiny copy, blown up and blurred: cheap to draw, even with many tiles
                <video ref={back} className="vback" autoPlay playsInline muted aria-hidden style={{ transform: `${flip ?? ''} scale(9)` }} />
            )}
            {main}
        </span>
    );
};

/** Plays the other person's audio. Kept outside the visible tiles so calls stay audible on every page. */
export const RemoteAudio = ({ stream, muted }: { stream: MediaStream; muted: boolean }) => {
    const ref = useRef<HTMLAudioElement>(null);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        if (el.srcObject !== stream) el.srcObject = stream;
        el.play().catch(() => undefined);
    }, [stream]);
    useEffect(() => {
        if (ref.current) ref.current.muted = muted;
    }, [muted]);
    return <audio ref={ref} autoPlay />;
};
