// Checks which ways a call can connect from this device, by gathering connection candidates:
// host (same network), srflx (through the router, via STUN) and relay (through our TURN server).
import { iceServers, loadIceServers } from './config';

export interface IceCheck {
    host: boolean;
    stun: boolean;
    turn: boolean;
    turnTcp: boolean;
    turnConfigured: boolean;
    ms: number;
    error?: string;
}

export async function checkIce(timeoutMs = 8000): Promise<IceCheck> {
    await loadIceServers(true);
    const servers = iceServers();
    const turnConfigured = servers.some((s) => [s.urls].flat().some((u) => /^turns?:/.test(String(u))));
    const t0 = performance.now();
    const res: IceCheck = { host: false, stun: false, turn: false, turnTcp: false, turnConfigured, ms: 0 };
    let pc: RTCPeerConnection | null = null;
    try {
        pc = new RTCPeerConnection({ iceServers: servers, iceCandidatePoolSize: 0 });
        pc.createDataChannel('check');
        await new Promise<void>((resolve) => {
            const done = () => resolve();
            const t = window.setTimeout(done, timeoutMs);
            pc!.onicecandidate = (e) => {
                if (!e.candidate) {
                    window.clearTimeout(t);
                    return done();
                }
                const c = e.candidate.candidate;
                if (/ typ host/.test(c)) res.host = true;
                if (/ typ srflx/.test(c)) res.stun = true;
                if (/ typ relay/.test(c)) {
                    res.turn = true;
                    const rp = (e.candidate as RTCIceCandidate & { relayProtocol?: string }).relayProtocol;
                    if (/ tcp /i.test(c) || rp === 'tcp' || rp === 'tls') res.turnTcp = true;
                }
                // Everything we need is known: stop early
                if (res.turn && res.stun) {
                    window.clearTimeout(t);
                    done();
                }
            };
            void pc!.createOffer().then((o) => pc!.setLocalDescription(o));
        });
    } catch (e) {
        res.error = e instanceof Error ? e.message : String(e);
    } finally {
        pc?.close();
    }
    res.ms = Math.round(performance.now() - t0);
    return res;
}
