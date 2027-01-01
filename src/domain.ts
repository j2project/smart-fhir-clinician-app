/**
 * The app’s own records, the panels they end up in, and their order. src/counts.ts says which of them count.
 * No React and no network. Everything is handed in, so the rules can be read and tested alone.
 */
import type { Verdict } from './counts';
import { span } from './dates';
import type { Span } from './dates';

/* ---------- Records, in the app’s own shape ---------- */

export type PanelKey = 'allergies' | 'problems' | 'orders' | 'vitals' | 'results';
/** Allergies come first, because that is the panel where a gap can hurt somebody. */
export const PANELS = ['allergies', 'problems', 'orders', 'vitals', 'results'] as const;

export interface Code {
  readonly system: string;
  readonly code: string;
}

/** The day something began, or only the day somebody wrote it down. They can be years apart. */
export interface Dated {
  readonly date: string | null;
  readonly dated: 'start' | 'recorded';
}

interface Entry {
  readonly id: string;
  /** Null when the record doesn’t name the thing. */
  readonly name: string | null;
  readonly codes: readonly Code[];
  readonly date: string | null;
  /** Only where a record can mean two kinds of date. */
  readonly dated?: Dated['dated'];
  /** The date the server sorts by, when it isn’t the one that is shown. */
  readonly written?: string | null;
  /** What else one record holds, such as a pulse beside a blood pressure. */
  readonly others?: readonly Part[];
}

/** Null means the record doesn’t say, or says it in a code this app doesn’t know. */
export interface Stated {
  readonly clinical: string | null;
  readonly verification: string | null;
}

/** True for “no known problems” and the like, which takes the place of a record and names nothing. */
interface Spoken {
  readonly sentence: boolean;
}

export type Problem = Entry & Stated & Dated & Spoken;

export type About = 'all' | 'medication' | 'food' | 'environment' | 'insects' | 'animals' | 'latex';

/** “No known allergies” is a finding. “Nobody asked” is a gap. */
export interface Statement {
  readonly says: 'noneKnown' | 'notAsked' | 'noInformation';
  readonly about: About;
  /** False when the app has it only from the words. */
  readonly coded: boolean;
}

export interface Reaction {
  readonly what: readonly string[];
  /** As the record has it. “Unclear” is a code FHIR doesn’t know. */
  readonly severity: 'mild' | 'moderate' | 'severe' | 'unclear' | null;
}

export type Allergy = Entry &
  Stated &
  Dated & {
    readonly criticality: 'high' | 'low' | 'unable-to-assess' | null;
    readonly reactions: readonly Reaction[];
    readonly kinds: readonly string[];
    readonly statement: Statement | null;
  };

export interface Order extends Entry, Spoken {
  readonly status: string;
  readonly intent: string;
  /** An order can say “don’t give this”. */
  readonly forbids: boolean;
  readonly dosage: string | null;
}

export interface Amount {
  readonly is: 'amount';
  readonly number: number;
  readonly unit: string | null;
  readonly sign: string | null;
}
export interface Words {
  readonly is: 'words';
  readonly text: string;
}
export interface Part {
  readonly name: string | null;
  readonly codes: readonly Code[];
  readonly value: Amount | Words;
}
export type Value =
  | Amount
  | Words
  | { readonly is: 'pressure'; readonly systolic: Amount | null; readonly diastolic: Amount | null }
  | { readonly is: 'parts'; readonly parts: readonly Part[] };

export interface Measure extends Entry {
  readonly status: string;
  readonly categories: readonly string[];
  readonly value: Value | null;
  /** Parts that stand beside the value, in the same record. */
  readonly others: readonly Part[];
  /** How many parts have no value this app can read. */
  readonly unread: number;
  /** The normal range the record gives, word for word. The app never judges a number itself. */
  readonly range: string | null;
}

export interface Records {
  readonly allergies: Allergy;
  readonly problems: Problem;
  readonly orders: Order;
  readonly vitals: Measure;
  readonly results: Measure;
}

