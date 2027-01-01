/**
 * Raw records come in as “unknown” and leave in the app’s own shape, or they’re left out with a reason.
 * This is the only place that knows both FHIR and the app.
 */
import type * as z from 'zod/mini';
import type {
  Allergy,
  Amount,
  Code,
  Dated,
  LeftOut,
  Measure,
  Order,
  Patient,
  Problem,
  Statement,
  Value,
  Words,
} from '../domain';
import { clean } from '../text';
import { AllergyShape, ConditionShape, MeasureShape, OrderShape, PatientShape } from './shapes';
import type { Concept, Quantity, Values } from './shapes';

export interface Who {
  readonly patient: string;
  readonly base: string;
}

export interface Checked<T> {
  readonly records: readonly T[];
  readonly leftOut: readonly LeftOut[];
}

const TERMS = 'http://terminology.hl7.org/CodeSystem';
const SNOMED = 'http://snomed.info/sct';

const named = (c: Concept | undefined) =>
  clean(c?.text) ?? clean(c?.coding?.find((x) => x.display)?.display);

const codesOf = (c: Concept | undefined): Code[] =>
  (c?.coding ?? []).flatMap(({ system, code }) => (system && code ? [{ system, code }] : []));

/** The code from one system, or null. The same word from another system means something else. */
const codeFrom = (c: Concept | undefined, system: string) =>
  codesOf(c).find((x) => x.system === system)?.code ?? null;

/* ---------- One step for every kind of record ---------- */

interface Common {
  readonly id: string;
  readonly modifierExtension?: readonly unknown[] | undefined;
  readonly implicitRules?: string | undefined;
}

/** “Patient/7” at this server. The same id at another server is another person. */
const isThisPatient = (reference: string, who: Who) => {
  const plain = reference.replace(/\/_history\/[A-Za-z0-9.-]{1,64}$/, '');
  return plain === `Patient/${who.patient}` || plain === `${who.base}/Patient/${who.patient}`;
};

function each<S extends Common, T>(
  raw: readonly unknown[],
  shape: z.ZodMiniType<S>,
  who: Who,
  whose: (r: S) => string,
  map: (r: S) => T,
): Checked<T> {
  const records: T[] = [],
    leftOut: LeftOut[] = [];
  for (const [i, one] of raw.entries()) {
    const read = shape.safeParse(one);
    const no = (why: string) =>
      leftOut.push({ id: `left-out-${i}`, what: null, why, earlier: false });
    if (!read.success) no('Its shape is wrong, so it couldn’t be read');
    else if (!isThisPatient(whose(read.data), who)) no('It names another patient');
    else if (read.data.modifierExtension?.length || read.data.implicitRules)
      no('It carries a condition this app doesn’t know');
    else records.push(map(read.data));
  }
  return { records, leftOut };
}

/* ---------- The patient ---------- */

const NOT_NOW = ['old', 'maiden', 'nickname', 'anonymous', 'temp'];

export function checkPatient(raw: unknown, who: Who): Patient | null {
  const read = PatientShape.safeParse(raw);
  if (!read.success || read.data.id !== who.patient) return null;
  const p = read.data,
    names = p.name ?? [];
  const name =
    names.find((n) => n.use === 'official') ??
    names.find((n) => n.use === 'usual') ??
    names.find((n) => !n.use || !NOT_NOW.includes(n.use)) ??
    names[0];
  const number = p.identifier?.find(
    (x) => x.use !== 'old' && codeFrom(x.type, `${TERMS}/v2-0203`) === 'MR',
  );
  return {
    id: p.id,
    name:
      clean([...(name?.given ?? []), name?.family].filter(Boolean).join(' ')) ?? clean(name?.text),
    born: p.birthDate ?? null,
    number: clean(number?.value, 64),
    died: p.deceasedDateTime ?? p.deceasedBoolean ?? false,
  };
}

/* ---------- Problems and orders ---------- */

const oneOf = <T extends string>(list: readonly T[], x: string | null | undefined): T | null =>
  list.find((v) => v === x) ?? null;

