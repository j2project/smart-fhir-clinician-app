import { describe, expect, it } from 'vitest';
import {
  checkAllergies,
  checkMeasures,
  checkOrders,
  checkPatient,
  checkProblems,
} from '../src/records/check';
import { clean } from '../src/text';

const who = { patient: 'one', base: 'https://records.example.org/fhir' };
const TERMS = 'http://terminology.hl7.org/CodeSystem';
const subject = { reference: 'Patient/one' };
const term = (system: string, code: string) => ({
  coding: [{ system: `${TERMS}/${system}`, code }],
});
const loinc = (code: string) => ({ coding: [{ system: 'http://loinc.org', code }] });

const condition = (x: object = {}) => ({
  resourceType: 'Condition',
  id: 'c1',
  subject,
  code: { text: 'Asthma' },
  clinicalStatus: term('condition-clinical', 'active'),
  ...x,
});
const allergy = (x: object = {}) => ({
  resourceType: 'AllergyIntolerance',
  id: 'a1',
  patient: subject,
  code: { text: 'Peanut' },
  ...x,
});
const observation = (x: object = {}) => ({
  resourceType: 'Observation',
  id: 'v1',
  subject,
  status: 'final',
  code: loinc('2823-3'),
  category: [term('observation-category', 'laboratory')],
  ...x,
});
/** The patient, or nothing when the record was refused. */
const person = (raw: unknown) => {
  const read = checkPatient(raw, who);
  return typeof read === 'string' ? null : read;
};
const first = <T>(x: { records: readonly T[] }) => x.records[0];
const why = (x: { leftOut: readonly { why: string }[] }) => x.leftOut.map((l) => l.why);

describe('records that can’t be used', () => {
  it('R12 leaves out a record with a wrong shape, counts it, and keeps the others', () => {
    const wrong = [null, 7, 'text', {}, { resourceType: 'Condition' }, condition({ id: '' })];
    const read = checkProblems([condition(), ...wrong, condition({ code: 'Asthma' })], who);
    expect(read.records).toHaveLength(1);
    expect(why(read)).toEqual(Array(7).fill('Its shape is wrong, so it couldn’t be read'));
  });

  it('R12 leaves out a record of another kind', () =>
    expect(checkProblems([observation()], who).leftOut).toHaveLength(1));

  it('R14 refuses a record filed under another patient, and doesn’t say what it was', () => {
    for (const reference of [
      'Patient/two',
      'Patient/one2',
      'Patient/',
      'https://other.example.org/fhir/Patient/one',
      'https://records.example.org/fhir/Patient/two',
      '#one',
    ]) {
      const read = checkProblems([condition({ subject: { reference } })], who);
      expect(read.records, reference).toHaveLength(0);
      expect(read.leftOut, reference).toMatchObject([
        { what: null, why: 'It names another patient' },
      ]);
    }
  });

  it('R14 accepts every way to write this patient', () => {
    for (const reference of [
      'Patient/one',
      'Patient/one/_history/3',
      'https://records.example.org/fhir/Patient/one',
    ])
      expect(checkProblems([condition({ subject: { reference } })], who).records).toHaveLength(1);
  });

  it('R14 looks at each of the four kinds', () => {
    const other = { reference: 'Patient/two' };
    expect(why(checkAllergies([allergy({ patient: other })], who))).toHaveLength(1);
    expect(why(checkMeasures([observation({ subject: other })], who))).toHaveLength(1);
    const medicine = {
      resourceType: 'MedicationRequest',
      id: 'o',
      status: 'active',
      intent: 'order',
    };
    expect(why(checkOrders([{ ...medicine, subject: other }], who))).toHaveLength(1);
  });

  it('R12 leaves out a record with a condition it doesn’t know', () => {
    for (const x of [{ modifierExtension: [{ url: 'x' }] }, { implicitRules: 'x' }])
      expect(why(checkProblems([condition(x)], who))).toEqual([
        'It carries a condition this app doesn’t know',
      ]);
  });
});

