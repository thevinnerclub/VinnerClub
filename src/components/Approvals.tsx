// Approval list (Navin and Amit): clients whose email is verified, waiting for approval, approved or rejected.
// Gmail clients confirm their address with a code (or "Mark verified"); any other address is approved here.
import { useCallback, useEffect, useState } from 'react';
import { ApiError, request } from '../cloud/api';
import type { AccessStatus } from '../data';
import { useStore } from '../store';
import { Icon } from '../ui';
import { ShareLogin } from './ShareLogin';
import { BusyButton } from './Busy';

interface Item {
    id: string;
    name: string;
    email: string;
    phone: string;
    status: AccessStatus;
    how: string;
    at: string | null;
    by: string | null;
    isGmail: boolean;
    emailVerifiedAt: string | null;
    hasLogin: boolean;
}
interface ApproveResult {
    approved: boolean;
    emailSent: boolean;
    error?: string;
    username: string;
    tempPassword?: string;
    existingLogin?: boolean;
}

const LABEL: Record<AccessStatus, string> = { verified: 'Verified', pending: 'Pending approval', approved: 'Approved', rejected: 'Rejected' };
const FILTERS: Array<AccessStatus | 'all'> = ['pending', 'rejected', 'approved', 'verified', 'all'];

export const Approvals = () => {
    const { state, dataMode, notify, syncNow } = useStore();
    const [items, setItems] = useState<Item[] | null>(null);
    const [open, setOpen] = useState(false);
    const [filter, setFilter] = useState<AccessStatus | 'all'>('pending');
    const [busy, setBusy] = useState('');
    const [result, setResult] = useState<{ item: Item; r: ApproveResult } | null>(null);
    const cloud = dataMode === 'cloud';

    const load = useCallback(async () => {
        try {
            setItems((await request<{ items: Item[] }>('/api/approvals', { timeout: 10000 })).items);
        } catch {
            setItems(null);
        }
    }, []);
    useEffect(() => {
        if (cloud) void load();
    }, [cloud, load, state.clients.length]);

    if (!cloud || !items) return null;
    const pending = items.filter((x) => x.status === 'pending').length;
    const shown = items.filter((x) => filter === 'all' || x.status === filter);

    const act = async (it: Item, what: 'approve' | 'reject' | 'reopen' | 'verify') => {
        const reason = what === 'reject' ? window.prompt(`Reject ${it.name}? They will not be able to sign in. Add a reason (optional):`) : '';
        if (reason === null) return;
        setBusy(`${it.id}:${what}`);
        try {
            syncNow();
            if (what === 'approve') {
                const r = await request<ApproveResult>('/api/approvals/approve', { method: 'POST', body: { clientId: it.id } });
                setResult({ item: it, r });
                notify(r.emailSent ? `${it.name} approved. Their login was emailed.` : `${it.name} approved.`);
            } else if (what === 'reject') {
                await request('/api/approvals/reject', { method: 'POST', body: { clientId: it.id, reason } });
                notify(`${it.name} rejected`);
            } else if (what === 'reopen') {
                await request('/api/approvals/reopen', { method: 'POST', body: { clientId: it.id } });
                notify(`${it.name} is back in the pending list`);
            } else {
                await request('/api/verify/coach', { method: 'POST', body: { clientId: it.id } });
                notify(`${it.name}'s Gmail is marked verified`);
            }
            syncNow();
            await load();
        } catch (e) {
            notify(e instanceof ApiError ? e.message : "Couldn't do that. Try again.");
        } finally {
            setBusy('');
        }
    };

    const client = result ? state.clients.find((c) => c.id === result.item.id) : undefined;
    return (
        <section className="card apvcard">
            <style>{approvalsCss}</style>
            <button className="apvhead" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
                <span>
                    <Icon name="check" size={16} /> Email approvals
                    {pending > 0 && <b className="apvbadge">{pending}</b>}
                </span>
                <small className="muted">{pending ? `${pending} waiting for you` : 'Nobody is waiting'}</small>
            </button>
            {open && (
                <>
                    <div className="chips" role="group" aria-label="Filter approvals">
                        {FILTERS.map((k) => (
                            <button key={k} className="chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>
                                {k === 'all' ? 'All' : LABEL[k]} <b>{k === 'all' ? items.length : items.filter((x) => x.status === k).length}</b>
                            </button>
                        ))}
                    </div>
                    {!shown.length && <p className="muted apvnote">Nothing here.</p>}
                    {shown.map((it) => (
                        <div key={it.id} className="apvrow">
                            <div className="apvwho">
                                <b>{it.name}</b>
                                <span className="muted">{it.email || 'No email'}{it.isGmail ? ' · Gmail, verifies by code' : it.email ? ' · needs your approval' : ''}</span>
                            </div>
                            <span className={`apvchip ${it.status}`}>{LABEL[it.status]}</span>
                            <div className="apvbtns">
                                {it.status === 'pending' && !it.isGmail && (
                                    <BusyButton className="btn sm primary" disabled={!!busy} busy={busy === `${it.id}:approve`} busyLabel="Approving…" onClick={() => void act(it, 'approve')}>
                                        Approve
                                    </BusyButton>
                                )}
                                {it.status === 'pending' && it.isGmail && (
                                    <BusyButton className="btn sm" disabled={!!busy} busy={busy === `${it.id}:verify`} busyLabel="Saving…" onClick={() => void act(it, 'verify')}>
                                        Mark verified
                                    </BusyButton>
                                )}
                                {(it.status === 'pending' || it.status === 'approved' || it.status === 'verified') && (
                                    <BusyButton className="btn sm ghost" disabled={!!busy} busy={busy === `${it.id}:reject`} busyLabel="Rejecting…" onClick={() => void act(it, 'reject')}>
                                        Reject
                                    </BusyButton>
                                )}
                                {it.status === 'rejected' && (
                                    <BusyButton className="btn sm" disabled={!!busy} busy={busy === `${it.id}:reopen`} busyLabel="Reopening…" onClick={() => void act(it, 'reopen')}>
                                        Reopen
                                    </BusyButton>
                                )}
                            </div>
                        </div>
                    ))}
                    {result && (
                        <div className="apvresult" role="status">
                            <b>{result.item.name} is approved.</b>
                            {result.r.emailSent ? (
                                <p>Their login was emailed to {result.item.email}.{result.r.existingLogin ? ' Their password did not change.' : ''}</p>
                            ) : (
                                <p>Email is not set up yet: share the login yourself.{result.r.error ? ` (${result.r.error})` : ''}</p>
                            )}
                            {result.r.tempPassword && (
                                <p>
                                    Username <b>{result.r.username}</b>, temporary password <b>{result.r.tempPassword}</b>. This is shown once.
                                </p>
                            )}
                            {!result.r.emailSent && client && result.r.tempPassword && <ShareLogin client={client} username={result.r.username} password={result.r.tempPassword} />}
                            <button className="btn sm ghost" onClick={() => setResult(null)}>
                                Done
                            </button>
                        </div>
                    )}
                </>
            )}
        </section>
    );
};

