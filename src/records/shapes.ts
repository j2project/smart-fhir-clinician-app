/** The parts of FHIR R4 this app reads, and nothing more. A record that doesn’t fit is left out and counted. */
import * as z from 'zod/mini';

// The page doesn’t let text run as code, and Zod would try that once to be faster.
z.config({ jitless: true });

const text = z.optional(z.string());

const Coding = z.object({ system: text, code: text, display: text });
const Concept = z.object({ coding: z.optional(z.array(Coding)), text });
export type Concept = z.infer<typeof Concept>;

const Reference = z.object({ reference: z.string(), display: text });

const base = {
  id: z.string().check(z.minLength(1)),
  // Both can turn the meaning of a record around. check.ts leaves such a record out.
  modifierExtension: z.optional(z.array(z.unknown())),
  implicitRules: text,
};

const dates = {
  onsetDateTime: text,
  onsetPeriod: z.optional(z.object({ start: text })),
  recordedDate: text,
};

const Quantity = z.object({
  value: z.optional(z.number()),
  comparator: text,
  unit: text,
  code: text,
});
export type Quantity = z.infer<typeof Quantity>;

const values = {
  valueQuantity: z.optional(Quantity),
  valueCodeableConcept: z.optional(Concept),
  valueString: text,
  valueBoolean: z.optional(z.boolean()),
  valueInteger: z.optional(z.number()),
  // Kinds this app can’t show. It has to know that one was there, so it can say so.
  valueRange: z.optional(z.unknown()),
  valueRatio: z.optional(z.unknown()),
  valueSampledData: z.optional(z.unknown()),
  valueTime: z.optional(z.unknown()),
  valueDateTime: z.optional(z.unknown()),
  valuePeriod: z.optional(z.unknown()),
};
export type Values = z.infer<z.ZodMiniObject<typeof values>>;

export const PatientShape = z.object({
  resourceType: z.literal('Patient'),
  ...base,
  active: z.optional(z.boolean()),
  link: z.optional(z.array(z.object({ type: text }))),
  name: z.optional(
    z.array(
      z.object({
        use: text,
        text,
        family: text,
        given: z.optional(z.array(z.nullable(z.string()))),
      }),
    ),
  ),
  birthDate: text,
  identifier: z.optional(z.array(z.object({ use: text, value: text, type: z.optional(Concept) }))),
  deceasedBoolean: z.optional(z.boolean()),
  deceasedDateTime: text,
});

export const ConditionShape = z.object({
  resourceType: z.literal('Condition'),
  ...base,
  subject: Reference,
  clinicalStatus: z.optional(Concept),
  verificationStatus: z.optional(Concept),
  code: z.optional(Concept),
  ...dates,
});

export const OrderShape = z.object({
  resourceType: z.literal('MedicationRequest'),
  ...base,
  subject: Reference,
  status: z.string(),
  intent: z.string(),
  doNotPerform: z.optional(z.boolean()),
  medicationCodeableConcept: z.optional(Concept),
  medicationReference: z.optional(z.object({ reference: text, display: text })),
  authoredOn: text,
  dosageInstruction: z.optional(z.array(z.object({ text }))),
});

export const AllergyShape = z.object({
  resourceType: z.literal('AllergyIntolerance'),
  ...base,
  patient: Reference,
  clinicalStatus: z.optional(Concept),
  verificationStatus: z.optional(Concept),
  category: z.optional(z.array(z.string())),
  criticality: text,
  code: z.optional(Concept),
  ...dates,
  reaction: z.optional(z.array(z.object({ manifestation: z.array(Concept), severity: text }))),
});

export const MeasureShape = z.object({
  resourceType: z.literal('Observation'),
  ...base,
  subject: Reference,
  status: z.string(),
  category: z.optional(z.array(Concept)),
  code: Concept,
  effectiveDateTime: text,
  effectiveInstant: text,
  effectivePeriod: z.optional(z.object({ start: text, end: text })),
  ...values,
  component: z.optional(z.array(z.object({ code: Concept, ...values }))),
  referenceRange: z.optional(
    z.array(z.object({ low: z.optional(Quantity), high: z.optional(Quantity), text })),
  ),
});
