/** Every sentence has to stay true for records nobody had in mind when it was written. */
import { describe, expect, it } from 'vitest';
import { RULES } from '../src/counts';
import { cameNewestFirst, toPanel } from '../src/domain';
import type { Panel, Panels, Read } from '../src/domain';
import { accessTo, readGranted } from '../src/permissions';
import { checkAllergies, checkMeasures, checkOrders, checkProblems } from '../src/records/check';
import { allergyView } from '../src/together';
import { nameWords, reactionWords, valueWords } from '../src/record-words';
import { gapWords, restWords } from '../src/words';

const who = { patient: 'one', base: 'https://records.example.org/fhir' };
const TERMS = 'http://terminology.hl7.org/CodeSystem';
const subject = { reference: 'Patient/one' };
const term = (system: string, code: string) => ({
  coding: [{ system: `${TERMS}/${system}`, code }],
});
const problem = (x: object = {}) => ({ resourceType: 'Condition', id: 'c', subject, ...x });
const allergy = (x: object = {}) => ({
  resourceType: 'AllergyIntolerance',
  id: 'a',
  patient: subject,
  clinicalStatus: term('allergyintolerance-clinical', 'active'),
  ...x,
});
const lab = (x: object = {}) => ({
  resourceType: 'Observation',
  id: 'v',
  subject,
  status: 'final',
  code: { text: 'Something' },
  category: [term('observation-category', 'laboratory')],
  valueString: 'x',
  ...x,
});
const order = (x: object = {}) => ({
  resourceType: 'MedicationRequest',
  id: 'o',
  subject,
  status: 'active',
  intent: 'order',
  ...x,
});
const read = <T>(records: readonly T[]): Read<T> => ({
  records,
  leftOut: [],
  rest: { is: 'none' },
});
const ALL = { is: 'all' } as const;

describe('a reason for leaving something out is true for every record it’s given for', () => {
  const why = (x: object, panel: 'vitals' | 'results' = 'results') => {
    const p = toPanel(read(checkMeasures([lab(x)], who).records), ALL, RULES[panel]);
    return p.is === 'leftOut' ? p.leftOut[0]?.why : p.is;
  };

  it('R13 a value of a kind the app doesn’t read isn’t called missing', () => {
    const range = { valueString: undefined, valueRange: { low: { value: 1 } } };
    expect(why(range)).toBe('It has no value this app can read');
  });

  it('R13 a record without a category isn’t said to belong to another panel', () => {
    expect(why({ category: undefined })).toBe('It isn’t marked as a lab result');
    expect(why({}, 'vitals')).toBe('It isn’t marked as a vital sign');
  });

  it('R13 a status nobody expected isn’t said to be missing', () => {
    expect(why({ status: 'brand-new' })).toBe('It’s not clear if it’s final');
    const p = toPanel(
      read(checkOrders([order({ status: 'brand-new' })], who).records),
      ALL,
      RULES.orders,
    );
    expect(p).toMatchObject({ leftOut: [{ why: 'It’s not clear if it’s current' }] });
    const local = problem({ clinicalStatus: { coding: [{ system: 'local', code: 'open' }] } });
    expect(toPanel(read(checkProblems([local], who).records), ALL, RULES.problems)).toMatchObject({
      items: [{ mark: 'Not clear if it’s current' }],
    });
  });
});

describe('names', () => {
  it('a record with only a code shows the code, and doesn’t claim that there’s no name for it', () => {
    const coded = { code: { coding: [{ system: 'http://snomed.info/sct', code: '44054006' }] } };
    const [only] = checkProblems([problem(coded)], who).records;
    expect(only && nameWords(only, 'problem')).toBe('Only a code: 44054006');
    const [none] = checkProblems([problem()], who).records;
    expect(none && nameWords(none, 'problem')).toBe('Not named in the record');
    const [link] = checkOrders([order({ medicationReference: { reference: 'x' } })], who).records;
    expect(link && nameWords(link, 'order')).toBe('The order doesn’t name the medicine');
  });

  it('a reaction without a name isn’t called “no reaction”', () => {
    const says = (x: object) => {
      const [a] = checkAllergies([allergy(x)], who).records;
      return a && reactionWords(a);
    };
    expect(says({ reaction: [{ manifestation: [{}] }] })).toBe('No reaction in words');
    expect(says({})).toBe('No reaction in words');
  });
});