const approvalsCss = `
.apvcard{margin-bottom:12px;padding:12px 14px}
.apvhead{display:flex;width:100%;align-items:center;justify-content:space-between;gap:8px;background:none;border:0;color:inherit;font:inherit;font-weight:800;cursor:pointer;padding:0}
.apvhead span{display:inline-flex;align-items:center;gap:8px}
.apvbadge{background:var(--warn);color:#fff;border-radius:99px;padding:1px 8px;font-size:12px}
.apvrow{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:10px 0;border-top:1px solid var(--line)}
.apvwho{flex:1 1 220px;display:flex;flex-direction:column;gap:2px;min-width:0}
.apvwho span{font-size:12.5px;overflow-wrap:anywhere}
.apvbtns{display:flex;gap:6px}
.apvchip{font-size:11.5px;font-weight:800;padding:2px 9px;border-radius:99px;background:color-mix(in srgb,#F59E0B 18%,transparent);color:#9A6700}
.apvchip.verified,.apvchip.approved{background:color-mix(in srgb,var(--good) 16%,transparent);color:var(--good)}
.apvchip.rejected{background:color-mix(in srgb,var(--bad) 16%,transparent);color:var(--bad)}
.apvnote{margin:8px 0 0}
.apvresult{margin-top:10px;padding:10px 12px;border-radius:10px;border:1px solid var(--line);display:flex;flex-direction:column;gap:6px;align-items:flex-start}
.apvresult p{margin:0;font-size:13px}
`;
