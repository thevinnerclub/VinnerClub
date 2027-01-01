# Vinner Training Portal

Online coaching portal for strength and conditioning, cross training and hybrid fitness.
The portal is owned and run by one admin, the coach **Navin**. Clients see only their own data and their coach.

## Run locally
```bash
npm install
npm run dev            # http://localhost:5173 (laptop only)
npm run dev:lan        # https on your Wi-Fi, for testing on a phone
```
`npm run dev:lan` prints a `Network: https://192.168.x.x:5173` address. Open it on the phone and accept the
certificate warning (it's a self-signed development certificate). Phones only allow the camera on https pages.

Other scripts: `npm run build` (production build in `dist/`), `npm start` (serve `dist/`, the API and call signaling on port 8080),
`npm run typecheck`, `npm run test:signal` (checks the signaling server).

## Backend and database (Neon)
The app now has a Node API (`server/`) that keeps everything in Postgres. It is built for **Neon**, and any Postgres works.

**Without a database** (now): `npm run dev` runs the API too and keeps the data in `data/Vinner-db.json` on your laptop.
Sign in as `navin` / `Vinner@2026`; the first time, the app asks what to start with (this browser's data, a fresh start
or the demo data). From then on every device that opens the app sees the same data.

**With Neon** (later):
1. In the Neon console create a project (region close to your clients, e.g. Singapore `ap-southeast-1`) and a database `vinner`.
2. Click **Connect**, pick the **pooled** connection, and copy the string.
3. In `.env.local` set `DATABASE_URL=` that string, and set a new `VINNER_ADMIN_PASSWORD`.
4. `npm install` (adds the `pg` driver), then `npm run db:setup` to create the tables and check the connection.
5. `npm run dev`, sign in as the admin and choose what to start with. The menu shows "Synced to Neon".

Scripts: `npm run db:check` (what's stored), `npm run db:backup` (saves `backups/vinner-<date>.json`),
`npm run test:api` (sign-in, access rules and sync checks).

How it works:
- **Tables:** `hx_records` (one row per client, session, invoice, workout, weigh-in, template, exercise and setting, stored
  as JSONB with a revision number), `hx_meta` (token secret) and `hx_audit` (sign-ins, imports).
- **Sign-in on the server:** the admin from `VINNER_ADMIN_*`, clients by username, email or mobile with the password Navin
  sets (salted hash, never sent back to the browser). Tokens last 30 days and renew when the app opens. Changing a
  password signs that client out everywhere. Eight wrong tries locks that login for 10 minutes.
- **Access rules on the server:** a client only receives their own profile, sessions, invoices, workouts and weigh-ins, the
  templates shared with them, the exercise library and Navin's public profile. Never other clients, expenses or other
  invoices. A client may only change their colours, weight, goal weight and email preferences, log their own workouts
  and weigh-ins, and ask to move or cancel their own sessions. Anything else is refused by the server.
- **Sync:** the app sends only what changed (about 0.7 s after an edit) and asks for others' changes every 4 seconds
  (30 s when the tab is hidden, right away when it comes back). It keeps a copy on the device, so it opens instantly and
  changes made offline are sent when the connection returns. If two devices edit the same item, the last save wins.
- **Data mode:** `VITE_DATA_MODE=auto` (default) uses the API when it answers and otherwise falls back to the old
  browser-only demo. Set `VITE_DATA_MODE=cloud` in production so the app never falls back.

API: `GET /api/health`, `GET /api/public`, `POST /api/auth/login`, `GET /api/auth/me`, `GET /api/state`,
`GET /api/changes?since=REV`, `POST /api/sync`, `POST /api/import` (admin), `GET /api/export` (admin).

## Call alerts (Web Push)
When Navin starts a session (Start now, or a booked one), the server sends a call alert to each client in it.
It rings even when Vinner is closed or the phone is locked. Tapping it opens Vinner on the incoming-call screen.
- Clients turn it on with "Get a ring when Navin calls" on My sessions. Signing out turns it off for that device.
- Needs the backend (`npm install` adds `web-push`) and https. `localhost` counts as https on a laptop; a phone needs the
  real site (or a tunnel), because phones won't accept the self-signed certificate of `npm run dev:lan` for alerts.
- Works in Chrome, Edge, Firefox and Samsung Internet on Android, laptops (while the browser is running) and Safari on Mac.
  On iPhone and iPad (iOS 16.4+) only after Add to Home Screen.
- It is one alert with the phone's notification sound and vibration, not continuous ringing like a phone call.
- Keys: `VINNER_VAPID_*` in `.env.example`, or created once and kept in the database.

## Speed
- The first screen downloads only what it needs: the other pages, the charts library and the PDF generator load when first
  opened, and quietly in the background once the app is up (skipped on data saver).
- A logo screen is part of the HTML, so something shows before any JavaScript runs. The welcome splash is under a second.
- `npm start` sends text files compressed (brotli or gzip) and big API answers gzipped. Built files are cached for a year,
  exercise pictures for a week.
- Exercise animations are short videos in `public/exercises/video` (WebM, plus MP4 for Safari): 7 MB in total instead of
  134 MB of GIFs, about 18 times smaller. When a video can't play, the still picture is shown. (The old GIFs were removed.)
- The service worker keeps built files and thumbnails on the device.
- Check the sizes with `npm run build`: it lists every file it makes.

## Testing video calls
- **Two tabs on one laptop:** tab 1 "Viewing as: Admin", tab 2 "Viewing as: Priya Sharma". Turn on the camera in
  tab 1, then in tab 2 select **Join video call**. Use headphones or mute one tab to avoid echo.
- **Laptop and phone:** run `npm run dev:lan`. Open the https Network address on both devices (not localhost on the laptop),
  then choose admin on one and a client on the other.
- The demo seeds a group class that is live right now (Priya, Sara, Kabir). Open one tab per client to test a full class.

## How the video calls work
Built in with WebRTC, so there is no Google Meet or other meeting tool.

- **Star topology:** the trainer has one direct call per client. In a group class of 4 to 10 clients, Navin sees and hears
  every client, and each client only receives Navin's video. Clients never connect to each other, so they can't see each other.
- **Media goes directly between browsers.** The server only relays the short setup messages (`server/signaling.js`, WebSocket on `/signal`).
  In development it runs inside the Vite server; in production `npm start` runs it with the app.
- **Audio is 1:1 by default.** Navin talks to one client at a time: click a client's tile to switch. Only that client hears him,
  and he only hears that client. Everyone else is on hold and receives no audio at all.
- **Broadcast** (control bar, or Broadcast to class on a class bar) lets every client shown hear Navin and be heard. Navin can mute
  single clients during a broadcast. Back to 1:1 returns to the last client.
- **Clients never learn who else is connected.** A client on hold only sees "Navin will be back with you in a moment", and the
  client's screens don't show class names. The current exercise is pushed to each client's call screen.
- **Bandwidth:** the trainer uploads one video stream per client. The app lowers the bitrate per stream as the class grows
  (1.2 Mbps for 2 clients, 0.5 Mbps for 8). For 8 clients plan on about 5 Mbps upload. Beyond about 10 clients, switch to an SFU
  (LiveKit or mediasoup, both self-hostable) so the trainer uploads once.
- **Attendance:** ending a session logs the real connected video time.
- **Joining is controlled by Navin.** A client sees "Waiting for Navin to start the session" and a disabled Join button until
  Navin presses Start. Joining closes when he ends the session or when its end time passes (start plus duration; a late start
  keeps the full duration). A client already in the call stays until Navin ends it. This is enforced by the signaling server,
  so it works across devices: the trainer's app publishes each session's state, and the server refuses early or late joins
  and removes clients when the session ends.
- **Raise hand:** a client taps Raise hand; Navin hears a soft chime, sees a numbered Hand marker on the tile and a raised-hands
  bar (first raised first), and can Talk 1:1 (which lowers the hand) or Lower it. The client sees when it's lowered.

## Deploying

**Full step-by-step guide: [DEPLOY.md](DEPLOY.md)** (Neon, Render, Vercel, Cloudflare or Metered TURN, the System page,
maintenance mode, and whether the free plans are enough).

Vercel hosts static front ends and serverless functions, which can't keep WebSockets open. So:
1. **Everything together (simplest):** deploy this repo to Render, Railway or Fly.io as a Node service:
   build `npm install && npm run build`, start `npm start`. Set `DATABASE_URL`, `VINNER_ADMIN_PASSWORD`, `VINNER_TOKEN_SECRET`
   and `VITE_DATA_MODE=cloud`. The app, API and signaling all run on one https domain.
2. **Front end and API on Vercel:** the API also runs as a Vercel function (`api/index.js`, routed in `vercel.json`).
   Add `DATABASE_URL`, `VINNER_ADMIN_PASSWORD`, `VINNER_TOKEN_SECRET` and `VITE_DATA_MODE=cloud` in Vercel's environment
   variables (or use Vercel's Neon integration, which sets `DATABASE_URL`). Run signaling as a Node service elsewhere and set
   `VITE_SIGNAL_URL=wss://your-signal-host/signal`.

Before production:
- **TURN server (call relay):** Cloudflare (1,000 GB a month free): set `VINNER_CLOUDFLARE_TURN_KEY_ID` and `VINNER_CLOUDFLARE_TURN_KEY_SECRET`.
  Or Metered (20 GB free): set `VINNER_METERED_APP` and `VINNER_METERED_API_KEY`.
  Or run your own coturn with `deploy/coturn/SETUP.md` and set `VINNER_TURN_URLS` and `VINNER_TURN_SECRET`.
  The API hands each signed-in person a password that expires after 6 hours. Check it in Settings → Video calls.
- **Room security:** sign-in now happens on the server, but anyone who can reach the signaling server can still join any
  room name. Next: `signaling.js` checks the API token on join, so a client can join only their own `trainerId:clientId` room.
- **Change the admin password** (`VINNER_ADMIN_PASSWORD`) and replace the demo client logins.

## Features
- **Live sessions:** camera strip, live group classes and 1-on-1 tiles, today's schedule, 1-on-1 or group class booking. Sessions are not recorded.
- **Clients (admin):** search, add and edit name, mobile (required, the future sign-in id), email, address, charges, plan, goal,
  and email notification choices (reminders, invoices, workout plan PDFs, calendar invites; sent once a backend email service is added).
- **Templates:** shared or per-client workout templates.
- **Exercises (admin):** a searchable library of about 40 exercises (category, muscles, equipment, default sets/reps/load/rest,
  coaching cues). Add, edit or delete exercises. "Clients" on a row adds the exercise to, or removes it from, any client.
- **Exercise animations:** 155 short looping videos in `public/exercises/video/` (WebM, plus MP4 for Safari), with small
  still thumbnails in `public/exercises/thumbs/`. Lists show the still and play on hover; click to watch full size. Clients see them playing
  under My program, and during a call the current exercise's animation appears on the client's screen. Each library exercise
  can be linked to an animation in its edit form. To add one: put `NN_name.webm` and `NN_name.mp4` (480 px square, no sound)
  into `public/exercises/video/`, a 160 px JPG with the same name into `thumbs/`, and add the name to `ANIMATION_FILES` in
  `src/exerciseMedia.tsx`. From a GIF: `ffmpeg -i in.gif -vf "scale=480:480,fps=25" -c:v libvpx-vp9 -crf 38 -b:v 0 -an NN_name.webm`
  and `ffmpeg -i in.gif -vf "scale=480:480,fps=25,format=yuv420p" -c:v libx264 -crf 28 -movflags +faststart -an NN_name.mp4`.
- **Searchable exercise dropdown:** in the template editor and in each client's Exercises list (Clients page), type to search by name,
  muscle or equipment, use the arrow keys and Enter to add, and add a new exercise to the library straight from the search.
  Clients see their own list, with cues, under My program.
- **Analytics:** attendance, time spent, sessions and calories, per client and overall.
- **Finance (admin):** billed, collected, outstanding, expenses, net, invoices and the expense log.
- **Profile:** Navin edits about, career history, certifications and social links; clients see it as "My coach".
- **Look and feel:** dark sporty chrome, animated runner and dumbbell lifter, a short splash screen with a funny loading line,
  a daily quote in the hero banner, rotating waiting quotes for clients, and a confetti "Session crushed" screen when a
  session or class ends (trainer and client). On phones: bottom tab bar, More sheet, bottom-sheet forms, 16px inputs (no iOS zoom).
  Animations turn off when the device asks for reduced motion.
- **Workout logging:** after a workout, clients log the weight and reps (or seconds or metres) they did for each set.
  It's prefilled from the last time they did each exercise, so usually only the changes need typing. Open it from My program
  (Log a workout), Session history (Log sets), the end-of-call screen (Log your sets), or, for Navin, Recently completed
  and Analytics. Saving shows new personal bests. Progress lives under My progress for clients and under Analytics
  (pick a client) for Navin: totals, a chart per exercise (best set and estimated max), personal bests, and history with
  coach notes. The all-clients Analytics view lists the latest logs and who hasn't logged in 10 days.
- **Logging sets during a live call:** in the client panel next to the video grid, Navin types kg and reps for the
  current exercise and ticks each set; ticking starts the rest timer from the plan. The client's call screen shows set
  progress (for example 2 of 4 sets) and the rest countdown. When the session or class ends, the ticked sets are saved
  to that client's workout log (with Undo), and personal bests count as usual.
- **Progression suggestions:** worked out from each exercise's last logged sets. All planned sets and reps done means go up
  (+5 kg on big lower-body lifts from 60 kg, +2.5 kg on barbells from 20 kg, +2 kg or +1 kg on light dumbbells; +1 or 2 reps
  for bodyweight; +5 or 10 seconds for holds). Missed reps means repeat the weight. Missed reps two sessions in a row means
  drop back 10%. Felt "All out" means repeat once more. Suggestions prefill the workout logger and the live set log (with
  Use and Last time buttons), appear on the client's exercise cards and call screen ("Next set: 62.5 kg × 10"), and are listed
  under Next session in progress. Navin can write them into the client's plan with Update plan (with Undo).
- **Adjustable progression steps:** presets Gentle (+2.5 / +1.25 / +1 / +0.5 kg), Standard (+5 / +2.5 / +2 / +1 kg) and
  Bigger jumps (+10 / +5 / +2.5 / +2 kg), or custom values for each weight band, bodyweight reps, hold seconds, the drop-back
  percent (0 = never drop) and whether "All out" means repeat. Set the coach default from Exercises (Progression button); give a
  client their own steps from Clients (Progression button) or from their Next session list. The demo gives Vikram Gentle steps.
- **Theme colours (admin):** from My profile, the sidebar (Theme colours) or More on a phone. Pick an accent colour (8 presets
  or any colour code) and a sidebar and banner colour (6 dark presets). The whole app previews the change live; Save keeps it
  (with Undo), Cancel puts it back. Hover, light and deep shades are worked out automatically, and a light custom colour is
  darkened just enough to keep white button text readable. Charts, the logo, animations and the phone browser bar follow
  the theme. Restore demo data keeps the theme.
- **Reschedule and cancel:** a client can ask to reschedule a session (a reason is required, and they can suggest a new
  time) or cancel it with a reason. Their session stays booked until Navin answers. Navin sees requests and new
  cancellations at the top of Live sessions (with a count on the menu) and can move it to the suggested time, pick
  another time, or decline with a note. Navin can reschedule or cancel any session or whole class (with an optional
  reason clients see), move one person out of a class, and rebook a cancelled session. This also works from a day in the
  calendar.
- **Start now:** Navin can start an unplanned session straight away with one client or a group of up to 10. The
  clients see a Join button right away.
- **My profile (clients):** the client's own details, plan and charges, goal, email settings and sign-in, with the
  coach's profile below under My coach.
- **Exercise library:** 155 exercises, including the well-known ones: Olympic lifts (power clean, snatch, clean
  and jerk), deadlift and squat variations, pressing and pulling classics, core work (hanging leg raise, toes-to-bar,
  ab wheel, hollow hold), conditioning (battle ropes, sprints, sled pull, double-unders, devil press) and stretches
  (pigeon, couch stretch, downward dog). Each has default sets, reps, load, rest and a coaching cue. Libraries saved
  before this get the new ones added automatically; exercises Navin added or edited are left alone.
- **Side menu (laptop):** pages grouped into Coaching, Business and Account (clients: Training and Account), with a
  highlight that slides to the current page. Badges show client requests, raised hands, people on the call and overdue
  invoices (clients see what they still have to pay), and a green dot pulses while a session is live. A card above the
  account button shows "Live now" (opens the control room, or Join for a client) or the next session with a countdown.
  The account button opens a menu: My profile, Theme colours, About Vinner, Restore demo data, Sign out. The arrow at
  the top folds the menu into slim icons with tooltips (remembered on this device; laptops narrower than 1100 px start
  slim). Alt+1 to Alt+7 (⌥ on Mac) jumps to a page.
- **Analytics overview (Navin, all clients):** a headline with the period's main figure and change, a KPI band
  (sessions attended with its weekly trend, attendance rate against the 85% target, hours coached, active clients,
  revenue collected), every client on one chart by attendance rate and sessions a week (bubble size is hours, colour is
  On track, Watch or Needs a nudge, with the target and average goal drawn), a side list of the most consistent client,
  the most hours and who needs a nudge with the reason, sessions each week against the period before, the training mix,
  a day by time of day heatmap of when sessions happen, and a sortable client table with a trend per client. Hovering a
  client lights them on the chart, in the list and in the table; clicking opens that client. Ranges: 30 days, 8 weeks,
  3 months.
- **Arrange pages:** Live sessions (below the banner), Finance, and the clients' My sessions and My progress pages (and
  Navin's single-client Analytics view) also have an Arrange page button with the same
  drag, Up/Down, Hide and Reset, saved per device.
- **Arrange Analytics:** the training calendar now opens Navin's Analytics overview. The Arrange button lets him drag
  sections into any order (or use Up and Down), hide sections he doesn't need, and Reset; the layout is saved on this
  device.
- **Gender per client:** Navin sets Female, Male or Not set on each client (Add or Edit client). It changes the
  client's default colours (Hot pink with plum for women, Electric blue with navy for men, the coach's colours when
  not set), the banner greeting, and adds quotes for women or men to the daily and "session done" quotes. Each client
  can pick their own colours in My profile, My colours (any palette, or the coach's colours); only they see it.
  Navin's own screens keep the theme he chose.
- **PDFs by email or WhatsApp:** invoices (and receipts once paid), training schedules (coming up or finished, with a
  date range) and workout timing reports are made as A4 PDFs in the browser, in the Vinner style. Send buttons:
  Finance (Send / Receipt per invoice), Clients (Schedule PDF), Live sessions (Send schedule PDF), Session history
  (Summary PDF, Timing). Email opens the mail app to the client's registered address with the message filled in and
  downloads the PDF to attach; WhatsApp opens a chat with the registered mobile. On phones, Email, WhatsApp and Share use
  the share sheet so the PDF is attached for you. Clients can download their own invoices, schedule and reports. The
  payment details printed on invoices are set in My profile, Reports and PDFs. Sending fully automatically needs a
  server with an email account (SMTP) or the WhatsApp Business API.
- **Live workout steps (client):** the call screen shows every exercise of the workout (done, now, next), the current
  one with its animation and sets, a big Set done button, rest timers (30 s, 1, 1.5 or 2 min, +15 s, Skip, with a ring
  and a buzz at the end) and Next exercise / Finish workout. Taps go privately to Navin's screen, which updates and
  sends the state back. Navin has the same rest timers in the set log.
- **Timing report:** every set, rest and exercise change (by Navin or the client) is recorded with its time. The report
  shows total, working and resting time, a timeline bar, time per exercise and every set with its rest (planned vs
  actual). With "Workout timing report after each live session" on (My profile, Reports and PDFs), ending a session
  asks Navin to send each client their report.
- **Private chat in live sessions:** Navin and each client can text during a session. The chat sits in the client's
  panel on Navin's control room (tiles show a badge for new messages, with a soft chime) and behind a Chat button on
  the client's call screen (new messages pop up briefly over the video). Messages are relayed only between the two
  people in that trainer + client call room, so other clients in a class never see them, and the server doesn't store
  them; each browser keeps the day's chat for 12 hours. Quick replies ("Can't hear you", "Too heavy", "Great form!",
  "Last set, push!"), a typing indicator and sent/received ticks; messages written before the other person joins are
  sent when they connect.
- **Phone tab bar:** a floating rounded bar in the same dark style as the side menu, with a highlight (and orange
  edge) that slides to the current tab, small vibrations on tap, the same badges (requests, hands, people on the call,
  overdue or unpaid invoices) and a pulsing green dot while a session is live. More opens a sheet with the live or
  next-session card, the other pages as tiles, and account actions (My profile, Theme colours, About, Restore demo
  data, Sign out).
- **Smooth tab changes:** only the page content slides between pages; the tab bar, header, Join bar and side menu stay
  put (they are kept out of the page-change snapshot), and a quick second tap finishes the running slide at once.
- **Equipment filter (Exercises):** chips for Bodyweight only, Dumbbells, Kettlebell, Barbell, Bands, Bars
  and rings, Machines and cardio and Other gear, with counts; pick one or several. "Home kit" picks bodyweight,
  dumbbells, kettlebell and bands in one tap, for clients training at home. Groups are worked out from each exercise's
  equipment text, so exercises Navin adds are grouped too. Typing a group name ("bodyweight", "bands") in any
  Add exercise search finds those exercises.
- **Paged history:** past sessions, workout logs and weigh-ins show a page at a time ("1–8 of 64" with previous,
  next and page numbers; just previous/next and "2 / 8" on a phone) instead of one long list. Session history can be
  filtered by status (attended, missed, cancelled, with counts) and month, and Navin can pick a client. It replaces the
  old 12-row history and Navin's "Recently completed" list, so older sessions are still reachable.
- **Body weight:** clients log weigh-ins (one per day, with steppers, an optional note and an earlier date if they
  forgot) under My progress or My profile. The graph shows the weigh-ins, a 7-day average and the goal weight as a
  dashed line, over 1 month, 3 months, 6 months or all time. Tiles show the current weight, the change over the range,
  the weekly trend and how far there is to go to the goal. The latest weigh-in also updates the profile weight used for
  calorie estimates. Navin sees the same graph (and can log or set the goal) when he picks a client in Analytics.
- **Banner timing:** the animated banner on the sessions page shows for 15 seconds for Navin, and for clients 60 seconds
  on the first visit, then 20 seconds on every later visit, and folds into a slim bar (with the next-session countdown and a Show button). A thin bar
  along its bottom shows the time left; hovering pauses it, and the X closes it early.
- **Training calendar (Analytics):** a month view with Monday-first weeks. Each day shows coloured dots (attended,
  missed, booked, cancelled, live, workout logged), days with training are tinted, and on a laptop a short label (the
  workout, or "3 done" for all clients). Month totals sit on top (training days, attended, missed, booked, time coached,
  workouts logged). Tap a day for details: time, client, workout or class, minutes and calories, sets logged, and a Log
  sets button for an attended session that wasn't logged. Clients see only their own calendar under My progress; Navin
  sees all clients, or one client when he picks them.
- **Training streak:** a training day is a day with an attended session or a logged workout. The weekly goal comes from
  the client's plan ("Core 3x/week" = 3 days, otherwise 3). The streak is weeks in a row hitting the goal; the current week
  counts once its goal is met and never breaks the streak while it's still running. Clients see a streak card on their
  home page (animated flame, Monday to Sunday dots with booked sessions, progress to this week's goal, days in a row, best
  streak and milestone badges from 2 weeks to 1 year) and in My progress. Navin sees it in Analytics per client, a streak
  tag on the Clients list, and "clients on a streak" in his banner. Logging the workout that hits the week's goal says so.
- **Polish (live calls, logging, admin, navigation):** pages slide left or right as you move between tabs, each page keeps
  its scroll position, tapping the current tab scrolls to the top, the phone tab bar has a sliding highlight and the phone
  header shows the page name once you scroll. Live calls: each video tile shows the client's current exercise, set progress
  and rest countdown; laptop shortcuts (1-9 pick a client, [ ] step, M mic, V camera, B broadcast, G layout, F full screen,
  ? for the list) and a full-screen stage. Logging: plus and minus steppers for kg and reps, a progress bar, a rest
  timer after each ticked set (ring, -15/+15, Skip, vibrates when done), and finished exercises fold away and scroll to
  the next. Admin: Clients has summary tiles, filter chips (needs attention, overdue, low attendance, no logs, no login)
  and flags on each client; Finance shows trends against last month, a collection bar and overdue invoices with
  WhatsApp reminders; Analytics tiles show the change against the previous period.
- **Made for phones:** bottom tab bar, an account sheet (avatar, top right) with Sign out and About, every table shown as
  cards, bottom-sheet forms with the Save button always in reach, a sticky "Join" bar for clients when Navin goes live,
  exercise animations that play as they scroll into view, vibration on set ticks and raise hand, safe-area padding for
  notched phones, and swipeable cards plus a sticky "Message Navin" bar on the About page. Clients can add Vinner to their
  home screen (`public/manifest.webmanifest`, icons in `public/icons/`, `public/sw.js`), where it opens full screen like an
  app; the in-app prompt offers Install on Android and explains Share, Add to Home Screen on iPhone. Install needs the
  production site on https.
- **Workout reel:** the real exercise animations play one after another like stories (run, jump, mountain climbers,
  push-ups, lunge, pull-ups, kettlebell swings) with a crossfade, progress bars and a label. It's in the dashboard banner,
  the loading screen, the sign-in page, the client's waiting screen and the About page. Change the order or moves in
  `ROUTINE` in `src/fun/WorkoutReel.tsx`.
- **About Vinner page:** guests opening the portal see an animated front page (animated headline, moving running track,
  floating cards, scroll-in sections, count-up stats, a scrolling reel of exercise animations, FAQ). It covers the training
  types, features, how it works, ways to train and benefits, and a coach section built from Navin's profile (about, career
  history, certifications, specialties, social links), so editing his profile updates it. Contact buttons use his mobile
  (WhatsApp) and email. Sign in is at `#login`; signed-in users open the page by clicking the Vinner logo. Edit the wording
  in `src/landing/content.ts`. It follows the admin's theme colours.
- **Sign-in:** everyone signs in first. Admin: username `navin`, password `Vinner@2026` (change them with
  `VITE_ADMIN_USERNAME` and `VITE_ADMIN_PASSWORD` in `.env.local`, see `.env.example`). Navin creates each client's login on the
  Clients page (Create login): a username plus a password he types or generates, then "Copy login details" to send it on.
  Clients can also sign in with their email or mobile number. A sign-in lasts 30 days on that device and restarts every time
  the app opens. Changing a password or removing a login signs that client out. Demo clients: username = first name
  (priya, arjun, neha, vikram, sara, kabir), password `vinner123`. Five wrong tries locks sign-in for 30 seconds.
  Limits until there's a backend: the admin password is built into the app's JavaScript, and client logins live in the browser
  where Navin created them, so a client can only sign in on that same browser.
- **Viewing as (testing only):** switches between admin and clients until real sign-in exists.

Housekeeping: a booked session whose time slot passes without being started is marked missed, and a live session left open
more than 2 hours past its end is closed automatically. The trainer gets a "Time's up" bar with an End button once a session
passes its planned length. Use Restore demo data to get a fresh live demo class for the current time.

Data is demo data in the browser's `localStorage`. Tabs in the same browser stay in sync.

### Light on the database
The app checks for changes every 15 s while in use (5 s for a minute after a change, 60 s when idle, none in the
background). The server answers "nothing new" from memory (`server/quiet.js`), so Neon can sleep between saves.
`VINNER_QUIET_CHECK_SECONDS` sets how often it double-checks the database (default 30 min, 20 s on Vercel).

### Activity log and insights (Settings > System)
Below the system cards: **Insights · last 7 days** (sign-ins by Navin, Amit and clients; active clients; failed
sign-ins by username and address; last backup and restore; changes saved per person; when people sign in by hour;
clients not seen for 14 days) and the **Activity log**, grouped by day and filterable (Changes, Backups and restores,
Sign-ins). Logged: sign-ins and failed sign-ins (with address), maintenance on/planned/off, video quality, titles,
backups, restores, clients added or removed, client sign-ins created or changed. `server/activity.js`,
`GET /api/activity`; entries older than a year are removed.

### Client notification bell
Clients get a bell (phone header and page header) with: sessions Navin booked, moved or cancelled, answers to
reschedule and session requests, "session at 7:00 am" an hour before, "Navin started your session", new invoices,
payment due today / overdue, new messages from Navin, coach notes on workouts. Filters: All / Sessions / Payments /
Messages; tap opens the right page; Mark all read, Clear all. Worked out from the client's own synced data and kept
per client on the device (last 60). The first run only remembers what's there, so no flood of old news. A soft chime
plays for new changes. Code: `src/components/ClientBell.tsx`.

### Session requests (client asks, Navin books)
Client: **Ask for a session** (My sessions, in the empty "No more sessions booked" card and on Coming up): reason
(with quick picks), up to 3 times that suit them, length. "Your requests" shows Waiting / Booked / Not this time,
Navin's note, and Take back. Navin: "Clients want a session" box on Live sessions and the Calendar, with one button
per suggested time (marked busy if it overlaps), Other time, Decline with a note. Booking picks the workout (their
plan first) and adds the session (which also goes to Google Calendar). Alerts: Navin gets a push and a bell item;
the client gets a push when it's booked or declined. Server rules: clients can only create their own pending request
(max 3 waiting, future times) and take it back. Data: `asks` collection, `src/components/SessionAsks.tsx`.

### Automatic emails to clients
Sent over SMTP from the official Gmail address (`SMTP_*` with an app password; Google OAuth `gmail.send` is an optional fallback), only to clients with a **verified** email, only the kinds they keep on (My profile > Emails
from Navin: Sessions, Payments). Navin: Settings > General > **Emails to clients** (master switch, each kind,
reminder lead time, who gets them, Send me a sample, Recently sent).
- Payments: new invoice with the PDF attached, receipt when marked paid, due tomorrow, overdue on day 1, 7 and 14.
- Sessions: reminder 2/6/12/24/48 h before (with the plan and Join link); booked, moved, cancelled by Navin (skipped
  for clients who already get the Google Calendar invite).
Each email goes once. Timed ones (reminders, due, overdue) need an always-on server; on Vercel only those caused by a
save go. `POST /api/emails/invoice {id}` re-sends an invoice. Code: `server/mailer.js`, `src/components/Emails.tsx`.

### Email verification (clients)
Only a **verified** email gets Google Calendar invites (and future Vinner emails). Client: My profile > **My email**
(add or change it) > **Verify with Google** (sign in to that Google account; identity only, `openid email`) or
**Email me a code** (6 digits, 15 min, 5 tries, 1 a minute / 5 an hour, sent over SMTP from the official Gmail address). Changing the email
makes it unverified again and removes it from upcoming invites until confirmed. Nobody can mark an email verified by
editing the client (the server keeps its own value). Navin sees "✓ Verified / Not verified" in the client window and a
list of unverified clients on the Google Calendar card. Codes go out over SMTP. Without SMTP, Navin's Google connection
must include "Send email on your behalf" (`gmail.send`); existing connections must reconnect once. Server: `/api/verify/*`.

### Removing the demo data (start fresh)
Navin: Clients page banner "These are demo clients" > **Remove demo data**, or Settings > Data > Demo data. Removes all
clients, sessions, invoices, expenses, workouts, weigh-ins, messages and session requests (and the demo sign-ins);
keeps Navin's profile, the exercise library, shared workout templates (optional), colours, settings, working hours.
Goes through the normal save, so the database is updated for every device. Then the Clients page opens "Add client".
"Restore demo data" was removed from the account menu (it could wipe real clients); "Load demo data" now lives in
Settings > Data and needs DEMO typed. Code: `src/components/StartFresh.tsx`.

### Working hours and time off (Navin)
Calendar > **Working hours**: per weekday blocks (e.g. 6–10 am and 5–9 pm, with presets and "Copy to Tue–Sat"), time off
(date ranges with a private note) and whether client requests must fall inside the hours. The Week view greys out the
rest of each day and marks days off; Month hatches days off; the hours card shows "% of your open hours". Booking,
approving a request and dragging warn when outside the hours (still allowed). Clients asking for a session see Navin's
hours and up to 6 free times to tap; with "Only inside my hours" the server rejects other times (checked in
`VINNER_TIMEZONE`). Clients never see the time-off notes. Code: `src/workHours.ts`, `src/components/WorkHours.tsx`.

### Calendar (Navin)
New **Calendar** page (side menu under Live sessions, and in the phone tab bar instead of Exercises; Exercises is
under More). Week (time grid, overlapping sessions side by side, now line, click an empty time to book there), Month
(day cells with time pills, day list below) and List (next 4 weeks by day, with free gaps). Filters: client,
1-on-1 / Classes, show cancelled. Top: sessions, hours, clients, clashes ahead, move requests. **Overlaps** are listed
with a Move button and marked red everywhere; sessions under 10 min apart are marked "back to back". Click a session
for details (people, workout, notes, requests, clash) with Move / Cancel / Open the live session. The menu shows a red
badge when upcoming sessions overlap. **Drag to move** (mouse/trackpad): in Week drag a booked session to another time or day
(15-min steps, auto-scroll, red preview on overlap, can't go into the past), drag its bottom edge to change the length;
in Month drag it to another day (same time). A confirm bar shows old → new time, any overlap and an optional reason;
Enter moves, Esc cancels, then Undo. Classes move together. Phones use Move. Code: `src/components/CalendarPage.tsx`, `src/calendarUtils.ts`.

### Meet link (every live session has one)
- Every running session or class gets a meet link automatically: **Meet link** on the live stage (Copy,
  WhatsApp, Share, Turn the link off). No PIN: guests add their name and mobile, ask to join, and Navin lets them
  in. Start now with no clients picked starts a guests-only session.
- **Works on all of Navin's devices:** the link, PIN and admin key are worked out from a secret in Navin's synced
  settings (`guestLinks`, never sent to clients), so his laptop and phone host the same link. Requests show on all of
  them; the first Admit wins on the call server and only that device adds the guest, the others drop the request.
- The guest opens `/#join/abc-defg-hij`: name, mobile, optional email and note, agree box,
  camera check. In the call: Navin's video, the current exercise, chat, raise hand, leave/rejoin.
- Safety: nobody gets in without Navin admitting them; each guest has a private room only their browser may enter; up to
  10 guests. Guests are not saved as clients and no workout log is kept. Guests use STUN only (no TURN without sign-in).
- Code: `server/signaling.js` (guest-* messages), `src/video/guests.tsx`, `src/components/GuestJoin.tsx`.

### Google Calendar (Settings > General, Navin)
- Connect Google Calendar once. From then on every booked session goes on Navin's calendar with the client invited
  (Google emails the invite and it shows in their calendar). A class is one event; members never see each other.
- Event: title like "🏋️ Lower body strength with Navin · Vinner", description with the plan, what to have ready, how to
  join, and a link `<app>/#session/<id>` (location and "Vinner" source link) that opens the session in Vinner.
- Moving a session updates the event; cancelling removes it (Google tells the client); moving out of a class gets its
  own event. Clients without an email or with "Calendar invites" off are not invited. Update now re-checks everything.
- **Clients choose:** My profile > **Google Calendar** > "Add my sessions to my calendar" (on by default). Turning it
  off removes them from their upcoming events (Navin's copy stays); turning it on invites them again. Logged in the
  activity log. Same setting as "Google Calendar events" in the client's details (`emailPrefs.calendar`).
- Server: `server/gcal.js`, `/api/google/*`. Needs `VINNER_GOOGLE_CLIENT_ID`, `VINNER_GOOGLE_CLIENT_SECRET`,
  `VINNER_PUBLIC_URL` (see DEPLOY.md). The refresh token is stored encrypted in the database.

### Client invites and sign-in codes
Navin: Clients > a client > **Send invite link** sets a temporary password and makes a one-use link (72 hours). Share it by
Copy, WhatsApp, Email or the phone's share sheet; the temporary password is shown separately and never in the link or email.
The client opens the link, enters the temporary password, must choose their own, then fills in their profile. Amit signs in
with his password plus a 6-digit code emailed to `VINNER_TECH_EMAIL` (needs `SMTP_*`; session fixed at 1 day).
`VINNER_PUBLIC_URL` is used for invite and reset links. The `hx_visits` table is created at start (`npm run db:setup` also does it).
Server: `/api/invites/create`, `/api/invites/send`, `/api/auth/invite/redeem`.

### Security alerts (technical admin only, Settings > System)
Sent to Amit's phone and laptop (Web Push) and written to the activity log (filter: Security). Turn on per device
with **Alert this device**, then **Send a test**.
- Right away: many failed sign-ins in 15 min (5/8/10/15/25), Navin or Amit signing in from a new internet address,
  10+ server errors in 10 min. Each type at most once an hour (each new address once).
- Daily from 10:00 India time: backup overdue (3/7/14/30 days or off), video relay budget over 80% or heading past it.
- Maintenance mode on for 1/2/4/8 h with no end time (once per switch-on).
`server/security.js`, `GET/POST /api/security`, `POST /api/security/test`. Counting is in memory (no extra database
reads). On Vercel only the right-away alerts work.

### Client map and linked clients
Clients page: **List** groups linked clients (couples, family, friends) under one heading; **Map** shows every client
with a location as a pin (`src/components/GeoMap.tsx`, OpenStreetMap tiles, no extra packages), linked clients joined
by a dashed line, close pins grouped into a count bubble, **Areas** (clients within 30 km) and a details card with
Call, WhatsApp and Directions. Set a location in the client form: **Find from address** (OpenStreetMap Nominatim via
`GET /api/geocode`, one search a second, cached; `VINNER_GEO_CONTACT` sets the contact sent with searches) or tap the
map. Saved as `client.geo`. Only admins see other clients' locations.

### Roles, Settings tabs and performance
Roles, highest first: **Navin** (`navin`, coach and admin), **Amit** (`amit`, technical admin), then clients. Each has fixed
powers and neither controls the other: Navin has everything; Amit has Analytics, Clients and every technical tab
(`server/roles.js`). Settings tabs: General, Team, Performance, Usage, Video quality,
System, Data. Performance: browsers send one small report per visit (`src/perf.ts`, `POST /api/perf/report`), the
server times every API request, and `server/perf.js` keeps monthly histograms. See DEPLOY.md section 6.

## Project layout
```
server/
  api.js               API routes, access rules, sync
  auth.js              server sign-in, tokens, lockout
  store.js             Postgres (Neon) storage, or a JSON file without DATABASE_URL
  records.js           app state <-> database records
  backend.js, env.js   opens the database once; loads .env files
  signaling.js         WebRTC signaling (rooms, relay, heartbeat)
  index.js             production server: dist/ + /api + /signal
api/index.js           the API as a Vercel function
scripts/db.mjs         db:setup, db:check, db:backup
scripts/api-smoke.mjs  API checks
scripts/signal-smoke.mjs  signaling checks
src/
  App.tsx              root (design brief at the top)
  data.ts              types, seed data, migration
  store.tsx            state, roles, persistence (browser or API)
  cloud/               API client, sync engine, records, first-run setup data
  video/               SignalClient, PeerCall (WebRTC), CallProvider, CallRoom, MyCameraBar, VideoView
  components/          Shell, Sessions, ClassBar, LiveTile, ScheduleModal, ClientSessions, Clients, ClientForm,
                       Templates, TemplateEditor, Analytics, Finance, Profile
```

## Next steps
1. OTP sign-in by email or mobile, on top of the new backend.
2. Signaling tokens per session, plus TURN.
3. Email service (SES, Resend or SendGrid) for reminders, invoices, workout plan PDFs and calendar invites.
4. Razorpay for invoices.


## Membership plans and joining

- **Plans page** (Navin, Business menu): build any plan: name, short line, price, billing (week, month, 3/6 months, year, one-time), "was" price, type, sessions a week, length, what's included, offer line, ribbon, seats left, colour, shown or hidden. Reorder, duplicate, delete, or start from 3 examples.
- **About page:** shown plans appear under "Pick your plan". A share link `<app>/#plans` opens straight at them.
- **Join:** a visitor picks a plan and sends name, mobile, WhatsApp, email, goal, level, best times and a note. No payment online.
  Server: `POST /api/join` (no sign-in, 5 per hour per address, hidden plans refused, bot field). Navin gets a phone alert, a badge on Plans, and the request in the list.
- **Navin's side:** WhatsApp / Call (marks it contacted), **Add as client** (client created with the plan and monthly fee, then the sign-in window opens to send them their login), Not now, Remove.

## Email confirmation without email sending

Until Google sign-in or Gmail sending is set up, Navin can confirm a client's email himself: client window → Contact → **Mark confirmed** (`POST /api/verify/coach`, logged in the activity log, Undo available). The client's My email card shows **Ask Navin to confirm** (WhatsApp).

## Profile photos

Picked photos open a crop window (drag, pinch or slider to zoom, rotate). Saved as a 320 px JPEG squeezed to about 30 KB.


## Logo and loading animation

- The mark (`src/brand.tsx`): an italic H on a hexagon plate (like a hex dumbbell) with a rising orange bolt as the crossbar. Original artwork made from simple shapes, no fonts or third-party art. `<Logo size motion="intro|loop|both" />`, `<BrandIntro />`.
- Loading: the plate pops in, its edge draws, the bars rise, the bolt swipes across and shines, then "Vinner" rises in letter by letter and an orange ring runs around the plate while loading. Used by the boot screen in `index.html` (before the app's code loads), the splash, the connecting screen, the sign-in page and the About page header. Turned off by Settings → Animations off or the phone's "reduce motion".
- Icons in `public/icons`: icon-192/512 (rounded tile), maskable-512 (Android), apple-touch-icon (iPhone), favicon.svg / favicon-32. Service worker cache bumped to `vinner-v3` so phones pick up the new icons.


## No demo data

The app no longer has sample clients. A new database (or a new browser) starts with Navin's profile, the exercise library, starter workout templates and 3 example plans. Saved data from older versions has the old sample clients (c-1 … c-6) and everything that belonged to them removed once on upgrade (data version 22). Real clients are never touched.

## Custom plan card

Plans → Plans tab → "Custom plan card": title, text, optional "from ₹X a month", points, on/off. On the About page it sits under the plans with "Ask for a custom plan"; requests arrive as "Custom plan · price to agree" (`planId: custom`).

## Phones

Clients' My sessions banner is a slim bar on phones (no animation, no exercise card); the full banner shows on bigger screens. The waiting-room and sign-in exercise cards are hidden on phones too.


## Promote page (Navin, Business menu)

- **Logo kit** (`src/brandKit.js`, drawn in the browser so his name and number are always current): logo mark, WhatsApp/Instagram profile photo (fits the round crop), app icon, wide logo dark and light, stacked logo, profile cover, invoice/document header, A4 letterhead (PNG + PDF), 4 Instagram highlight covers. PNG + SVG each, or **Download all (.zip)** with a README.
- **Posts and stories:** 6 designs (New batch, Offer, Plans and prices, Train from home, Motivation, Client result) as a square post or a 9:16 story/status. Every text is editable and can be saved; Plans pulls the live plans. Download, Share (phones: straight to WhatsApp/Instagram with the caption) or Copy caption.
- **Messages:** 19 ready messages in 7 groups (WhatsApp groups, Status and stories, Direct, Follow-ups, Referrals, Instagram captions with hashtags, Festivals and seasons), filled with his name, number, plans and link. Copy, WhatsApp, Share; edit and keep his version; save his own messages ("My messages").
- **Web address:** links use the saved address (`state.promo.siteUrl`), with a warning while it's a local address.
- Data: settings record `promo` (admin only). The invoice/schedule/letterhead PDFs now draw the new mark (`PdfDoc.poly`).


## Phone apps (technical admin)

Settings → **Phone apps** (Amit only). Android and iPhone apps that open this site full screen (Capacitor 8 web view in `mobile/`), same server and sign-ins.
Builds run on **GitHub Actions** (`.github/workflows/vinner-apps.yml`, recommended: free macOS runners for iPhone) or **GitLab CI** (`.gitlab-ci.yml`).
Vinner starts the build, follows it, and serves the files: Download, 7-day test links (`/api/apps/file?t=`), and **Publish** an APK for everyone (`/api/apps/get/android`, shown as "Get the Vinner app" on the About page and in clients' profiles). Server: `server/appbuild.js`. Inside the apps, downloads go to the share sheet (`src/native.ts`). Details and signing: `mobile/README.md`.

## Settings › General

Jump links at the top; Emails to clients and Google Calendar grouped under "Emails and calendar", with status badges, switches, name chips and the Google server setup folded away "for Amit".


## Achievements (clients)

`src/achievements.ts`: tiers for workouts logged, live sessions, week streak, days in a row, calories, hours, personal bests, kilos lost, goal weight. A new tier pops up a share card (`components/AchievementShare.tsx`, drawn by `achievementSvg` in `brandKit.js`) as an Instagram/WhatsApp story or square post, with Coach's name and the plans link. "My achievements" on My progress lists every badge and the progress to the next. Seen tiers are remembered per device (`vinner-achv-<clientId>`); Navin can turn the pop-ups off in Settings → Sessions and calls.

## Small things

- The current page and the tabs on Plans, Promote and My program survive a refresh (`src/persist.ts`, sessionStorage).
- Settings has a side menu: Coaching (Client app, Sessions and calls, Reminders and alerts, Emails and calendar, Team) and Technical (Data and backups, System, Performance, Usage, Video quality, Phone apps).
- Data version 23 removes any remaining sample clients (ids c-1 … c-6) and records left without a client.
- My program (clients): this week ring and day dots, Up next workout, My exercises with personal bests and next-time targets, collapsible workout plans with "Do this workout".
