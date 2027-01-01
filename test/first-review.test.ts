/** Each of these came out of the first independent review. Raw records go in, and the words on the chart come out. */
import { describe, expect, it } from 'vitest';
import { RULES } from '../src/counts';
import { BY_DATE, BY_RISK, toPanel } from '../src/domain';
import type { Access, Allergy, Measure, Panel, Problem, Rest, Shown } from '../src/domain';
import { accessTo, readGranted } from '../src/permissions';
import {
  checkAllergies,
  checkMeasures,
  checkOrders,
  checkPatient,
  checkProblems,
} from '../src/records/check';
import {
  clashWords,
  latestWords,
  leftOutDate,
  partWords,
  reactionWords,
  severityWords,
  statementWords,
  unreadWords,
  valueWords,
} from '../src/record-words';
import { allergyView, byKind, isSettled } from '../src/together';
import { deed, patientWarnings, summary } from '../src/words';

const who = { patient: 'one', base: 'https://records.example.org/fhir' };
const TERMS = 'http://terminology.hl7.org/CodeSystem',
  SNOMED = 'http://snomed.info/sct',
  IPS = 'http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips';
const subject = { reference: 'Patient/one' };
const coded = (system: string, code: string, text?: string) => ({
  coding: [{ system, code }],
  ...(text === undefined ? {} : { text }),
});
const loinc = (code: string) => coded('http://loinc.org', code);
const status = (kind: string, code: string) => coded(`${TERMS}/allergyintolerance-${kind}`, code);

let n = 0;
const allergy = (code: object, x: object = {}) => ({
  resourceType: 'AllergyIntolerance',
  id: `a${++n}`,
  patient: subject,
  clinicalStatus: status('clinical', 'active'),
  verificationStatus: status('verification', 'confirmed'),
  code,
  recordedDate: '2025-01-01',
  ...x,
});
const measure = (x: object = {}) => ({
  resourceType: 'Observation',
  id: `m${++n}`,
  subject,
  status: 'final',
  category: [coded(`${TERMS}/observation-category`, 'laboratory')],
  code: loinc('2823-3'),
  effectiveDateTime: '2026-06-01',
  valueQuantity: { value: 4.1, unit: 'mmol/L' },
  ...x,
});

const shownOf = <T>(p: Panel<T>): Shown<T> => {
  if (!('items' in p)) throw new Error(p.is);
  return p;
};
const ALL: Access = { is: 'all' },
  NONE: Rest = { is: 'none' };
const allergies = (...raw: unknown[]) =>
  shownOf<Allergy>(
    toPanel({ ...checkAllergies(raw, who), rest: NONE }, ALL, RULES.allergies, BY_RISK),
  );
const results = (raw: unknown[], access: Access = ALL, rest: Rest = NONE) =>
  shownOf<Measure>(toPanel({ ...checkMeasures(raw, who), rest }, access, RULES.results, BY_DATE));
const clashes = (...raw: unknown[]) =>
  allergyView(allergies(...raw).items).clashes.map((c) => clashWords(c));

const NO_KNOWN = coded(SNOMED, '716186003'),
  NOT_ASKED = coded(SNOMED, '1631000175102', 'Patient not asked'),
  PEANUT = { text: 'Peanut' };

