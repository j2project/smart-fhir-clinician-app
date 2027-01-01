/**
 * The rules of the chart: what counts in a panel, what is left out and why, and what a gap is called.
 * No React and no network. Everything is handed in, so the rules can be read and tested alone.
 */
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

interface Entry {
  readonly id: string;
  /** Null when the record doesn’t name the thing. */
  readonly name: string | null;
  readonly codes: readonly Code[];
  readonly date: string | null;
  /** The date the server sorts by, when it isn’t the one that is shown. */
  readonly written?: string | null;
}

/** Null means the record doesn’t say, or says it in a code this app doesn’t know. */
interface Stated {
  readonly clinical: string | null;
  readonly verification: string | null;
}

/** The day something began, or only the day somebody wrote it down. They can be years apart. */
export interface Dated {
  readonly date: string | null;
  readonly dated: 'start' | 'recorded';
}

export type Problem = Entry & Stated & Dated;

export type Kind = 'all' | 'medication' | 'food' | 'environment';

/** “No known allergies” is a finding. “Nobody asked” is a gap. */
export interface Statement {
  readonly says: 'noneKnown' | 'notAsked' | 'noInformation';
  readonly about: Kind;
  /** False when it only stands there in words. */
  readonly coded: boolean;
}

export interface Allergy extends Entry, Stated, Dated {
  readonly criticality: 'high' | 'low' | 'unable-to-assess' | null;
  readonly reactions: readonly string[];
  readonly kinds: readonly string[];
  readonly statement: Statement | null;
}

