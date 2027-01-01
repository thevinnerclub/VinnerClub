# Putting Vinner online

This guide takes Vinner from your laptop to a real web address that Navin and his clients can use.
It covers the **database (Neon)**, **hosting (Render or Vercel)**, the **video-call relay (Cloudflare or Metered)**,
and how to check everything from the admin's **System** page.

Prices and free allowances below were checked in December 2026. They change, so check each provider's pricing page.

---

## 1. Which setup to use

Vinner has three parts that must be online:

| Part | What it does | Where it can run |
|---|---|---|
| App + API | The pages, sign-in and saving data | Render, Railway, any Node host, or Vercel |
| Call setup (`/api/signal/*`) | Connects the two sides of a video call over plain HTTPS, stored in Neon (`hx_sig_*` tables) | Anywhere the API runs, **including Vercel** |
| Call server (`/signal`, optional) | The same job over a WebSocket. Only used when `VITE_SIGNAL_URL` is set | Render, Railway, any Node host. **Not Vercel** (no WebSockets) |
| Database | Clients, sessions, invoices, logs | Neon (Postgres) |

Plus a **TURN relay** for calls that can't connect directly (Cloudflare or Metered).

### Recommended: one Render service + Neon + Cloudflare TURN

```
 phones / laptops ──https──▶  Render: npm start  ──▶  Neon Postgres
                              (app + API + /signal)
          └──── video goes direct, or through Cloudflare TURN when blocked
```

* One service runs everything, so there's only one address and one set of settings.
* `render.yaml` in this folder sets it up for you.

### Other option: Vercel

Vercel serves the app and API. **Video calls work there with no extra host or setting**: with `VITE_SIGNAL_URL`
empty, the browser sends call setup messages to `/api/signal/send` and waits for answers with a long poll on
`/api/signal/poll` (up to 20 s per request). Messages wait in the Neon table `hx_sig_inbox` for two minutes.
Setup of a call can take up to about a second longer than with a WebSocket; the video itself still goes
browser to browser. Camera and microphone need HTTPS, which Vercel provides.

To use a separate WebSocket call server instead (Render or Railway running `npm start`), set `VITE_SIGNAL_URL`
to `wss://<that-host>/signal` at build time. `render.yaml` still describes that service.

**TURN:** no TURN relay is configured until you add one. With STUN only, calls between strict networks (some
office Wi-Fi, mobile data behind CGNAT) can fail to connect. Add Cloudflare TURN
(`VINNER_CLOUDFLARE_TURN_KEY_ID` as a normal variable, `VINNER_CLOUDFLARE_TURN_KEY_SECRET` as a sensitive one) or
Metered (`VINNER_METERED_APP` normal, `VINNER_METERED_API_KEY` sensitive) in the Vercel project; `server/turn.js`
already supports both (see section 3).

Note that Vercel's free **Hobby** plan is for personal, non-commercial use,
so a paid coaching business needs **Vercel Pro**.

---

## 2. Database: Neon

1. Sign up at **neon.com** and create a project, for example `vinner`.
   * Region: pick the one closest to Bengaluru (Singapore or Mumbai if offered).
   * Postgres version: the default is fine.
2. Open **Connect** on the project page.
   * Turn **Connection pooling** on (the host name then contains `-pooler`).
   * Copy the connection string. It looks like
     `postgresql://vinner_owner:...@ep-cool-name-123456-pooler.ap-southeast-1.aws.neon.tech/vinner?sslmode=require`
3. On your laptop, put it in `.env.local`:
   ```
   DATABASE_URL=postgresql://...
   ```
4. Create the tables and check the connection:
   ```
   npm run db:setup
   npm run db:check
   ```
5. Start the app (`npm run dev`). On first sign-in as Navin, Vinner asks what to put in the empty database:
   * **Move this browser's data** (keeps what you've entered while testing),
   * **Start fresh**, or
   * **Load the demo data**.
6. Back up any time with `npm run db:backup` (writes a JSON file to `backups/`).

**Free plan:** 1 GB of storage per project and 100 compute-hours a month. The database sleeps after 5 idle minutes
and wakes in under a second. See "Will the free plans be enough?" below.

