import { describe, expect, it } from 'vitest';
import { PANELS } from '../src/domain';
import type { LeftOut, Panel, Panels, Shown, Trouble } from '../src/domain';
import { leavesTheApp } from '../src/links';
import { emptyChart, readChart } from '../src/records/chart';
import type { Chart } from '../src/records/chart';
import { SCOPES, ownSource, readRoute } from '../src/records/own';
import type { Demo } from '../src/records/own';
import type { OwnPatient } from '../src/records/own-data';
import { readGranted } from '../src/permissions';
import type { Refusal } from '../src/smart/session';
import { dateWords, valueWords } from '../src/record-words';
import { canSignInAgain, refusalWords } from '../src/sign-in-words';
import {
  canTryAgain,
  deed,
  gapWords,
  leftOutCount,
  leftOutTitle,
  restWords,
  summary,
  troubleWords,
  waitWords,
} from '../src/words';

const amount = (number: number, unit: string | null = 'mmHg') =>
  ({ is: 'amount', number, unit, sign: null }) as const;
const left = (earlier: boolean): LeftOut => ({
  id: 'x',
  what: null,
  why: '',
  earlier,
  from: 'here',
  date: null,
  codes: [],
});
const shown = (x: Partial<Shown<unknown>> = {}): Shown<unknown> => ({
  items: [],
  leftOut: [],
  rest: { is: 'none' },
  newestKnown: true,
  latestKnown: true,
  sorted: true,
  ...x,
});
const item = { record: {}, mark: null };

describe('trouble in plain words', () => {
  const all: Trouble[] = [
    { is: 'signedOut' },
    { is: 'refused' },
    { is: 'notFound' },
    { is: 'busy', seconds: null },
    { is: 'down' },
    { is: 'noAnswer' },
    { is: 'rejected' },
    { is: 'unreadable' },
    { is: 'strangeLink' },
    { is: 'otherPatient' },
    { is: 'warned' },
  ];
  it('R17 has its own title for each kind, and never says “nothing on file”', () => {
    expect(new Set(all.map((t) => troubleWords(t).title)).size).toBe(all.length);
    for (const t of all) expect(JSON.stringify(troubleWords(t))).not.toMatch(/nothing on file/i);
  });

  it('R17 offers another try only where it can help', () =>
    expect(all.filter(canTryAgain).map((t) => t.is)).toEqual([
      'busy',
      'down',
      'noAnswer',
      'unreadable',
    ]));

  it('R18 says how long the server asked for', () => {
    expect(troubleWords({ is: 'busy', seconds: 600 }).text).toContain('10 minutes');
    expect(waitWords({ seconds: 5, why: 'busy' }, 'results')).toBe(
      'The record system is busy. Trying again in 5 seconds.',
    );
    expect(waitWords(null, 'results')).toBe('Reading results');
  });
});

describe('a sign-in that didn’t happen', () => {
  const error = (code: string) => refusalWords({ is: 'signInError', code, way: 'chart' }).text;

  it('R27 explains the known codes in our own words', () => {
    expect(error('access_denied')).toContain('cancelled');
    expect(error('invalid_scope')).toContain('permissions');
  });

  it('R27 never repeats a code it doesn’t know', () => {
    for (const code of ['call 555-0100', '<b>', 'constructor', '__proto__'])
      expect(error(code), code).toBe(
        'The record system sent an error this app doesn’t know. Nothing was read. Go back to the patient’s chart and open the app from there again.',
      );
  });

  it('R16 gives the right way back for both ways in', () => {
    const text = (way: 'chart' | 'alone') => refusalWords({ is: 'ranOut', way }).text;
    expect(text('chart')).toContain('from the patient’s chart again');
    expect(text('alone')).toContain('Sign in again');
  });

  it('has a title and a text for every refusal', () => {
    const way = null;
    const all: Refusal[] = [
      { is: 'unknownServer', address: 'x', way },
      { is: 'noLaunchCode', way },
      { is: 'settings', why: 'noAnswer', way },
      { is: 'settings', why: 'noPkce', way },
      { is: 'settings', why: 'noSignIn', way },
      { is: 'notStarted', way },
      { is: 'wrongState', way },
      { is: 'noPass', why: 'failed', way },
      { is: 'noPatient', way },
      { is: 'noPermissions', way },
      { is: 'patientNotAllowed', why: 'missing', way },
      { is: 'patientNotAllowed', why: 'unusable', way },
      { is: 'unfinished', way },
      { is: 'ranOut', way },
    ];
    expect(new Set(all.map((r) => refusalWords(r).title)).size).toBe(all.length);
  });

  it('R16 names a chart only to somebody who came from one, and offers a new sign-in to the others', () => {
    const reasons = [
      { is: 'wrongState' },
      { is: 'noPass', why: 'failed' },
      { is: 'noPass', why: 'noAnswer' },
      { is: 'noPatient' },
      { is: 'signInError', code: 'access_denied' },
      { is: 'unfinished' },
      { is: 'ranOut' },
    ] as const;
    for (const r of reasons) {
      expect(refusalWords({ ...r, way: 'chart' }).text, r.is).toContain('the patient’s chart');
      expect(refusalWords({ ...r, way: 'alone' }).text, r.is).not.toContain('chart and open');
      expect(refusalWords({ ...r, way: 'alone' }).text, r.is).toContain('Sign in again');
      expect(refusalWords({ ...r, way: null }).text, r.is).toContain('If you came from');
      expect(canSignInAgain({ ...r, way: 'alone' }), r.is).toBe(true);
      expect(canSignInAgain({ ...r, way: 'chart' }), r.is).toBe(false);
    }
    // A new sign-in would end the same way.
    expect(canSignInAgain({ is: 'settings', why: 'noPkce', way: 'alone' })).toBe(false);
  });
});

