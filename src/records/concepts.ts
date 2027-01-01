/** Codes and their names, the way FHIR writes them. */
import type { Code } from '../domain';
import { clean } from '../text';
import type { Concept } from './shapes';

export const TERMS = 'http://terminology.hl7.org/CodeSystem';
export const SNOMED = 'http://snomed.info/sct';
export const LOINC = 'http://loinc.org';

export const named = (c: Concept | undefined) =>
  clean(c?.text) ?? clean(c?.coding?.find((x) => x.display)?.display);

export const codesOf = (c: Concept | undefined): Code[] =>
  (c?.coding ?? []).flatMap(({ system, code }) => (system && code ? [{ system, code }] : []));

/** The code from one system, or null. The same word from another system means something else. */
export const codeFrom = (c: Concept | undefined, system: string) =>
  codesOf(c).find((x) => x.system === system)?.code ?? null;

export const oneOf = <T extends string>(
  list: readonly T[],
  x: string | null | undefined,
): T | null => list.find((v) => v === x) ?? null;