---

## 3. Video-call relay (TURN)

Most calls connect directly between the two phones or laptops. Some can't: mobile data, office Wi-Fi and many
home broadband connections that share one public address (CGNAT). For those, a TURN server passes the video along.
Only those calls use it.

Set up **one** of these. Vinner's server fetches short-lived logins, and the keys never reach a browser.

### Option A: Cloudflare (recommended)

The first **1,000 GB a month is free**, then $0.05 per GB.

1. Sign up at **dash.cloudflare.com** (no website or domain needed).
2. Go to **Realtime → TURN Server** and **Create** a TURN key, named for example `vinner`.
3. Copy the **Key ID** and the **secret**. The secret is shown only once.
4. Add to `.env.local` (and later to your host's settings):
   ```
   VINNER_CLOUDFLARE_TURN_KEY_ID=2b9c5ee75e3a45f0...
   VINNER_CLOUDFLARE_TURN_KEY_SECRET=k1...
   ```

### Option B: Metered Open Relay

**20 GB a month free.** Fine for testing and a few clients.

1. Sign up at **metered.ca** and open the dashboard.
2. Note your app name (the part before `.metered.live`) and create or copy a **TURN API key**.
3. Add:
   ```
   VINNER_METERED_APP=vinner
   VINNER_METERED_API_KEY=...
   ```

If both are set, Vinner uses Cloudflare. The server asks for new logins every hour (Cloudflare) or every 10 minutes
(Metered). If the service can't be reached, it keeps using the last logins it got.

**Check it:** sign in as Navin, open **System**, and look at the **Video calls** card. "TURN relay" should say
Cloudflare or Metered, with `turn:` addresses under "Servers". Then go to **Settings → Video calls → Check call
connection**. It should say the TURN server is answering. Test once with the phone on mobile data.

(Own server instead? See `deploy/coturn/SETUP.md`.)

---

## 4. Hosting on Render (recommended)

1. Put the project on GitHub or GitLab (a private repository is fine).
   * Don't commit `.env.local`, `data/` or `backups/` (they're in `.gitignore`).
2. Sign up at **render.com** → **New → Blueprint** → pick the repository.
   Render reads `render.yaml` and creates a web service called `vinner`.
3. When asked, fill in the secret settings:
   | Setting | Value |
   |---|---|
   | `DATABASE_URL` | Neon connection string |
   | `VINNER_ADMIN_PASSWORD` | A strong new password for Navin |
   | `VINNER_TECH_PASSWORD` | A strong password for Amit (technical admin) |
   | `VINNER_CLOUDFLARE_TURN_KEY_ID` / `_SECRET` | From step 3 (or the Metered pair) |

   `VINNER_TOKEN_SECRET` is generated for you. `VITE_DATA_MODE=cloud` is already set.
4. Render builds (`npm install && npm run build`) and starts (`npm start`). After a few minutes the app is at
   `https://vinner.onrender.com` (or similar).
5. Optional: **Settings → Custom Domains** to use your own address, for example `vinner.club`.

**Plan:** Render's free plan stops the service after 15 minutes without visitors, and it takes about a minute to
start again. That's fine for trying it out, but the first client in the morning would wait, and the call server
restarts. Use a paid instance (Starter or above) once real clients use it. `render.yaml` uses `starter`; change
`plan: starter` to `plan: free` to try it free first.

**Updating:** push to the main branch and Render deploys by itself. For bigger changes, turn on maintenance mode
first (see section 6).

---

## 5. Hosting on Vercel (alternative)

Vercel runs the app and API (`api/index.js`). The call server needs a second, small service.

1. **Call server**: create a Render web service from the same repository, using `npm start` (same build).
   Note its address, for example `vinner-calls.onrender.com`.