describe('text that is joined from pieces', () => {
  it('R12 is cut after it’s joined, and the sentence says so', () => {
    const reaction = Array.from({ length: 90 }, () => ({ manifestation: [{ text: 'Itching' }] }));
    const [a] = checkAllergies([allergy({ reaction })], who).records;
    const words = a ? reactionWords(a) : '';
    expect(words.length).toBeLessThan(320);
    expect(words.endsWith('…')).toBe(true);

    const component = Array.from({ length: 90 }, () => ({
      code: { text: 'Part' },
      valueInteger: 1,
    }));
    const [m] = checkMeasures([lab({ valueString: undefined, component })], who).records;
    const main = m?.value ? valueWords(m.value).main : '';
    expect(main.length).toBeLessThan(620);
    expect(main).toContain('78 more parts aren’t shown here');
  });

  it('a permission with hidden signs can’t turn our own sentence around', () => {
    const granted = readGranted('patient/Condition.rs?category=x|\u202Eevil');
    expect(JSON.stringify(accessTo('problems', granted))).not.toContain('\u202E');
  });
});

describe('order', () => {
  it('R11 needs a proof: values of one day, or a single one, don’t show how a list is sorted', () => {
    expect(cameNewestFirst(['2026-12-28', '2026-12-27'])).toBe(true);
    expect(cameNewestFirst(['2026-12-28', '2026-12-28'])).toBe(false);
    expect(cameNewestFirst(['2026-12-28'])).toBe(false);
    expect(cameNewestFirst(['2026', '2026-03-01'])).toBe(false);
  });

  it('R11 looks at the date the server sorts by. A problem can begin long before it’s written down', () => {
    const { records } = checkProblems(
      [
        problem({ id: '1', onsetDateTime: '1999', recordedDate: '2026-12-01' }),
        problem({ id: '2', onsetDateTime: '2020', recordedDate: '2026-11-01' }),
      ],
      who,
    );
    const p = toPanel({ records, leftOut: [], rest: { is: 'more' } }, ALL, RULES.problems);
    expect(p).toMatchObject({ is: 'found', newestKnown: true });
  });

  it('R11 speaks of what was read, not of what is shown', () => {
    expect(restWords({ is: 'more' }, true, 200)).toBe(
      'There are more. The app read the newest 200.',
    );
    expect(restWords({ is: 'cut', trouble: { is: 'down' } }, true, 50)).toContain(
      'There may be more.',
    );
  });
});

describe('allergies that may not agree', () => {
  const view = (about: string, x: object) => {
    const none = allergy({
      id: 'n',
      code: { coding: [{ system: 'http://snomed.info/sct', code: about }] },
    });
    const { records } = checkAllergies(
      [none, allergy({ code: { text: 'Penicillin' }, ...x })],
      who,
    );
    return allergyView(records.map((record) => ({ record, mark: null }))).clashes;
  };
  it('R25 tells yes, no and “can’t tell” apart', () => {
    expect(view('716186003', {})).toMatchObject([{ sure: true }]);
    expect(view('409137002', { category: ['medication'] })).toMatchObject([{ sure: true }]);
    expect(view('409137002', { category: ['food'] })).toEqual([]);
    // Nobody wrote down what kind of allergy it is, or the kind doesn’t settle it.
    for (const category of [undefined, ['biologic'], ['food', 'biologic'], ['new-kind']])
      expect(view('409137002', { category }), String(category)).toMatchObject([{ sure: false }]);
    for (const category of [['environment'], ['biologic'], undefined])
      expect(view('1003774007', { category }), String(category)).toMatchObject([{ sure: false }]);
    expect(view('1003774007', { category: ['food'] })).toEqual([]);
  });
});

describe('what a screen reader hears', () => {
  it('R24 a list that broke off isn’t a panel that was read', () => {
    const found = (rest: Read<never>['rest']): Panel<never> => ({
      is: 'found',
      items: [],
      leftOut: [],
      newestKnown: true,
      latestKnown: true,
      sorted: true,
      rest,
    });
    const whole = found({ is: 'none' });
    const panels = (results: Panel<never>): Panels => ({
      allergies: whole,
      problems: whole,
      orders: whole,
      vitals: whole,
      results,
    });
    expect(gapWords(panels(whole))).toBe('Every panel was read.');
    expect(gapWords(panels(found({ is: 'more' })))).toBe('Results: not the whole list.');
  });
});
