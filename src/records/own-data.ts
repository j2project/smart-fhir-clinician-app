/**
 * Three made-up patients, written by hand in the shape of FHIR R4. No real person, record or organization.
 * The LOINC and SNOMED CT codes are real. The specification, section 6, says where each one was looked up.
 */
import type { RecordType } from '../permissions';

const TERMS = 'http://terminology.hl7.org/CodeSystem';
const snomed = (code: string, text: string) => ({
  coding: [{ system: 'http://snomed.info/sct', code }],
  text,
});
const loinc = (code: string, text: string) => ({
  coding: [{ system: 'http://loinc.org', code }],
  text,
});
const term = (system: string, code: string) => ({
  coding: [{ system: `${TERMS}/${system}`, code }],
});

export interface OwnRecord {
  readonly type: RecordType;
  /** The category a narrower permission can ask for. */
  readonly tag: string | null;
  readonly raw: { readonly id: string; readonly [field: string]: unknown };
}

interface Extra {
  readonly status?: string;
  readonly [field: string]: unknown;
}

/** Everything about one person, with that person’s name on each record. */
function recordsOf(patient: string) {
  let n = 0;
  const id = (kind: string) => `${patient}-${kind}-${++n}`,
    subject = { reference: `Patient/${patient}` };
  return {
    person: (given: string, family: string, birthDate: string, number: string): OwnRecord => ({
      type: 'Patient',
      tag: null,
      raw: {
        resourceType: 'Patient',
        id: patient,
        name: [{ use: 'official', family, given: [given] }],
        birthDate,
        identifier: [{ type: term('v2-0203', 'MR'), value: number }],
      },
    }),
    problem: (code: object, onsetDateTime: string, tag: string, x: Extra = {}): OwnRecord => {
      const { status = 'active', ...more } = x;
      return {
        type: 'Condition',
        tag,
        raw: {
          resourceType: 'Condition',
          id: id('problem'),
          subject,
          clinicalStatus: term('condition-clinical', status),
          verificationStatus: term('condition-ver-status', 'confirmed'),
          category: [term('condition-category', tag)],
          code,
          onsetDateTime,
          ...more,
        },
      };
    },
    order: (name: string, dose: string, authoredOn: string, status = 'active'): OwnRecord => ({
      type: 'MedicationRequest',
      tag: null,
      raw: {
        resourceType: 'MedicationRequest',
        id: id('order'),
        subject,
        status,
        intent: 'order',
        medicationCodeableConcept: { text: name },
        authoredOn,
        dosageInstruction: [{ text: dose }],
      },
    }),
    allergy: (code: object, recordedDate: string, x: Extra = {}): OwnRecord => ({
      type: 'AllergyIntolerance',
      tag: null,
      raw: {
        resourceType: 'AllergyIntolerance',
        id: id('allergy'),
        patient: subject,
        clinicalStatus: term('allergyintolerance-clinical', 'active'),
        verificationStatus: term('allergyintolerance-verification', 'confirmed'),
        code,
        recordedDate,
        ...x,
      },
    }),
    measure: (tag: string, code: object, effectiveDateTime: string, x: Extra): OwnRecord => ({
      type: 'Observation',
      tag,
      raw: {
        resourceType: 'Observation',
        id: id('measure'),
        subject,
        status: 'final',
        category: [term('observation-category', tag)],
        code,
        effectiveDateTime,
        ...x,
      },
    }),
  };
}

const quantity = (value: number, unit?: string) => ({
  valueQuantity: unit === undefined ? { value } : { value, unit },
});
const lab = (value: number, unit: string, low: number, high: number) => ({
  ...quantity(value, unit),
  referenceRange: [{ low: { value: low, unit }, high: { value: high, unit } }],
});
/** The lower number stands first on purpose: only the codes say which is which. */
const pressure = (systolic: number, diastolic: number | null) => ({
  component: [
    {
      code: loinc('8462-4', 'Diastolic blood pressure'),
      ...(diastolic === null ? {} : quantity(diastolic, 'mm[Hg]')),
    },
    { code: loinc('8480-6', 'Systolic blood pressure'), ...quantity(systolic, 'mm[Hg]') },
  ],
});