2. **Vercel**: **Add New → Project** → import the repository. Vercel reads `vercel.json`.
3. In **Settings → Environment Variables** add:
   | Setting | Value |
   |---|---|
   | `DATABASE_URL` | Neon connection string |
   | `VINNER_ADMIN_PASSWORD` | Strong password |
   | `VINNER_TECH_PASSWORD` | Strong password for Amit |
   | `VINNER_TOKEN_SECRET` | Long random text (`openssl rand -hex 32`) |
   | `VINNER_CLOUDFLARE_TURN_KEY_ID` / `_SECRET` | TURN keys |
   | `VITE_DATA_MODE` | `cloud` |
   | `VITE_SIGNAL_URL` | `wss://vinner-calls.onrender.com/signal` |
4. **Deploy**. Vercel builds with `npm run build`.

Things to know:
* `VITE_...` settings are built into the app, so redeploy after changing them.
* The app checks for changes every 15 s while someone is using it (none in the background). Each check is one
  function call, which counts towards Vercel's monthly allowance (1 million on Hobby).
* On Vercel, the System page shows the call server as "elsewhere", since it runs on Render.

---

## 6. Roles and Settings

Three roles, highest first:

| Level | Sign-in | Who | Can |
|---|---|---|---|
| 1 | `navin` | Coach and admin | Everything: live sessions, clients, programs, payments, analytics and every Settings tab |
| 2 | `amit` | Technical admin | Analytics, Clients and every technical tab, always (starts on Analytics; no coaching pages) |
| 3 | each client | Client | Only their own data |

Amit's password: `VINNER_TECH_PASSWORD` on the server (`VITE_TECH_PASSWORD` in demo mode). Default `Amit@2026`, change it.
**Changing passwords.** Everyone can change their own password in the app (clients in My profile, Navin and Amit in
Settings > Team). A password changed in the app is saved as a salted hash in the database (`hx_meta` keys `pw_admin`
and `pw_tech`) and wins over the environment value; the environment value stays as the starting and recovery password.
Changing it signs out every other device. Other server instances notice the change within about 20 seconds. If a
password is lost, run `npm run db:reset-password -- admin` (or `tech`) to remove the saved one and use the environment
password again. Forgot-password codes are sent by email (needs SMTP; not tested live until `SMTP_PASS` is set). Navin's
code goes to the coach email in Settings, Amit's to `VINNER_TECH_EMAIL`. Amit can also reset a client or Navin by hand.

**Amit's sign-in needs `VINNER_TECH_EMAIL` and working `SMTP_*` settings.** After his password, a 6-digit code is emailed
to that address on every sign-in, and his session lasts a fixed 1 day. Without the address or SMTP he cannot sign in, so set
both before deploying. `VINNER_PUBLIC_URL` is also used for client invite links (Clients > Send invite link: a one-use link
valid 72 hours, temporary password sent separately) and for the password-reset link. The `hx_visits` table (guest visits for
Settings > Access) is created automatically when the server starts; `npm run db:setup` creates it too.

Each admin has fixed powers; neither can change the other's access. On Settings > Team each edits only their own title.

| Tab | Shows |
|---|---|
| Team | The three roles and what each can do; Amit edits titles and Navin's access |
| Performance | Real visitors: visits, time until usable, LCP, tap response (INP), layout jumps (CLS), by device; server answer times per request; latest browser errors |
| Usage | Relay traffic against the monthly budget, projection, estimated bill, direct (free) call data, app data sent, calls per day chart, every call with path, data, picture size and loss |
| Video quality | Smart / Best quality / Data saver, relay budget in GB, highest quality, "send only what's seen" |
| System | Maintenance mode, settings to fix, version, hosting, database, call servers, call alerts |
| Data | Data version and migrations, records per kind, download a backup, restore from a backup |

**Smart video quality:** direct calls cost nothing and stay at the highest quality. Calls through the relay step down
(720p, 540p, 480p, 360p, 240p) as the month's relay traffic heads past the budget. A small tile gets a small picture,
a hidden tab gets a tiny one, and phones on data saver send 360p or less. The rules reach every phone with its call
servers (`/api/ice`), within the hour.

**How usage is measured:** each device in a call reports its own connection every minute (WebRTC statistics), and
the server counts what it sends. Saved in one database row per month (`usage_YYYY-MM`).

