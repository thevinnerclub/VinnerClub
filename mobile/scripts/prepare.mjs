// Gets the native Android or iPhone project ready: writes capacitor.config.json from the build settings,
// adds the platform if it isn't there yet, makes the icons and splash, and adds camera / microphone access.
//
//   node scripts/prepare.mjs android|ios
//
// Settings come from the environment (the Vinner "Apps" tab passes them to the build):
//   HYBRIX_APP_URL      the Vinner web address the app opens (https), required
//   HYBRIX_APP_NAME     shown under the icon            (default Vinner)
//   HYBRIX_APP_ID       e.g. club.vinner.app; never change it after publishing
//   HYBRIX_APP_VERSION  e.g. 1.0.0
//   HYBRIX_APP_BUILD    a whole number, higher for every build (Android needs it for updates)
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const platform = process.argv[2];
if (platform !== 'android' && platform !== 'ios') {
    console.error('Usage: node scripts/prepare.mjs android|ios');
    process.exit(1);
}
const env = process.env;
const url = String(env.HYBRIX_APP_URL || '').trim().replace(/\/+$/, '');
const name = String(env.HYBRIX_APP_NAME || 'Vinner').trim().slice(0, 30);
const appId = String(env.HYBRIX_APP_ID || 'club.vinner.app').trim();
const version = String(env.HYBRIX_APP_VERSION || '1.0.0').trim();
const build = Math.max(1, parseInt(env.HYBRIX_APP_BUILD || '1', 10) || 1);

const fail = (m) => {
    console.error(`\n✖ ${m}\n`);
    process.exit(1);
};
if (!/^https:\/\/[^\s/]+/.test(url)) fail(`HYBRIX_APP_URL must be the https address of your Vinner site (got "${url || 'nothing'}"). Phones block camera and microphone on plain http.`);
if (!/^[a-zA-Z][\w]*(\.[a-zA-Z][\w]*){1,}$/.test(appId)) fail(`HYBRIX_APP_ID "${appId}" should look like club.vinner.app (letters, dots, no spaces).`);
if (!/^\d+(\.\d+){0,3}$/.test(version)) fail(`HYBRIX_APP_VERSION "${version}" should look like 1.0.0`);

const host = new URL(url).host;
const run = (cmd, opts = {}) => {
    console.log(`\n$ ${cmd}`);
    execSync(cmd, { cwd: root, stdio: 'inherit', ...opts });
};

// 1. Capacitor config: the app is a full-screen web view of the Vinner site
const config = {
    appId,
    appName: name,
    webDir: 'www',
    backgroundColor: '#0B1122',
    appendUserAgent: `VinnerApp/${version} (${platform})`,
    server: { url, cleartext: false, androidScheme: 'https', allowNavigation: [host] },
    android: { allowMixedContent: false, captureInput: true, webContentsDebuggingEnabled: false },
    ios: { contentInset: 'never', scrollEnabled: true, limitsNavigationsToAppBoundDomains: false },
    plugins: {
        SystemBars: { insetsHandling: 'native', initialViewportFitValueHint: 'cover', style: 'DARK' },
    },
};
writeFileSync(join(root, 'capacitor.config.json'), `${JSON.stringify(config, null, 2)}\n`);
console.log(`✔ capacitor.config.json: ${name} (${appId}) ${version} (${build}) → ${url}`);

// 2. Offline page, shown only if the site can't be reached when the app opens
mkdirSync(join(root, 'www'), { recursive: true });
writeFileSync(
    join(root, 'www', 'index.html'),
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${name}</title>
<style>html,body{margin:0;height:100%;background:#0B1122;color:#fff;font-family:system-ui,-apple-system,Roboto,sans-serif}main{min-height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center}h1{margin:0;font-size:24px;font-style:italic}p{margin:0;color:#AFBAD0;max-width:300px}button{margin-top:8px;border:0;border-radius:12px;padding:12px 22px;font:inherit;font-weight:700;background:linear-gradient(90deg,#FF4A1C,#FFB224);color:#0B1122}</style></head>
<body><main><h1>${name}</h1><p>Can't reach ${name} right now. Check your internet connection.</p><button onclick="location.href='${url}'">Try again</button></main></body></html>\n`,
);

// 3. The native project
const dir = join(root, platform);
if (!existsSync(dir)) run(`npx cap add ${platform}`);

// 4. Icons and splash from assets/ (non-fatal: the build still works with the default icon)
try {
    run(
        `npx @capacitor/assets generate --${platform} --iconBackgroundColor "#0B1122" --iconBackgroundColorDark "#0B1122" --splashBackgroundColor "#0B1122" --splashBackgroundColorDark "#0B1122"`,
    );
} catch {
    console.warn('⚠ Could not make the icons. The app will use the default icon.');
}

// 5. Camera, microphone and photo access for live sessions and profile photos
const patch = (file, f) => {
    const p = join(root, file);
    if (!existsSync(p)) return console.warn(`⚠ ${file} not found`);
    const before = readFileSync(p, 'utf8');
    const after = f(before);
    if (after !== before) writeFileSync(p, after);
    console.log(`✔ ${file}`);
};
if (platform === 'android') {
    patch('android/app/src/main/AndroidManifest.xml', (s) => {
        const perms = ['android.permission.INTERNET', 'android.permission.CAMERA', 'android.permission.RECORD_AUDIO', 'android.permission.MODIFY_AUDIO_SETTINGS', 'android.permission.WAKE_LOCK'];
        let add = perms.filter((x) => !s.includes(`"${x}"`)).map((x) => `    <uses-permission android:name="${x}" />`);
        for (const f of ['android.hardware.camera', 'android.hardware.microphone']) if (!s.includes(`"${f}"`)) add.push(`    <uses-feature android:name="${f}" android:required="false" />`);
        return add.length ? s.replace(/\n<\/manifest>/, `\n${add.join('\n')}\n</manifest>`) : s;
    });
    patch('android/app/build.gradle', (s) => s.replace(/versionCode\s+\d+/, `versionCode ${build}`).replace(/versionName\s+"[^"]*"/, `versionName "${version}"`));
} else {
    patch('ios/App/App/Info.plist', (s) => {
        const keys = {
            NSCameraUsageDescription: `${name} uses the camera for live sessions with your coach and for your profile photo.`,
            NSMicrophoneUsageDescription: `${name} uses the microphone so you can talk to your coach in live sessions.`,
            NSPhotoLibraryUsageDescription: `${name} lets you pick a profile photo.`,
            NSPhotoLibraryAddUsageDescription: `${name} can save pictures and documents you download.`,
        };
        let out = s;
        for (const [k, v] of Object.entries(keys)) if (!out.includes(`<key>${k}</key>`)) out = out.replace(/<dict>/, `<dict>\n\t<key>${k}</key>\n\t<string>${v}</string>`);
        return out;
    });
}

// 6. Copy the config and plugins into the native project
run(`npx cap sync ${platform}`);
console.log(`\n✔ ${platform} project ready.`);
