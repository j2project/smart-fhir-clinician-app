/** What several records say together. Plain functions, like src/domain.ts. */
import { span } from './dates';
import type { Span } from './dates';
import type { About, Allergy, Code, Item, LeftOut, Measure, Statement } from './domain';

/* ---------- Vital signs and results, one line for each kind ---------- */

/** Why the value on top may not be the latest one. “Inside” stands among the parts of another record. */
export type Doubt = 'newer' | 'maybe' | 'undated' | 'inside';

export interface Group {
  readonly key: string;
  readonly name: string | null;
  readonly codes: readonly Code[];
  /** Usually one. Two when nobody can say which of them is newer. */
  readonly latest: readonly Item<Measure>[];
  readonly others: readonly Item<Measure>[];
  readonly doubts: readonly Doubt[];
}

export interface Kinds {
  readonly groups: readonly Group[];
  /** A record was left out, nobody can tell of which kind, and it could be newer than one on the list. */
  readonly unplaced: boolean;
}

const LOINC = 'http://loinc.org';

function doubt(date: string | null, top: Span | null): Doubt | null {
  const s = span(date);
  if (!s) return 'undated';
  if (!top) return 'maybe';
  return s.from > top.to ? 'newer' : s.to > top.from ? 'maybe' : null;
}

const meet = (a: readonly Code[], b: readonly Code[]) =>
  a.some((x) => b.some((y) => x.system === y.system && x.code === y.code));

/** By code and never by name: vitamin B6 and vitamin B12 begin the same. A record without a code stays alone. */
export function byKind(items: readonly Item<Measure>[], leftOut: readonly LeftOut[] = []): Kinds {
  const lists = new Map<string, Item<Measure>[]>();
  for (const item of items) {
    const { codes, id } = item.record,
      code = codes.find((c) => c.system === LOINC) ?? codes[0],
      key = code ? `${code.system}|${code.code}` : `alone|${id}`;
    lists.set(key, [...(lists.get(key) ?? []), item]);
  }
  const ours = leftOut.filter((x) => x.from !== 'other');
  let unplaced = false;
  const groups = [...lists].map(([key, list]): Group => {
    const top = span(list[0]?.record.date ?? null),
      codes = list.flatMap((x) => x.record.codes),
      doubts = new Set<Doubt>();
    for (const x of ours) {
      const d = doubt(x.date, top);
      if (d === null) continue;
      if (x.codes.length === 0) unplaced = true;
      else if (meet(x.codes, codes)) doubts.add(d);
    }
    for (const { record: r } of items)
      if (r.others.some((p) => meet(p.codes, codes)) && doubt(r.date, top)) doubts.add('inside');
    const same = (x: Item<Measure>) => {
      const s = span(x.record.date);
      // Without a date nobody can say that it’s older.
      return !top || !s || s.to >= top.from;
    };
    return {
      key,
      name: list.find((x) => x.record.name)?.record.name ?? null,
      codes: list[0]?.record.codes ?? [],
      latest: list.filter(same),
      others: list.filter((x) => !same(x)),
      doubts: [...doubts],
    };
  });
  return { groups, unplaced };
}

/* ---------- Allergies: what the records say together ---------- */

/** Two records that can’t both be right, or that may not. */
export interface Clash {
  readonly one: Statement['says'];
  readonly other: Statement['says'] | 'named';
  readonly sure: boolean;
}

export interface AllergyView {
  readonly statements: readonly Item<Allergy>[];
  readonly named: readonly Item<Allergy>[];
  readonly clashes: readonly Clash[];
}

/** Whether an allergy is of the kind a sentence speaks about. “No known drug allergies” and peanuts can both be true. */
function isAbout(about: About, kinds: readonly string[]): 'yes' | 'maybe' | 'no' {
  if (about === 'all' || kinds.includes(about)) return 'yes';
  // Insects, animals and latex have no category of their own in FHIR. The closest one is “environment”.
  const narrow = about === 'insects' || about === 'animals' || about === 'latex',
    settled =
      kinds.length > 0 &&
      kinds.every((k) => k === 'food' || k === 'medication' || (k === 'environment' && !narrow));
  return settled ? 'no' : 'maybe';
}

function clashOf(a: Statement, b: Statement): Clash | null {
  const [none, gap] = a.says === 'noneKnown' ? [a, b] : [b, a];
  // Two sentences that both say “none” never disagree, and neither do two gaps.
  if (none.says !== 'noneKnown' || gap.says === 'noneKnown') return null;
  return { one: none.says, other: gap.says, sure: none.about === 'all' };
}

export function allergyView(items: readonly Item<Allergy>[]): AllergyView {
  const statements = items.filter((x) => x.record.statement),
    named = items.filter((x) => !x.record.statement),
    said = statements.flatMap((x) => x.record.statement ?? []),
    found = new Map<string, Clash>();
  const add = (c: Clash | null) => {
    if (!c) return;
    const key = `${c.one}, ${c.other}`;
    if (c.sure || !found.has(key)) found.set(key, c);
  };
  for (const [i, s] of said.entries()) {
    for (const other of said.slice(i + 1)) add(clashOf(s, other));
    for (const { record } of named) {
      const is = isAbout(s.about, record.kinds);
      if (is !== 'no') add({ one: s.says, other: 'named', sure: is === 'yes' });
    }
  }
  return { statements, named, clashes: [...found.values()] };
}

/** Whether “no known allergies” may look like a fact: confirmed, active, from a code, and nothing speaks against it. */
export const isSettled = ({ record: r, mark }: Item<Allergy>, clashes: readonly Clash[]) =>
  r.statement?.says === 'noneKnown' &&
  r.statement.coded &&
  r.clinical === 'active' &&
  r.verification === 'confirmed' &&
  mark === null &&
  clashes.length === 0;
