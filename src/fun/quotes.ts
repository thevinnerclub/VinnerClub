// Funny and motivational lines for loading, waiting, session done and the daily hero.
import { useEffect, useState } from 'react';

export const QUOTES = {
    loading: [
        'Warming up the dumbbells. They get cold overnight.',
        'Stretching the servers. Nobody skips leg day here.',
        'Loading gains. Please do not drop the barbell.',
        'Lacing up the shoes. Double knot, obviously.',
        'Chalking up the hands. Almost there.',
        "Counting reps so you don't have to.",
        'Hydrating the app. You should drink some water too.',
        'Adding plates to the bar. Easy, easy, okay go.',
    ],
    done: [
        'Your muscles called. They said thanks, and also ouch.',
        'Sweat is just fat crying. Today it sobbed.',
        'That session will be talked about over the next protein shake.',
        "Tomorrow's stairs might feel personal. Worth it.",
        'Done. The couch has been notified and it misses you.',
        'One session closer to opening jars on the first try.',
        'You came, you sweated, you conquered. Now stretch.',
        'Legend status: loading. Keep showing up.',
    ],
    day: [
        'Discipline is choosing what you want most over what you want now.',
        'Strong is built one boring rep at a time.',
        "The only bad workout is the one that didn't happen.",
        'Train hard, recover harder, repeat.',
        'Hybrid athlete: lifts heavy, runs far, naps proudly.',
        "You don't find energy, you build it.",
        'Consistency beats intensity. Intensity on top is a bonus.',
    ],
    dayFemale: [
        "Lift heavy. The barbell has never once asked you to smile.",
        "Plot twist: the strongest person in the gym today is you.",
        "Squat low, standards high, snacks ready.",
        "You bring the energy. The dumbbells bring the drama.",
        "Main character energy, side quest: deadlifts.",
        "Sore today, unstoppable tomorrow, slightly dramatic on the stairs.",
        "Your playlist is ready. Your glutes have been warned.",
        "Strong is the new everything. Coffee is still coffee.",
    ],
    dayMale: [
        "Skipping leg day is how legends end up as chicken drumsticks.",
        "The mirror can wait. The barbell can't.",
        "Do the warm-up. Your hamstrings have filed a complaint.",
        "Protein shake in one hand, discipline in the other. Pick both up.",
        "Grunting is optional. Showing up isn't.",
        "Lift like nobody's filming. Because Navin probably is not.",
        "Today's forecast: 100% chance of sweat, light flexing later.",
        "Your future self wants the jar lid off in one go. Train for him.",
    ],
    doneFemale: [
        "Session done. Somewhere a barbell is telling its friends about you.",
        "You crushed it. The stairs tomorrow will try to get revenge.",
        "Workout complete. Self-care unlocked: snacks and smug smiles.",
        "That was fierce. Hydrate before you become a raisin.",
        "Done! Your muscles are writing you a thank-you note. In ouch.",
    ],
    doneMale: [
        "Session done. Flexing in the next reflective surface is allowed.",
        "Beast mode: complete. The beast now requests biryani.",
        "Done. Your sofa saw that and feels threatened.",
        "Solid work, champ. Tomorrow you'll sit down like a 90-year-old.",
        "That's a wrap. Somewhere a protein shake just got nervous.",
    ],
    waiting: (coach: string) => [
        `${coach} is chalking up. Use the time to find your water bottle.`,
        'Shake it out, roll the shoulders. Pretend the warm-up counts double.',
        'Fun fact: waiting is not cardio. Jumping jacks are.',
        'Clear your space. Furniture makes a terrible spotter.',
        'Towel, water, good attitude. You are ready.',
    ],
};

export const pickOne = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

/** A quote picked once when the component mounts. */
export const useQuote = (list: string[]) => {
    const [q] = useState(() => pickOne(list));
    return q;
};

/** A quote that changes every few seconds. */
export const useRotatingQuote = (list: string[], ms = 7000) => {
    const [i, setI] = useState(() => Math.floor(Math.random() * list.length));
    useEffect(() => {
        const t = window.setInterval(() => setI((x) => x + 1), ms);
        return () => window.clearInterval(t);
    }, [ms]);
    return list[i % list.length];
};

type G = 'female' | 'male' | 'unspecified' | undefined;
const dayIndex = () => {
    const d = new Date();
    return d.getFullYear() * 372 + d.getMonth() * 31 + d.getDate();
};
/** Daily quotes for this person: the shared ones plus lines for women or men when their gender is set. */
export const dayQuotes = (g?: G) => (g === 'female' ? [...QUOTES.dayFemale, ...QUOTES.day] : g === 'male' ? [...QUOTES.dayMale, ...QUOTES.day] : QUOTES.day);
export const doneQuotes = (g?: G) => (g === 'female' ? [...QUOTES.doneFemale, ...QUOTES.done] : g === 'male' ? [...QUOTES.doneMale, ...QUOTES.done] : QUOTES.done);
export const quoteOfDay = (g?: G) => {
    const list = dayQuotes(g);
    return list[dayIndex() % list.length];
};
/** Banner heading for a client, changing day to day. */
export const heroTitle = (first: string, g?: G) => {
    const list =
        g === 'female'
            ? [`Let's make the barbell nervous, ${first}`, `Ready to slay some sets, ${first}?`, `Warm-up time, ${first}. Then chaos.`, `Glow up loading, ${first}`]
            : g === 'male'
              ? [`Leg day can't hide from you, ${first}`, `Ready to lift the heavy stuff, ${first}?`, `Time to earn the biryani, ${first}`, `Let's go, ${first}. Warm up first, flex later.`]
              : [`Ready to sweat, ${first}?`, `Let's go, ${first}`, `Time to move, ${first}`];
    return list[dayIndex() % list.length];
};

export const greeting = () => {
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

export const todayLabel = () => new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
