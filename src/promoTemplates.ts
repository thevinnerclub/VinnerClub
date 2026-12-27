// Ready-made promotion messages for Navin to copy, forward or post. {coach}, {link}, {plans}, {phone},
// {city}, {offer} and {firstPlan} are filled in from his profile and plans.
import { BILLING, customOf, planLine, visiblePlans, type AppState } from './data';

export type MsgChannel = 'group' | 'status' | 'direct' | 'insta' | 'follow' | 'refer' | 'season';
export const CHANNELS: Array<{ id: MsgChannel; label: string; hint: string }> = [
    { id: 'group', label: 'WhatsApp groups', hint: 'Society, office, school and friends groups' },
    { id: 'status', label: 'Status and stories', hint: 'Short lines for WhatsApp status or Instagram stories' },
    { id: 'direct', label: 'Direct messages', hint: 'One person or a broadcast list' },
    { id: 'follow', label: 'Follow-ups', hint: 'People who asked but have not joined' },
    { id: 'refer', label: 'Referrals', hint: 'For your clients to forward to friends' },
    { id: 'insta', label: 'Instagram captions', hint: 'Captions with hashtags for posts and reels' },
    { id: 'season', label: 'Festivals and seasons', hint: 'New Year, summer, festive and more' },
];

export interface MsgTemplate {
    id: string;
    channel: MsgChannel;
    title: string;
    text: string;
    /** A matching post or story design on the Posts tab. */
    poster?: string;
}

export const MESSAGES: MsgTemplate[] = [
    {
        id: 'g-intro',
        channel: 'group',
        title: 'Introduce yourself',
        poster: 'trial',
        text: `Hi everyone 👋 I'm {coach}, a certified strength and conditioning coach in {city}.

I coach people live, online, from their own home: strength, fat loss, fitness and pain-free movement. I watch your form on video and correct it in real time, just like the gym, minus the traffic 😄

✅ 1-on-1 and small group sessions
✅ A plan built for your goal and schedule
✅ Progress you can see in the Vinner app

Plans and joining: {link}
Or message me here: {phone}`,
    },
    {
        id: 'g-batch',
        channel: 'group',
        title: 'New batch starting',
        poster: 'batch',
        text: `🔥 New live batch starting this Monday!

Strength + conditioning, 45 to 60 minutes, live online with me. Small group, so I can coach each of you properly.

📅 Mornings and evenings available
📍 From your home, on your phone or laptop
🎯 Beginners welcome

Only a few spots. Reply "IN" or book here: {link}
– {coach}`,
    },
    {
        id: 'g-offer',
        channel: 'group',
        title: 'Free first session',
        poster: 'offer',
        text: `🎁 Your first session with me is FREE.

No gym, no equipment needed to start. 45 minutes live, I check your movement, we set your goal, and you decide if it's for you. No pressure.

Book your free session: {link}
Or WhatsApp me: {phone}
– Coach {coach}`,
    },
    {
        id: 'g-plans',
        channel: 'group',
        title: 'Plans and prices',
        poster: 'plans',
        text: `💪 Training plans with Coach {coach}

{plans}

All sessions are live online, so you train from home and I coach you in real time.
Need something different? I make custom plans too.

Pick yours: {link}`,
    },
    {
        id: 's-short',
        channel: 'status',
        title: 'Quick status line',
        poster: 'trial',
        text: `No gym? No problem. Live coaching from home 🏠💪 Message me to start. {link}`,
    },
    {
        id: 's-spots',
        channel: 'status',
        title: 'Few spots left',
        poster: 'batch',
        text: `Only 3 spots left in my evening batch ⏳ Reply "SPOT" to grab one.`,
    },
    {
        id: 's-motivation',
        channel: 'status',
        title: 'Motivation',
        poster: 'quote',
        text: `Discipline is choosing what you want most over what you want now. Train with me 👉 {link}`,
    },
    {
        id: 's-result',
        channel: 'status',
        title: 'Client result',
        poster: 'result',
        text: `So proud of my client: 6 kg down in 12 weeks and stronger than ever 🙌 Your turn? {link}`,
    },
    {
        id: 'd-lead',
        channel: 'direct',
        title: 'Reply to someone interested',
        text: `Hi! Thanks for reaching out 😊 I'm {coach}.

Quick questions so I can suggest the right plan:
1. What's your main goal? (fat loss, strength, fitness, pain-free movement…)
2. How many days a week can you train?
3. Mornings or evenings?

Here are my plans if you'd like a look: {link}`,
    },
    {
        id: 'd-broadcast',
        channel: 'direct',
        title: 'Broadcast list update',
        text: `Hi! Quick update from Coach {coach} 💪

{offer}

Plans start at {firstPlan}. Reply here and I'll help you pick one.
{link}`,
    },
    {
        id: 'f-nudge',
        channel: 'follow',
        title: 'Gentle follow-up',
        text: `Hi! Just checking in 🙂 Did you get a chance to look at the plans? Happy to answer any questions, or we can do a free 15-minute call to plan your start. {link}`,
    },
    {
        id: 'f-last',
        channel: 'follow',
        title: 'Last call for this month',
        text: `Hi! I'm closing this month's batch on Friday. If you'd like a spot, reply "YES" and I'll keep one for you. No worries if the timing isn't right, I'm here whenever you're ready 💪`,
    },
    {
        id: 'r-forward',
        channel: 'refer',
        title: 'For clients to forward',
        text: `I've been training with Coach {coach} online and loving it 💪 Live sessions from home, he corrects your form in real time and the plan is made for you.

If you've been meaning to start, try a session: {link}
Tell him I sent you 😉`,
    },
    {
        id: 'r-ask',
        channel: 'refer',
        title: 'Ask clients for a referral',
        text: `Hi! Loving your progress 🙌 If you know someone who'd enjoy training like this, could you forward them this? {link}

As a thank you, you get a free extra session for every friend who joins. 🎁`,
    },
    {
        id: 'i-post',
        channel: 'insta',
        title: 'Post caption',
        poster: 'trial',
        text: `No gym? No problem. 🏠💪

Live strength and conditioning coaching, from your living room. I watch every rep and correct your form in real time.

👉 Plans: link in bio
📍 {city} and online

#onlinecoaching #strengthtraining #homeworkout #fitnesscoach #hybridtraining #fatloss #{cityTag}fitness #hybrix`,
    },
    {
        id: 'i-result',
        channel: 'insta',
        title: 'Client result caption',
        poster: 'result',
        text: `Client win 🏆 12 weeks of showing up = 6 kg down and the strongest they've ever been.

No magic. Just a plan, a coach, and consistency.

Ready to start yours? DM "START" or tap the link in bio.

#transformation #clientresults #onlinecoach #strengthtraining #{cityTag}fitness #hybrix`,
    },
    {
        id: 'n-newyear',
        channel: 'season',
        title: 'New Year',
        poster: 'offer',
        text: `🎉 New Year, stronger you!

This January, start with a FREE first session. Live coaching from home, built around your goal.

Only a few spots, first come first served 👉 {link}
– Coach {coach}`,
    },
    {
        id: 'n-summer',
        channel: 'season',
        title: 'Summer ready',
        poster: 'batch',
        text: `☀️ 8 weeks to summer-ready.

Strength + conditioning, live online, 3 days a week. Progress tracked every week in the app.

Batch starts Monday 👉 {link}`,
    },
    {
        id: 'n-festive',
        channel: 'season',
        title: 'Festive season',
        poster: 'offer',
        text: `🪔 Festive season = sweets season 😄

Stay active through the celebrations with short, effective live sessions from home. Festive offer: first session free.

Book now 👉 {link}
– Coach {coach}`,
    },
];