function dateOf(r: {
  readonly onsetDateTime?: string | undefined;
  readonly onsetPeriod?: { readonly start?: string | undefined } | undefined;
  readonly recordedDate?: string | undefined;
}): Dated & { readonly written: string | null } {
  const start = r.onsetDateTime ?? r.onsetPeriod?.start,
    written = r.recordedDate ?? null;
  return start === undefined
    ? { date: written, dated: 'recorded', written }
    : { date: start, dated: 'start', written };
}

const CLINICAL = ['active', 'recurrence', 'relapse', 'inactive', 'remission', 'resolved'] as const;

export const checkProblems = (raw: readonly unknown[], who: Who): Checked<Problem> =>
  each(
    raw,
    ConditionShape,
    who,
    (r) => r.subject.reference,
    (r) => ({
      id: r.id,
      name: named(r.code),
      codes: codesOf(r.code),
      ...dateOf(r),
      clinical: oneOf(CLINICAL, codeFrom(r.clinicalStatus, `${TERMS}/condition-clinical`)),
      verification: codeFrom(r.verificationStatus, `${TERMS}/condition-ver-status`),
    }),
  );

export const checkOrders = (raw: readonly unknown[], who: Who): Checked<Order> =>
  each(
    raw,
    OrderShape,
    who,
    (r) => r.subject.reference,
    (r) => ({
      id: r.id,
      name: named(r.medicationCodeableConcept) ?? clean(r.medicationReference?.display),
      codes: codesOf(r.medicationCodeableConcept),
      date: r.authoredOn ?? null,
      status: r.status,
      intent: r.intent,
      forbids: r.doNotPerform ?? false,
      dosage: clean((r.dosageInstruction ?? []).flatMap((d) => d.text ?? []).join('. ')),
    }),
  );

/* ---------- Allergies ---------- */

const IPS = 'http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips';
/** Each of these is a sentence and not an allergy. The paper names the page where each code was checked. */
const STATEMENTS = new Map<string, Omit<Statement, 'coded'>>([
  [`${SNOMED}|716186003`, { says: 'noneKnown', about: 'all' }],
  [`${SNOMED}|409137002`, { says: 'noneKnown', about: 'medication' }],
  [`${IPS}|no-known-allergies`, { says: 'noneKnown', about: 'all' }],
  [`${IPS}|no-known-medication-allergies`, { says: 'noneKnown', about: 'medication' }],
  [`${IPS}|no-known-food-allergies`, { says: 'noneKnown', about: 'food' }],
  [`${IPS}|no-known-environmental-allergies`, { says: 'noneKnown', about: 'environment' }],
  [`${IPS}|no-allergy-info`, { says: 'noInformation', about: 'all' }],
  [`${TERMS}/data-absent-reason|not-asked`, { says: 'notAsked', about: 'all' }],
]);
/** The whole text has to match. “No known allergies to latex” is something else. */
const IN_WORDS = /^(no known allerg(y|ies)|nka|none known)\.?$/i;

function statement(codes: readonly Code[], name: string | null): Statement | null {
  for (const c of codes) {
    const known = STATEMENTS.get(`${c.system}|${c.code}`);
    if (known) return { ...known, coded: true };
  }
  return codes.length === 0 && name !== null && IN_WORDS.test(name)
    ? { says: 'noneKnown', about: 'all', coded: false }
    : null;
}

export const checkAllergies = (raw: readonly unknown[], who: Who): Checked<Allergy> =>
  each(
    raw,
    AllergyShape,
    who,
    (r) => r.patient.reference,
    (r) => {
      const codes = codesOf(r.code),
        name = named(r.code);
      return {
        id: r.id,
        name,
        codes,
        ...dateOf(r),
        clinical: oneOf(
          CLINICAL,
          codeFrom(r.clinicalStatus, `${TERMS}/allergyintolerance-clinical`),
        ),
        verification: codeFrom(r.verificationStatus, `${TERMS}/allergyintolerance-verification`),
        criticality: oneOf(['high', 'low', 'unable-to-assess'] as const, r.criticality),
        reactions: (r.reaction ?? []).flatMap((x) =>
          x.manifestation.flatMap((m) => named(m) ?? []),
        ),
        kinds: r.category ?? [],
        statement: statement(codes, name),
      };
    },
  );

/* ---------- Vital signs and results ---------- */

