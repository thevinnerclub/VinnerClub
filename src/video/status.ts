import type { CallStatus } from './PeerCall';
import type { SignalStatus } from './SignalClient';

export const callStatusText = (
    status: CallStatus | undefined,
    other: string,
    signal: SignalStatus,
    me: 'trainer' | 'client',
): string => {
    if (signal === 'reconnecting' && status !== 'connected') return 'Trying to reach the call server';
    switch (status) {
        case 'connected':
            return 'Connected';
        case 'connecting':
            return `Connecting to ${other}`;
        case 'reconnecting':
            return 'Connection is unstable, reconnecting';
        case 'replaced':
            return 'This call was opened in another tab or on another device';
        case 'notlive':
            return me === 'client' ? `Waiting for ${other} to start the session` : `${other} can't join yet`;
        case 'ended':
            return me === 'client' ? `${other} ended the session` : 'Session ended';
        case 'waiting':
            return me === 'client' ? `Waiting for ${other} to start the call` : `Waiting for ${other} to join`;
        default:
            return 'Connecting';
    }
};
