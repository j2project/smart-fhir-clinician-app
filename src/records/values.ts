/** Numbers, words and ranges of one observation. A number stays as it came: nothing is rounded or worked out. */
import type * as z from 'zod/mini';
import type { Amount, Measure, Part, Value, Words } from '../domain';
import { clean } from '../text';
import { LOINC, codesOf, named, oneOf } from './concepts';
import type { Concept, MeasureShape, Quantity, Values } from './shapes';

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

/** Whether a record gives a value at all, also of a kind this app can’t read. */
const hasValue = (v: Values) =>
  Object.entries(v).some(([key, x]) => key.startsWith('value') && x !== undefined);

const has = (c: Concept, code: string) =>
  codesOf(c).some((x) => x.system === LOINC && x.code === code);

type Component = Values & { readonly code: Concept };

/** The main value, what else stands in the same record, and how many pieces can’t be read. */
export function valuesOf(
  r: Values & { readonly component?: readonly Component[] | undefined },
): Pick<Measure, 'value' | 'others' | 'unread'> {
  const own = simple(r),
    components = r.component ?? [],
    up = components.filter((c) => has(c.code, '8480-6')),
    down = components.filter((c) => has(c.code, '8462-4'));
  let value: Value | null = own,
    rest = components;
  // Two upper numbers in one record can’t be told apart, so they’re listed as they are.
  if (!own && up.length < 2 && down.length < 2) {
    const [systolic, diastolic] = [amount(up[0]?.valueQuantity), amount(down[0]?.valueQuantity)];
    if (systolic || diastolic) {
      value = { is: 'pressure', systolic, diastolic };
      rest = components.filter((c) => !up.includes(c) && !down.includes(c));
    }
  }
  const parts = rest.flatMap((c): Part[] => {
    const read = simple(c);
    return read ? [{ name: named(c.code), codes: codesOf(c.code), value: read }] : [];
  });
  const unread = rest.length - parts.length + (!own && hasValue(r) ? 1 : 0);
  if (value || parts.length === 0) return { value, others: parts, unread };
  return { value: { is: 'parts', parts }, others: [], unread };
}

type Range = NonNullable<z.infer<typeof MeasureShape>['referenceRange']>[number];

/** Only for a plain number, and only when the range speaks of the same unit. */
export function rangeOf(ranges: readonly Range[], value: Value | null): string | null {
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
