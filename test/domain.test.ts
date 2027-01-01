import { describe, expect, it } from 'vitest';
import { age, span, when } from '../src/dates';
import { RULES } from '../src/counts';
import {
  cameNewestFirst,
  failedPanel,
  mostSeriousFirst,
  newestFirst,
  toPanel,
} from '../src/domain';
import { allergyView, byKind } from '../src/together';
import type {
  Access,
  Allergy,
  Item,
  LeftOut,
  Measure,
  Order,
  Problem,
  Read,
  Rest,
} from '../src/domain';

const problem = (x: Partial<Problem> = {}): Problem => ({
  id: 'p',
  name: 'Asthma',
  codes: [],
  date: '2026-01-01',
  dated: 'start',
  clinical: 'active',
  verification: 'confirmed',
  sentence: false,
  ...x,
});
/** Also good as a problem, because both kinds follow the same statuses. */
const allergy = (x: Partial<Allergy> = {}): Allergy & { sentence: boolean } => ({
  ...problem(),
  name: 'Peanut',
  criticality: null,
  reactions: [],
  kinds: [],
  statement: null,
  ...x,
});
const order = (x: Partial<Order> = {}): Order => ({
  id: 'o',
  name: 'Metformin',
  codes: [],
  date: '2026-01-01',
  status: 'active',
  intent: 'order',
  forbids: false,
  sentence: false,
  dosage: null,
  ...x,
});
const measure = (x: Partial<Measure> = {}): Measure => ({
  id: 'm',
  name: 'Potassium',
  codes: [{ system: 'http://loinc.org', code: '2823-3' }],
  date: '2026-01-01',
  status: 'final',
  categories: ['laboratory'],
  value: { is: 'amount', number: 4, unit: 'mmol/L', sign: null },
  others: [],
  unread: 0,
  range: null,
  ...x,
});

const ALL: Access = { is: 'all' },
  NONE: Rest = { is: 'none' };
const read = <T>(records: T[], rest: Rest = NONE, leftOut: LeftOut[] = []): Read<T> => ({
  records,
  rest,
  leftOut,
});
const problems = (
  records: Problem[],
  access: Access = ALL,
  rest: Rest = NONE,
  leftOut: LeftOut[] = [],
) => toPanel(read(records, rest, leftOut), access, RULES.problems);
const lost: LeftOut = {
  id: 'x',
  what: null,
  why: 'Its shape is wrong',
  earlier: false,
  from: 'unread',
  date: null,
  codes: [],
};

describe('the seven cases of a panel', () => {
  it('R7 says “nothing on file” only after a full search that found nothing', () => {
    expect(problems([])).toEqual({ is: 'nothing' });
    expect(problems([], ALL, { is: 'more' })).toEqual({
      is: 'failed',
      trouble: { is: 'unreadable' },
    });
    expect(problems([], ALL, { is: 'cut', trouble: { is: 'down' } })).toEqual({
      is: 'failed',
      trouble: { is: 'down' },
    });
  });

  it('R6 says “not allowed” without a permission, whatever else is there', () =>
    expect(problems([problem()], { is: 'none', why: 'missing' })).toEqual({
      is: 'notAllowed',
      why: 'missing',
    }));

  it('R6 says “only a part” for a narrower permission, also when nothing was found in it', () => {
    const part: Access = { is: 'part', limits: ['the problem list'] };
    expect(problems([], part)).toMatchObject({
      is: 'part',
      limits: ['the problem list'],
      items: [],
    });
    expect(problems([problem()], part)).toMatchObject({ is: 'part' });
  });

  it('R17 shows a refused search as “not allowed”, and everything else as a failure', () => {
    expect(failedPanel({ is: 'refused' })).toEqual({ is: 'notAllowed', why: 'refused' });
    expect(failedPanel({ is: 'down' })).toEqual({ is: 'failed', trouble: { is: 'down' } });
  });

  it('R26 says that every record was left out, and gives the reasons', () => {
    expect(problems([], ALL, NONE, [lost])).toMatchObject({ is: 'leftOut', leftOut: [lost] });
    expect(problems([problem({ clinical: 'resolved' })])).toMatchObject({
      is: 'leftOut',
      leftOut: [{ what: 'Asthma', why: 'Resolved', earlier: true }],
    });
  });
});