describe('“no known allergies” looks like a fact only when it is one', () => {
  const says = (x: object, code: object = NO_KNOWN) => {
    const { items } = allergies(allergy(code, x));
    const [item] = items;
    return item && { mark: item.mark, green: isSettled(item, allergyView(items).clashes) };
  };
  it('R25 is green when somebody confirmed it', () =>
    expect(says({})).toEqual({ mark: null, green: true }));

  it.each([
    ['unconfirmed', { verificationStatus: status('verification', 'unconfirmed') }, 'Not confirmed'],
    ['without a word about that', { verificationStatus: undefined }, 'Not clear if it’s confirmed'],
    [
      'with a word nobody knows',
      { verificationStatus: status('verification', 'presumed') },
      'Not clear if it’s confirmed',
    ],
    ['without a clinical status', { clinicalStatus: undefined }, 'Not clear if it’s current'],
    ['after it came back', { clinicalStatus: status('clinical', 'recurrence') }, 'Came back'],
  ])('R13 R25 has a mark and isn’t green when it’s %s', (_, x, mark) =>
    expect(says(x)).toEqual({ mark, green: false }),
  );

  it('R25 isn’t green when it’s only there in words, or when another record speaks against it', () => {
    expect(says({}, { text: 'NKDA' })).toMatchObject({ green: false });
    const { items } = allergies(allergy(NO_KNOWN), allergy(PEANUT));
    const { statements, clashes: found } = allergyView(items);
    expect(statements.map((s) => isSettled(s, found))).toEqual([false]);
  });

  it('R25 asks the record itself too, and doesn’t rely on the mark alone', () => {
    const { items } = allergies(
      allergy(NO_KNOWN, { verificationStatus: status('verification', 'unconfirmed') }),
    );
    expect(items.map((x) => isSettled({ ...x, mark: null }, []))).toEqual([false]);
  });
});

describe('a sentence is never counted as an allergy', () => {
  const says = (code: object) => {
    const s = allergies(allergy(code)).items[0]?.record.statement;
    return s ? `${s.says} ${s.about}` : null;
  };
  it.each([
    [SNOMED, '716186003', 'noneKnown all'],
    [SNOMED, '409137002', 'noneKnown medication'],
    [SNOMED, '429625007', 'noneKnown food'],
    [SNOMED, '428607008', 'noneKnown environment'],
    [SNOMED, '428197003', 'noneKnown insects'],
    [SNOMED, '716220001', 'noneKnown animals'],
    [SNOMED, '1003774007', 'noneKnown latex'],
    [SNOMED, '716184000', 'noneKnown latex'],
    [SNOMED, '1631000175102', 'notAsked all'],
    [IPS, 'no-known-environmental-allergies', 'noneKnown environment'],
    [`${TERMS}/data-absent-reason`, 'not-asked', 'notAsked all'],
    [`${TERMS}/data-absent-reason`, 'asked-unknown', 'noInformation all'],
    [`${TERMS}/data-absent-reason`, 'unknown', 'noInformation all'],
  ])('R25 knows %s %s', (system, code, want) => expect(says(coded(system, code))).toBe(want));

  it('R25 knows the usual words, as whole texts only', () => {
    for (const [text, want] of [
      ['NKDA', 'noneKnown medication'],
      ['No known drug allergies', 'noneKnown medication'],
      ['No Known Drug Allergies (NKDA)', 'noneKnown medication'],
      ['No known medication allergies.', 'noneKnown medication'],
      ['No known food allergies', 'noneKnown food'],
      ['No known allergy (situation)', 'noneKnown all'],
      ['Patient not asked (contextual qualifier) (qualifier value)', 'notAsked all'],
      ['Not asked', 'notAsked all'],
      ['No known drug allergies except penicillin', null],
      ['Patient not asked about peanuts', null],
      ['Nkdax', null],
    ] as const)
      expect(says({ text }), text).toBe(want);
  });

  it('R13 “no known problems” and “no known medications” aren’t a problem or a medicine either', () => {
    const condition = (code: object) => ({
      resourceType: 'Condition',
      id: 'c',
      subject,
      clinicalStatus: coded(`${TERMS}/condition-clinical`, 'active'),
      code,
    });
    for (const code of [
      coded(IPS, 'no-known-problems'),
      coded(SNOMED, '160245001'),
      { text: 'No known problems' },
    ])
      expect(
        toPanel({ ...checkProblems([condition(code)], who), rest: NONE }, ALL, RULES.problems),
      ).toMatchObject({ is: 'leftOut' });
    const order = {
      resourceType: 'MedicationRequest',
      id: 'o',
      subject,
      status: 'active',
      intent: 'order',
      medicationCodeableConcept: coded(SNOMED, '787481004'),
    };
    expect(toPanel({ ...checkOrders([order], who), rest: NONE }, ALL, RULES.orders)).toMatchObject({
      is: 'leftOut',
    });
  });
});