/** Units are written for machines. These are the ones that read badly on a chart. */
const UNITS = new Map([
  ['mm[Hg]', 'mmHg'],
  ['Cel', '°C'],
  ['[degF]', '°F'],
  ['[lb_av]', 'lb'],
  ['[in_i]', 'in'],
  ['kg/m2', 'kg/m²'],
  ['mL/min/{1.73_m2}', 'mL/min/1.73 m²'],
]);

function unitOf(q: Quantity): string | null {
  const unit = clean(q.unit ?? q.code, 40);
  if (unit === null) return null;
  return UNITS.get(unit) ?? /^\{([^{}]{1,38})\}$/.exec(unit)?.[1]?.replaceAll('_', ' ') ?? unit;
}

function amount(q: Quantity | undefined): Amount | null {
  if (q?.value === undefined) return null;
  const sign = oneOf(['<', '<=', '>=', '>'] as const, q.comparator);
  // Without its sign the number would say something else.
  if (q.comparator !== undefined && sign === null) return null;
  return { is: 'amount', number: q.value, unit: unitOf(q), sign };
}

function simple(v: Values): Amount | Words | null {
  if (v.valueQuantity) return amount(v.valueQuantity);
  if (v.valueInteger !== undefined)
    return { is: 'amount', number: v.valueInteger, unit: null, sign: null };
  if (v.valueBoolean !== undefined) return { is: 'words', text: v.valueBoolean ? 'Yes' : 'No' };
  const text = named(v.valueCodeableConcept) ?? clean(v.valueString);
  return text === null ? null : { is: 'words', text };
}

const LOINC = 'http://loinc.org';
const has = (c: Concept, code: string) =>
  codesOf(c).some((x) => x.system === LOINC && x.code === code);

type Component = Values & { readonly code: Concept };

function valueOf(
  r: Values & { readonly component?: readonly Component[] | undefined },
): Value | null {
  const own = simple(r);
  if (own) return own;
  const components = r.component ?? [],
    systolic = components.filter((c) => has(c.code, '8480-6')),
    diastolic = components.filter((c) => has(c.code, '8462-4'));
  // Two upper numbers in one record can’t be told apart, so they’re listed as they are.
  if (systolic.length + diastolic.length > 0 && systolic.length < 2 && diastolic.length < 2) {
    const [up, down] = [amount(systolic[0]?.valueQuantity), amount(diastolic[0]?.valueQuantity)];
    return up || down ? { is: 'pressure', systolic: up, diastolic: down } : null;
  }
  const parts = components.flatMap((c) => {
    const value = simple(c);
    return value ? [{ name: named(c.code) ?? 'Not named', value }] : [];
  });
  return parts.length > 0 ? { is: 'parts', parts } : null;
}

const CATEGORY = `${TERMS}/observation-category`;

type Range = NonNullable<z.infer<typeof MeasureShape>['referenceRange']>[number];

/** Only for a plain number, and only when the range speaks of the same unit. */
function rangeOf(ranges: readonly Range[], value: Value | null): string | null {
  // A record with several ranges is usually waiting for an age or a sex. The app doesn’t choose between them.
  const [only] = ranges;
  if (!only || ranges.length > 1 || value?.is !== 'amount') return null;
  const words = clean(only.text, 60),
    low = amount(only.low),
    high = amount(only.high);
  if (words) return words;
  if ([low, high].some((x) => x && x.unit !== value.unit)) return null;
  if (low && high) return `${low.number} to ${high.number}`;
  if (low) return `${low.number} or more`;
  return high ? `${high.number} or less` : null;
}

export const checkMeasures = (raw: readonly unknown[], who: Who): Checked<Measure> =>
  each(
    raw,
    MeasureShape,
    who,
    (r) => r.subject.reference,
    (r) => {
      const value = valueOf(r);
      return {
        id: r.id,
        name: named(r.code),
        codes: codesOf(r.code),
        date:
          r.effectiveDateTime ??
          r.effectiveInstant ??
          r.effectivePeriod?.end ??
          r.effectivePeriod?.start ??
          null,
        status: r.status,
        categories: (r.category ?? [])
          .flatMap(codesOf)
          .flatMap((c) => (c.system === CATEGORY ? [c.code] : [])),
        value,
        range: rangeOf(r.referenceRange ?? [], value),
      };
    },
  );
