// The client pages Navin can lay out in Settings, with their sections (ids match each page's Arrange blocks).
import { lookOf } from './data';
import { useStore } from './store';

export const CLIENT_PAGES: Array<{ key: string; label: string; blocks: Array<{ id: string; label: string }> }> = [
    {
        key: 'mysessions',
        label: 'My sessions',
        blocks: [
            { id: 'messages', label: 'Your announcements' },
            { id: 'streak', label: 'Training streak' },
            { id: 'next', label: 'Next session and coming up' },
            { id: 'history', label: 'Session history' },
        ],
    },
    {
        key: 'program',
        label: 'My program',
        blocks: [
            { id: 'next', label: 'This week and up next' },
            { id: 'exercises', label: 'My exercises' },
            { id: 'workouts', label: 'Workout plans' },
        ],
    },
    {
        key: 'progress',
        label: 'My progress',
        blocks: [
            { id: 'kpis', label: 'Key figures' },
            { id: 'achievements', label: 'My achievements' },
            { id: 'calendar', label: 'Training calendar' },
            { id: 'weight', label: 'Body weight' },
            { id: 'charts', label: 'Weekly sessions and training mix' },
            { id: 'streak', label: 'Training streak' },
            { id: 'workouts', label: 'Workout progress and history' },
        ],
    },
    {
        key: 'payments',
        label: 'Payments',
        blocks: [
            { id: 'kpis', label: 'Plan and amount due' },
            { id: 'invoices', label: 'Invoices' },
        ],
    },
    {
        key: 'profile',
        label: 'My profile',
        blocks: [
            { id: 'details', label: 'About me' },
            { id: 'contact', label: 'Contact and email' },
            { id: 'plan', label: 'Plan and payments' },
            { id: 'alerts', label: 'Calendar and emails' },
            { id: 'account', label: 'Sign-in' },
            { id: 'coach', label: 'My coach' },
        ],
    },
];

/** Props for a client page's <Arrange>: Navin's layout, and whether the client may change it. Nothing for Navin's own view. */
export const useClientLayout = (page: string) => {
    const { state, role } = useStore();
    if (role.kind !== 'client') return {};
    const look = lookOf(state);
    return { preset: look.layouts[page], locked: !look.clientsArrange };
};
