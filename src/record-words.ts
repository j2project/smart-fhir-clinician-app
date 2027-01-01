/** What the chart says about single records: names, dates, values, and allergies that don’t fit together. */
import { when } from './dates';
import type {
  Allergy,
  Amount,
  Code,
  Dated,
  LeftOut,
  Measure,
  Part,
  Statement,
  Value,
} from './domain';
import { clean } from './text';
import type { Clash, Doubt } from './together';

/* ---------- Names ---------- */

/** The name, or what there is instead. A code alone is shown as a code, because the record does name the thing. */
export function nameWords(
  r: { readonly name: string | null; readonly codes: readonly Code[] },
  kind: 'problem' | 'order' | 'value' | 'allergy',
): string {
  const code = clean(r.codes[0]?.code, 40);
  if (r.name !== null) return r.name;
  if (code !== null) return `Only a code: ${code}`;
  return kind === 'order' ? 'The order doesn’t name the medicine' : 'Not named in the record';
}

/* ---------- Dates ---------- */

export const NO_DATE = 'No exact date in the record';

/** “Since” only for the day it began. The day it was written down says something else. */
export function dateWords({ date, dated }: Dated): string {
  const day = when(date);
  if (day === null) return NO_DATE;
  return `${dated === 'start' ? 'Since' : 'Recorded'} ${day}`;
}

/** The date of a record that was left out. Nothing at all about a record of somebody else. */
export function leftOutDate({ from, date, dated }: LeftOut): string | null {
  if (from === 'other') return null;
  if (from === 'unread') return 'Its date couldn’t be read either';
  return dated ? dateWords({ date, dated }) : (when(date) ?? NO_DATE);
}

const DOUBTS: Readonly<Record<Doubt, string>> = {
  newer: 'A newer one was left out',
  maybe: 'One that could be newer was left out',
  undated: 'One without an exact date was left out. It could be newer',
  inside: 'Another record has one among its parts. It could be newer',
};
export const doubtWords = (d: Doubt) => DOUBTS[d];

/** The line above the values. “Latest” stands there only when nothing speaks against it. */
export function latestWords(known: boolean, unplaced: boolean, doubts: number): string {
  if (!known) return 'One value of each kind. A newer one may be missing.';
  if (unplaced)
    return 'One value of each kind. A record was left out, and nobody can tell of which kind it is. It could be newer.';
  return doubts > 0
    ? 'The latest value of each kind, except where a line says something else'
    : 'The latest value of each kind';
}

/* ---------- Allergies ---------- */

const ABOUT: Readonly<Record<Statement['about'], string>> = {
  all: 'allergies',
  medication: 'medicine allergies',
  food: 'food allergies',
  environment: 'environmental allergies',
  insects: 'insect allergies',
  animals: 'animal allergies',
  latex: 'latex allergies',
};

export function statementWords({ says, about, coded }: Statement): string {
  const what = ABOUT[about];
  const words = {
    noneKnown: `No known ${what}.`,
    notAsked: `Nobody asked about ${what} yet. That isn’t the same as none.`,
    noInformation: `The record gives no information about ${what}. That isn’t the same as none.`,
  }[says];
  return coded ? words : `${words} The app knows this only from the words in the record.`;
}

const SAYS: Readonly<Record<Statement['says'], string>> = {
  noneKnown: 'one says that none is known',
  notAsked: 'one says that nobody asked',
  noInformation: 'one gives no information',
};

export function clashWords({ one, other, sure }: Clash): string {
  const end = {
    named: sure
      ? 'another names an allergy'
      : 'another names an allergy that could be of that kind',
    noneKnown: 'another says that none is known',
    notAsked: 'another says that nobody asked',
    noInformation: 'another gives no information',
  }[other];
  const start =
    one === 'noneKnown' && !sure ? 'one says that none of one kind is known' : SAYS[one];
  return `These records ${sure ? 'don’t' : 'may not'} agree: ${start}, and ${end}.`;
}

const SEVERITY = { mild: 'mild', moderate: 'moderate', severe: 'severe', unclear: 'not clear' };

/** How bad the reactions were, as the record has it. It stands beside the risk, and neither changes the other. */
export function severityWords({ reactions }: Allergy): string | null {
  const all = [...new Set(reactions.flatMap((r) => r.severity ?? []))].map((s) => SEVERITY[s]);
  return all.length > 0 ? `Severity of the reaction: ${all.join(', ')}` : null;
}

/** Cut after the pieces are joined, or ninety short ones would fill the panel. */
export function reactionWords({ reactions }: Allergy): string {
  const several = reactions.length > 1;
  const all = reactions.flatMap(({ what, severity }) => {
    const words = what.join(', ');
    if (!words) return [];
    return several && severity ? `${words} (${SEVERITY[severity]})` : words;
  });
  return clean(all.join(', ')) ?? 'No reaction in words';
}

/* ---------- Values ---------- */

const NO_UNIT = 'no unit in the record';
const plain = (a: Amount) => `${a.sign ?? ''}${a.number}`;
const full = (a: Amount) => `${plain(a)} ${a.unit ?? `(${NO_UNIT})`}`;

/** More than these would fill the panel. The sentence says how many there are besides. */
const MOST_PARTS = 12;
export function partWords(parts: readonly Part[]): string {
  const all = parts.slice(0, MOST_PARTS).map((p) => {
    const name = clean(nameWords(p, 'value'), 80) ?? '';
    return `${name}: ${p.value.is === 'words' ? p.value.text : full(p.value)}`;
  });
  const more = parts.length - all.length;
  if (more > 0) all.push(`${more} more ${more === 1 ? 'part isn’t' : 'parts aren’t'} shown here`);
  return all.join('. ');
}

export const unreadWords = ({ unread: n }: Measure) =>
  n === 0 ? null : `${n} ${n === 1 ? 'part' : 'parts'} left out: no value this app can read`;

/** The number and what belongs to it. A value never stands without its unit, or without saying that there is none. */
export function valueWords(v: Value): { readonly main: string; readonly small: string | null } {
  switch (v.is) {
    case 'amount':
      return { main: plain(v), small: v.unit ?? NO_UNIT };
    case 'words':
      return { main: v.text, small: null };
    case 'parts':
      return { main: partWords(v.parts), small: null };
    case 'pressure': {
      const { systolic: up, diastolic: down } = v;
      if (up && down)
        return up.unit === down.unit
          ? { main: `${plain(up)}/${plain(down)}`, small: up.unit ?? NO_UNIT }
          : { main: `${full(up)} / ${full(down)}`, small: null };
      const one = up ?? down;
      return {
        main: one ? plain(one) : '',
        small: `${one?.unit ?? NO_UNIT}, only the ${up ? 'upper' : 'lower'} number`,
      };
    }
  }
}