**Maintenance mode**
* **Now**: clients see a "Back soon" screen with your message and can't save anything, so nothing is lost
  half-way. Navin keeps full access and sees a red bar while it's on.
* **Plan for later**: clients see a notice up to 48 hours before. It switches on at the start time by itself.
* **Lasts**: 15 minutes to 4 hours, or until you turn it off. It switches off by itself at the end.
* Clients' screens check every 30 seconds and go back to normal when it ends.

---

## 7. Will the free plans be enough? (20 video calls a day)

Assumptions: 20 one-to-one calls a day of about an hour each, which is about 600 calls a month.
Vinner sends video at up to 1.2 Mbit/s each way in a one-to-one call, so a call that goes through the relay
moves about **1.1 GB per hour in each direction**.

Usually 15 to 25 % of calls need the relay. With mostly mobile data or office Wi-Fi it can be more.

| Service | Free allowance | 20 calls a day needs | Enough? |
|---|---|---|---|
| **Metered TURN** | 20 GB/month (counts traffic in and out) | about 200 to 330 GB (90 to 150 relayed calls × ~2.2 GB) | **No.** Only about 9 relayed hour-long calls a month |
| **Cloudflare TURN** | 1,000 GB/month | about 100 to 165 GB (~1.1 GB per relayed call); 660 GB even if every call were relayed | **Yes, with room to spare** |
| **Neon** | 1 GB storage, 100 compute-hours | Data is tiny (a few MB). The database only wakes when something is saved (see below) | **Yes** on Render. Watch "Compute" in Neon's dashboard |
| **Render free** | Sleeps after 15 min idle | A call server that stays up | **No for real clients.** Use a paid instance |
| **Vercel Hobby** | 1 M function calls; non-commercial only | Each open screen checks for changes every 4 s | **No** for a paid business. Pro is needed |

Group classes use more, because Navin's video goes separately to each client: a class of 5 that needs the relay
uses about 5 times as much.

**Realistic cost for 20 calls a day:** Neon free + Cloudflare TURN free + one small paid Render instance.

---

### How Vinner keeps Neon and the server quiet

* **Change checks:** every 15 s while someone is using the app, every 5 s for a minute after something changed,
  every 60 s after 3 minutes without a tap, and **none while the tab or app is in the background** (it catches up
  when it comes back). Calls still ring at once: that goes through the call server.
* **Answered from memory:** every save goes through the Vinner server, so it knows when nothing has changed and
  answers those checks, sign-in checks, the coach details and the health check without asking the database.
  Neon sleeps after 5 idle minutes even with the app open on every phone, and wakes in under a second on the next save.
* **Safety net:** the server double-checks the database every 30 minutes (every 20 s on Vercel, where several
  copies run at once). Change it with `VINNER_QUIET_CHECK_SECONDS`.
* The System page's **Database** card shows "Kept quiet": the share of checks answered without the database.

Rough numbers for 6 clients plus Navin with the app open 2 hours a day each:
before, about 6,300 checks and 15,000 database queries a day, with Neon awake all day;
now, about 1,500 checks a day (fewer when screens sit idle), and database queries mostly only when something is saved.

### Session reminders

Navin gets a reminder before each session: 10 minutes before by default, or any of 5, 10, 15, 20, 30 and
60 minutes (Settings, General, Session reminders). Group classes get one reminder.
* **In the app:** a card with a chime and a bell with the notification list.
* **On his phone or laptop, even when Vinner is closed:** the server checks every 30 s and sends a Web Push alert
  (Navin turns alerts on per device in the same section). Needs an always-on server (Render, `npm start`).
  On Vercel only the in-app reminders work.

### Metrics (technical admin only)

Settings > Metrics shows sign-ins, active people (today, week, month), clients added, calls with total and average length, emails sent and failed, server errors and the database size, for 7, 30 or 90 days. Only the technical admin can open it (GET /api/metrics answers 403 to Navin and to clients). The numbers come from the activity log table `hx_audit` (kept 365 days); there is no separate events table. Run `npm run db:setup` once after updating to add the indexes it uses, and `npm run db:check` to list them and the events of the last 30 days.

## 9. Email checks and the approval list