describe('records about allergies are compared, each with each', () => {
  const NO_DRUG = coded(SNOMED, '409137002'),
    NO_FOOD = coded(SNOMED, '429625007');
  it('R25 two that both say “none” never disagree', () => {
    expect(clashes(allergy(NO_KNOWN), allergy(NO_FOOD))).toEqual([]);
    expect(clashes(allergy(NO_DRUG), allergy(NO_FOOD), allergy({ text: 'NKDA' }))).toEqual([]);
  });

  it('R25 names every pair that can’t both be right', () => {
    expect(clashes(allergy(NO_KNOWN), allergy(NOT_ASKED))).toEqual([
      'These records don’t agree: one says that none is known, and another says that nobody asked.',
    ]);
    // The same in the other order.
    expect(clashes(allergy(NOT_ASKED), allergy(NO_KNOWN))).toHaveLength(1);
    expect(clashes(allergy(NOT_ASKED), allergy(PEANUT))).toEqual([
      'These records don’t agree: one says that nobody asked, and another names an allergy.',
    ]);
    expect(clashes(allergy(NO_KNOWN), allergy(NOT_ASKED), allergy(PEANUT))).toHaveLength(3);
    expect(clashes(allergy(NO_DRUG), allergy(NOT_ASKED))[0]).toContain('may not agree');
  });

  it('R25 says “may not agree” when the kind of an allergy doesn’t settle it', () => {
    const infliximab = allergy({ text: 'Infliximab' }, { category: ['biologic'] });
    expect(clashes(allergy(NO_DRUG), infliximab)).toEqual([
      'These records may not agree: one says that none of one kind is known, and another names an allergy that could be of that kind.',
    ]);
  });

  it('R25 has its own sentence for each of them', () => {
    expect(statementWords({ says: 'noneKnown', about: 'medication', coded: false })).toBe(
      'No known medicine allergies. The app knows this only from the words in the record.',
    );
    expect(statementWords({ says: 'notAsked', about: 'all', coded: true })).toContain(
      'isn’t the same as none',
    );
  });
});