describe('what counts in each panel', () => {
  const said = <T>(rule: (r: T) => unknown, r: T) => rule(r);

  it('R13 shows current problems and allergies', () => {
    for (const rule of [RULES.problems, RULES.allergies]) {
      expect(said(rule, allergy())).toEqual({ is: 'shown', mark: null });
      expect(said(rule, allergy({ clinical: 'recurrence' }))).toMatchObject({ mark: 'Came back' });
      expect(said(rule, allergy({ clinical: 'relapse' }))).toMatchObject({ mark: 'Came back' });
      expect(said(rule, allergy({ verification: null }))).toEqual({ is: 'shown', mark: null });
    }
  });

  it('R13 leaves out a problem or an allergy that was a mistake or was ruled out', () => {
    for (const rule of [RULES.problems, RULES.allergies]) {
      expect(
        said(rule, allergy({ verification: 'entered-in-error', clinical: null })),
      ).toMatchObject({ why: 'Entered in error', earlier: false });
      expect(said(rule, allergy({ verification: 'refuted' }))).toMatchObject({
        is: 'out',
        earlier: false,
      });
    }
  });

  it.each(['inactive', 'remission', 'resolved'])('R13 counts a problem in “%s” as earlier', (x) =>
    expect(RULES.problems(problem({ clinical: x }))).toMatchObject({ is: 'out', earlier: true }),
  );

  it.each(['unconfirmed', 'provisional', 'differential'])(
    'R13 marks a problem that is “%s” as not confirmed',
    (x) =>
      expect(RULES.problems(problem({ verification: x }))).toMatchObject({ mark: 'Not confirmed' }),
  );

  it('R13 shows a problem without a status, and says so', () =>
    expect(RULES.problems(problem({ clinical: null }))).toEqual({
      is: 'shown',
      mark: 'Not clear if it’s current',
    }));

  it('R13 shows active orders and orders on hold', () => {
    expect(RULES.orders(order())).toEqual({ is: 'shown', mark: null });
    expect(RULES.orders(order({ status: 'on-hold' }))).toEqual({ is: 'shown', mark: 'On hold' });
  });

  it.each(['stopped', 'completed', 'cancelled'])('R13 counts a “%s” order as earlier', (status) =>
    expect(RULES.orders(order({ status }))).toMatchObject({ is: 'out', earlier: true }),
  );

  it.each([
    [{ status: 'entered-in-error' }, 'Entered in error'],
    [{ status: 'draft' }, 'Only a draft'],
    [{ status: 'unknown' }, 'It’s not clear if it’s current'],
    [{ status: 'constructor' }, 'It’s not clear if it’s current'],
    [{ intent: 'proposal' }, 'Only a proposal'],
    [{ intent: 'plan' }, 'Only a plan'],
    [{ intent: 'option' }, 'One of several options, not an order'],
    [{ forbids: true }, 'It says not to give this medicine'],
  ])('R13 leaves out an order with %o', (x, why) =>
    expect(RULES.orders(order(x))).toEqual({ is: 'out', why, earlier: false }),
  );

  it('R13 shows final and corrected values, and marks one that isn’t final', () => {
    expect(RULES.results(measure())).toEqual({ is: 'shown', mark: null });
    expect(RULES.results(measure({ status: 'amended' }))).toMatchObject({ mark: 'Corrected' });
    expect(RULES.results(measure({ status: 'corrected' }))).toMatchObject({ mark: 'Corrected' });
    expect(RULES.results(measure({ status: 'preliminary' }))).toMatchObject({ mark: 'Not final' });
  });

  it.each([
    [{ status: 'entered-in-error' }, 'Entered in error'],
    [{ status: 'cancelled' }, 'Cancelled'],
    [{ status: 'registered' }, 'Not measured yet'],
    [{ status: 'unknown' }, 'It’s not clear if it’s final'],
    [{ value: null }, 'It has no value this app can read'],
    [{ categories: ['vital-signs'] }, 'It isn’t marked as a lab result'],
  ])('R13 leaves out a value with %o', (x, why) =>
    expect(RULES.results(measure(x))).toEqual({ is: 'out', why, earlier: false }),
  );

  it('R5 keeps a lab result out of the vital signs, even when the server sends one', () =>
    expect(RULES.vitals(measure())).toMatchObject({ why: 'It isn’t marked as a vital sign' }));
});