export interface Patient {
  readonly id: string;
  readonly name: string | null;
  readonly born: string | null;
  readonly number: string | null;
  /** A date, or true when the record only says that the person died. */
  readonly died: string | boolean;
  /** False only when the record says that it isn’t in use. */
  readonly active: boolean;
  /** Another record took its place, for example after two were merged. */
  readonly replaced: boolean;
  /** It carries a condition this app doesn’t know. */
  readonly conditional: boolean;
}

/* ---------- What can go wrong while reading ---------- */

export type Trouble =
  | { readonly is: 'signedOut' }
  | { readonly is: 'refused' }
  | { readonly is: 'notFound' }
  | { readonly is: 'busy'; readonly seconds: number | null }
  | { readonly is: 'down' }
  | { readonly is: 'noAnswer' }
  | { readonly is: 'rejected' }
  | { readonly is: 'unreadable' }
  | { readonly is: 'strangeLink' }
  | { readonly is: 'otherPatient' }
  /** The server answered, and added that something about the search didn’t work. */
  | { readonly is: 'warned' };

/** What is known about records that weren’t read. */
export type Rest =
  | { readonly is: 'none' }
  | { readonly is: 'more' }
  | { readonly is: 'cut'; readonly trouble: Trouble };

/* ---------- Panels ---------- */

export interface LeftOut {
  readonly id: string;
  /** Null when the record can’t be named, or must not be: it belongs to somebody else. */
  readonly what: string | null;
  readonly why: string;
  /** True for a record that was right once, such as a resolved problem. */
  readonly earlier: boolean;
  /** “Unread” had a wrong shape, so nothing in it counts. Nothing is said about a record of somebody else. */
  readonly from: 'here' | 'unread' | 'other';
  readonly date: string | null;
  readonly dated?: Dated['dated'] | undefined;
  /** What it was about, also in its parts. Empty when nobody can tell. */
  readonly codes: readonly Code[];
}

export interface Item<T> {
  readonly record: T;
  /** Something the reader has to know about this record, such as “Not final”. */
  readonly mark: string | null;
}

export interface Shown<T> {
  readonly items: readonly Item<T>[];
  readonly leftOut: readonly LeftOut[];
  readonly rest: Rest;
  /** False when newer records could be among the ones that weren’t read. */
  readonly newestKnown: boolean;
  /** False when newer records could be anywhere the app didn’t look. Then nothing may be called “latest”. */
  readonly latestKnown: boolean;
  /** True when every record on the list has what the list is sorted by. */
  readonly sorted: boolean;
}

/** “Unusable” is a permission with a limit that this app can’t repeat in a search. */
export type Gap = 'missing' | 'unusable';

export type Access =
  | { readonly is: 'all' }
  | { readonly is: 'part'; readonly limits: readonly string[] }
  | { readonly is: 'none'; readonly why: Gap };

export interface Wait {
  readonly seconds: number;
  readonly why: 'busy' | 'down' | 'noAnswer';
}

/** Seven cases. A screen can’t forget one, because the build breaks. */
export type Panel<T> =
  | { readonly is: 'reading'; readonly wait: Wait | null }
  | ({ readonly is: 'found' } & Shown<T>)
  | { readonly is: 'nothing' }
  | ({ readonly is: 'part'; readonly limits: readonly string[] } & Shown<T>)
  | { readonly is: 'notAllowed'; readonly why: Gap | 'refused' }
  | ({ readonly is: 'leftOut' } & Shown<T>)
  | { readonly is: 'failed'; readonly trouble: Trouble };

export type Panels = { readonly [K in PanelKey]: Panel<Records[K]> };

/** Checked records of one panel, before the rules look at them. */
export interface Read<T> {
  readonly records: readonly T[];
  readonly leftOut: readonly LeftOut[];
  readonly rest: Rest;
}

/* ---------- Order ---------- */

