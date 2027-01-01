// Phone apps (technical admin): starts a build of the Android / iPhone apps on GitHub Actions or GitLab CI,
// follows it, and hands out the finished files. The apps are a full-screen web view of this same Vinner site,
// so they talk to this server like the website does. Nothing is built on this server itself.
//
// Settings (environment):
//   GitHub (recommended, can also build iPhone apps on its free macOS runners):
//     VINNER_GITHUB_REPO   owner/repo with .github/workflows/vinner-apps.yml
//     VINNER_GITHUB_TOKEN  fine-grained token for that repo: Actions read and write, Contents read
//     VINNER_GITHUB_REF    branch (default main)
//   GitLab:
//     VINNER_GITLAB_PROJECT  project id or path (group/project), with .gitlab-ci.yml
//     VINNER_GITLAB_TOKEN    token with the api scope
//     VINNER_GITLAB_URL      default https://gitlab.com;  VINNER_GITLAB_REF  default main
//
// Data: hx_meta app_settings, app_builds (newest first, last 30).
import zlib from 'node:zlib';

const WORKFLOW = 'vinner-apps.yml';
const PLATFORMS = ['android-apk', 'android-aab', 'ios'];
const DONE = new Set(['success', 'failed', 'cancelled']);
const KIND_EXT = { apk: '.apk', aab: '.aab', ipa: '.ipa', sim: '-simulator.zip' };
const MIME = { apk: 'application/vnd.android.package-archive', aab: 'application/octet-stream', ipa: 'application/octet-stream', sim: 'application/zip' };
export const DEFAULT_APP = { name: 'Vinner', appId: 'club.vinner.app', url: '', version: '1.0.0', build: 0, published: null, iosLink: '' };

/** Reads one file out of a .zip (stored or deflated entries). pick(name) chooses the entry. */
export const unzipPick = (buf, pick) => {
    const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
    let eocd = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--)
        if (b.readUInt32LE(i) === 0x06054b50) {
            eocd = i;
            break;
        }
    if (eocd < 0) throw new Error('Not a zip file');
    const count = b.readUInt16LE(eocd + 10);
    let p = b.readUInt32LE(eocd + 16);
    for (let n = 0; n < count && p + 46 <= b.length; n++) {
        if (b.readUInt32LE(p) !== 0x02014b50) break;
        const method = b.readUInt16LE(p + 10);
        const csize = b.readUInt32LE(p + 20);
        const nlen = b.readUInt16LE(p + 28);
        const xlen = b.readUInt16LE(p + 30);
        const clen = b.readUInt16LE(p + 32);
        const off = b.readUInt32LE(p + 42);
        const name = b.toString('utf8', p + 46, p + 46 + nlen);
        p += 46 + nlen + xlen + clen;
        if (name.endsWith('/') || !pick(name)) continue;
        const lnl = b.readUInt16LE(off + 26);
        const lxl = b.readUInt16LE(off + 28);
        const start = off + 30 + lnl + lxl;
        const raw = b.subarray(start, start + csize);
        const data = method === 0 ? Buffer.from(raw) : method === 8 ? zlib.inflateRawSync(raw) : null;
        if (!data) throw new Error(`Unsupported zip compression (${method})`);
        return { name: name.split('/').pop(), data };
    }
    return null;
};

/** "vinner-android-apk-signed" -> { kind: 'apk', signing: 'signed' } */
export const artifactKind = (name) => {
    const n = String(name).toLowerCase();
    const kind = n.includes('android-apk') ? 'apk' : n.includes('android-aab') ? 'aab' : n.includes('ios-ipa') ? 'ipa' : n.includes('ios-sim') ? 'sim' : null;
    const signing = /-signed\b/.test(n) ? 'signed' : /-debug\b/.test(n) ? 'debug' : /-unsigned\b/.test(n) ? 'unsigned' : null;
    return { kind, signing };
};