describe('order', () => {
  it('R11 puts the newest first and a record without a date last', () => {
    const list = [
      problem({ id: 'none', date: null }),
      problem({ id: 'old', date: '2020' }),
      problem({ id: 'odd', date: 'last spring' }),
      problem({ id: 'new', date: '2026-12-01T10:00:00Z' }),
    ];
    expect(list.sort(newestFirst).map((x) => x.id)).toEqual(['new', 'old', 'none', 'odd']);
  });

  it('R11 only calls an order newest first when the dates show it', () => {
    expect(cameNewestFirst(['2026-12-28', '2026-12-28', '2026-11', '2025'])).toBe(true);
    expect(cameNewestFirst(['2025', '2026-12-28'])).toBe(false);
    expect(cameNewestFirst(['2026-12-28', null, '2025'])).toBe(false);
    // Time zones: 8:00 in California is later than 15:00 in London.
    expect(cameNewestFirst(['2026-12-28T15:00:00Z', '2026-12-28T08:00:00-08:00'])).toBe(false);
  });

  it('R11 knows the newest when everything was read, in any order', () => {
    const mixed = [problem({ id: 'a', date: '2020' }), problem({ id: 'b', date: '2026' })];
    expect(problems(mixed)).toMatchObject({ newestKnown: true });
    expect(problems(mixed, ALL, { is: 'more' })).toMatchObject({ newestKnown: false });
    expect(problems([...mixed].reverse(), ALL, { is: 'more' })).toMatchObject({
      newestKnown: true,
    });
  });

  it('puts the most serious allergy first, and “not recorded” before “low”', () => {
    const list = [
      allergy({ id: 'low', criticality: 'low' }),
      allergy({ id: 'none' }),
      allergy({ id: 'high', criticality: 'high' }),
      allergy({ id: 'unsure', criticality: 'unable-to-assess' }),
    ];
    expect(list.sort(mostSeriousFirst).map((x) => x.id)).toEqual(['high', 'unsure', 'none', 'low']);
  });
});

