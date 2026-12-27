/* Build prompt
Vinner — online fitness coaching portal (strength & conditioning, cross training, hybrid).
Owned and run by one admin, the coach Navin. Node + Vite web app, deployable to Vercel (front end)
with the Node signaling server (server/) hosted alongside or separately. State persists to browser
localStorage for now; a backend with sign-in by registered email or mobile number comes next.

Art direction: athletic and energetic but professional, like a pro training app. Dark charcoal chrome
(sidebar, hero banners, call screens) with signal orange energy accents, bold italic headings, animated
runner and dumbbell-lifter figures (SVG + CSS), funny motivational quotes on the splash, waiting and
session-done screens, confetti celebration when a session ends. Phones get a bottom tab bar and bottom-sheet
modals. Motion respects prefers-reduced-motion. Base: warm paper content area,
Warm paper background (#F7F5F0), white working surfaces, charcoal ink (#1F2328), muted ink (#57606A),
hairline rules (#DAD6CC). One accent: signal orange (#C2410C) for primary actions and live state;
green (#1E7B34) paid/attended; amber (#8A5A00) pending; red (#B42318) overdue/missed/live dot.
System sans for text, monospace for numbers, timers and money. Sentence case, no emoji, no gradients.

Roles: admin (Navin) sees and manages everything; a client sees only their own data and their coach.
Each person signs in with their own account (no role switcher).

Video calls are built in (WebRTC, no external meeting tool). Star topology: the trainer holds one
direct call per client, so in a group class (4 to 10 clients at once) the trainer sees every client
while each client only receives the trainer. Signaling runs on /signal (server/signaling.js).

Views:
1. Live sessions — camera strip, live group classes (class bar: shared block navigator, mute for
   all, end class) and 1-on-1 tiles (remote video, per-client mic and sound, notes, end). Today list
   grouped by class, schedule 1-on-1 or group class, upcoming, recently completed. No session recording.
   Client: next session with Join video call (full-screen call with coach video, own preview,
   current exercise pushed from the coach), coach card, history.
2. Clients (admin) — search, add and edit: name, mobile (required, sign-in id), email, address,
   charges, plan, level, goal, email notification choices.
3. Templates — shared or per-client workout templates.
4. Analytics — attendance, time spent, calories, weekly chart, per-client table.
5. Finance (admin) — billed, collected, outstanding, expenses, net, invoices, expense log.
6. Profile — admin edits about, career history, certifications, social links; clients read it.
7. Exercises (admin) — searchable library (about 70 seeded, each with a short looping video in public/exercises/video).
8. Workout logging — clients (or Navin on their behalf) log kg and reps per set, prefilled from last time;
   personal bests, progress chart per exercise, coach notes. Seeded logs for past sessions.
9. Progression suggestions — from the last logs: all sets done -> go up (+1 to +5 kg, +reps or +seconds),
   missed -> repeat, missed twice -> drop 10%, all-out feeling -> repeat. Prefill logger and live log,
   shown on client cards and call screen; Navin can write them into the client's plan.
13. About page (src/landing) — public animated front page for guests (root URL; #login opens sign in) and
   opened from the Vinner logo when signed in (#about). Hero, live stats, training types, features, steps,
   exercise reel, coach from the profile, ways to train, benefits, FAQ, WhatsApp/email contact. Copy in content.ts.
12. Sign-in — static admin login (VITE_ADMIN_USERNAME/PASSWORD, default navin / Vinner@2026); admin creates
   client logins (salted hash) on the Clients page; clients may also use email or mobile; 30-day sliding
   sign-in per device; password change or removal signs the client out. Front-end only until a backend.
11. Theme — admin picks the accent (8 presets or any colour) and the dark chrome colour (6 presets) from
   My profile, the sidebar or More. Shades are derived and kept AA-readable; live preview; Undo.
10. Progression rules — presets Gentle / Standard / Bigger jumps or custom steps; coach default (Exercises page)
   and per-client override (Clients page, Next session). Steps per weight band, reps, seconds, drop %, all-out hold. Searchable dropdown to add exercises to
   templates or to a client's own list; add or remove per client. Clients see their list under My program.
*/
import { lazy, Suspense, useEffect, useState } from 'react';
import { Shell } from './components/Shell';
import { StoreProvider } from './store';
import { CallProvider } from './video/CallProvider';
import { GuestHost } from './video/guests';

// #join/<code>[/<pin>]: a guest joining a live session with the link. Needs no sign-in and no saved data.
const GuestJoin = lazy(() => import('./components/GuestJoin'));
const isJoin = () => /^#join(\/|$)/i.test(window.location.hash);
import { noteApiFail, startPerf } from './perf';
import { onApiFail } from './cloud/api';
import { FullLoader, GlobalBusy } from './components/Busy';

startPerf();
onApiFail(noteApiFail);

export const App = () => {
    const [join, setJoin] = useState(isJoin);
    useEffect(() => {
        const f = () => setJoin(isJoin());
        window.addEventListener('hashchange', f);
        return () => window.removeEventListener('hashchange', f);
    }, []);
    if (join)
        return (
            <>
                <GlobalBusy />
                <Suspense fallback={<FullLoader />}>
                    <GuestJoin />
                </Suspense>
            </>
        );
    return (
        <>
            <GlobalBusy />
            <StoreProvider>
                <CallProvider>
                    <GuestHost>
                        <Shell />
                    </GuestHost>
                </CallProvider>
            </StoreProvider>
        </>
    );
};

export default App;