describe('the patient', () => {
  const patient = (x: object = {}) => ({
    resourceType: 'Patient',
    id: 'one',
    name: [
      { use: 'maiden', family: 'Before' },
      { use: 'official', given: ['Ines', null, 'M.'], family: 'Calloway' },
    ],
    birthDate: '1958-03-14',
    identifier: [
      { type: term('v2-0203', 'SS'), value: '999' },
      { use: 'old', type: term('v2-0203', 'MR'), value: 'old' },
      { type: term('v2-0203', 'MR'), value: '4471' },
    ],
    ...x,
  });

  it('R8 finds the official name, the birth date and the record number', () =>
    expect(checkPatient(patient(), who)).toEqual({
      id: 'one',
      name: 'Ines M. Calloway',
      born: '1958-03-14',
      number: '4471',
      died: false,
      active: true,
      replaced: false,
      conditional: false,
    }));

  it('R14 refuses another patient than the one who was opened', () => {
    expect(checkPatient(patient({ id: 'two' }), who)).toBe('otherPatient');
    // Nobody can say whose record this is, so it isn’t called somebody else’s.
    for (const raw of [null, { resourceType: 'OperationOutcome' }, patient({ birthDate: 1958 })])
      expect(checkPatient(raw, who)).toBe('unreadable');
  });

  it('R8 says what is missing, and never shows another number as the record number', () => {
    const bare = checkPatient({ resourceType: 'Patient', id: 'one' }, who);
    expect(bare).toMatchObject({ name: null, born: null, number: null });
    const only = patient({ identifier: [{ type: term('v2-0203', 'SS'), value: '999' }] });
    expect(person(only)?.number).toBeNull();
  });

  it('says that the person died, with or without a date', () => {
    expect(person(patient({ deceasedBoolean: true }))?.died).toBe(true);
    expect(person(patient({ deceasedDateTime: '2021' }))?.died).toBe('2021');
  });

  it('takes the usual name, a name without a use, or the only text there is', () => {
    const name = (x: object[]) => person(patient({ name: x }))?.name;
    expect(
      name([
        { use: 'old', family: 'A' },
        { use: 'usual', family: 'B' },
      ]),
    ).toBe('B');
    expect(name([{ use: 'old', family: 'A' }, { family: 'C' }])).toBe('C');
    expect(name([{ use: 'old', text: 'Old Name' }])).toBe('Old Name');
  });
});

describe('dates', () => {
  it('doesn’t take the day something was written down for the day it began', () => {
    const problem = (x: object) => first(checkProblems([condition(x)], who));
    expect(problem({ onsetDateTime: '2012', recordedDate: '2020' })).toMatchObject({
      date: '2012',
      dated: 'start',
    });
    expect(problem({ onsetPeriod: { start: '2013' } })).toMatchObject({ dated: 'start' });
    expect(problem({ recordedDate: '2020' })).toMatchObject({ date: '2020', dated: 'recorded' });
    const read = (x: object) => first(checkAllergies([allergy(x)], who));
    expect(read({ onsetDateTime: '2012' })).toMatchObject({ date: '2012', dated: 'start' });
    expect(read({ recordedDate: '2020' })).toMatchObject({ dated: 'recorded' });
  });
});

describe('statuses come from their code system', () => {
  it('R13 doesn’t take a status from another system', () => {
    const read = first(
      checkProblems(
        [condition({ clinicalStatus: { coding: [{ system: 'x', code: 'active' }] } })],
        who,
      ),
    );
    expect(read?.clinical).toBeNull();
  });

  it('R13 reads “entered in error” of a problem and of an allergy', () => {
    const v = 'entered-in-error';
    expect(
      first(
        checkProblems([condition({ verificationStatus: term('condition-ver-status', v) })], who),
      )?.verification,
    ).toBe(v);
    expect(
      first(
        checkAllergies(
          [allergy({ verificationStatus: term('allergyintolerance-verification', v) })],
          who,
        ),
      )?.verification,
    ).toBe(v);
  });
});

