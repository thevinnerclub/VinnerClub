// Everything on the Settings page, for the search box: each card and switch, with the tab it's on.
// The titles match what's on screen, so a result can scroll to it. Add new settings here too.
import type { SettingsTab as SettingsTabId } from './Settings';

export interface SettingEntry {
    tab: SettingsTabId;
    title: string;
    sub: string;
    /** The card it sits in, when it's a switch or row inside one. */
    in: string;
    /** Extra words people may search for. */
    kw: string;
}

export const SETTINGS_INDEX: SettingEntry[] = [
    {
        "tab": "clientapp",
        "title": "Client colours",
        "sub": "The colours each client sees by default. Set a client's gender on the Clients page.",
        "in": "",
        "kw": "colors color theme palette women men gender pink blue"
    },
    {
        "tab": "clientapp",
        "title": "Let clients pick their own colours",
        "sub": "Shows the My colours picker in their profile. Off: everyone sees the colours above.",
        "in": "Client colours",
        "kw": "colors color theme"
    },
    {
        "tab": "clientapp",
        "title": "Your own portal colours",
        "sub": "What you see, and what clients set to \"Your colours\" see.",
        "in": "Client colours",
        "kw": "colors color theme accent brand"
    },
    {
        "tab": "clientapp",
        "title": "Home screen",
        "sub": "What clients see when they open Vinner.",
        "in": "",
        "kw": ""
    },
    {
        "tab": "clientapp",
        "title": "Welcome banner",
        "sub": "Greeting, countdown to the next session and their stats.",
        "in": "Home screen",
        "kw": "hero greeting countdown"
    },
    {
        "tab": "clientapp",
        "title": "Fold the banner away after",
        "sub": "It stays a bit longer on a client's first visit.",
        "in": "Home screen",
        "kw": "banner seconds timer hide collapse"
    },
    {
        "tab": "clientapp",
        "title": "Workout card in the banner",
        "sub": "Shows the exercises of their next session one after another.",
        "in": "Home screen",
        "kw": ""
    },
    {
        "tab": "clientapp",
        "title": "Playful greetings and quotes",
        "sub": "Fun lines written for women and men. Off: calm, neutral greetings for everyone.",
        "in": "Home screen",
        "kw": "fun jokes funny copy"
    },
    {
        "tab": "clientapp",
        "title": "Note to all clients",
        "sub": "A standing note at the top of every client's My sessions. For news and targeted messages, use Announcements.",
        "in": "Home screen",
        "kw": "welcome message coach note"
    },
    {
        "tab": "sessions",
        "title": "During sessions",
        "sub": "",
        "in": "",
        "kw": ""
    },
    {
        "tab": "sessions",
        "title": "Show each exercise's animation when it starts",
        "sub": "A pop-up for a few seconds. The thumbnail in the workout panel stays either way.",
        "in": "During sessions",
        "kw": ""
    },
    {
        "tab": "sessions",
        "title": "Celebrations",
        "sub": "Confetti when a session ends, and the personal best and streak screens.",
        "in": "During sessions",
        "kw": "confetti personal best streak"
    },
    {
        "tab": "sessions",
        "title": "Achievement cards to share",
        "sub": "When a client reaches a milestone (first workout, 4-week streak, 1,000 calories…), they get a story card with your name and link to post on Instagram or WhatsApp.",
        "in": "During sessions",
        "kw": "badges milestones instagram story"
    },
    {
        "tab": "clientapp",
        "title": "Motion",
        "sub": "For clients who find moving screens distracting, or have older phones.",
        "in": "",
        "kw": ""
    },
    {
        "tab": "clientapp",
        "title": "Animations",
        "sub": "Off: nothing moves on clients' screens. No sliding pages or moving banners, exercise animations show as still pictures, no pop-ups or confetti.",
        "in": "Motion",
        "kw": "motion reduce still"
    },
    {
        "tab": "clientapp",
        "title": "Page layout for clients",
        "sub": "Choose the order of the sections on each client page, and hide the ones you don't want them to see.",
        "in": "",
        "kw": "arrange order hide sections pages"
    },
    {
        "tab": "clientapp",
        "title": "Let clients rearrange their own pages",
        "sub": "Shows the Arrange page button to clients. When you change a layout here, it replaces what they arranged.",
        "in": "Page layout for clients",
        "kw": ""
    },
    {
        "tab": "emails",
        "title": "Emails",
        "sub": "Automatic emails from your Gmail to clients.",
        "in": "",
        "kw": ""
    },
    {
        "tab": "sessions",
        "title": "Video calls",
        "sub": "Calls connect directly when they can. On mobile data and office Wi-Fi they often can't, and go through your TURN server instead.",
        "in": "",
        "kw": "turn relay connection check ice stun"
    },
    {
        "tab": "sessions",
        "title": "Check call connection",
        "sub": "Tests whether calls connect directly or need the relay.",
        "in": "Video calls",
        "kw": "turn relay ice test network"
    },
    {
        "tab": "sessions",
        "title": "Reports and PDFs",
        "sub": "Session report and timing report after each live session, and payment details on invoices.",
        "in": "Reports and PDFs",
        "kw": "report pdf timing session report share whatsapp email"
    },
    {
        "tab": "sessions",
        "title": "Offer the session report after each live session",
        "sub": "",
        "in": "Reports and PDFs",
        "kw": "report pdf"
    },
    {
        "tab": "sessions",
        "title": "Payment details on invoices",
        "sub": "UPI, bank or other payment note printed on invoices.",
        "in": "Reports and PDFs",
        "kw": "upi bank invoice pdf payment note"
    },
    {
        "tab": "notify",
        "title": "Session reminders",
        "sub": "A reminder before each session, with a chime.",
        "in": "",
        "kw": "notifications reminder minutes before alert"
    },
    {
        "tab": "notify",
        "title": "Remind me before sessions",
        "sub": "5, 10, 15, 20, 30 or 60 minutes before.",
        "in": "Session reminders",
        "kw": "minutes lead time"
    },
    {
        "tab": "notify",
        "title": "Play a chime",
        "sub": "",
        "in": "Session reminders",
        "kw": "sound"
    },
    {
        "tab": "notify",
        "title": "Alerts on phone and laptop",
        "sub": "Notifications on this device even when Vinner is closed.",
        "in": "Session reminders",
        "kw": "push notifications phone"
    },
    {
        "tab": "notify",
        "title": "Also notify me when",
        "sub": "Client requests, cancellations and payments due.",
        "in": "",
        "kw": "requests cancellations payments overdue bell"
    },
    {
        "tab": "emails",
        "title": "Send automatic emails",
        "sub": "Emails from your Gmail to clients with a confirmed email.",
        "in": "Emails from",
        "kw": "gmail mail smtp"
    },
    {
        "tab": "emails",
        "title": "New invoice",
        "sub": "Email the invoice PDF when you create it.",
        "in": "Emails from",
        "kw": "mail invoice"
    },
    {
        "tab": "emails",
        "title": "Receipt when paid",
        "sub": "",
        "in": "Emails from",
        "kw": "mail payment"
    },
    {
        "tab": "emails",
        "title": "Payment reminders",
        "sub": "Due tomorrow, and overdue after 1, 7 and 14 days.",
        "in": "Emails from",
        "kw": "mail overdue due"
    },
    {
        "tab": "emails",
        "title": "Session reminder",
        "sub": "An email a few hours before each session.",
        "in": "Emails from",
        "kw": "mail"
    },
    {
        "tab": "emails",
        "title": "Booked, moved or cancelled",
        "sub": "Email clients when a session changes.",
        "in": "Emails from",
        "kw": "mail reschedule"
    },
    {
        "tab": "calendar",
        "title": "Google Calendar",
        "sub": "Every booked session as an event, with clients invited.",
        "in": "",
        "kw": "calendar google invite events oauth"
    },
    {
        "tab": "calendar",
        "title": "Add booked sessions to calendars",
        "sub": "",
        "in": "Google Calendar",
        "kw": "calendar events"
    },
    {
        "tab": "calendar",
        "title": "Invite the client",
        "sub": "",
        "in": "Google Calendar",
        "kw": "calendar invite attendee"
    },
    {
        "tab": "team",
        "title": "Roles",
        "sub": "Who runs Vinner: Navin and Amit.",
        "in": "",
        "kw": "admin coach technical people"
    },
    {
        "tab": "team",
        "title": "Your name and title",
        "sub": "",
        "in": "Roles",
        "kw": "name title rename"
    },
    {
        "tab": "users",
        "title": "People",
        "sub": "Everyone who can sign in, when they were last active, and the device of their latest sign-in.",
        "in": "",
        "kw": "access users last active device login sign out everywhere activity revoke"
    },
    {
        "tab": "guests",
        "title": "Guest visits",
        "sub": "People who opened Vinner without signing in.",
        "in": "",
        "kw": "guests visitors traffic pages browsers retention"
    },
    {
        "tab": "logins",
        "title": "Session length",
        "sub": "How long someone stays signed in on a device. Default is 30 days.",
        "in": "",
        "kw": "session validity expiry stay signed in trainer clients hours days"
    },
    {
        "tab": "tabperms",
        "title": "Navin\x27s tabs",
        "sub": "Choose which tabs Navin can open.",
        "in": "",
        "kw": "permissions hide tabs navin trainer switch"
    },
    {
        "tab": "passwords",
        "title": "Initial passwords",
        "sub": "Set your own password, and the first password for Navin.",
        "in": "",
        "kw": "password generate reset amit navin first sign-in"
    },
    {
        "tab": "data",
        "title": "Data version and migrations",
        "sub": "",
        "in": "",
        "kw": "version migrate"
    },
    {
        "tab": "data",
        "title": "In the database",
        "sub": "How many records of each kind are saved.",
        "in": "",
        "kw": "records tables counts"
    },
    {
        "tab": "data",
        "title": "Backup and restore",
        "sub": "Download a backup, or restore one.",
        "in": "",
        "kw": "backup restore download export import"
    },
    {
        "tab": "data",
        "title": "Remove demo data and start fresh",
        "sub": "Remove the demo clients, sessions and invoices.",
        "in": "",
        "kw": "demo reset clear start fresh delete"
    },
    {
        "tab": "system",
        "title": "Maintenance mode",
        "sub": "Show clients a \"Back soon\" screen, now or at a set time.",
        "in": "",
        "kw": "maintenance downtime offline back soon"
    },
    {
        "tab": "system",
        "title": "To fix before launch",
        "sub": "Checks like default passwords and missing setup.",
        "in": "",
        "kw": "checklist warnings passwords launch"
    },
    {
        "tab": "system",
        "title": "App",
        "sub": "Version and build.",
        "in": "",
        "kw": "version commit build"
    },
    {
        "tab": "system",
        "title": "Hosting",
        "sub": "Where Vinner runs.",
        "in": "",
        "kw": "server render vercel"
    },
    {
        "tab": "system",
        "title": "Database",
        "sub": "",
        "in": "",
        "kw": "neon postgres db"
    },
    {
        "tab": "system",
        "title": "Call alerts",
        "sub": "Phone alerts set up on the server.",
        "in": "",
        "kw": "push vapid notifications"
    },
    {
        "tab": "system",
        "title": "Activity log",
        "sub": "Sign-ins, changes, backups and security events.",
        "in": "",
        "kw": "audit history log sign-ins"
    },
    {
        "tab": "system",
        "title": "Insights · last 7 days",
        "sub": "Sign-ins, active clients, failed sign-ins and backups.",
        "in": "Activity log",
        "kw": "stats sign-ins"
    },
    {
        "tab": "system",
        "title": "Security alerts",
        "sub": "Alerts to Amit for failed sign-ins, new addresses and errors.",
        "in": "",
        "kw": "security failed sign-ins login alert"
    },
    {
        "tab": "system",
        "title": "Failed sign-ins before an alert",
        "sub": "",
        "in": "Security alerts",
        "kw": "login password attempts"
    },
    {
        "tab": "system",
        "title": "Admin sign-in from a new address",
        "sub": "",
        "in": "Security alerts",
        "kw": "ip login"
    },
    {
        "tab": "system",
        "title": "Backup overdue after",
        "sub": "",
        "in": "Security alerts",
        "kw": "backup"
    },
    {
        "tab": "system",
        "title": "Maintenance alert after",
        "sub": "",
        "in": "Security alerts",
        "kw": "maintenance"
    },
    {
        "tab": "performance",
        "title": "Visits and speed per day",
        "sub": "",
        "in": "",
        "kw": "speed load time vitals"
    },
    {
        "tab": "performance",
        "title": "By device",
        "sub": "",
        "in": "",
        "kw": "phone laptop browser"
    },
    {
        "tab": "performance",
        "title": "Page load details",
        "sub": "LCP, INP and layout jumps.",
        "in": "",
        "kw": "lcp inp cls vitals"
    },
    {
        "tab": "performance",
        "title": "Server requests",
        "sub": "How long each API route takes.",
        "in": "",
        "kw": "api latency slow"
    },
    {
        "tab": "performance",
        "title": "Latest errors in browsers",
        "sub": "",
        "in": "",
        "kw": "errors crashes bugs"
    },
    {
        "tab": "usage",
        "title": "Relay traffic this month",
        "sub": "Data that went through the TURN relay.",
        "in": "",
        "kw": "turn relay cloudflare gb data cost"
    },
    {
        "tab": "usage",
        "title": "Data per day (GB)",
        "sub": "",
        "in": "",
        "kw": "traffic"
    },
    {
        "tab": "usage",
        "title": "Calls",
        "sub": "Each call: length, path, data and quality.",
        "in": "",
        "kw": "call history"
    },
    {
        "tab": "video",
        "title": "How to choose the quality",
        "sub": "Smart, best or saver.",
        "in": "",
        "kw": "quality mode smart saver best"
    },
    {
        "tab": "video",
        "title": "Monthly relay budget",
        "sub": "GB of relay traffic per month.",
        "in": "",
        "kw": "budget gb turn cost"
    },
    {
        "tab": "video",
        "title": "Highest quality",
        "sub": "720p, 480p, 360p or 240p.",
        "in": "",
        "kw": "resolution 720p hd"
    },
    {
        "tab": "video",
        "title": "Send only what's seen",
        "sub": "Match the picture to the screen size.",
        "in": "",
        "kw": "bandwidth tile size"
    },
    {
        "tab": "video",
        "title": "Tiny picture when the video isn't on screen",
        "sub": "",
        "in": "Send only what's seen",
        "kw": "hidden bandwidth"
    },
    {
        "tab": "apps",
        "title": "Build service",
        "sub": "GitHub or GitLab pipeline that builds the apps.",
        "in": "",
        "kw": "github gitlab ci pipeline"
    },
    {
        "tab": "apps",
        "title": "Build the apps",
        "sub": "Android and iPhone builds.",
        "in": "",
        "kw": "android iphone ios apk build"
    },
    {
        "tab": "apps",
        "title": "A link for testers, works 7 days",
        "sub": "",
        "in": "",
        "kw": "download test link apk"
    },
    {
        "tab": "apps",
        "title": "Signing and publishing",
        "sub": "",
        "in": "",
        "kw": "keystore apple certificate sign"
    },
    {
        "tab": "apps",
        "title": "App details",
        "sub": "Name, version and icons.",
        "in": "",
        "kw": "version name"
    },
    {
        "tab": "apps",
        "title": "Published for clients",
        "sub": "The app clients get from the About page.",
        "in": "",
        "kw": "download publish"
    },
    {
        "tab": "activity",
        "title": "Activity log",
        "sub": "Everything the system recorded, newest first, with filters and CSV export.",
        "in": "",
        "kw": "audit log history events sign-ins failed logins invites password changes export csv search"
    },
    {
        "tab": "invites",
        "title": "Client invites",
        "sub": "Sign-in invites Navin made for clients: waiting, opened, or run out.",
        "in": "",
        "kw": "invite pending used expired link"
    },
    {
        "tab": "mail",
        "title": "Email",
        "sub": "Whether Vinner can send email, and the latest emails it sent or failed to send.",
        "in": "",
        "kw": "smtp mail status sent failed sample test"
    }
];