describe('“latest” stands there only when nothing speaks against it', () => {
  const doubts = (...raw: unknown[]) => {
    const { items, leftOut } = results([measure(), ...raw]);
    const { groups, unplaced } = byKind(items, leftOut);
    return { doubts: groups[0]?.doubts, unplaced };
  };
  const odd = (x: object) => measure({ status: 'unknown', ...x });

  it('R11 a newer record of the same kind was left out', () => {
    const { leftOut } = results([
      measure(),
      odd({ effectiveDateTime: '2026-12-30', valueQuantity: { value: 6.9 } }),
    ]);
    expect(leftOut.map(leftOutDate)).toEqual(['Dec 30, 2026']);
    expect(doubts(odd({ effectiveDateTime: '2026-12-30' })).doubts).toEqual(['newer']);
    const range = { valueQuantity: undefined, valueRange: {}, effectiveDateTime: '2026-12-30' };
    expect(doubts(measure(range)).doubts).toEqual(['newer']);
  });

  it('R11 the one that was left out has no date, or could be from the same time', () => {
    expect(doubts(odd({ effectiveDateTime: undefined })).doubts).toEqual(['undated']);
    expect(doubts(odd({ effectiveDateTime: '2026-06-01' })).doubts).toEqual(['maybe']);
  });

  it('R11 an older one, or one of another kind, changes nothing', () => {
    expect(doubts(odd({ effectiveDateTime: '2026-05-01' }))).toEqual({
      doubts: [],
      unplaced: false,
    });
    expect(doubts(odd({ effectiveDateTime: '2026-12-30', code: loinc('718-7') }))).toEqual({
      doubts: [],
      unplaced: false,
    });
  });

  it('R11 one that nobody can place could belong to any kind', () => {
    expect(doubts({ resourceType: 'Observation' })).toEqual({ doubts: [], unplaced: true });
    expect(doubts(odd({ code: { text: 'K' }, effectiveDateTime: '2026-12-30' })).unplaced).toBe(
      true,
    );
  });

  it('R14 says nothing about a record of somebody else, not even its date', () => {
    const other = measure({
      subject: { reference: 'Patient/two' },
      effectiveDateTime: '2026-12-30',
    });
    expect(results([measure(), other]).leftOut.map(leftOutDate)).toEqual([null]);
    expect(doubts(other)).toEqual({ doubts: [], unplaced: false });
  });

  it('R11 the same kind stands among the parts of a newer record', () => {
    const panel = measure({
      code: loinc('24326-1'),
      valueQuantity: undefined,
      valueString: 'See parts',
      effectiveDateTime: '2026-12-30',
      component: [{ code: loinc('2823-3'), valueQuantity: { value: 6.9, unit: 'mmol/L' } }],
    });
    const { items, leftOut } = results([measure(), panel]);
    const potassium = byKind(items, leftOut).groups.find((g) => g.codes[0]?.code === '2823-3');
    expect(potassium?.doubts).toEqual(['inside']);
  });

  it('R11 only a part was allowed, or the server added a warning', () => {
    expect(results([measure()]).latestKnown).toBe(true);
    expect(results([measure()], { is: 'part', limits: ['x'] }).latestKnown).toBe(false);
    const warned: Rest = { is: 'cut', trouble: { is: 'warned' } };
    const two = [measure({ effectiveDateTime: '2026-07-01' }), measure()];
    expect(results(two, ALL, warned).latestKnown).toBe(false);
  });

  it('R11 has other words for each of these', () => {
    expect(latestWords(true, false, 0)).toBe('The latest value of each kind');
    for (const x of [latestWords(false, false, 0), latestWords(true, true, 0)])
      expect(x).not.toContain('latest');
    expect(latestWords(true, false, 1)).toContain('except');
  });
});

describe('one observation with many values', () => {
  const q = (value: number, unit: string) => ({ valueQuantity: { value, unit } });
  const bp = [
    { code: loinc('8480-6'), ...q(120, 'mmHg') },
    { code: loinc('8462-4'), ...q(80, 'mmHg') },
  ];
  const only = (x: object) =>
    checkMeasures([measure({ valueQuantity: undefined, ...x })], who).records[0];

  it('R12 shows what stands beside a blood pressure, and counts what it can’t read', () => {
    const r = only({
      component: [
        ...bp,
        { code: { text: 'Heart rate' }, ...q(141, '/min') },
        { code: { text: 'Oxygen' }, ...q(84, '%') },
        { code: { text: 'Strip' }, valueSampledData: {} },
      ],
    });
    expect(r?.value && valueWords(r.value).main).toBe('120/80');
    expect(r && partWords(r.others)).toBe('Heart rate: 141 /min. Oxygen: 84 %');
    expect(r && unreadWords(r)).toBe('1 part left out: no value this app can read');
  });

  it('R12 shows the parts beside a value of its own, and counts an own value it can’t read', () => {
    const r = only({ valueString: 'High', component: bp });
    expect(r?.value).toMatchObject({ is: 'words' });
    expect(r?.others).toHaveLength(2);
    const lost = only({ valueRange: {}, component: bp });
    expect(lost).toMatchObject({ value: { is: 'pressure' }, unread: 1 });
  });
});

