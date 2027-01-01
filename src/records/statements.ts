/**
 * Records that hold a sentence, such as “no known allergies” or “patient not asked”, and no allergy, problem or medicine.
 * The specification, section 6, names the page where each code was checked.
 */
import type { Code, Statement } from '../domain';
import { SNOMED, TERMS } from './concepts';

type Said = Omit<Statement, 'coded'>;
const none = (about: Statement['about']): Said => ({ says: 'noneKnown', about });
const NOT_ASKED: Said = { says: 'notAsked', about: 'all' },
  NO_INFORMATION: Said = { says: 'noInformation', about: 'all' };

const IPS = 'http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips',
  ABSENT = `${TERMS}/data-absent-reason`;

const CODES = new Map<string, Said>([
  [`${SNOMED}|716186003`, none('all')],
  [`${SNOMED}|409137002`, none('medication')],
  [`${SNOMED}|429625007`, none('food')],
  [`${SNOMED}|428607008`, none('environment')],
  [`${SNOMED}|428197003`, none('insects')],
  [`${SNOMED}|716220001`, none('animals')],
  [`${SNOMED}|1003774007`, none('latex')],
  // The older code for latex. It’s out of use, and still stands in old records.
  [`${SNOMED}|716184000`, none('latex')],
  [`${SNOMED}|1631000175102`, NOT_ASKED],
  [`${IPS}|no-known-allergies`, none('all')],
  [`${IPS}|no-known-medication-allergies`, none('medication')],
  [`${IPS}|no-known-food-allergies`, none('food')],
  [`${IPS}|no-known-environmental-allergies`, none('environment')],
  [`${IPS}|no-allergy-info`, NO_INFORMATION],
  [`${ABSENT}|not-asked`, NOT_ASKED],
  ...['unknown', 'asked-unknown', 'temp-unknown', 'asked-declined', 'masked', 'error'].map(
    (code) => [`${ABSENT}|${code}`, NO_INFORMATION] as const,
  ),
]);

/** Only whole texts. “No known allergies to latex” is something else. */
const TEXTS: readonly (readonly [RegExp, Said])[] = [
  [/^(no known allerg(y|ies)|nka|none known)$/, none('all')],
  [
    /^(no known (drug|medication|medicine) allerg(y|ies)( \(nkda\))?|nkda( \(no known drug allergies\))?)$/,
    none('medication'),
  ],
  [/^(no known food allerg(y|ies)|nkfa)$/, none('food')],
  [/^no known environmental allerg(y|ies)$/, none('environment')],
  [/^no known insect allerg(y|ies)$/, none('insects')],
  [/^no known animal allerg(y|ies)$/, none('animals')],
  [/^no known latex allerg(y|ies)$/, none('latex')],
  [/^(patient )?not asked$/, NOT_ASKED],
  [/^no information about allergies$/, NO_INFORMATION],
];
/** The full names in SNOMED CT end with the kind of thing they are. */
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/( \((situation|contextual qualifier|qualifier value)\))+$/, '')
    .replace(/\.$/, '');

export function statementOf(codes: readonly Code[], name: string | null): Statement | null {
  for (const c of codes) {
    const known = CODES.get(`${c.system}|${c.code}`);
    if (known) return { ...known, coded: true };
  }
  const said = name === null ? null : plain(name),
    known = said === null ? undefined : TEXTS.find(([text]) => text.test(said));
  return known ? { ...known[1], coded: false } : null;
}

/** The same for problems and medicines. They have no sentence on the chart, so it’s enough to know that it is one. */
const OTHER_CODES = new Set([
  `${SNOMED}|160245001`,
  `${SNOMED}|787481004`,
  ...['no-known-problems', 'no-problem-info', 'no-known-medications', 'no-medication-info'].map(
    (code) => `${IPS}|${code}`,
  ),
]);
const OTHER_TEXTS =
  /^no (known|current|active) (problems|conditions|medications|medicines)$|^no current problems or disability$|^no information about (problems|medications)$/;

export const isSentence = (codes: readonly Code[], name: string | null) =>
  codes.some((c) => c.system === ABSENT || OTHER_CODES.has(`${c.system}|${c.code}`)) ||
  (name !== null && OTHER_TEXTS.test(plain(name)));