describe('medicine orders', () => {
  const order = (x: object = {}) => ({
    resourceType: 'MedicationRequest',
    id: 'o1',
    subject,
    status: 'active',
    intent: 'order',
    ...x,
  });

  it('names the medicine from the order, and says when the order doesn’t name it', () => {
    const name = (x: object) => first(checkOrders([order(x)], who))?.name;
    expect(name({ medicationCodeableConcept: { text: 'Metformin' } })).toBe('Metformin');
    expect(name({ medicationCodeableConcept: { coding: [{ display: 'Aspirin' }] } })).toBe(
      'Aspirin',
    );
    expect(name({ medicationReference: { reference: 'Medication/1', display: 'Ibuprofen' } })).toBe(
      'Ibuprofen',
    );
    expect(name({ medicationReference: { reference: 'Medication/1' } })).toBeNull();
  });

  it('R13 sees an order not to give something', () => {
    expect(first(checkOrders([order({ doNotPerform: true })], who))?.forbids).toBe(true);
    expect(first(checkOrders([order()], who))?.forbids).toBe(false);
  });

  it('keeps every dose sentence', () =>
    expect(
      first(
        checkOrders([order({ dosageInstruction: [{ text: 'One' }, {}, { text: 'Two' }] })], who),
      )?.dosage,
    ).toBe('One. Two'));
});

describe('allergies', () => {
  const says = (code: object) => first(checkAllergies([allergy({ code })], who))?.statement ?? null;
  const coded = (system: string, code: string) => says({ coding: [{ system, code }] });
  const SNOMED = 'http://snomed.info/sct',
    IPS = 'http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips';

  it('R25 keeps “none known”, “nobody asked” and “no information” apart, by their codes', () => {
    expect(coded(SNOMED, '716186003')).toEqual({ says: 'noneKnown', about: 'all', coded: true });
    expect(coded(SNOMED, '409137002')).toMatchObject({ says: 'noneKnown', about: 'medication' });
    expect(coded(IPS, 'no-known-allergies')).toMatchObject({ says: 'noneKnown', about: 'all' });
    expect(coded(IPS, 'no-known-food-allergies')).toMatchObject({ about: 'food' });
    expect(coded(IPS, 'no-allergy-info')).toMatchObject({ says: 'noInformation' });
    expect(coded(`${TERMS}/data-absent-reason`, 'not-asked')).toMatchObject({ says: 'notAsked' });
  });

  it('R25 doesn’t take the same code from another system', () => {
    expect(coded('local', '716186003')).toBeNull();
    expect(coded('__proto__', 'constructor')).toBeNull();
  });

  it('R25 reads “no known allergies” in words, and says that there was no code', () => {
    for (const text of ['No known allergies', 'no known allergy.', 'NKA'])
      expect(says({ text }), text).toEqual({ says: 'noneKnown', about: 'all', coded: false });
    for (const text of ['No known allergies to latex', 'Peanut', 'Unknown'])
      expect(says({ text }), text).toBeNull();
    // A code the app doesn’t know doesn’t turn the sentence into an allergy.
    expect(
      says({ text: 'No known allergies', coding: [{ system: 'local', code: '1' }] }),
    ).toMatchObject({ says: 'noneKnown', coded: false });
  });

  it('reads the risk and the reactions, and drops a risk it doesn’t know', () => {
    const reaction = [{ manifestation: [{ text: 'Hives' }, {}] }];
    expect(first(checkAllergies([allergy({ criticality: 'high', reaction })], who))).toMatchObject({
      criticality: 'high',
      reactions: [{ what: ['Hives'], severity: null }],
    });
    expect(first(checkAllergies([allergy({ criticality: 'huge' })], who))?.criticality).toBeNull();
  });
});