/** The plans as lines for messages: "• Core 1-on-1 – ₹7,500/month (3× a week)". */
export const plansText = (s: AppState) => {
    const list = visiblePlans(s.plans);
    const lines = list.map((p) => `• ${p.name} – ₹${Math.round(p.price).toLocaleString('en-IN')}${BILLING[p.billing].per}${planLine(p) ? ` (${planLine(p).split(' · ').slice(1).join(', ') || planLine(p)})` : ''}`);
    if (customOf(s.plans).on && s.plans) lines.push('• Custom plan – built just for you');
    return lines.join('\n') || '• 1-on-1 and group coaching, live online';
};
/** The plans as poster rows: "Core 1-on-1 | ₹7,500/mo". */
export const plansRows = (s: AppState) => {
    const rows = visiblePlans(s.plans)
        .slice(0, 5)
        .map((p) => `${p.name} | ₹${Math.round(p.price).toLocaleString('en-IN')}${BILLING[p.billing].per.replace('/month', '/mo').replace(' one-time', '')}`);
    if (customOf(s.plans).on && s.plans && rows.length < 5) rows.push('Custom plan | Ask');
    return rows.join('\n');
};

export interface FillCtx {
    coach: string;
    link: string;
    phone: string;
    city: string;
    plans: string;
    firstPlan: string;
    offer: string;
}
export const fillCtx = (s: AppState, link: string): FillCtx => {
    const list = visiblePlans(s.plans);
    const cheapest = [...list].sort((a, b) => a.price / Math.max(BILLING[a.billing].months, 0.25) - b.price / Math.max(BILLING[b.billing].months, 0.25))[0];
    const offer = list.find((p) => p.offer)?.offer;
    return {
        coach: s.trainer.name.split(' ')[0],
        link,
        phone: s.trainer.phone,
        city: (s.trainer.location || 'Bengaluru').split(',')[0].trim(),
        plans: plansText(s),
        firstPlan: cheapest ? `₹${Math.round(cheapest.price).toLocaleString('en-IN')}${BILLING[cheapest.billing].per}` : 'a small monthly fee',
        offer: offer ? `🎁 ${offer} on ${list.find((p) => p.offer)?.name}.` : '🎁 Your first session is free.',
    };
};
export const fill = (text: string, c: FillCtx) =>
    text
        .replace(/\{coach\}/g, c.coach)
        .replace(/\{link\}/g, c.link)
        .replace(/\{phone\}/g, c.phone)
        .replace(/\{cityTag\}/g, c.city.toLowerCase().replace(/[^a-z]/g, ''))
        .replace(/\{city\}/g, c.city)
        .replace(/\{plans\}/g, c.plans)
        .replace(/\{firstPlan\}/g, c.firstPlan)
        .replace(/\{offer\}/g, c.offer);
