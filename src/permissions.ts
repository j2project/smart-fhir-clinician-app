/**
 * What the app asks to see, and what a server really allowed.
 * The practice server hands out records nobody allowed, so staying inside the permissions is this app’s job.
 */
import type { Access, PanelKey } from './domain';
import { clean } from './text';

export type RecordType =
  'Patient' | 'Condition' | 'MedicationRequest' | 'AllergyIntolerance' | 'Observation';
export type Part = 'patient' | PanelKey;

export interface Asked {
  readonly part: Part;
  readonly type: RecordType;
  /** Two panels share the permission for observations. Each reads its own category. */
  readonly category?: 'vital-signs' | 'laboratory';
  readonly scope: string;
  /** What a clinician calls it. */
  readonly shows: string;
}

export const ASKED: readonly Asked[] = [
  { part: 'patient', type: 'Patient', scope: 'patient/Patient.r', shows: 'The patient' },
  {
    part: 'allergies',
    type: 'AllergyIntolerance',
    scope: 'patient/AllergyIntolerance.rs',
    shows: 'Allergies',
  },
  { part: 'problems', type: 'Condition', scope: 'patient/Condition.rs', shows: 'Problems' },
  {
    part: 'orders',
    type: 'MedicationRequest',
    scope: 'patient/MedicationRequest.rs',
    shows: 'Medicine orders',
  },
  {
    part: 'vitals',
    type: 'Observation',
    category: 'vital-signs',
    scope: 'patient/Observation.rs',
    shows: 'Vital signs',
  },
  {
    part: 'results',
    type: 'Observation',
    category: 'laboratory',
    scope: 'patient/Observation.rs',
    shows: 'Results',
  },
];

/** Five permissions, all for reading. No renewal, and not who the clinician is: the app has no use for either. */
export const askFor = (way: 'chart' | 'alone') =>
  [way === 'chart' ? 'launch' : 'launch/patient', ...new Set(ASKED.map((a) => a.scope))].join(' ');

/** One narrower permission, as the conditions a search has to repeat. All of them count at the same time. */
export type Filter = readonly (readonly [name: string, value: string])[];

/** What the reader may ask for. Several filters mean several searches. An empty list means no search at all. */
export type Allowed =
  { readonly is: 'all' } | { readonly is: 'only'; readonly filters: readonly Filter[] };
export type Granted = ReadonlyMap<Part, Allowed>;

const CATEGORY = 'http://terminology.hl7.org/CodeSystem/observation-category';
const LINE = /^patient\/(\*|[A-Za-z]{1,40})\.([a-z*]{1,10})(?:\?(.{1,1000}))?$/;

/** “rs” and the older “read” both mean reading. The letters have one order, and anything else isn’t understood. */
function letters(text: string): string {
  if (text === '*') return 'cruds';
  if (text === 'read') return 'rs';
  if (text === 'write') return 'cud';
  return /^c?r?u?d?s?$/.test(text) ? text : '';
}

/** Conditions this app can repeat in a search. One that it can’t repeat would let it ask for more than was allowed. */
function conditions(query: string): Filter | null {
  const all = [...new URLSearchParams(query)];
  const plain = all.every(
    ([name, value]) =>
      /^[a-z][a-z-]{0,40}(:[a-z]{1,10})?$/.test(name) &&
      !['patient', 'subject'].includes(name) &&
      value !== '',
  );
  return all.length > 0 && plain ? all : null;
}

/** What one narrower permission means for a panel: everything the panel needs, a part of it, or nothing. */
function forPanel(filter: Filter, asked: Asked): Filter | 'all' | null {
  const { category } = asked;
  if (!category) return filter;
  const mine = (value: string) =>
    value.split(',').some((v) => v === category || v === `${CATEGORY}|${category}`);
  if (!filter.every(([name, value]) => name !== 'category' || mine(value))) return null;
  const others = filter.filter(([name]) => name !== 'category');
  return others.length === 0 ? 'all' : others;
}

function allowed(asked: Asked, scopes: readonly string[]): Allowed {
  const filters: Filter[] = [];
  for (const scope of scopes) {
    const m = LINE.exec(scope);
    if (!m || (m[1] !== '*' && m[1] !== asked.type)) continue;
    if (!letters(m[2] ?? '').includes(asked.part === 'patient' ? 'r' : 's')) continue;
    if (m[3] === undefined) return { is: 'all' };
    // The patient is one record, read by its id. A narrower permission for it can’t be repeated there.
    const filter = asked.part === 'patient' ? null : conditions(m[3]);
    const mine = filter && forPanel(filter, asked);
    if (mine === 'all') return { is: 'all' };
    if (mine) filters.push(mine);
  }
  return { is: 'only', filters };
}

/** Reads the answer of the server. Only permissions for this one patient count, because the app asked for no others. */
export function readGranted(scope: string): Granted {
  const scopes = scope.split(/\s+/).filter(Boolean);
  return new Map(ASKED.map((a) => [a.part, allowed(a, scopes)]));
}

const LISTS = new Map([
  ['problem-list-item', 'the problem list'],
  ['encounter-diagnosis', 'diagnoses from visits'],
  ['health-concern', 'health concerns'],
]);

function inWords(filter: Filter): string {
  return filter
    .map(([name, value]) => {
      const code = clean(value.split('|').at(-1), 60) ?? 'something else';
      return (name === 'category' ? LISTS.get(code) : undefined) ?? `${name} “${code}”`;
    })
    .join(' and ');
}

/** The same answer for the screens, in words. */
export function accessTo(part: Part, granted: Granted): Access {
  const a = granted.get(part);
  if (!a || (a.is === 'only' && a.filters.length === 0)) return { is: 'none' };
  return a.is === 'all' ? { is: 'all' } : { is: 'part', limits: a.filters.map(inWords) };
}