- A client with a **Gmail** address (gmail.com or googlemail.com) confirms it with a 6-digit code sent to that address. The code works for 10 minutes and once, is stored hashed, locks after 5 wrong tries, and is limited to 1 per minute and 5 per hour per address.
- Any **other** address cannot get a code. It waits in **Clients > Email approvals**, where Navin or Amit presses Approve (this creates the login if the client has none and emails the username and a temporary password), Reject (blocks sign-in at once, also for a client who is already signed in) or Reopen.
- Existing clients are treated as verified. Run 
npm run db:access once to stamp them (safe to repeat).
- **VINNER_REQUIRE_VERIFIED** (default off): when `1` or `true`, pending clients are held back (non-Gmail cannot sign in until approved; unverified Gmail clients see only the code screen). Keep it off until SMTP_PASS works, because codes and credential emails need email sending. Do not set it in Vercel before that.
- Codes, reset codes and approval emails are untested live until SMTP_PASS is added (as a Sensitive variable).

## 8. Checklist before real clients

- [ ] `DATABASE_URL` set, and `npm run db:check` passes
- [ ] `VINNER_ADMIN_PASSWORD` changed from the default
- [ ] `VINNER_TOKEN_SECRET` set
- [ ] `VITE_DATA_MODE=cloud`
- [ ] TURN keys set, and the System page shows the provider
- [ ] Demo client logins replaced with real ones (Clients → client → Sign-in)
- [ ] System page shows nothing under "To fix before launch"
- [ ] A test call with one phone on mobile data
- [ ] `npm run db:backup` works, or Neon's restore points are on


## Google Calendar invites (optional)

Booked sessions go on Navin's Google Calendar with the client invited. One-time setup, about 10 minutes:

1. Go to https://console.cloud.google.com, create a project (e.g. "Vinner").
2. **APIs & Services > Library**: enable **Google Calendar API**.
3. **OAuth consent screen**: User type **External**, app name Vinner, your email. Scopes: add
   `.../auth/calendar.events` and, optionally, `.../auth/gmail.send` (only a fallback for emails and verification codes: the primary way
   to send is SMTP with a Gmail app password, see the `SMTP_*` variables). Add Navin's Gmail as a test user, then press **Publish app**
   (in "Testing" Google stops access after 7 days). Google shows "Google hasn't verified this app" once:
   Navin clicks **Advanced > Go to Vinner**. Verification is not needed for one coach.
4. **Credentials > Create credentials > OAuth client ID**, type **Web application**. Authorized redirect URIs:
   - `https://<your app address>/api/google/callback` (Render/Vercel)
   - `http://localhost:5173/api/google/callback` for local testing (add `https://localhost:5173/...` if you use HTTPS=1)
5. Put the client id and secret in the server settings (Render: Environment; locally: `.env`):
   ```
   VINNER_GOOGLE_CLIENT_ID=....apps.googleusercontent.com
   VINNER_GOOGLE_CLIENT_SECRET=...
   VINNER_PUBLIC_URL=https://<your app address>     # the address clients open; used in the event links
   VINNER_TIMEZONE=Asia/Kolkata                     # optional
   ```
6. Restart, sign in as Navin, **Settings > General > Google Calendar > Connect Google Calendar**.

Clients without an email, or who turned off "Calendar invites" in their profile, are not invited.


## Phone apps (optional)

On the server, for Settings → Phone apps:

| Setting | |
|---|---|
| `VINNER_GITHUB_REPO` | `owner/repo` of this project on GitHub |
| `VINNER_GITHUB_TOKEN` | fine-grained token, this repo only: Actions read and write, Contents read |
| `VINNER_GITHUB_REF` | branch, default `main` |
| or `VINNER_GITLAB_PROJECT`, `VINNER_GITLAB_TOKEN` (api), `VINNER_GITLAB_URL`, `VINNER_GITLAB_REF` | GitLab instead |

Signing secrets go in the GitHub repository (or GitLab CI/CD variables), not on the Vinner server: see `mobile/README.md`.
On Vercel, app downloads larger than about 4 MB can't pass through the function; host on Render for the download links.
