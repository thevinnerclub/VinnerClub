// Settings > Apps (technical admin): build the Android and iPhone apps. They open this Vinner site full screen
// (same server, same sign-in). Builds run on GitHub Actions or GitLab CI; Vinner starts them, follows them
// and hands out the files: download, share a 7-day test link, or publish the Android app for everyone.
import { useCallback, useEffect, useState } from 'react';
import { API_URL } from '../cloud/config';
import { ApiError, request } from '../cloud/api';
import { useStore } from '../store';
import { fmtDay, fmtTime, Icon } from '../ui';
import { Callout, CardHead, Code, setCardCss, type Tone } from './setCard';
import { BusyButton, LoadingBlock } from './Busy';

type Platform = 'android-apk' | 'android-aab' | 'ios';
interface Artifact {
    key: string;
    name: string;
    size: number;
    kind: 'apk' | 'aab' | 'ipa' | 'sim' | 'ios';
    signing: 'signed' | 'debug' | 'unsigned' | null;
    expiresAt?: string;
}
interface Build {
    id: string;
    at: string;
    by: string;
    platforms: Platform[];
    version: string;
    build: number;
    url: string;
    notes?: string;
    status: 'queued' | 'running' | 'success' | 'failed' | 'cancelled';
    jobs: Array<{ name: string; status: string }>;
    artifacts: Artifact[];
    webUrl?: string;
    error?: string;
    lastError?: string;
    partial?: boolean;
    finishedAt?: string;
}
interface AppSettings {
    name: string;
    appId: string;
    url: string;
    version: string;
    build: number;
    published: { buildId: string; key: string; version: string; build: number; size: number; signing: string | null; at: string } | null;
    iosLink: string;
}
interface Res {
    provider: 'github' | 'gitlab' | null;
    missing: string[];
    target: { repo: string; ref: string; web: string } | null;
    connection: { ok: boolean; repo?: string; private?: boolean; web?: string; branch?: string; error?: string };
    settings: AppSettings;
    builds: Build[];
    publicUrl: string;
    mail?: { ready: boolean; office: string; auto: boolean };
}

const PLATFORMS: Array<{ id: Platform; title: string; sub: string; icon: string; mins: string }> = [
    { id: 'android-apk', title: 'Android app (APK)', sub: 'Installs straight on Android phones from a link. For your clients and testers.', icon: 'phone', mins: '8–12 min' },
    { id: 'android-aab', title: 'Android for Google Play (AAB)', sub: 'The file Google Play asks for. Needs your signing key.', icon: 'award', mins: '+2 min' },
    { id: 'ios', title: 'iPhone app', sub: 'With Apple signing: an .ipa for TestFlight / App Store. Without: a Simulator test build.', icon: 'phone', mins: '15–25 min' },
];
const STATUS: Record<Build['status'], [string, Tone]> = {
    queued: ['Waiting to start', 'muted'],
    running: ['Building…', 'warn'],
    success: ['Ready', 'good'],
    failed: ['Failed', 'bad'],
    cancelled: ['Cancelled', 'muted'],
};
const mb = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
const kindLabel = (a: Artifact) =>
    a.kind === 'apk' ? 'Android APK' : a.kind === 'aab' ? 'Google Play bundle' : a.kind === 'ipa' ? 'iPhone app (.ipa)' : a.kind === 'sim' ? 'iPhone Simulator build' : 'iPhone build';
const signLabel = (a: Artifact) =>
    a.signing === 'signed' ? 'signed' : a.signing === 'debug' ? 'test build: debug-signed' : a.signing === 'unsigned' ? 'unsigned' : '';
const ago = (iso: string) => {
    const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return `${m} min ago`;
    return `${fmtDay(iso)}, ${fmtTime(iso)}`;
};
const abs = (path: string) => `${API_URL || window.location.origin}${path}`;