export function createAppBuilds({ store, env = {}, log = console, fetch: f = globalThis.fetch }) {
    const gh = env.VINNER_GITHUB_REPO && env.VINNER_GITHUB_TOKEN ? { repo: String(env.VINNER_GITHUB_REPO).trim(), token: env.VINNER_GITHUB_TOKEN, ref: env.VINNER_GITHUB_REF || 'main' } : null;
    const gl =
        !gh && env.VINNER_GITLAB_PROJECT && env.VINNER_GITLAB_TOKEN
            ? {
                base: `${String(env.VINNER_GITLAB_URL || 'https://gitlab.com').replace(/\/+$/, '')}/api/v4`,
                web: String(env.VINNER_GITLAB_URL || 'https://gitlab.com').replace(/\/+$/, ''),
                project: encodeURIComponent(String(env.VINNER_GITLAB_PROJECT).trim()),
                path: String(env.VINNER_GITLAB_PROJECT).trim(),
                token: env.VINNER_GITLAB_TOKEN,
                ref: env.VINNER_GITLAB_REF || 'main',
            }
            : null;
    const provider = gh ? 'github' : gl ? 'gitlab' : null;
    const missing = provider ? [] : ['VINNER_GITHUB_REPO', 'VINNER_GITHUB_TOKEN'];

    const api = async (url, opts = {}) => {
        const headers = gh
            ? { authorization: `Bearer ${gh.token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'Vinner' }
            : { 'private-token': gl.token, 'user-agent': 'Vinner' };
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), opts.timeout ?? 15000);
        try {
            const r = await f(url, { method: opts.method || 'GET', headers: { ...headers, ...(opts.body ? { 'content-type': 'application/json' } : {}) }, body: opts.body ? JSON.stringify(opts.body) : undefined, signal: ctl.signal });
            if (opts.raw) return r;
            const text = await r.text();
            let j = null;
            try {
                j = text ? JSON.parse(text) : null;
            } catch {
                j = null;
            }
            if (!r.ok) {
                const msg = j?.message || j?.error || text.slice(0, 200) || r.statusText;
                const e = new Error(r.status === 401 || r.status === 403 ? `The build service refused the token (${r.status}): ${msg}` : r.status === 404 ? `Not found (404): ${msg}. Check the repository name and that the workflow file is on the ${gh ? gh.ref : gl.ref} branch.` : `Build service error ${r.status}: ${msg}`);
                e.status = r.status;
                throw e;
            }
            return j;
        } finally {
            clearTimeout(t);
        }
    };
    const GH = (p) => `https://api.github.com/repos/${gh.repo}${p}`;
    const GL = (p) => `${gl.base}/projects/${gl.project}${p}`;

    // ---- stored data
    const readJson = async (k, d) => {
        try {
            return JSON.parse((await store.getMeta(k)) || 'null') ?? d;
        } catch {
            return d;
        }
    };
    const settings = async () => {
        const s = { ...DEFAULT_APP, url: String(env.VINNER_PUBLIC_URL || '').replace(/\/+$/, ''), ...(await readJson('app_settings', {})) };
        return s;
    };
    const saveSettings = (s) => store.setMeta('app_settings', JSON.stringify(s));
    const builds = async () => {
        const v = await readJson('app_builds', []);
        return Array.isArray(v) ? v : [];
    };
    let writing = Promise.resolve();
    const updateBuilds = (fn) => {
        const next = writing.then(async () => {
            const list = fn(await builds());
            await store.setMeta('app_builds', JSON.stringify(list.slice(0, 30)));
            return list;
        });
        writing = next.catch(() => null);
        return next;
    };
    const patchBuild = (id, patch) => updateBuilds((l) => l.map((b) => (b.id === id ? { ...b, ...patch } : b)));

    // ---- connection check (cached 5 min)
    let check = { at: 0, value: null };
    const connection = async (force = false) => {
        if (!provider) return { ok: false, error: 'Not set up' };
        if (!force && check.value && Date.now() - check.at < 300000) return check.value;
        let value;
        try {
            if (gh) {
                const r = await api(GH(''));
                let workflow = true;
                try {
                    await api(GH(`/actions/workflows/${WORKFLOW}`));
                } catch {
                    workflow = false;
                }
                value = { ok: workflow, repo: r.full_name, private: !!r.private, web: r.html_url, branch: gh.ref, workflow, error: workflow ? '' : `.github/workflows/${WORKFLOW} isn't in the repository yet. Push the code first.` };
            } else {
                const r = await api(GL(''));
                value = { ok: true, repo: r.path_with_namespace, private: r.visibility !== 'public', web: r.web_url, branch: gl.ref, workflow: true, error: '' };
            }
        } catch (e) {
            value = { ok: false, error: e.message };
        }
        check = { at: Date.now(), value };
        return value;
    };

    // ---- start a build
    const start = async ({ platforms, notes, by }) => {
        if (!provider) throw Object.assign(new Error('Connect a build service first (see the setup steps).'), { status: 400 });
        const want = [...new Set((platforms || []).filter((p) => PLATFORMS.includes(p)))];
        if (!want.length) throw Object.assign(new Error('Pick at least one app to build.'), { status: 400 });
        const s = await settings();
        if (!/^https:\/\/[^\s/]+/.test(s.url)) throw Object.assign(new Error('Set the web address the app opens (https) in App details first.'), { status: 400 });
        const list = await builds();
        const today = list.filter((b) => Date.now() - Date.parse(b.at) < 864e5).length;
        if (today >= 20) throw Object.assign(new Error('That is 20 builds today. Try again tomorrow.'), { status: 429 });
        if (list.some((b) => !DONE.has(b.status) && Date.now() - Date.parse(b.at) < 3600e3)) throw Object.assign(new Error('A build is still running. Wait for it, or cancel it.'), { status: 409 });
        const build = (s.build || 0) + 1;
        await saveSettings({ ...s, build });
        const id = `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
        const rec = { id, at: new Date().toISOString(), by, provider, platforms: want, name: s.name, appId: s.appId, url: s.url, version: s.version, build, notes: String(notes || '').slice(0, 200), status: 'queued', jobs: [], artifacts: [] };
        const inputs = { build_id: id, app_url: s.url, app_name: s.name, app_id: s.appId, version: s.version, build_number: String(build), platforms: want.join(',') };
        try {
            if (gh) {
                await api(GH(`/actions/workflows/${WORKFLOW}/dispatches`), { method: 'POST', body: { ref: gh.ref, inputs } });
            } else {
                const vars = { VINNER_APP_BUILD_ID: id, VINNER_APP_URL: s.url, VINNER_APP_NAME: s.name, VINNER_APP_ID: s.appId, VINNER_APP_VERSION: s.version, VINNER_APP_BUILD: String(build), VINNER_APP_PLATFORMS: want.join(',') };
                const p = await api(GL('/pipeline'), { method: 'POST', body: { ref: gl.ref, variables: Object.entries(vars).map(([key, value]) => ({ key, value })) } });
                rec.runId = p.id;
                rec.webUrl = p.web_url;
            }
        } catch (e) {
            await saveSettings({ ...s, build: s.build || 0 }); // the number wasn't used
            throw Object.assign(new Error(`Couldn't start the build: ${e.message}`), { status: 502 });
        }
        await updateBuilds((l) => [rec, ...l]);
        return rec;
    };

    // ---- follow a build
    const ghState = (status, conclusion) =>
        status !== 'completed' ? (status === 'in_progress' ? 'running' : 'queued') : conclusion === 'success' ? 'success' : conclusion === 'cancelled' ? 'cancelled' : 'failed';
    const glState = (s) => ({ success: 'success', failed: 'failed', canceled: 'cancelled', canceling: 'running', skipped: 'failed', running: 'running' })[s] || 'queued';

    const refreshOne = async (b) => {
        const patch = { checkedAt: Date.now() };
        if (gh) {
            if (!b.runId) {
                const r = await api(GH(`/actions/workflows/${WORKFLOW}/runs?event=workflow_dispatch&per_page=20`));
                const run = (r?.workflow_runs ?? []).find((x) => String(x.display_title || x.name || '').includes(b.id));
                if (!run) {
                    if (Date.now() - Date.parse(b.at) > 180000) Object.assign(patch, { status: 'failed', error: "The build didn't start. Check the workflow file is on the branch and Actions are turned on.", finishedAt: new Date().toISOString() });
                    return patchBuild(b.id, patch);
                }
                patch.runId = run.id;
                patch.webUrl = run.html_url;
            }
            const runId = patch.runId ?? b.runId;
            const run = await api(GH(`/actions/runs/${runId}`));
            patch.status = ghState(run.status, run.conclusion);
            patch.webUrl = run.html_url;
            if (run.head_sha) patch.commit = run.head_sha;
            const jobs = await api(GH(`/actions/runs/${runId}/jobs`));
            patch.jobs = (jobs?.jobs ?? []).map((j) => ({ name: j.name, status: ghState(j.status, j.conclusion), startedAt: j.started_at, finishedAt: j.completed_at }));
            if (run.status === 'completed') {
                const a = await api(GH(`/actions/runs/${runId}/artifacts`));
                patch.artifacts = (a?.artifacts ?? [])
                    .filter((x) => !x.expired)
                    .map((x) => ({ key: String(x.id), name: x.name, size: x.size_in_bytes, ...artifactKind(x.name), expiresAt: x.expires_at }))
                    .filter((x) => x.kind);
                // A partly successful run (Android done, iPhone failed) still has files to download
                if (patch.status === 'failed' && patch.artifacts.length) patch.status = 'success';
                patch.partial = patch.jobs.some((j) => j.status === 'failed');
                patch.finishedAt = run.updated_at;
            }
        } else {
            const p = await api(GL(`/pipelines/${b.runId}`));
            patch.status = glState(p.status);
            patch.webUrl = p.web_url;
            const jobs = await api(GL(`/pipelines/${b.runId}/jobs?per_page=50`));
            patch.jobs = (jobs ?? []).map((j) => ({ name: j.name, status: glState(j.status), startedAt: j.started_at, finishedAt: j.finished_at, id: j.id }));
            if (DONE.has(patch.status) || (jobs ?? []).every((j) => ['success', 'failed', 'canceled', 'skipped'].includes(j.status))) {
                const arts = [];
                for (const j of jobs ?? []) {
                    if (j.status !== 'success' || !j.artifacts_file) continue;
                    const kinds = j.name.includes('android') ? b.platforms.filter((x) => x.startsWith('android')).map((x) => (x === 'android-apk' ? 'apk' : 'aab')) : ['ios'];
                    for (const k of kinds) arts.push({ key: `${j.id}:${k}`, name: `${j.name} (${k === 'ios' ? 'iPhone' : k.toUpperCase()})`, size: j.artifacts_file.size, kind: k === 'ios' ? 'ios' : k, signing: null });
                }
                patch.artifacts = arts;
                if (patch.status === 'failed' && arts.length) patch.status = 'success';
                patch.partial = patch.jobs.some((j) => j.status === 'failed');
                patch.finishedAt = p.finished_at || p.updated_at;
            }
        }
        return patchBuild(b.id, patch);
    };
    /** Called by the workflow's last job while its run is still in progress: checks the run is this build's and reads its artifacts early. */
    const announce = async ({ buildId, runId }) => {
        if (!gh) throw Object.assign(new Error('Build notifications need the GitHub build service.'), { status: 501 });
        const b = (await builds()).find((x) => x.id === buildId);
        if (!b) throw Object.assign(new Error('Unknown build.'), { status: 404 });
        const rid = String(runId ?? '').trim();
        if (!/^\d{1,15}$/.test(rid)) throw Object.assign(new Error('Bad run id.'), { status: 400 });
        const run = await api(GH(`/actions/runs/${rid}`));
        if (!String(run?.path ?? '').includes(WORKFLOW) || !String(run?.display_title || run?.name || '').includes(buildId)) throw Object.assign(new Error('That run does not belong to this build.'), { status: 403 });
        const a = await api(GH(`/actions/runs/${rid}/artifacts`));
        const artifacts = (a?.artifacts ?? [])
            .filter((x) => !x.expired)
            .map((x) => ({ key: String(x.id), name: x.name, size: x.size_in_bytes, ...artifactKind(x.name), expiresAt: x.expires_at }))
            .filter((x) => x.kind);
        await patchBuild(buildId, { runId: rid, webUrl: run.html_url, commit: run.head_sha || b.commit, artifacts, announcedAt: new Date().toISOString() });
        return (await builds()).find((x) => x.id === buildId);
    }; const refresh = async () => {
        const list = await builds();
        const live = list.filter((b) => !DONE.has(b.status) && Date.now() - (b.checkedAt || 0) > 8000 && Date.now() - Date.parse(b.at) < 6 * 3600e3);
        for (const b of live.slice(0, 3))
            try {
                await refreshOne(b);
            } catch (e) {
                log.warn?.(`[vinner] app build ${b.id}: ${e.message}`);
                await patchBuild(b.id, { checkedAt: Date.now(), lastError: e.message });
            }
        // Older than 6 hours and still "running": give up
        const stale = list.filter((b) => !DONE.has(b.status) && Date.now() - Date.parse(b.at) >= 6 * 3600e3);
        for (const b of stale) await patchBuild(b.id, { status: 'failed', error: 'No answer from the build service for 6 hours.' });
        return builds();
    };
    const cancel = async (id) => {
        const b = (await builds()).find((x) => x.id === id);
        if (!b) throw Object.assign(new Error('Build not found'), { status: 404 });
        if (DONE.has(b.status)) return b;
        if (b.runId) await api(gh ? GH(`/actions/runs/${b.runId}/cancel`) : GL(`/pipelines/${b.runId}/cancel`), { method: 'POST' });
        await patchBuild(id, { status: b.runId ? 'running' : 'cancelled', cancelRequested: true });
        return b;
    };

    // ---- files (cached in memory: a few recent downloads)
    const cache = new Map();
    const fetchZip = async (b, a) => {
        let r;
        if (gh) r = await api(GH(`/actions/artifacts/${a.key}/zip`), { raw: true, timeout: 120000 });
        else r = await api(GL(`/jobs/${String(a.key).split(':')[0]}/artifacts`), { raw: true, timeout: 120000 });
        if (!r.ok) throw Object.assign(new Error(r.status === 410 ? 'This download has expired (builds are kept 90 days). Build again.' : `Couldn't fetch the file (${r.status}).`), { status: 502 });
        return Buffer.from(await r.arrayBuffer());
    };
    /** The installable file of one build: { data, name, type }. */
    const file = async (buildId, key) => {
        const b = (await builds()).find((x) => x.id === buildId);
        const a = b?.artifacts?.find((x) => x.key === key);
        if (!b || !a) throw Object.assign(new Error('That file is not available.'), { status: 404 });
        const ck = `${buildId}/${key}`;
        if (cache.has(ck)) return cache.get(ck);
        const zip = await fetchZip(b, a);
        const kinds = a.kind === 'ios' ? ['ipa', 'sim'] : [a.kind];
        let hit = null;
        for (const k of kinds) {
            hit = unzipPick(zip, (n) => n.toLowerCase().endsWith(KIND_EXT[k]));
            if (hit) {
                hit = { ...hit, type: MIME[k], kind: k };
                break;
            }
        }
        if (!hit) throw Object.assign(new Error('The build finished but the file is missing from it.'), { status: 502 });
        cache.set(ck, hit);
        while (cache.size > 4) cache.delete(cache.keys().next().value);
        return hit;
    };

    const publish = async ({ buildId, key, iosLink }) => {
        const s = await settings();
        const next = { ...s };
        if (buildId === null) next.published = null;
        else if (buildId) {
            const b = (await builds()).find((x) => x.id === buildId);
            const a = b?.artifacts?.find((x) => x.key === key && x.kind === 'apk');
            if (!b || !a) throw Object.assign(new Error('Pick a finished Android APK to publish.'), { status: 400 });
            next.published = { buildId, key, version: b.version, build: b.build, size: a.size, signing: a.signing, at: new Date().toISOString() };
        }
        if (iosLink !== undefined) {
            const l = String(iosLink || '').trim();
            if (l && !/^https:\/\/(apps\.apple\.com|testflight\.apple\.com)\//.test(l)) throw Object.assign(new Error('Use an App Store or TestFlight link (https://apps.apple.com/… or https://testflight.apple.com/…).'), { status: 400 });
            next.iosLink = l;
        }
        await saveSettings(next);
        return next;
    };

    /** What the About page and clients may know: the published Android app and the iPhone link. */
    const publicInfo = async () => {
        const s = await settings();
        return {
            android: s.published ? { version: s.published.version, build: s.published.build, size: s.published.size, url: '/api/apps/get/android' } : null,
            ios: s.iosLink ? { url: s.iosLink } : null,
        };
    };

    return {
        provider,
        missing,
        target: gh ? { repo: gh.repo, ref: gh.ref, web: `https://github.com/${gh.repo}` } : gl ? { repo: gl.path, ref: gl.ref, web: `${gl.web}/${gl.path}` } : null,
        settings,
        saveSettings: async (p) => {
            const s = await settings();
            const next = { ...s };
            if (p.name !== undefined) next.name = String(p.name).trim().slice(0, 30) || 'Vinner';
            if (p.appId !== undefined) {
                const v = String(p.appId).trim();
                if (!/^[a-zA-Z][\w]*(\.[a-zA-Z][\w]*){1,}$/.test(v)) throw Object.assign(new Error('App id should look like club.vinner.app'), { status: 400 });
                next.appId = v;
            }
            if (p.url !== undefined) {
                const v = String(p.url).trim().replace(/\/+$/, '');
                if (v && !/^https:\/\/[^\s/]+/.test(v)) throw Object.assign(new Error('The address must start with https://'), { status: 400 });
                next.url = v;
            }
            if (p.version !== undefined) {
                const v = String(p.version).trim();
                if (!/^\d+(\.\d+){0,3}$/.test(v)) throw Object.assign(new Error('Version should look like 1.0.0'), { status: 400 });
                next.version = v;
            }
            await saveSettings(next);
            return next;
        },
        connection,
        builds,
        refresh,
        start,
        cancel,
        file,
        publish,
        publicInfo,
        announce,
        patch: patchBuild,
    };
}
