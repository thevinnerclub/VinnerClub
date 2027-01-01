# Vinner phone apps

Android and iPhone apps that open the Vinner website full screen (a Capacitor 8 web view). They talk to the
same server, use the same sign-ins, and pick up every website change at once. You only build again to change
the name, icon, version or web address.

## Building from Vinner (recommended)

Sign in as the technical admin → **Settings → Phone apps**.

1. **Build service (once):** put this project on GitHub, create a fine-grained token for the repository
   (Actions: Read and write, Contents: Read-only), and set on the server:
   `VINNER_GITHUB_REPO=owner/repo`, `VINNER_GITHUB_TOKEN=…` (and `VINNER_GITHUB_REF` if not `main`).
   GitLab instead: `VINNER_GITLAB_PROJECT`, `VINNER_GITLAB_TOKEN` (api scope), optional `VINNER_GITLAB_URL`.
2. **App details:** name, app id (e.g. `club.vinner.app`, never change after publishing), the https web address,
   version.
3. **Build apps:** pick Android APK, Google Play bundle and/or iPhone. Vinner starts
   `.github/workflows/vinner-apps.yml` (or `.gitlab-ci.yml`), follows it, and lists the files.
4. **Hand out:** Download, a 7-day **Test link** / WhatsApp, or **Publish** an APK: clients then see
   "Get the Vinner app" on the About page and in their profile (`/api/apps/get/android`).
   For iPhone, paste the TestFlight or App Store link.

## Signing

| | Without | With |
|---|---|---|
| Android | debug-signed APK: installs, but each new build must be installed fresh | `bash scripts/make-keystore.sh` once, then secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (`ANDROID_KEY_PASSWORD`) → signed APK + AAB for Google Play |
| iPhone | Simulator build (.zip, Xcode Simulator only) | Apple Developer account ($99/year): secrets `IOS_CERT_P12_BASE64`, `IOS_CERT_PASSWORD`, `IOS_PROFILE_BASE64`, `IOS_TEAM_ID` (`IOS_EXPORT_METHOD`, default `app-store-connect`) → .ipa for TestFlight (upload with Transporter) |

Keep the Android keystore safe: updates must be signed with the same key.

## Building on your own Mac

Needs Node 22+, JDK 21 + Android Studio (Otter or newer) for Android, Xcode 26+ for iPhone.

```bash
cd mobile
npm install
VINNER_APP_URL=https://vinner.club VINNER_APP_VERSION=1.0.0 VINNER_APP_BUILD=1 npm run android   # → out/*.apk
VINNER_APP_URL=https://vinner.club npm run ios                                                 # → out/*.ipa or *-simulator.zip
npx cap open android   # or: npx cap open ios, to run on a phone from Android Studio / Xcode
```

## What works in the apps

- Everything on the website: sessions, live video calls (camera and microphone permissions are added),
  workout logging, payments, profile photos.
- Downloads (invoices, logos, posts, backups) open the phone's share sheet (save, WhatsApp, email).
- Not yet: ringing when the app is **closed**. That needs native push (Firebase / Apple push). While the
  app is open, calls ring as usual.

Files: `scripts/prepare.mjs` (config, native project, icons from `assets/`, permissions),
`scripts/build-android.sh`, `scripts/build-ios.sh`, `scripts/ios-signing.mjs`, `scripts/ci-linux-setup.sh` (GitLab).

## Email the app

- **By hand:** Settings > Apps > "Email the app" sends the latest Android APK as a download link (never attached: Gmail blocks .apk files) to the office address, or to one address Amit types. The link works for 30 days. It needs `VINNER_GITHUB_TOKEN` (so the server can fetch the file) and SMTP.
- **Automatically:** when an Android build succeeds, the `notify` job in `vinner-apps.yml` calls `POST /api/apps/built` and the office mailbox (`OFFICIAL_EMAIL`, else `SMTP_USER`) gets one email. Set the same random value (32+ characters) as `VINNER_BUILD_NOTIFY_SECRET` in Vercel and as a GitHub Actions secret of the same name. No SMTP details go to GitHub. Without the secret the job skips and the build is unaffected.
