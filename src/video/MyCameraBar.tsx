// Trainer's own camera strip in the control room. One camera feed is shared by every call.
import { useStore } from '../store';
import { Avatar, Icon } from '../ui';
import { useCalls } from './CallProvider';
import { VideoView } from './VideoView';

export const MyCameraBar = () => {
    const { state } = useStore();
    const c = useCalls();
    const liveCount = state.sessions.filter((s) => s.status === 'live').length;
    const connected = c.calls.filter((x) => x.status === 'connected').length;

    if (!c.stream) {
        return (
            <div className="card row" style={{ padding: 14, justifyContent: 'space-between', marginBottom: 14 }}>
                <div style={{ minWidth: 0, flex: '1 1 260px' }}>
                    <b>Your camera is off</b>
                    <div className="muted" style={{ fontSize: 13 }}>
                        Turn it on to see and talk to everyone in your live sessions. Clients only see you, never each other.
                    </div>
                    {c.mediaError && <div style={{ color: 'var(--bad)', fontSize: 13, marginTop: 4 }}>{c.mediaError}</div>}
                </div>
                <button className="btn primary" disabled={c.mediaState === 'starting'} onClick={() => void c.start()}>
                    <Icon name="video" size={16} /> {c.mediaState === 'starting' ? 'Starting camera' : 'Turn on camera'}
                </button>
            </div>
        );
    }

    const server =
        c.signalStatus === 'open'
            ? liveCount
                ? `${connected} of ${liveCount} clients connected`
                : 'Ready. Start a session to call a client.'
            : 'Trying to reach the call server';

    return (
        <div className="card row" style={{ padding: 10, gap: 14, marginBottom: 14 }}>
            <div style={{ width: 144, aspectRatio: '16 / 9', background: '#23292F', borderRadius: 6, overflow: 'hidden', flex: 'none' }}>
                {c.camOn ? (
                    <VideoView stream={c.stream} mirror={c.facing === 'user'} />
                ) : (
                    <div className="pipoff">
                        <Avatar name={state.trainer.name} size={44} tone="var(--accent)" />
                        <small>Camera off</small>
                    </div>
                )}
            </div>
            <div style={{ flex: '1 1 180px', minWidth: 0 }}>
                <b>You are on camera</b>
                <div className="muted" style={{ fontSize: 13 }}>{server}</div>
            </div>
            <div className="row">
                <button className={`btn sm${c.micOn ? '' : ' danger'}`} onClick={c.toggleMic}>
                    <Icon name={c.micOn ? 'mic' : 'micoff'} size={15} /> {c.micOn ? 'Mic on' : 'Mic off'}
                </button>
                <button className={`btn sm${c.camOn ? '' : ' danger'}`} onClick={c.toggleCam}>
                    <Icon name={c.camOn ? 'video' : 'camoff'} size={15} /> {c.camOn ? 'Video on' : 'Video off'}
                </button>
                {c.canFlip && (
                    <button className="btn sm" onClick={() => void c.flip()}>
                        <Icon name="flip" size={15} /> Flip
                    </button>
                )}
                <button className="btn sm ghost danger" onClick={c.stop}>
                    Turn off camera
                </button>
            </div>
        </div>
    );
};
