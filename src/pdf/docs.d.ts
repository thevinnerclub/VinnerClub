import type { Client, Invoice, Trainer } from '../data';
import type { ExerciseLog } from '../workouts';

export interface PdfTrainer { name: string; title?: string; email?: string; phone?: string; location?: string }
export interface PdfClient { name: string; email?: string; phone?: string; address?: string; plan?: string; level?: string; goal?: string }
export interface Brand { accent: string; energy?: string }

export declare const inr: (n: number) => string;
export declare const fmtDate: (v: string | number | Date) => string;
export declare const dur: (ms: number) => string;

export declare const invoicePdf: (o: Brand & { trainer: PdfTrainer | Trainer; client: PdfClient | Client; invoice: Invoice; number: string; status: 'paid' | 'pending' | 'overdue'; paymentNote?: string }) => ArrayBuffer;

export interface PdfSession {
    start: string;
    durationMin: number;
    status: string;
    workout: string;
    focus?: string;
    minutesAttended?: number;
    calories?: number;
    setsLogged?: number;
    volume?: number;
    movedFrom?: string;
    cancelReason?: string;
    request?: unknown;
}
export interface PdfPlan { name: string; focus?: string; durationMin?: number; exercises: Array<{ name: string; sets: number; reps: string; load: string; rest: string }> }
export declare const schedulePdf: (o: Brand & { trainer: PdfTrainer | Trainer; client: PdfClient | Client; kind: 'upcoming' | 'completed'; from: number; to: number; sessions: PdfSession[]; plans: PdfPlan[] }) => ArrayBuffer;

export interface TimingEvent { t: number; k: 'ex' | 'exDone' | 'set' | 'rest' | 'restEnd'; ex: number; set?: number; sec?: number; by: 'trainer' | 'client' }
export interface TimingSet { n: number; at: number; workMs: number; kg: number; value: number; by: 'trainer' | 'client'; restMs: number; restPlanMs: number }
export interface TimingExercise { index: number; name: string; planned: number; reps: string; restPlan: string; ms: number; first: number | null; done: boolean; sets: TimingSet[]; unit: string }
export interface Timing { start: number; end: number; totalMs: number; restMs: number; workMs: number; setsDone: number; exercises: TimingExercise[]; byClient: number; byTrainer: number }
export declare const computeTiming: (o: { startedAt: number; endedAt: number; events: TimingEvent[]; plan: Array<{ name: string; sets: number; reps: string; rest: string }>; logs: ExerciseLog[] }) => Timing;
export declare const timingPdf: (o: Brand & { trainer: PdfTrainer | Trainer; client: PdfClient | Client; workout: string; date: number; timing: Timing; notes?: string }) => ArrayBuffer;

export interface PdfSessionExercise { name: string; plan: string; rest: string; planned: number; unit: string; sets: Array<{ kg: number; value: number; done: boolean }>; timeMs?: number; pr?: boolean }
export declare const sessionPdf: (o: Brand & { trainer: PdfTrainer | Trainer; client: PdfClient | Client; workout: string; focus?: string; groupName?: string; date: number; endedAt?: number; minutes?: number; calories?: number; exercises: PdfSessionExercise[]; feeling?: string; clientNotes?: string; notes?: string }) => ArrayBuffer;

export declare const letterheadPdf: (o: Partial<Brand> & { trainer: PdfTrainer | Trainer; site?: string }) => ArrayBuffer;