const BP = loinc('85354-9', 'Blood pressure'),
  PULSE = loinc('8867-4', 'Heart rate'),
  WEIGHT = loinc('29463-7', 'Body weight'),
  TEMPERATURE = loinc('8310-5', 'Body temperature'),
  BREATHS = loinc('9279-1', 'Respiratory rate'),
  A1C = loinc('4548-4', 'Hemoglobin A1c'),
  CREATININE = loinc('2160-0', 'Creatinine'),
  FILTRATION = loinc('98979-8', 'Estimated GFR'),
  POTASSIUM = loinc('2823-3', 'Potassium'),
  HEMOGLOBIN = loinc('718-7', 'Hemoglobin');

const VITALS = 'vital-signs',
  LAB = 'laboratory',
  LISTED = 'problem-list-item',
  VISIT = 'encounter-diagnosis';

const ines = recordsOf('ines'),
  walter = recordsOf('walter'),
  dalia = recordsOf('dalia');

export type OwnPatient = 'ines' | 'walter' | 'dalia';

export const OWN: Readonly<Record<OwnPatient, readonly OwnRecord[]>> = {
  // The gap: a weight that nobody gave a unit.
  ines: [
    ines.person('Ines', 'Calloway', '1958-03-14', '4471-20'),
    ines.allergy({ text: 'Adhesive tape' }, '2019-02-11', {
      criticality: 'low',
      reaction: [{ manifestation: [{ text: 'Red, itchy skin' }] }],
    }),
    ines.allergy(snomed('91936005', 'Penicillin'), '2011-06-03', {
      category: ['medication'],
      criticality: 'high',
      reaction: [{ manifestation: [snomed('39579001', 'Anaphylaxis')], severity: 'severe' }],
    }),
    ines.problem(snomed('433144002', 'Chronic kidney disease, stage 3'), '2023-09-19', LISTED),
    ines.problem(snomed('44054006', 'Type 2 diabetes'), '2014-05', LISTED),
    ines.problem(snomed('59621000', 'High blood pressure'), '2012', LISTED),
    ines.problem(snomed('396275006', 'Osteoarthritis'), '2026-11-02', VISIT, {
      verificationStatus: term('condition-ver-status', 'provisional'),
    }),
    ines.problem(snomed('195662009', 'Viral sore throat'), '2025-11-20', VISIT, {
      status: 'resolved',
    }),
    ines.problem(snomed('195967001', 'Asthma'), '2024-01-08', VISIT, {
      verificationStatus: term('condition-ver-status', 'entered-in-error'),
    }),
    ines.order('Metformin 500 mg tablet', '1 tablet twice a day, with meals', '2026-09-02'),
    ines.order('Lisinopril 10 mg tablet', '1 tablet in the morning', '2026-03-18'),
    ines.order('Apixaban 5 mg tablet', '1 tablet twice a day', '2026-11-02'),
    ines.order('Atorvastatin 20 mg tablet', '1 tablet in the evening', '2025-12-04', 'on-hold'),
    ines.order('Naproxen 220 mg tablet', '1 tablet as needed', '2026-08-14', 'stopped'),
    ines.order('Empagliflozin 10 mg tablet', '1 tablet in the morning', '2026-12-28', 'draft'),
    ines.measure(VITALS, BP, '2026-12-28T09:05:00-08:00', pressure(138, 84)),
    ines.measure(VITALS, BP, '2026-12-28T09:20:00-08:00', pressure(134, 82)),
    ines.measure(VITALS, BP, '2026-11-02T14:10:00-08:00', pressure(142, 88)),
    ines.measure(VITALS, PULSE, '2026-12-28T09:05:00-08:00', quantity(72, '/min')),
    ines.measure(VITALS, PULSE, '2026-11-02T14:10:00-08:00', quantity(76, '/min')),
    ines.measure(VITALS, WEIGHT, '2026-12-28T09:02:00-08:00', quantity(81.4)),
    ines.measure(VITALS, TEMPERATURE, '2026-12-28T09:05:00-08:00', quantity(36.8, 'Cel')),
    ines.measure(VITALS, BREATHS, '2026-12-28T09:05:00-08:00', quantity(16, '/min')),
    ines.measure(LAB, POTASSIUM, '2026-12-28T09:40:00-08:00', {
      ...lab(4.9, 'mmol/L', 3.5, 5.1),
      status: 'preliminary',
    }),
    ines.measure(LAB, A1C, '2026-12-21T08:15:00-08:00', lab(7.2, '%', 4, 5.6)),
    ines.measure(LAB, A1C, '2026-06-15T08:30:00-07:00', lab(7.6, '%', 4, 5.6)),
    ines.measure(LAB, CREATININE, '2026-12-21T08:15:00-08:00', lab(1.3, 'mg/dL', 0.6, 1.1)),
    ines.measure(LAB, CREATININE, '2026-06-15T08:30:00-07:00', lab(1.2, 'mg/dL', 0.6, 1.1)),
    ines.measure(LAB, FILTRATION, '2026-12-21T08:15:00-08:00', {
      ...quantity(45, 'mL/min/{1.73_m2}'),
      referenceRange: [{ text: '60 or more' }],
    }),
    ines.measure(LAB, HEMOGLOBIN, '2026-06-15T08:30:00-07:00', lab(12.4, 'g/dL', 12, 15.5)),
  ],
  // Records that disagree: “no known allergies” and an allergy. And no medicine was ever ordered here.
  walter: [
    walter.person('Walter', 'Nyberg', '1971-10-02', '5820-07'),
    walter.allergy(snomed('716186003', 'No known allergies'), '2019-04-30'),
    walter.allergy(snomed('91935009', 'Peanut'), '2026-10-11', {
      category: ['food'],
      criticality: 'high',
      reaction: [{ manifestation: [{ text: 'Hives' }, { text: 'Trouble breathing' }] }],
    }),
    walter.problem(snomed('195967001', 'Asthma'), '2003', LISTED),
    walter.problem(snomed('235595009', 'Acid reflux'), '2020-07-01', LISTED, {
      status: 'remission',
    }),
    walter.measure(VITALS, BP, '2026-10-11T16:30:00-07:00', pressure(124, 78)),
    walter.measure(VITALS, PULSE, '2026-10-11T16:30:00-07:00', quantity(88, '/min')),
    walter.measure(LAB, HEMOGLOBIN, '2026-10-12T07:50:00-07:00', lab(14.8, 'g/dL', 13.5, 17.5)),
    walter.measure(LAB, POTASSIUM, '2026-10-12T07:50:00-07:00', {
      valueString: 'The sample couldn’t be used',
    }),
  ],
  // One result names another patient, and the other two don’t count either. Nobody asked about allergies.
  dalia: [
    dalia.person('Dalia', 'Morrow', '1990-06-23', '6093-41'),
    dalia.allergy({ ...term('data-absent-reason', 'not-asked'), text: 'Not asked' }, '2026-12-27'),
    dalia.problem(snomed('195662009', 'Viral sore throat'), '2026-12-27', VISIT),
    dalia.order('Sertraline 50 mg tablet', '1 tablet in the morning', '2026-05-06'),
    dalia.measure(VITALS, BP, '2026-12-27T11:15:00-08:00', pressure(118, null)),
    dalia.measure(VITALS, TEMPERATURE, '2026-12-27T11:15:00-08:00', quantity(37.9, 'Cel')),
    dalia.measure(LAB, HEMOGLOBIN, '2026-12-27T11:40:00-08:00', {
      ...lab(13.1, 'g/dL', 12, 15.5),
      subject: { reference: 'Patient/ines' },
    }),
    dalia.measure(LAB, POTASSIUM, '2026-12-27T11:40:00-08:00', {
      ...lab(41, 'mmol/L', 3.5, 5.1),
      status: 'entered-in-error',
    }),
    dalia.measure(LAB, CREATININE, '2026-12-27T11:40:00-08:00', { status: 'cancelled' }),
  ],
};