describe('what a panel says about itself', () => {
  it('R11 says how many are shown, that there are more, and what isn’t known about the order', () => {
    expect(restWords({ is: 'none' }, true, 3)).toBeNull();
    expect(restWords({ is: 'more' }, true, 200)).toBe(
      'There are more. The app read the newest 200.',
    );
    expect(restWords({ is: 'more' }, false, 200)).toContain('Newer ones may be missing');
    expect(restWords({ is: 'cut', trouble: { is: 'down' } }, true, 50)).toContain(
      'broke off after 50',
    );
    expect(restWords({ is: 'cut', trouble: { is: 'warned' } }, true, 3)).toBe(
      'The record system added a warning to this list. There may be records that aren’t here.',
    );
    const items = [item, item];
    expect(summary('results', { is: 'found', ...shown({ items }) })).toBe(
      '2 results, newest first',
    );
    expect(summary('results', { is: 'found', ...shown({ items, newestKnown: false }) })).toBe(
      '2 results, order not confirmed',
    );
    expect(summary('allergies', { is: 'found', ...shown({ items }) })).toContain('most serious');
    expect(summary('problems', { is: 'found', ...shown({ items, sorted: false }) })).toBe(
      '2 problems',
    );
  });

  it('R26 counts what was left out, and tells “earlier” from “couldn’t be used”', () => {
    expect(leftOutTitle(shown({ leftOut: [left(true), left(true)] }))).toBe(
      '2 earlier ones on file, none current',
    );
    expect(leftOutTitle(shown({ leftOut: [left(true), left(false)] }))).toBe(
      '2 records, none could be used',
    );
    expect(leftOutCount(shown({ leftOut: [left(true), left(false), left(false)] }))).toBe(
      '1 earlier, 2 left out',
    );
  });

  it('R6 has different words for each of the seven cases', () => {
    const cases: Panel<unknown>[] = [
      { is: 'reading', wait: null },
      { is: 'found', ...shown({ items: [item] }) },
      { is: 'nothing' },
      { is: 'part', limits: [], ...shown() },
      { is: 'notAllowed', why: 'missing' },
      { is: 'leftOut', ...shown({ leftOut: [left(false)] }) },
      { is: 'failed', trouble: { is: 'down' } },
    ];
    expect(new Set(cases.map((p) => summary('orders', p))).size).toBe(7);
    expect(deed({ is: 'notAllowed', why: 'missing' })).toBe('Didn’t ask the server');
    expect(deed({ is: 'notAllowed', why: 'refused' })).toBe('Asked, and was refused');
  });
});

describe('dates in words', () => {
  it('says what kind of date it is, and never shows a question mark for one it can’t read', () => {
    expect(dateWords({ date: '2012', dated: 'start' })).toBe('Since 2012');
    expect(dateWords({ date: '2020-02-03', dated: 'recorded' })).toBe('Recorded Feb 3, 2020');
    for (const date of [null, 'childhood', '2026-02-31'])
      expect(dateWords({ date, dated: 'start' })).toBe('No exact date in the record');
  });
});