describe('one line for each kind of value', () => {
  const items = (...records: Measure[]): Item<Measure>[] =>
    records.sort(newestFirst).map((record) => ({ record, mark: null }));

  it('R11 shows a value without a date beside the latest one, because it could be newer', () => {
    const [g] = byKind([
      { record: measure({ id: 'dated', date: '2026-12-28' }), mark: null },
      { record: measure({ id: 'undated', date: null }), mark: null },
    ]).groups;
    expect(g?.latest.map((x) => x.record.id)).toEqual(['dated', 'undated']);
  });

  it('shows the latest and keeps the others, also when three were taken on one day', () => {
    const [g] = byKind(
      items(
        measure({ id: 'a', date: '2026-12-28T09:05:00-08:00' }),
        measure({ id: 'b', date: '2026-12-28T09:20:00-08:00' }),
        measure({ id: 'c', date: '2026-12-28T07:00:00-08:00' }),
      ),
    ).groups;
    expect(g?.latest.map((x) => x.record.id)).toEqual(['b']);
    expect(g?.others.map((x) => x.record.id)).toEqual(['a', 'c']);
  });

  it('shows both when nobody can say which one is newer', () => {
    const same = byKind(items(measure({ id: 'a' }), measure({ id: 'b' }))).groups;
    expect(same[0]?.latest).toHaveLength(2);
    const day = byKind(
      items(
        measure({ id: 'a', date: '2026-12-28T09:05:00-08:00' }),
        measure({ id: 'b', date: '2026-12-28' }),
      ),
    ).groups;
    expect(day[0]?.latest).toHaveLength(2);
  });

  it('compares codes with their system, and never names', () => {
    const list = byKind(
      items(
        measure({ id: 'a', name: 'Vitamin B', codes: [{ system: 'http://loinc.org', code: '1' }] }),
        measure({ id: 'b', name: 'Vitamin B', codes: [{ system: 'http://loinc.org', code: '2' }] }),
        measure({ id: 'c', name: 'Vitamin B', codes: [{ system: 'local', code: '1' }] }),
        measure({ id: 'd', name: 'Vitamin B', codes: [] }),
        measure({ id: 'e', name: 'Vitamin B', codes: [] }),
      ),
    ).groups;
    expect(list).toHaveLength(5);
  });
});

describe('allergies together', () => {
  const item = (x: Partial<Allergy>) => ({ record: allergy(x), mark: null });
  const none = (about: 'all' | 'medication') =>
    item({ statement: { says: 'noneKnown', about, coded: true } });

  it('R25 sees that “none known” and a named allergy don’t agree', () => {
    expect(allergyView([none('all'), item({})]).clashes).toEqual([
      { one: 'noneKnown', other: 'named', sure: true },
    ]);
    expect(allergyView([none('all')]).clashes).toEqual([]);
    expect(allergyView([item({})]).clashes).toEqual([]);
  });

  it('R25 lets “no known drug allergies” stand beside an allergy to food', () => {
    expect(allergyView([none('medication'), item({ kinds: ['food'] })]).clashes).toEqual([]);
    expect(
      allergyView([none('medication'), item({ kinds: ['medication'] })]).clashes,
    ).toMatchObject([{ sure: true }]);
  });
});

describe('dates', () => {
  it('shows a date as exactly as the record gives it', () => {
    expect(when('2026')).toBe('2026');
    expect(when('2026-12')).toBe('Dec 2026');
    expect(when('2026-12-28')).toBe('Dec 28, 2026');
    expect(when('2026-12-28T09:05:00-08:00')).toBe('Dec 28, 2026, 9:05 AM');
    expect(when('2026-12-28T00:30:00.040+00:00')).toBe('Dec 28, 2026, 12:30 AM UTC');
    expect(when('2026-12-28T12:00:00Z')).toBe('Dec 28, 2026, 12:00 PM UTC');
  });

  it('refuses a day that doesn’t exist, and words', () => {
    for (const x of [
      '2026-02-31',
      '2026-13',
      '2026-13-01',
      '2026-12-28T25:00:00Z',
      'soon',
      '',
      null,
    ]) {
      expect(when(x), String(x)).toBeNull();
      expect(span(x), String(x)).toBeNull();
    }
  });

  it('knows that a month is longer than a day', () => {
    const month = span('2026-12'),
      day = span('2026-12-28'),
      year = span('2026');
    expect(month?.from).toBeLessThan(day?.from ?? 0);
    expect(month?.to).toBeGreaterThan(day?.to ?? Infinity);
    expect(year?.to).toBe(month?.to);
  });

  it('counts full years, and none from a birth year alone', () => {
    const today = new Date(2026, 11, 31);
    expect(age('1958-12-31', today)).toBe(68);
    expect(age('1959-01-01', today)).toBe(67);
    expect(age('1958', today)).toBeNull();
    expect(age('2030-01-01', today)).toBeNull();
    expect(age(null, today)).toBeNull();
  });
});