/** Newest first. A record without a readable date goes last. */
export function newestFirst(a: { date: string | null }, b: { date: string | null }): number {
  const x = span(a.date),
    y = span(b.date);
  if (!x || !y) return x ? -1 : y ? 1 : 0;
  return y.from - x.from;
}

/**
 * True when the dates show that the list runs from new to old. The server doesn’t confirm it, so the dates have to.
 * No record may be clearly newer than the one before it, and the last one has to be clearly older than the first.
 */
export function cameNewestFirst(dates: readonly (string | null)[]): boolean {
  let first: Span | null = null,
    last: Span | null = null;
  for (const d of dates) {
    const s = span(d);
    // Without a date nobody can say where it belongs.
    if (!s || (last && s.from > last.to)) return false;
    first ??= s;
    last = s;
  }
  return first !== null && last !== null && last.to < first.from;
}

const RISK = { high: 0, 'unable-to-assess': 1, low: 3 };
/** By how serious the record says it is. “The record doesn’t say” stands before “low”. */
export const mostSeriousFirst = (a: Allergy, b: Allergy) =>
  (a.criticality ? RISK[a.criticality] : 2) - (b.criticality ? RISK[b.criticality] : 2) ||
  newestFirst(a, b);

export interface Sorting<T> {
  readonly compare: (a: T, b: T) => number;
  /** Whether the record has what the list is sorted by. Null for one that stands outside the list. */
  readonly has: (r: T) => boolean | null;
}
export const BY_DATE: Sorting<{ readonly date: string | null }> = {
  compare: newestFirst,
  has: (r) => span(r.date) !== null,
};
export const BY_RISK: Sorting<Allergy> = {
  compare: mostSeriousFirst,
  has: (r) => (r.statement ? null : r.criticality === 'high' || r.criticality === 'low'),
};

/* ---------- From records to a panel ---------- */

export function toPanel<T extends Entry>(
  read: Read<T>,
  access: Access,
  rule: (r: T) => Verdict,
  { compare, has }: Sorting<T> = BY_DATE,
): Panel<T> {
  if (access.is === 'none') return { is: 'notAllowed', why: access.why };
  const items: Item<T>[] = [],
    leftOut: LeftOut[] = [...read.leftOut];
  for (const record of read.records) {
    const v = rule(record),
      { id, name, date, dated, others = [] } = record;
    if (v.is === 'shown') items.push({ record, mark: v.mark });
    else {
      const codes = [...record.codes, ...others.flatMap((p) => p.codes)];
      leftOut.push({
        id,
        what: name,
        why: v.why,
        earlier: v.earlier,
        from: 'here',
        date,
        dated,
        codes,
      });
    }
  }
  items.sort((a, b) => compare(a.record, b.record));
  const { rest } = read,
    listed = items.map((x) => has(x.record)).filter((x) => x !== null),
    newestKnown =
      rest.is === 'none' ||
      cameNewestFirst(read.records.map((r) => (r.written === undefined ? r.date : r.written))),
    warned = rest.is === 'cut' && rest.trouble.is === 'warned';
  const all: Shown<T> = {
    items,
    leftOut,
    rest,
    newestKnown,
    latestKnown: newestKnown && !warned && access.is === 'all',
    sorted: listed.length > 1 && listed.every(Boolean),
  };
  if (access.is === 'part') return { is: 'part', limits: access.limits, ...all };
  if (items.length > 0) return { is: 'found', ...all };
  if (leftOut.length > 0) return { is: 'leftOut', ...all };
  // Nothing came, and still there was a sign of more. That isn’t “nothing on file”.
  if (rest.is === 'cut') return { is: 'failed', trouble: rest.trouble };
  if (rest.is === 'more') return { is: 'failed', trouble: { is: 'unreadable' } };
  return { is: 'nothing' };
}

/** A 403 means the same to the reader as a missing permission. */
export const failedPanel = <T>(trouble: Trouble): Panel<T> =>
  trouble.is === 'refused' ? { is: 'notAllowed', why: 'refused' } : { is: 'failed', trouble };
