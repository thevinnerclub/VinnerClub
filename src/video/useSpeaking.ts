// Detects when someone on a stream is talking, for the green "speaking" ring on video tiles.
// Only analyses the audio; nothing is played through this, so it never causes echo.
import { useEffect, useState } from 'react';

let ctx: AudioContext | null = null;

export const audioContext = (): AudioContext | null => {
    if (ctx) return ctx;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    // iPhone: play the ring and chimes like a call, not as page sound that the silent switch mutes (Safari 17+)
    try {
        const as = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
        if (as && as.type !== 'play-and-record') as.type = 'playback';
    } catch {
        // older browsers
    }
    ctx = new AC();
    return ctx;
};

/** Phones keep page sound off until the person taps the page once (and again after the app was in the background). */
export const soundReady = () => !!ctx && ctx.state === 'running';

export const useSpeaking = (stream: MediaStream | null): boolean => {
    const [speaking, setSpeaking] = useState(false);
    useEffect(() => {
        setSpeaking(false);
        if (!stream || !stream.getAudioTracks().length) return;
        const ac = audioContext();
        if (!ac) return;
        if (ac.state === 'suspended') ac.resume().catch(() => undefined);
        let source: MediaStreamAudioSourceNode;
        let analyser: AnalyserNode;
        try {
            source = ac.createMediaStreamSource(stream);
            analyser = ac.createAnalyser();
            analyser.fftSize = 512;
            source.connect(analyser);
        } catch {
            return;
        }
        const buf = new Uint8Array(analyser.fftSize);
        let hold = 0;
        const timer = window.setInterval(() => {
            analyser.getByteTimeDomainData(buf);
            let sum = 0;
            for (let i = 0; i < buf.length; i++) {
                const d = (buf[i] - 128) / 128;
                sum += d * d;
            }
            const rms = Math.sqrt(sum / buf.length);
            if (rms > 0.035) hold = 5; // keep the ring on briefly between words
            else if (hold > 0) hold--;
            setSpeaking(hold > 0);
        }, 140);
        return () => {
            window.clearInterval(timer);
            try {
                source.disconnect();
            } catch {
                // already disconnected
            }
        };
    }, [stream]);
    return speaking;
};

/** Short two-note chime, played to the trainer when a client raises their hand. */
export const chime = () => {
    const ac = audioContext();
    if (!ac) return;
    try {
        if (ac.state === 'suspended') ac.resume().catch(() => undefined);
        const t = ac.currentTime;
        [660, 880].forEach((freq, i) => {
            const o = ac.createOscillator();
            const g = ac.createGain();
            const at = t + i * 0.12;
            o.type = 'sine';
            o.frequency.value = freq;
            g.gain.setValueAtTime(0.0001, at);
            g.gain.exponentialRampToValueAtTime(0.12, at + 0.02);
            g.gain.exponentialRampToValueAtTime(0.0001, at + 0.25);
            o.connect(g).connect(ac.destination);
            o.start(at);
            o.stop(at + 0.3);
        });
    } catch {
        // audio not available
    }
};