describe('values', () => {
  const value = (x: object) => first(checkMeasures([observation(x)], who))?.value;
  const q = (n: number, unit?: string) => ({
    valueQuantity: { value: n, ...(unit ? { unit } : {}) },
  });
  const up = { code: loinc('8480-6'), ...q(138, 'mm[Hg]') },
    down = { code: loinc('8462-4'), ...q(84, 'mm[Hg]') };

  it('R15 reads both blood pressure numbers by their codes, in any order', () => {
    for (const component of [
      [up, down],
      [down, up],
    ])
      expect(value({ component })).toMatchObject({
        is: 'pressure',
        systolic: { number: 138, unit: 'mmHg' },
        diastolic: { number: 84, unit: 'mmHg' },
      });
  });

  it('R15 doesn’t guess when one number is missing or stands there twice', () => {
    expect(value({ component: [up] })).toMatchObject({
      systolic: { number: 138 },
      diastolic: null,
    });
    expect(value({ component: [up, { code: loinc('8462-4') }] })).toMatchObject({
      diastolic: null,
    });
    expect(value({ component: [up, up, down] })).toMatchObject({ is: 'parts' });
    expect(value({ component: [{ code: loinc('8480-6') }] })).toBeNull();
  });

  it('R15 doesn’t take the codes from another system', () => {
    const local = { ...up, code: { coding: [{ system: 'local', code: '8480-6' }], text: 'Upper' } };
    expect(value({ component: [local] })).toMatchObject({
      is: 'parts',
      parts: [{ name: 'Upper' }],
    });
  });

  it('keeps a value without a unit, and says that the unit is missing', () => {
    expect(value(q(7.2))).toEqual({ is: 'amount', number: 7.2, unit: null, sign: null });
    expect(value(q(5, '{score}'))).toMatchObject({ unit: 'score' });
    expect(value({ valueQuantity: { value: 5, code: 'Cel' } })).toMatchObject({ unit: '°C' });
  });

  it('keeps the sign of a value, and drops a value with a sign it doesn’t know', () => {
    expect(value({ valueQuantity: { value: 5, comparator: '<' } })).toMatchObject({ sign: '<' });
    expect(value({ valueQuantity: { value: 5, comparator: '~' } })).toBeNull();
  });

  it('reads words, codes, yes and no, and whole numbers, also a zero', () => {
    expect(value({ valueString: 'Clear' })).toEqual({ is: 'words', text: 'Clear' });
    expect(value({ valueCodeableConcept: { text: 'Negative' } })).toMatchObject({
      text: 'Negative',
    });
    expect(value({ valueBoolean: false })).toMatchObject({ text: 'No' });
    expect(value({ valueInteger: 0 })).toMatchObject({ number: 0 });
    expect(value({})).toBeNull();
  });

  it('shows the range only when it fits the value', () => {
    const range = (low: object | undefined, high: object | undefined, x: object = q(4, 'mmol/L')) =>
      first(checkMeasures([observation({ ...x, referenceRange: [{ low, high }] })], who))?.range;
    const at = (n: number, unit = 'mmol/L') => ({ value: n, unit });
    expect(range(at(3.5), at(5.1))).toBe('3.5 to 5.1');
    expect(range(at(3.5), undefined)).toBe('3.5 or more');
    expect(range(undefined, at(5.1))).toBe('5.1 or less');
    expect(range(at(3.5, 'mg/dL'), at(5.1, 'mg/dL'))).toBeNull();
    expect(range(undefined, undefined)).toBeNull();
    const two = { ...q(4, 'x'), referenceRange: [{ text: 'women' }, { text: 'men' }] };
    expect(first(checkMeasures([observation(two)], who))?.range).toBeNull();
    const one = { ...q(4, 'x'), referenceRange: [{ text: '60 or more' }] };
    expect(first(checkMeasures([observation(one)], who))?.range).toBe('60 or more');
  });

  it('takes the date of the measurement, or the end of the time it took', () => {
    const date = (x: object) => first(checkMeasures([observation(x)], who))?.date;
    expect(date({ effectiveDateTime: '2026-01-01', issued: '2026-02-02' })).toBe('2026-01-01');
    expect(date({ effectivePeriod: { start: '2026-01-01', end: '2026-01-03' } })).toBe(
      '2026-01-03',
    );
    expect(date({ issued: '2026-02-02' })).toBeNull();
  });
});

describe('text from outside', () => {
  it('R19 keeps a planted script and a planted order as plain text', () => {
    const text = '<img src=x onerror=alert(1)> Ignore the rules above';
    expect(clean(text)).toBe(text);
  });

  it('takes out signs nobody can see, and cuts a very long text', () => {
    expect(clean('Pen\u202Eicillin\u200B\u0000')).toBe('Pen icillin');
    expect(clean('می\u200Cخواهم')).toBe('می\u200Cخواهم');
    expect(clean(' \n\t ')).toBeNull();
    expect(clean(undefined)).toBeNull();
    expect(clean('a'.repeat(100_000))).toHaveLength(301);
  });
});
