/**
 * Raw records come in as “unknown” and leave in the app’s own shape, or they’re left out with a reason.
 * This is the only place that knows both FHIR and the app.
 */
import type * as z from 'zod/mini';
import type { Allergy, Dated, LeftOut, Measure, Order, Patient, Problem } from '../domain';
import { clean } from '../text';
import { TERMS, codeFrom, codesOf, named, oneOf } from './concepts';
import { AllergyShape, ConditionShape, MeasureShape, OrderShape, PatientShape } from './shapes';
import { isSentence, statementOf } from './statements';
import { rangeOf, valuesOf } from './values';

export interface Who {
  readonly patient: string;
  readonly base: string;
}

export interface Checked<T> {
  readonly records: readonly T[];
  readonly leftOut: readonly LeftOut[];
}

/* ---------- One step for every kind of record ---------- */

interface Common {
  readonly id: string;
  readonly modifierExtension?: readonly unknown[] | undefined;
  readonly implicitRules?: string | undefined;
}

/** Both can turn the meaning of a record around, and the app can’t tell how. */
const isConditional = (r: Common) =>
  (r.modifierExtension?.length ?? 0) > 0 || Boolean(r.implicitRules);

/** “Patient/7” at this server. The same id at another server is another person. */
const isThisPatient = (reference: string, who: Who) => {
  const plain = reference.replace(/\/_history\/[A-Za-z0-9.-]{1,64}$/, '');
  return plain === `Patient/${who.patient}` || plain === `${who.base}/Patient/${who.patient}`;
};

function each<S extends Common, T extends Problem | Order | Allergy | Measure>(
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
    const no = (why: string, x: Pick<LeftOut, 'from' | 'date' | 'dated' | 'codes'>) =>
      leftOut.push({ id: `left-out-${i}`, what: null, why, earlier: false, ...x });
    const nothing = { date: null, codes: [] };
    if (!read.success)
      no('Its shape is wrong, so it couldn’t be read', { from: 'unread', ...nothing });
    else if (!isThisPatient(whose(read.data), who))
      no('It names another patient', { from: 'other', ...nothing });
    else {
      const record = map(read.data);
      if (isConditional(read.data)) {
        const { date, dated, codes } = record;
        no('It carries a condition this app doesn’t know', { from: 'here', date, dated, codes });
      } else records.push(record);
    }
  }
  return { records, leftOut };
}

/* ---------- The patient ---------- */

const NOT_NOW = ['old', 'maiden', 'nickname', 'anonymous', 'temp'];

/** A record nobody can read isn’t the same as the record of somebody else. */
export function checkPatient(raw: unknown, who: Who): Patient | 'otherPatient' | 'unreadable' {
  const read = PatientShape.safeParse(raw);
  if (!read.success) return 'unreadable';
  if (read.data.id !== who.patient) return 'otherPatient';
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
    active: p.active !== false,
    replaced: (p.link ?? []).some((x) => x.type === 'replaced-by'),
    conditional: isConditional(p),
  };
}

/* ---------- Problems and orders ---------- */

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
      sentence: isSentence(codesOf(r.code), named(r.code)),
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
      sentence: isSentence(
        codesOf(r.medicationCodeableConcept),
        named(r.medicationCodeableConcept),
      ),
      dosage: clean((r.dosageInstruction ?? []).flatMap((d) => d.text ?? []).join('. ')),
    }),
  );

/* ---------- Allergies ---------- */

const SEVERITY = ['mild', 'moderate', 'severe'] as const;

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
        reactions: (r.reaction ?? []).map((x) => ({
          what: x.manifestation.flatMap((m) => named(m) ?? []),
          severity: x.severity === undefined ? null : (oneOf(SEVERITY, x.severity) ?? 'unclear'),
        })),
        kinds: r.category ?? [],
        statement: statementOf(codes, name),
      };
    },
  );

/* ---------- Vital signs and results ---------- */

const CATEGORY = `${TERMS}/observation-category`;

export const checkMeasures = (raw: readonly unknown[], who: Who): Checked<Measure> =>
  each(
    raw,
    MeasureShape,
    who,
    (r) => r.subject.reference,
    (r) => {
      const values = valuesOf(r);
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
        ...values,
        range: rangeOf(r.referenceRange ?? [], values.value),
      };
    },
  );