describe('an order is claimed only when every record has what it’s sorted by', () => {
  const problem = (x: object) => ({ resourceType: 'Condition', id: `c${++n}`, subject, ...x });
  const problems = (...raw: unknown[]) =>
    toPanel<Problem>({ ...checkProblems(raw, who), rest: NONE }, ALL, RULES.problems);

  it('R11 no “newest first” without dates', () => {
    expect(summary('problems', problems(problem({}), problem({}), problem({})))).toBe('3 problems');
    const dated = problem({ recordedDate: '2020' });
    expect(summary('problems', problems(dated, problem({})))).toBe('2 problems');
    expect(summary('problems', problems(dated, problem({ recordedDate: '2021' })))).toBe(
      '2 problems, newest first',
    );
  });

  it('R11 no “most serious first” without a risk, and a sentence isn’t part of the order', () => {
    const at = (criticality?: string) => allergy(PEANUT, { criticality });
    const says = (...raw: unknown[]) => summary('allergies', { is: 'found', ...allergies(...raw) });
    expect(says(at('high'), at('low'))).toBe('2 allergy records, most serious first');
    expect(says(at('high'), at())).toBe('2 allergy records');
    expect(says(at('high'), at('unable-to-assess'))).toBe('2 allergy records');
    expect(says(allergy(NO_KNOWN), at('high'))).toBe('2 allergy records');
  });
});

describe('how bad a reaction was', () => {
  const words = (...reaction: object[]) => {
    const [a] = checkAllergies([allergy(PEANUT, { criticality: 'low', reaction })], who).records;
    return a && [severityWords(a), reactionWords(a)];
  };
  it('stands there as the record has it, also beside a low risk', () => {
    const at = (text: string, severity?: string) => ({ manifestation: [{ text }], severity });
    expect(words(at('Anaphylaxis', 'severe'))).toEqual([
      'Severity of the reaction: severe',
      'Anaphylaxis',
    ]);
    expect(words(at('Hives', 'mild'), at('Anaphylaxis', 'severe'))).toEqual([
      'Severity of the reaction: mild, severe',
      'Hives (mild), Anaphylaxis (severe)',
    ]);
    expect(words(at('Hives'))).toEqual([null, 'Hives']);
    expect(words(at('Hives', 'fatal'))?.[0]).toBe('Severity of the reaction: not clear');
  });
});

describe('reasons that are true', () => {
  it('R5 R6 a permission the app can’t use isn’t called a missing one', () => {
    const access = (scope: string) => accessTo('problems', readGranted(scope));
    for (const scope of [
      'patient/Condition.rs?_tag=public',
      'patient/Condition.r',
      'user/Condition.rs',
      `patient/Condition.rs?${'a'.repeat(5000)}`,
    ])
      expect(access(scope), scope.slice(0, 40)).toEqual({ is: 'none', why: 'unusable' });
    for (const scope of ['launch', 'patient/Patient.r', 'patient/Condition.c', 'user/Patient.rs'])
      expect(access(scope), scope).toEqual({ is: 'none', why: 'missing' });
    const lab = `patient/Observation.rs?category=${TERMS}/observation-category|laboratory`;
    expect(accessTo('vitals', readGranted(lab))).toEqual({ is: 'none', why: 'missing' });
    const local = 'patient/Observation.rs?category=other|laboratory';
    expect(accessTo('results', readGranted(local))).toEqual({ is: 'none', why: 'unusable' });
    expect(accessTo('patient', readGranted('patient/Patient.r?name=x'))).toMatchObject({
      why: 'unusable',
    });
    expect(summary('problems', { is: 'notAllowed', why: 'unusable' })).toContain('can’t use');
    expect(deed({ is: 'notAllowed', why: 'unusable' })).toBe('Didn’t ask the server');
  });

  it('R8 says that a patient record is out of use, was replaced, or has a condition', () => {
    const says = (x: object) => {
      const p = checkPatient({ resourceType: 'Patient', id: 'one', ...x }, who);
      return typeof p === 'string' ? [p] : patientWarnings(p);
    };
    const link = [{ type: 'replaced-by', other: { reference: 'Patient/two' } }];
    expect(says({ active: true, link: [{ type: 'seealso' }] })).toEqual([]);
    expect(says({ active: false })[0]).toContain('isn’t active. ');
    expect(says({ link })[0]).toContain('was replaced by another one.');
    expect(says({ active: false, link })[0]).toContain(
      'isn’t active, and it was replaced by another one.',
    );
    expect(says({ modifierExtension: [{ url: 'x' }] })[0]).toContain('a condition');
  });
});