export interface Order extends Entry {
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
export type Value =
  | Amount
  | Words
  | { readonly is: 'pressure'; readonly systolic: Amount | null; readonly diastolic: Amount | null }
  | {
      readonly is: 'parts';
      readonly parts: readonly { readonly name: string; readonly value: Amount | Words }[];
    };

export interface Measure extends Entry {
  readonly status: string;
  readonly categories: readonly string[];
  readonly value: Value | null;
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
  /** False when newer records could be among the ones that weren’t read. Then nothing may be called “latest”. */
  readonly newestKnown: boolean;
}

export type Access =
  | { readonly is: 'all' }
  | { readonly is: 'part'; readonly limits: readonly string[] }
  | { readonly is: 'none' };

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
  | { readonly is: 'notAllowed'; readonly why: 'missing' | 'refused' }
  | ({ readonly is: 'leftOut' } & Shown<T>)
  | { readonly is: 'failed'; readonly trouble: Trouble };

export type Panels = { readonly [K in PanelKey]: Panel<Records[K]> };

/** Checked records of one panel, before the rules look at them. */
export interface Read<T> {
  readonly records: readonly T[];
  readonly leftOut: readonly LeftOut[];
  readonly rest: Rest;
}

/* ---------- What counts (specification, section 5) ---------- */

export type Verdict =
  | { readonly is: 'shown'; readonly mark: string | null }
  | { readonly is: 'out'; readonly why: string; readonly earlier: boolean };

const shown = (mark: string | null = null): Verdict => ({ is: 'shown', mark });
const out = (why: string): Verdict => ({ is: 'out', why, earlier: false });
const earlier = (why: string): Verdict => ({ is: 'out', why, earlier: true });

const MISTAKE = 'Entered in error';

function stated(r: Stated): Verdict {
  if (r.verification === 'entered-in-error') return out(MISTAKE);
  if (r.verification === 'refuted') return out('Somebody checked it and ruled it out');
  if (r.clinical === 'inactive') return earlier('Not active any more');
  if (r.clinical === 'remission') return earlier('In remission');
  if (r.clinical === 'resolved') return earlier('Resolved');
  // Hiding it would be worse than showing it with a question mark.
  if (r.clinical === null) return shown('Not clear if it’s current');
  const unsure =
    r.verification !== null &&
    ['unconfirmed', 'provisional', 'differential'].includes(r.verification);
  return shown(
    unsure
      ? 'Not confirmed'
      : r.clinical === 'recurrence' || r.clinical === 'relapse'
        ? 'Came back'
        : null,
  );
}

function ordered(r: Order): Verdict {
  if (r.status === 'entered-in-error') return out(MISTAKE);
  if (r.status === 'draft' || r.intent === 'draft') return out('Only a draft');
  if (r.intent === 'proposal') return out('Only a proposal');
  if (r.intent === 'plan') return out('Only a plan');
  if (r.intent === 'option') return out('One of several options, not an order');
  if (r.status === 'stopped') return earlier('Stopped');
  if (r.status === 'completed') return earlier('Completed');
  if (r.status === 'cancelled') return earlier('Cancelled');
  if (r.status !== 'active' && r.status !== 'on-hold') return out('It’s not clear if it’s current');
  if (r.forbids) return out('It says not to give this medicine');
  return shown(r.status === 'on-hold' ? 'On hold' : null);
}

const measured =
  (category: 'vital-signs' | 'laboratory') =>
  (r: Measure): Verdict => {
    if (r.status === 'entered-in-error') return out(MISTAKE);
    if (r.status === 'cancelled') return out('Cancelled');
    if (r.status === 'registered') return out('Not measured yet');
    if (!['final', 'amended', 'corrected', 'preliminary'].includes(r.status))
      return out('It’s not clear if it’s final');
    // A server may ignore what was asked for. What wasn’t allowed must not slip in that way.
    if (!r.categories.includes(category))
      return out(`It isn’t marked as a ${category === 'laboratory' ? 'lab result' : 'vital sign'}`);
    if (r.value === null) return out('It has no value this app can read');
    return shown(
      r.status === 'preliminary'
        ? 'Not final'
        : r.status === 'corrected' || r.status === 'amended'
          ? 'Corrected'
          : null,
    );
  };

export const RULES: { readonly [K in PanelKey]: (r: Records[K]) => Verdict } = {
  allergies: stated,
  problems: stated,
  orders: ordered,
  vitals: measured('vital-signs'),
  results: measured('laboratory'),
};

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

/* ---------- From records to a panel ---------- */

export function toPanel<T extends Entry>(
  read: Read<T>,
  access: Access,
  rule: (r: T) => Verdict,
  compare: (a: T, b: T) => number = newestFirst,
): Panel<T> {
  if (access.is === 'none') return { is: 'notAllowed', why: 'missing' };
  const items: Item<T>[] = [],
    leftOut: LeftOut[] = [...read.leftOut];
  for (const record of read.records) {
    const v = rule(record);
    if (v.is === 'shown') items.push({ record, mark: v.mark });
    else leftOut.push({ id: record.id, what: record.name, why: v.why, earlier: v.earlier });
  }
  items.sort((a, b) => compare(a.record, b.record));
  const all: Shown<T> = {
    items,
    leftOut,
    rest: read.rest,
    newestKnown:
      read.rest.is === 'none' ||
      cameNewestFirst(read.records.map((r) => (r.written === undefined ? r.date : r.written))),
  };
  if (access.is === 'part') return { is: 'part', limits: access.limits, ...all };
  if (items.length > 0) return { is: 'found', ...all };
  if (leftOut.length > 0) return { is: 'leftOut', ...all };
  // Nothing came, and still there was a sign of more. That isn’t “nothing on file”.
  if (read.rest.is === 'cut') return { is: 'failed', trouble: read.rest.trouble };
  if (read.rest.is === 'more') return { is: 'failed', trouble: { is: 'unreadable' } };
  return { is: 'nothing' };
}

/** A 403 means the same to the reader as a missing permission. */
export const failedPanel = <T>(trouble: Trouble): Panel<T> =>
  trouble.is === 'refused' ? { is: 'notAllowed', why: 'refused' } : { is: 'failed', trouble };
