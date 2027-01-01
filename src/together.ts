/** What several records say together. Plain functions, like src/domain.ts. */
import { span } from './dates';
import type { Allergy, Code, Item, Measure, Statement } from './domain';

/* ---------- Vital signs and results, one line for each kind ---------- */

export interface Group {
  readonly key: string;
  readonly name: string | null;
  readonly codes: readonly Code[];
  /** Usually one. Two when nobody can say which of them is newer. */
  readonly latest: readonly Item<Measure>[];
  readonly others: readonly Item<Measure>[];
}

const LOINC = 'http://loinc.org';

/** By code and never by name: vitamin B6 and vitamin B12 begin the same. A record without a code stays alone. */
export function byKind(items: readonly Item<Measure>[]): Group[] {
  const groups = new Map<string, Item<Measure>[]>();
  for (const item of items) {
    const { codes, id } = item.record,
      code = codes.find((c) => c.system === LOINC) ?? codes[0],
      key = code ? `${code.system}|${code.code}` : `alone|${id}`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups].map(([key, list]) => {
    const top = span(list[0]?.record.date ?? null);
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
    };
  });
}

/* ---------- Allergies: what the records say together ---------- */

export interface AllergyView {
  readonly statements: readonly Item<Allergy>[];
  readonly named: readonly Item<Allergy>[];
  /** One record says “none known” and another one names something. “Maybe” when it doesn’t say of which kind. */
  readonly disagree: 'yes' | 'maybe' | 'no';
}

export function allergyView(items: readonly Item<Allergy>[]): AllergyView {
  const statements = items.filter((x) => x.record.statement),
    named = items.filter((x) => !x.record.statement);
  // “No known drug allergies” and an allergy to peanuts can both be true.
  const against = (test: (s: Statement, kinds: readonly string[]) => boolean) =>
    statements.some(
      ({ record: { statement: s } }) =>
        s?.says === 'noneKnown' && named.some((x) => test(s, x.record.kinds)),
    );
  const disagree = against((s, kinds) => s.about === 'all' || kinds.includes(s.about))
    ? 'yes'
    : against((_, kinds) => kinds.length === 0)
      ? 'maybe'
      : 'no';
  return { statements, named, disagree };
}
