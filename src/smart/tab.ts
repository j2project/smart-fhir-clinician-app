/** What this tab remembers: a sign-in that is under way, or only that there was one. Another tab never sees it. */
import * as z from 'zod/mini';

/** Opened from a patient’s chart, or opened by itself. */
const WAYS = ['chart', 'alone'] as const;
export type Way = (typeof WAYS)[number];

const KEY = 'smart-fhir-clinician-app';

const Marker = z.object({
  state: z.string(),
  server: z.string(),
  way: z.enum(WAYS),
  /** True until the answer comes back. A “state” counts once. */
  waiting: z.boolean(),
});
export type Marker = z.infer<typeof Marker>;

/** How the last visit ended. It names no patient and holds no pass, so it may stay until somebody chooses what comes next. */
const Note = z.object({
  over: z.enum(['unfinished', 'ranOut']),
  way: z.nullable(z.enum(WAYS)),
});
export type Note = z.infer<typeof Note>;

function remembered(key: string): unknown {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null');
  } catch {
    // Damaged or blocked storage counts as empty. The person signs in again.
    return null;
  }
}

export function marker(): Marker | null {
  const read = Marker.safeParse(remembered(KEY));
  return read.success ? read.data : null;
}

export function note(): Note | null {
  const read = Note.safeParse(remembered(KEY));
  return read.success ? read.data : null;
}

/** Also true when what is kept can’t be read. Then something was here, and nobody knows what. */
export function hadVisit(): boolean {
  try {
    return sessionStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

/** Counts up each time a visit ends. An answer that belongs to an earlier number comes too late. */
let round = 0;
export const thisRound = () => round;

function remove(keys: readonly unknown[]) {
  try {
    for (const key of keys) if (typeof key === 'string') sessionStorage.removeItem(key);
  } catch {
    // Blocked storage holds nothing to take out.
  }
}

/** Takes the pass and everything around it out of this tab. */
export function forget(): void {
  round += 1;
  // The last two names are the package’s own.
  remove([marker()?.state, remembered('SMART_KEY'), KEY, 'SMART_KEY', 'smart-auth-target']);
}

/** The same, for what one late answer of the package wrote after the visit was over. A newer sign-in stays. */
export function dropLate(state: string): void {
  remove([state]);
  if (remembered('SMART_KEY') === state) remove(['SMART_KEY']);
}

/** Throws when the browser blocks storage, because without it no sign-in can be finished. */
export const keep = (x: Marker) => sessionStorage.setItem(KEY, JSON.stringify(x));

export function leaveNote(x: Note): void {
  forget();
  try {
    sessionStorage.setItem(KEY, JSON.stringify(x));
  } catch {
    // Without storage there was no visit to remember either.
  }
}
