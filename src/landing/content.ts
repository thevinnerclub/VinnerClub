// Words on the public "About Vinner" page. Edit freely; the coach section, stats and contact
// buttons come from Navin's profile and the app's data, so those update by themselves.
import type { Focus } from '../data';

export const COPY = {
    kicker: 'Live online coaching',
    headline: ['Get strong.', 'Build your engine.', 'Train like a hybrid athlete.'],
    sub: (coach: string) =>
        `Strength, conditioning and cross training, coached live by ${coach} over video. A plan made for you, every set tracked, and progress you can actually see.`,
    ctaTitle: (coach: string) => `Ready to train with ${coach}?`,
    ctaText: 'Send a message about your goals, your schedule and any injuries. You get a plan and a login, and your first live session is booked.',
};

export const TRAINING: Array<{ focus: Focus; title: string; text: string; gif: string }> = [
    { focus: 'Strength', title: 'Strength', text: 'Squats, deadlifts, presses and pulls, coached rep by rep so you lift heavier and safer.', gif: '01_barbell_back_squat' },
    { focus: 'Conditioning', title: 'Conditioning', text: 'Intervals and engine work that build the fitness to keep going when it gets hard.', gif: '17_mountain_climber' },
    { focus: 'Cross training', title: 'Cross training', text: 'Kettlebells, carries and mixed circuits for strong, all-round, real-world fitness.', gif: '13_kettlebell_swing' },
    { focus: 'Mobility', title: 'Mobility and core', text: 'Planks, stretches and control work that keep you moving well and free of niggles.', gif: '26_forearm_plank' },
];

export const FEATURES: Array<{ icon: string; title: string; text: string }> = [
    { icon: 'video', title: 'Live video, built in', text: 'Train with your coach on live video inside Vinner. No meeting app and no links: tap Join when your session starts.' },
    { icon: 'lock', title: 'Your coach, one to one', text: 'Even in a group class your coach talks to you privately. Other clients never see or hear you.' },
    { icon: 'dumbbell', title: 'A plan made for you', text: 'Exercises picked for your goal and level, each with an animated demo so you know exactly how to move.' },
    { icon: 'clipboard', title: 'Every set tracked', text: 'Log the weight and reps you did, or let your coach log them live while you train, with a rest timer.' },
    { icon: 'trendup', title: 'Smart progression', text: 'Vinner suggests your next weight from what you did last time, so you keep getting stronger without guessing.' },
    { icon: 'award', title: 'Progress you can see', text: 'Personal bests, a chart for every lift, and a history of every workout with your coach\'s notes.' },
];

export const STEPS: Array<{ title: string; text: (coach: string) => string }> = [
    { title: 'Say hello', text: (c) => `Message ${c} about your goals, your schedule and any injuries.` },
    { title: 'Get your plan', text: () => 'You get a login and a plan built around you, with an animation for every exercise.' },
    { title: 'Train live', text: (c) => `Join live sessions from your phone or laptop. ${c} watches, corrects and keeps you going.` },
    { title: 'Watch yourself improve', text: () => 'Log your sets, hit personal bests, and let the plan move up as you get stronger.' },
];

export const WAYS: Array<{ icon: string; title: string; text: string; points: string[] }> = [
    {
        icon: 'user',
        title: '1-on-1 coaching',
        text: 'Just you and your coach on live video, with every block planned around your goal.',
        points: ['Full attention every session', 'Plan adjusted as you progress', 'Sets logged live for you'],
    },
    {
        icon: 'users',
        title: 'Small group classes',
        text: 'The energy of a live class, while your coach still checks in with you privately.',
        points: ['Up to 10 people', 'Private audio with your coach', 'Nobody else sees you'],
    },
    {
        icon: 'flame',
        title: 'Hybrid race prep',
        text: 'Running plus stations: sleds, wall balls, carries. For race day, or for being fit for everything.',
        points: ['Run and strength in one plan', 'Race-pace intervals', 'Progress tracked to race day'],
    },
];

export const BENEFITS = [
    'Train from home, the gym or a hotel room',
    'Nothing to install: it runs in your browser',
    'Your coach sees every rep and fixes form live',
    'Your plan moves up as you get stronger',
    'Sessions are live and never recorded',
    'Works on phones, tablets and laptops',
];

export const FAQ: Array<{ q: string; a: (coach: string) => string }> = [
    { q: 'Do I need to install anything?', a: () => 'No. Vinner runs in your browser on a phone, tablet or laptop. Allow your camera and microphone when you join a session.' },
    {
        q: 'How do live sessions work?',
        a: (c) => `When ${c} starts your session, the Join button lights up. You see and hear ${c}, your current exercise with its animation, your sets and your rest timer.`,
    },
    {
        q: 'Can other people see me in a group class?',
        a: () => 'No. Each person connects only to the coach. Other clients never see or hear you, and you never see them.',
    },
    { q: 'Are sessions recorded?', a: () => 'No. Sessions are live only. Video goes straight between you and your coach and is not stored.' },
    {
        q: 'How do I get an account?',
        a: (c) => `${c} creates your login after your first chat. Sign in with your username, email or mobile number, and stay signed in for 30 days.`,
    },
    {
        q: 'Can I see my progress?',
        a: () => 'Yes. Your workout log shows every set, your personal bests, a chart for each exercise, and what to aim for next time.',
    },
];