describe('values in words', () => {
  it('never shows a number without its unit, or without saying that it’s missing', () => {
    expect(valueWords(amount(4.9, 'mmol/L'))).toEqual({ main: '4.9', small: 'mmol/L' });
    expect(valueWords(amount(81.4, null)).small).toBe('no unit in the record');
    expect(valueWords({ ...amount(5, 'mg'), sign: '<' }).main).toBe('<5');
  });

  it('R15 shows both numbers, or says which one is missing', () => {
    const pressure = (systolic: number | null, diastolic: number | null, unit?: string) =>
      valueWords({
        is: 'pressure',
        systolic: systolic === null ? null : amount(systolic),
        diastolic: diastolic === null ? null : amount(diastolic, unit),
      });
    expect(pressure(138, 84)).toEqual({ main: '138/84', small: 'mmHg' });
    expect(pressure(118, null).small).toBe('mmHg, only the upper number');
    expect(pressure(null, 70).small).toBe('mmHg, only the lower number');
    expect(pressure(138, 11, 'kPa').main).toBe('138 mmHg / 11 kPa');
  });

  it('lists the parts of a value with their names', () =>
    expect(
      valueWords({
        is: 'parts',
        parts: [
          { name: 'Color', codes: [], value: { is: 'words', text: 'Clear' } },
          { name: 'Weight', codes: [], value: amount(3, null) },
        ],
      }).main,
    ).toBe('Color: Clear. Weight: 3 (no unit in the record)'));
});

describe('the app’s own records', () => {
  async function chart(patient: OwnPatient, demo: Demo): Promise<Panels> {
    const source = ownSource(patient, demo),
      stop = new AbortController();
    let now: Chart = emptyChart(source.granted);
    const done = readChart(source, (f) => (now = f(now)), stop.signal);
    if (demo !== 'waiting') await done;
    else for (let i = 0; i < 20; i++) await Promise.resolve();
    stop.abort();
    return now.panels;
  }

  it('R21 shows all seven cases of a panel', async () => {
    const all = await Promise.all([
      chart('ines', 'everything'),
      chart('walter', 'everything'),
      chart('dalia', 'everything'),
      chart('ines', 'narrower'),
      chart('ines', 'no-answer'),
      chart('ines', 'waiting'),
    ]);
    const cases = new Set(all.flatMap((p) => PANELS.map((k) => p[k].is)));
    expect([...cases].sort()).toEqual(
      ['failed', 'found', 'leftOut', 'notAllowed', 'nothing', 'part', 'reading'].sort(),
    );
  });

  it('R14 leaves out the result that names another patient, without its name', async () => {
    const { results } = await chart('dalia', 'everything');
    expect(results).toMatchObject({
      is: 'leftOut',
      leftOut: [
        { what: null, why: 'It names another patient' },
        { what: 'Potassium', why: 'Entered in error' },
        { what: 'Creatinine', why: 'Cancelled' },
      ],
    });
  });

  it('tells a screen reader about every gap', async () => {
    expect(gapWords(await chart('ines', 'everything'))).toBe('Every panel was read.');
    expect(gapWords(await chart('ines', 'narrower'))).toBe(
      'Vital signs: not allowed to look. Problems: only a part was allowed.',
    );
    expect(gapWords(await chart('ines', 'no-answer'))).toBe(
      'Medicine orders, Vital signs and Results: not read.',
    );
  });

  it('changes only one permission in the two cases that say so', () => {
    const all = SCOPES.everything.split(' ');
    for (const demo of ['no-medicines', 'no-allergies'] as const)
      expect(all.length - SCOPES[demo].split(' ').length, demo).toBe(1);
    expect(readGranted(SCOPES['no-medicines']).get('orders')).toEqual({
      is: 'only',
      filters: [],
      unusable: false,
    });
  });

  it('reads the address, and refuses names it doesn’t know', () => {
    expect(readRoute('')).toEqual({ patient: 'ines', demo: 'everything' });
    expect(readRoute('own/walter')).toEqual({ patient: 'walter', demo: 'everything' });
    expect(readRoute('own/dalia/ran-out')).toEqual({ patient: 'dalia', demo: 'ran-out' });
    for (const x of ['own', 'own/constructor', 'own/ines/__proto__', 'own/ines/narrower/x', 'x'])
      expect(readRoute(x), x).toBeNull();
  });
});

describe('links', () => {
  it('R23 knows which links leave the app', () => {
    const a = (href: string) => Object.assign(document.createElement('a'), { href });
    expect(leavesTheApp(a('https://j2pro.net/portfolio/'))).toBe(true);
    expect(leavesTheApp(a('/another-project/'))).toBe(true);
    expect(leavesTheApp(a('#/own/ines'))).toBe(false);
    expect(leavesTheApp(a('mailto:a@example.com'))).toBe(false);
  });
});