/** Email the latest Android APK as a download link (never attached) to the office or to one address. */
const EmailApp = ({ d, onSent }: { d: Res; onSent: (m: string) => void }) => {
    const latest = d.builds.find((b) => b.artifacts.some((a) => a.kind === 'apk'));
    const apk = latest?.artifacts.find((a) => a.kind === 'apk');
    const office = d.mail?.office || '';
    const [to, setTo] = useState('');
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState('');
    const target = to.trim() || office;
    const problem = !d.provider
        ? 'The server cannot fetch the APK yet: VINNER_GITHUB_TOKEN is missing (see Build service above).'
        : !d.mail?.ready
            ? 'Email is not set up on the server yet (SMTP settings are missing).'
            : !latest || !apk
                ? 'There is no finished Android APK yet. Build one first.'
                : !target
                    ? 'No office email is set on the server. Type an address.'
                    : '';
    const send = async () => {
        setBusy(true);
        setMsg('');
        try {
            const r = await request<{ to: string }>('/api/apps/email', { method: 'POST', body: { buildId: latest?.id, to: to.trim() || undefined }, timeout: 30000 });
            onSent(`App link emailed to ${r.to}`);
        } catch (e) {
            setMsg(e instanceof ApiError ? e.message : String(e));
        } finally {
            setBusy(false);
        }
    };
    return (
        <section className="card xscard">
            <CardHead
                icon={<span className="appic"><Icon name="mail" size={18} /></span>}
                title="Email the app"
                sub="Sends a download link for the latest Android app (the file itself is too big and mail services block APKs)."
                status={d.mail?.auto ? 'Auto mail on' : 'Auto mail off'}
                tone={d.mail?.auto ? 'good' : 'muted'}
            />
            {latest && apk && (
                <p className="muted" style={{ fontSize: 13, margin: 0 }}>
                    Latest: version {latest.version}, build {latest.build}, {mb(apk.size)}
                </p>
            )}
            <input className="input" type="email" maxLength={120} placeholder={office ? `Send to (default ${office})` : 'Send to (email address)'} value={to} onChange={(e) => setTo(e.target.value)} />
            {problem && <Callout>{problem}</Callout>}
            {msg && <Callout tone="bad">{msg}</Callout>}
            {!d.mail?.auto && <Callout tone="muted">Automatic mail after every successful build is off. Set VINNER_BUILD_NOTIFY_SECRET on the server and as a GitHub Actions secret (same value) to turn it on.</Callout>}
            <div className="xsfoot">
                <span className="sp" />
                <BusyButton className="btn primary" disabled={!!problem || busy} busy={busy} busyLabel="Sending..." onClick={() => void send()}>
                    <Icon name="mail" size={14} /> Send to {target || 'an address'}
                </BusyButton>
            </div>
        </section>
    );
};
export const AppBuilds = () => {
    const { notify, dataMode } = useStore();
    const [d, setD] = useState<Res | null>(null);
    const [err, setErr] = useState('');
    const [busy, setBusy] = useState('');
    const [pick, setPick] = useState<Platform[]>(['android-apk']);
    const [notes, setNotes] = useState('');
    const load = useCallback(
        (check = false) =>
            request<Res>(`/api/apps${check ? '?check=1' : ''}`, { timeout: 30000 })
                .then((r) => (setD(r), setErr('')))
                .catch((e) => setErr(e instanceof ApiError ? e.message : String(e))),
        [],
    );
    useEffect(() => {
        if (dataMode === 'cloud') void load(true);
    }, [dataMode, load]);
    const running = d?.builds.some((b) => b.status === 'queued' || b.status === 'running');
    useEffect(() => {
        if (!running) return;
        const t = window.setInterval(() => void load(), 10000);
        return () => window.clearInterval(t);
    }, [running, load]);

    const act = async (key: string, f: () => Promise<unknown>, ok?: string) => {
        setBusy(key);
        try {
            await f();
            if (ok) notify(ok);
            await load();
        } catch (e) {
            notify(e instanceof ApiError ? e.message : String(e));
        } finally {
            setBusy('');
        }
    };
    const link = async (b: Build, a: Artifact) => abs((await request<{ url: string }>('/api/apps/link', { method: 'POST', body: { buildId: b.id, key: a.key } })).url);
    const download = (b: Build, a: Artifact) =>
        act(`dl-${b.id}-${a.key}`, async () => {
            const u = await link(b, a);
            const el = document.createElement('a');
            el.href = u;
            el.rel = 'noopener';
            document.body.appendChild(el);
            el.click();
            el.remove();
        });
    const share = (b: Build, a: Artifact, wa: boolean) =>
        act(`sh-${b.id}-${a.key}`, async () => {
            const u = await link(b, a);
            const text = `Vinner ${b.version} (${b.build}) for Android, test build: ${u}\nOpen it on your Android phone and allow installing from your browser. The link works for 7 days.`;
            if (wa) window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
            else await navigator.clipboard?.writeText(u);
            if (!wa) notify('Test link copied (works for 7 days)');
        });

    if (dataMode !== 'cloud')
        return (
            <div className="settings apps">
                <style>{setCardCss + appsCss}</style>
                <Callout tone="muted">The phone apps are built and handed out by the Vinner server. Start it (npm run dev or npm start) to use this page.</Callout>
            </div>
        );
    if (err && !d)
        return (
            <div className="settings apps">
                <style>{setCardCss + appsCss}</style>
                <Callout tone="bad">{err}</Callout>
            </div>
        );
    if (!d) return <LoadingBlock label="Checking the build service…" rows={3} />;
    const s = d.settings;
    const c = d.connection;
    const connected = !!d.provider && c.ok;
    const urlBad = !/^https:\/\/[^\s/]+/.test(s.url) || /\/\/(localhost|127\.|192\.168\.|10\.)/.test(s.url);
    const publicApk = abs('/api/apps/get/android');

    return (
        <div className="settings apps">
            <style>{setCardCss + appsCss}</style>
            <p className="muted appsintro">
                Android and iPhone apps that open Vinner full screen, with its own icon. They use this same server and the same sign-ins, so every change to the website is in the apps at once. You only build again to change the name, icon or version.
            </p>

            {/* 1. Build service */}
            <section className={`card xscard${connected ? ' on' : ''}`}>
                <CardHead
                    icon={<span className="appic"><Icon name="grid" size={19} /></span>}
                    title="Build service"
                    sub={d.provider === 'gitlab' ? 'GitLab CI builds the apps.' : 'GitHub Actions builds the apps (it has free Mac machines for iPhone builds).'}
                    status={!d.provider ? 'Not set up' : c.ok ? 'Connected' : 'Problem'}
                    tone={!d.provider ? 'warn' : c.ok ? 'good' : 'bad'}
                />
                {d.provider && c.ok && (
                    <div className="appsrepo">
                        <Icon name="check" size={15} />
                        <span>
                            <b>{c.repo}</b> · branch {c.branch}
                            {c.private ? ' · private' : ''}
                        </span>
                        {c.web && (
                            <a className="btn sm ghost" href={c.web} target="_blank" rel="noopener noreferrer">
                                <Icon name="external" size={13} /> Open
                            </a>
                        )}
                    </div>
                )}
                {d.provider && !c.ok && <Callout tone="bad">{c.error}</Callout>}
                {(!d.provider || !c.ok) && (
                    <details className="xsdetails" open={!d.provider}>
                        <summary>Set up GitHub (once, about 10 minutes)</summary>
                        <div>
                            <ol className="xssteps">
                                <li>
                                    <span>
                                        Put this project in a <b>GitHub repository</b> (private is fine). It already has the build recipe: <Code text=".github/workflows/vinner-apps.yml" onCopied={() => notify('Copied')} />
                                    </span>
                                </li>
                                <li>
                                    <span>
                                        On GitHub: <b>Settings → Developer settings → Fine-grained tokens → Generate</b>. Only this repository. Permissions: <b>Actions: Read and write</b>, <b>Contents: Read-only</b>.
                                    </span>
                                </li>
                                <li>
                                    <span>
                                        Add to the server settings and restart: <Code text="VINNER_GITHUB_REPO" onCopied={() => notify('Copied')} /> (owner/repo) and <Code text="VINNER_GITHUB_TOKEN" onCopied={() => notify('Copied')} />. Branch other than main: <Code text="VINNER_GITHUB_REF" onCopied={() => notify('Copied')} />
                                    </span>
                                </li>
                            </ol>
                            <small className="muted">
                                Using GitLab instead: <code>VINNER_GITLAB_PROJECT</code>, <code>VINNER_GITLAB_TOKEN</code> (api scope), the project has <code>.gitlab-ci.yml</code>. iPhone builds on GitLab.com need a paid plan (Mac runners). Details in mobile/README.md.
                            </small>
                        </div>
                    </details>
                )}
                <div className="xsfoot">
                    <span className="sp" />
                    <BusyButton className="btn sm ghost" disabled={!!busy} busy={busy === 'check'} busyLabel="Checking…" onClick={() => void act('check', () => load(true))}>
                        <Icon name="repeat" size={13} /> Check again
                    </BusyButton>
                </div>
            </section>

            {/* 2. App details */}
            <AppDetails s={s} publicUrl={d.publicUrl} onSave={(p) => act('save', () => request('/api/apps/settings', { method: 'POST', body: p }), 'App details saved')} busy={busy === 'save'} />

            <EmailApp d={d} onSent={(m) => notify(m)} />
            {/* 3. Build */}
            <section className="card xscard">
                <CardHead icon={<span className="appic hot"><Icon name="play" size={18} /></span>} title="Build the apps" sub={`Next: version ${s.version}, build ${s.build + 1}. You get a message here when it's ready.`} />
                <div className="appsplat">
                    {PLATFORMS.map((p) => {
                        const on = pick.includes(p.id);
                        return (
                            <label key={p.id} className={`appsopt${on ? ' on' : ''}`}>
                                <input type="checkbox" checked={on} onChange={(e) => setPick((x) => (e.target.checked ? [...x, p.id] : x.filter((y) => y !== p.id)))} />
                                <span>
                                    <b>{p.title}</b>
                                    <small>{p.sub}</small>
                                    <em>{p.mins}</em>
                                </span>
                            </label>
                        );
                    })}
                </div>
                <input className="input" maxLength={200} placeholder="Note for this build (optional), e.g. new icon" value={notes} onChange={(e) => setNotes(e.target.value)} />
                {urlBad && <Callout>The apps need the real https web address of Vinner (not localhost). Set it in App details first.</Callout>}
                <div className="xsfoot">
                    <span className="muted" style={{ fontSize: 12.5 }}>
                        Opens <b>{s.url || 'no address yet'}</b>
                    </span>
                    <span className="sp" />
                    <BusyButton
                        className="btn primary"
                        disabled={!connected || !pick.length || urlBad || !!running || (!!busy && busy !== 'build')}
                        busy={busy === 'build'}
                        busyLabel="Starting…"
                        onClick={() => void act('build', () => request('/api/apps/build', { method: 'POST', body: { platforms: pick, notes } }), 'Build started. It takes about 10 minutes.').then(() => setNotes(''))}
                    >
                        <Icon name="play" size={14} /> {running ? 'A build is running' : 'Build apps'}
                    </BusyButton>
                </div>
            </section>

            {/* 4. Published */}
            <Published s={s} url={publicApk} onUnpublish={() => act('unpub', () => request('/api/apps/publish', { method: 'POST', body: { buildId: null } }), 'Android app unpublished')} onIos={(l) => act('ios', () => request('/api/apps/publish', { method: 'POST', body: { iosLink: l } }), l ? 'iPhone link saved' : 'iPhone link removed')} />

            {/* 5. Builds */}
            <section className="section setsec">
                <h2>Builds</h2>
                {!d.builds.length ? (
                    <p className="muted setsub">No builds yet.</p>
                ) : (
                    <div className="appsbuilds">
                        {d.builds.map((b) => {
                            const [label, tone] = STATUS[b.status];
                            const pub = s.published?.buildId === b.id;
                            return (
                                <div key={b.id} className={`card appsbuild ${b.status}`}>
                                    <div className="appsbh">
                                        <div>
                                            <b>
                                                {b.version} <span className="muted">({b.build})</span>
                                            </b>
                                            <small>
                                                {b.platforms.map((p) => PLATFORMS.find((x) => x.id === p)?.title.replace(/ \(.*\)/, '') ?? p).join(' · ')} · {ago(b.at)}
                                                {b.notes ? ` · “${b.notes}”` : ''}
                                            </small>
                                        </div>
                                        <span className={`xspill ${tone}`}>
                                            {(b.status === 'running' || b.status === 'queued') && <span className="appsspin" />}
                                            {label}
                                            {b.partial && b.status === 'success' ? ' (some parts failed)' : ''}
                                        </span>
                                    </div>
                                    {b.jobs.length > 0 && b.status !== 'success' && (
                                        <div className="appsjobs">
                                            {b.jobs.map((j) => (
                                                <span key={j.name} className={`appsjob ${j.status}`}>
                                                    {j.name}: {STATUS[j.status as Build['status']]?.[0] ?? j.status}
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                    {(b.error || (b.lastError && b.status !== 'success')) && <Callout tone="bad">{b.error || b.lastError}</Callout>}
                                    {b.artifacts.map((a) => (
                                        <div key={a.key} className="appsfile">
                                            <span className="appsfic">
                                                <Icon name={a.kind === 'apk' || a.kind === 'aab' ? 'phone' : 'phone'} size={16} />
                                            </span>
                                            <span className="appsftx">
                                                <b>{kindLabel(a)}</b>
                                                <small>
                                                    {mb(a.size)}
                                                    {signLabel(a) ? ` · ${signLabel(a)}` : ''}
                                                    {a.kind === 'sim' ? ' · runs in Xcode Simulator only' : ''}
                                                </small>
                                            </span>
                                            <span className="appsfbtns">
                                                <BusyButton className="btn sm" disabled={!!busy} busy={busy === `dl-${b.id}-${a.key}`} busyLabel="Preparing…" onClick={() => void download(b, a)}>
                                                    <Icon name="download" size={13} /> Download
                                                </BusyButton>
                                                {a.kind === 'apk' && (
                                                    <>
                                                        <BusyButton className="btn sm ghost" disabled={!!busy} busy={busy === `sh-${b.id}-${a.key}`} busyLabel="Making link…" onClick={() => void share(b, a, false)} title="A link for testers, works 7 days">
                                                            <Icon name="link" size={13} /> Test link
                                                        </BusyButton>
                                                        <BusyButton className="btn sm ghost" disabled={!!busy} onClick={() => void share(b, a, true)}>
                                                            <Icon name="chat" size={13} /> WhatsApp
                                                        </BusyButton>
                                                        {pub ? (
                                                            <span className="xspill good">
                                                                <Icon name="check" size={12} /> Published
                                                            </span>
                                                        ) : (
                                                            <BusyButton
                                                                className="btn sm primary"
                                                                disabled={!!busy && busy !== 'pub'}
                                                                busy={busy === 'pub'}
                                                                busyLabel="Publishing…"
                                                                onClick={() =>
                                                                    (a.signing !== 'debug' || window.confirm('This is a debug-signed test build. Clients will have to uninstall it before installing a signed one later. Publish anyway?')) &&
                                                                    void act('pub', () => request('/api/apps/publish', { method: 'POST', body: { buildId: b.id, key: a.key } }), 'Published. Clients can now get the Android app from Vinner.')
                                                                }
                                                            >
                                                                Publish
                                                            </BusyButton>
                                                        )}
                                                    </>
                                                )}
                                            </span>
                                        </div>
                                    ))}
                                    <div className="appsbf">
                                        {b.webUrl && (
                                            <a className="btn sm ghost" href={b.webUrl} target="_blank" rel="noopener noreferrer">
                                                <Icon name="external" size={13} /> Build log
                                            </a>
                                        )}
                                        {(b.status === 'queued' || b.status === 'running') && (
                                            <BusyButton className="btn sm ghost danger" disabled={!!busy} busy={busy === 'cancel'} busyLabel="Cancelling…" onClick={() => void act('cancel', () => request('/api/apps/cancel', { method: 'POST', body: { id: b.id } }), 'Cancelling…')}>
                                                Cancel
                                            </BusyButton>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </section>

            {/* 6. Signing and notes */}
            <section className="card xscard">
                <CardHead icon={<span className="appic"><Icon name="lock" size={18} /></span>} title="Signing and publishing" sub="Optional at first: test builds work without it." />
                <details className="xsdetails">
                    <summary>Android signing key (for updates and Google Play)</summary>
                    <div>
                        <ol className="xssteps">
                            <li>
                                <span>
                                    On your Mac, once: <Code text="bash mobile/scripts/make-keystore.sh" onCopied={() => notify('Copied')} /> Keep the file and password safe: every update must use the same key.
                                </span>
                            </li>
                            <li>
                                <span>
                                    Add repository secrets (GitHub: Settings → Secrets and variables → Actions): <Code text="ANDROID_KEYSTORE_BASE64" onCopied={() => notify('Copied')} /> <Code text="ANDROID_KEYSTORE_PASSWORD" onCopied={() => notify('Copied')} /> <Code text="ANDROID_KEY_ALIAS" onCopied={() => notify('Copied')} />
                                </span>
                            </li>
                            <li>
                                <span>The next build is signed. Google Play: a developer account (one-time $25), then upload the AAB in Play Console.</span>
                            </li>
                        </ol>
                    </div>
                </details>
                <details className="xsdetails">
                    <summary>iPhone signing (TestFlight and App Store)</summary>
                    <div>
                        <ol className="xssteps">
                            <li>
                                <span>An Apple Developer account ($99 a year). In it, register the app id ({s.appId}), make an <b>Apple Distribution</b> certificate (.p12) and an App Store provisioning profile.</span>
                            </li>
                            <li>
                                <span>
                                    Add secrets: <Code text="IOS_CERT_P12_BASE64" onCopied={() => notify('Copied')} /> <Code text="IOS_CERT_PASSWORD" onCopied={() => notify('Copied')} /> <Code text="IOS_PROFILE_BASE64" onCopied={() => notify('Copied')} /> <Code text="IOS_TEAM_ID" onCopied={() => notify('Copied')} />
                                </span>
                            </li>
                            <li>
                                <span>Build, download the .ipa and upload it with Apple's Transporter app. Invite testers in TestFlight, then paste the TestFlight or App Store link under “Published”.</span>
                            </li>
                        </ol>
                        <small className="muted">Apple reviews apps that mostly show a website strictly. Vinner's live calls, workout logging and phone features help, but approval isn't guaranteed. TestFlight works for up to 10,000 testers without a full review.</small>
                    </div>
                </details>
                <Callout tone="muted" icon="bell">
                    In the apps, calls ring while Vinner is open. Ringing when the app is closed needs phone push messages (Firebase for Android, Apple push for iPhone). That isn't included yet.
                </Callout>
            </section>
        </div>
    );
};

const AppDetails = ({ s, publicUrl, onSave, busy }: { s: AppSettings; publicUrl: string; onSave: (p: Partial<AppSettings>) => void; busy: boolean }) => {
    const [f, setF] = useState({ name: s.name, appId: s.appId, url: s.url || publicUrl, version: s.version });
    useEffect(() => setF({ name: s.name, appId: s.appId, url: s.url || publicUrl, version: s.version }), [s.name, s.appId, s.url, s.version, publicUrl]);
    const dirty = f.name !== s.name || f.appId !== s.appId || f.url !== s.url || f.version !== s.version;
    const bump = (i: number) => {
        const p = f.version.split('.').map((x) => parseInt(x, 10) || 0);
        while (p.length < 3) p.push(0);
        p[i] += 1;
        for (let k = i + 1; k < p.length; k++) p[k] = 0;
        setF({ ...f, version: p.join('.') });
    };
    return (
        <section className="card xscard">
            <CardHead icon={<span className="appic"><Icon name="edit" size={18} /></span>} title="App details" sub="Shown on the phone and in the stores." />
            <div className="appsform">
                <label>
                    <span>App name (under the icon)</span>
                    <input className="input" maxLength={30} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
                </label>
                <label>
                    <span>Version</span>
                    <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                        <input className="input" value={f.version} onChange={(e) => setF({ ...f, version: e.target.value })} />
                        <button type="button" className="btn sm ghost" onClick={() => bump(2)} title="Small fix: 1.0.0 → 1.0.1">
                            +fix
                        </button>
                        <button type="button" className="btn sm ghost" onClick={() => bump(1)} title="New features: 1.0.0 → 1.1.0">
                            +new
                        </button>
                    </span>
                </label>
                <label className="wide">
                    <span>Web address the app opens</span>
                    <input className="input" inputMode="url" placeholder="https://vinner.club" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} />
                </label>
                <label className="wide">
                    <span>App id</span>
                    <input className="input" value={f.appId} onChange={(e) => setF({ ...f, appId: e.target.value })} />
                    <small className="muted">Like club.vinner.app. The stores know the app by this. Don't change it after the first publish.</small>
                </label>
            </div>
            <div className="xsfoot">
                <span className="muted" style={{ fontSize: 12.5 }}>Icon and splash: the Vinner logo (mobile/assets).</span>
                <span className="sp" />
                <BusyButton className="btn sm primary" disabled={!dirty} busy={busy} busyLabel="Saving…" onClick={() => onSave(f)}>
                    Save
                </BusyButton>
            </div>
        </section>
    );
};

const Published = ({ s, url, onUnpublish, onIos }: { s: AppSettings; url: string; onUnpublish: () => void; onIos: (l: string) => void }) => {
    const { notify } = useStore();
    const [ios, setIos] = useState(s.iosLink);
    useEffect(() => setIos(s.iosLink), [s.iosLink]);
    const p = s.published;
    return (
        <section className={`card xscard${p ? ' on' : ''}`}>
            <CardHead
                icon={<span className="appic"><Icon name="megaphone" size={18} /></span>}
                title="Published for clients"
                sub="Shown as “Get the app” on the About page and in clients' profiles."
                status={p || s.iosLink ? 'Live' : 'Nothing yet'}
                tone={p || s.iosLink ? 'good' : 'muted'}
            />
            <div className="appspub">
                <div>
                    <b>Android</b>
                    {p ? (
                        <>
                            <small>
                                {p.version} ({p.build}) · {mb(p.size)}
                                {p.signing === 'debug' ? ' · test build' : ''} · since {fmtDay(p.at)}
                            </small>
                            <span className="row" style={{ gap: 6 }}>
                                <Code text={url} onCopied={() => notify('Download link copied')} />
                                <button className="btn sm ghost danger" onClick={onUnpublish}>
                                    Unpublish
                                </button>
                            </span>
                        </>
                    ) : (
                        <small>Build an Android APK below, then press Publish on it.</small>
                    )}
                </div>
                <div>
                    <b>iPhone</b>
                    <small>Paste the TestFlight or App Store link once the app is there.</small>
                    <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                        <input className="input" inputMode="url" placeholder="https://testflight.apple.com/join/…" value={ios} onChange={(e) => setIos(e.target.value)} />
                        <button className="btn sm" disabled={ios === s.iosLink} onClick={() => onIos(ios.trim())}>
                            Save
                        </button>
                    </span>
                </div>
            </div>
        </section>
    );
};

const appsCss = `
.apps .xscard{margin-bottom:14px}
.appsintro{margin:0 0 14px;font-size:14px;max-width:720px}
.appic{width:42px;height:42px;border-radius:12px;display:grid;place-items:center;background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--accent)}
.appic.hot{background:linear-gradient(135deg,#FF4A1C,#FFB224);color:#0B1122}
.appsrepo{display:flex;align-items:center;gap:8px;padding:10px 12px;border-radius:12px;background:color-mix(in srgb,var(--good) 9%,transparent);font-size:13.5px}
.appsrepo>svg{color:var(--good);flex:none}
.appsrepo>span{flex:1;min-width:0;overflow-wrap:anywhere}
.appsform{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.appsform label{display:flex;flex-direction:column;gap:5px;font-size:13px;font-weight:650}
.appsform label.wide{grid-column:1/-1}
.appsform small{font-weight:400;font-size:12px}
.appsplat{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}
.appsopt{display:flex;gap:10px;align-items:flex-start;padding:12px 14px;border-radius:14px;border:1.5px solid var(--line);cursor:pointer;transition:border-color .15s,background .15s}
.appsopt.on{border-color:var(--accent);background:color-mix(in srgb,var(--accent) 6%,transparent)}
.appsopt input{width:18px;height:18px;margin-top:2px;accent-color:var(--accent);flex:none}
.appsopt>span{display:flex;flex-direction:column;gap:3px}
.appsopt b{font-size:14px}
.appsopt small{font-size:12.5px;color:var(--muted);line-height:1.4}
.appsopt em{font-style:normal;font-size:11.5px;font-weight:700;color:var(--muted)}
.appspub{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.appspub>div{display:flex;flex-direction:column;gap:6px;padding:12px 14px;border-radius:14px;background:var(--line2);min-width:0}
.appspub small{font-size:12.5px;color:var(--muted)}
.appsbuilds{display:flex;flex-direction:column;gap:10px}
.appsbuild{display:flex;flex-direction:column;gap:10px;padding:14px 16px;border-radius:16px!important;border-left:4px solid var(--line)!important}
.appsbuild:hover{transform:none!important}
.appsbuild.success{border-left-color:var(--good)!important}.appsbuild.failed{border-left-color:var(--bad)!important}.appsbuild.running,.appsbuild.queued{border-left-color:#F59E0B!important}
.appsbh{display:flex;align-items:flex-start;gap:10px}
.appsbh>div{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}
.appsbh b{font-size:16px}
.appsbh small{font-size:12.5px;color:var(--muted)}
.appsbh .xspill{display:inline-flex;align-items:center;gap:6px}
.appsspin{width:11px;height:11px;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;animation:lbSpin .8s linear infinite}
.appsjobs{display:flex;gap:6px;flex-wrap:wrap}
.appsjob{font-size:12px;padding:3px 9px;border-radius:99px;background:var(--line2)}
.appsjob.success{color:var(--good)}.appsjob.failed{color:var(--bad)}
.appsfile{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 12px;border-radius:12px;background:var(--line2)}
.appsfic{width:32px;height:32px;border-radius:10px;display:grid;place-items:center;background:var(--surface);color:var(--accent);flex:none}
.appsftx{display:flex;flex-direction:column;flex:1;min-width:160px}
.appsftx b{font-size:14px}
.appsftx small{font-size:12px;color:var(--muted)}
.appsfbtns{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.appsbf{display:flex;gap:6px}
.appsbf:empty{display:none}
@keyframes lbSpin{to{transform:rotate(360deg)}}
@media (max-width:640px){.appsform,.appspub{grid-template-columns:1fr}.appsfbtns{width:100%}}
`;
