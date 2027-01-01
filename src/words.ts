/** Every sentence that says what happened. Plain functions, so a test can compare the words with the facts. */
import { when } from './dates';
import { PANELS } from './domain';
import type {
  Allergy,
  Amount,
  Code,
  Dated,
  Panel,
  PanelKey,
  Panels,
  Rest,
  Shown,
  Trouble,
  Value,
  Wait,
} from './domain';
import type { Refusal, Way } from './smart/session';
import { clean } from './text';

export const NOUNS: Readonly<
  Record<PanelKey, { readonly title: string; readonly one: string; readonly many: string }>
> = {
  allergies: { title: 'Allergies', one: 'allergy record', many: 'allergy records' },
  problems: { title: 'Problems', one: 'problem', many: 'problems' },
  orders: { title: 'Medicine orders', one: 'medicine order', many: 'medicine orders' },
  vitals: { title: 'Vital signs', one: 'vital sign', many: 'vital signs' },
  results: { title: 'Results', one: 'result', many: 'results' },
};

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const list = (words: readonly string[]) =>
  words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1) ?? ''}`;

/* ---------- Trouble while reading ---------- */

export interface Said {
  readonly title: string;
  readonly text: string;
}

const minutes = (seconds: number) =>
  seconds < 60 ? count(seconds, 'second') : count(Math.ceil(seconds / 60), 'minute');

export function troubleWords(t: Trouble): Said {
  switch (t.is) {
    case 'signedOut':
      return { title: 'The sign-in ran out', text: 'This wasn’t read before the sign-in ended.' };
    case 'refused':
      return { title: 'Not allowed to look', text: 'The record system refused this search.' };
    case 'notFound':
      return {
        title: 'The record system doesn’t have this',
        text: 'It has nothing at this address. That isn’t the same as an empty list.',
      };
    case 'busy':
      return {
        title: 'The record system is busy',
        text:
          t.seconds !== null && t.seconds > 0
            ? `It asked for a wait of ${minutes(t.seconds)}. Try again after that.`
            : 'Three tries didn’t work. Try again in a few minutes.',
      };
    case 'down':
      return {
        title: 'The record system has a problem',
        text: 'It answered with an error three times. Try again in a few minutes.',
      };
    case 'noAnswer':
      return {
        title: 'The record system doesn’t answer',
        text: 'This app can’t say if there is something on file. Check your connection, then try again.',
      };
    case 'rejected':
      return {
        title: 'The record system didn’t accept the question',
        text: 'Trying again won’t help. Tell the people who look after this app.',
      };
    case 'unreadable':
      return {
        title: 'The answer couldn’t be read',
        text: 'Something came back, but not in the form that records have.',
      };
    case 'strangeLink':
      return {
        title: 'The list led somewhere else',
        text: 'The link to more records named another address, so the app didn’t follow it.',
      };
    case 'otherPatient':
      return {
        title: 'This isn’t the right patient’s record',
        text: 'The record system sent something else than the patient who was opened. Nothing is shown.',
      };
    case 'warned':
      return {
        title: 'The record system added a warning',
        text: 'It says that something about this search didn’t work. There may be records that aren’t here.',
      };
  }
}

export const canTryAgain = (t: Trouble) =>
  t.is === 'busy' || t.is === 'down' || t.is === 'noAnswer' || t.is === 'unreadable';

export function waitWords(wait: Wait | null, noun: string): string {
  if (!wait) return `Reading ${noun}`;
  const why = {
    busy: 'The record system is busy.',
    down: 'The record system has a problem.',
    noAnswer: 'No answer yet.',
  }[wait.why];
  return `${why} Trying again in ${count(wait.seconds, 'second')}.`;
}

/* ---------- A sign-in that didn’t happen ---------- */

/** The known codes, in our own words. The server’s own text could come from anybody who sends a link. */
const ERRORS = new Map([
  ['access_denied', 'The sign-in was cancelled, or the record system said no.'],
  ['invalid_scope', 'The record system doesn’t offer the permissions this app asks for.'],
  ['unauthorized_client', 'The record system doesn’t know this app.'],
  ['invalid_client', 'The record system doesn’t know this app.'],
  ['invalid_request', 'The record system didn’t accept the request. The launch may be too old.'],
  ['server_error', 'The record system had a problem of its own.'],
  ['temporarily_unavailable', 'The record system is busy at the moment.'],
]);

const FROM_CHART = 'Go back to the patient’s chart and open the app from there again.';

export function refusalWords(r: Refusal): Said {
  switch (r.is) {
    case 'unknownServer':
      return {
        title: 'This record system isn’t on the list',
        text: 'The app only talks to record systems it knows. Nothing was sent to this one.',
      };
    case 'noLaunchCode':
      return {
        title: 'The launch code is missing',
        text: `The record system opened the app without saying for which patient. ${FROM_CHART}`,
      };
    case 'settings':
      return {
        title: {
          noAnswer: 'The record system doesn’t answer',
          noPkce: 'The sign-in of this record system isn’t safe enough',
          noSignIn: 'The record system doesn’t say where to sign in',
        }[r.why],
        text: {
          noAnswer: 'Its settings couldn’t be read, so nobody was signed in. Try again later.',
          noPkce:
            'It doesn’t offer PKCE with S256. Without that, somebody else could use the answer of the sign-in. The app stops here.',
          noSignIn:
            'Its settings name no address for that, or one that isn’t its own. The app stops here.',
        }[r.why],
      };
    case 'notStarted':
      return {
        title: 'The sign-in couldn’t be started',
        text: 'Your browser may block storage for this page. The app needs it until the sign-in is done.',
      };
    case 'signInError':
      return {
        title: 'The sign-in didn’t work',
        text: `${ERRORS.get(r.code) ?? 'The record system sent an error this app doesn’t know.'} Nothing was read.`,
      };
    case 'wrongState':
      return {
        title: 'This answer belongs to another sign-in',
        text: `It isn’t the one this tab was waiting for, so the app didn’t use it. ${FROM_CHART}`,
      };
    case 'noPass':
      return {
        title: 'The sign-in couldn’t be finished',
        text: `The record system didn’t accept the last step. ${FROM_CHART}`,
      };
    case 'noPatient':
      return {
        title: 'No patient was named',
        text: 'The sign-in worked, but the record system didn’t say whose chart to open. Nothing was read.',
      };
    case 'noPermissions':
      return {
        title: 'The record system didn’t say what it allows',
        text: 'Without that the app can’t know what it may read, so it read nothing.',
      };
    case 'patientNotAllowed':
      return {
        title: 'The app may not read who the patient is',
        text: 'Without a name at the top, nobody can be sure whose chart this is. So the app stops here and read nothing.',
      };
    case 'ranOut':
      return { title: 'The sign-in ran out', text: wayBack(r.way) };
  }
}

export const wayBack = (way: Way) =>
  way === 'chart'
    ? 'Open the app from the patient’s chart again. The launch code worked only once.'
    : 'Sign in again to read the records as they are now.';

/* ---------- What a panel says about itself ---------- */

const total = (s: Shown<unknown>) => s.items.length + s.leftOut.length;

export function leftOutTitle(s: Shown<unknown>): string {
  const n = s.leftOut.length;
  return s.leftOut.every((x) => x.earlier)
    ? `${count(n, 'earlier one')} on file, none current`
    : `${count(n, 'record')}, none could be used`;
}

/** “2 earlier, 1 left out”. */
export function leftOutCount(s: Shown<unknown>): string {
  const earlier = s.leftOut.filter((x) => x.earlier).length,
    out = s.leftOut.length - earlier;
  return [earlier && `${earlier} earlier`, out && `${out} left out`].filter(Boolean).join(', ');
}

export function restWords(rest: Rest, newestKnown: boolean, read: number): string | null {
  if (rest.is === 'none') return null;
  if (rest.is === 'cut' && rest.trouble.is === 'warned')
    return 'The record system added a warning to this list. There may be records that aren’t here.';
  if (rest.is === 'cut')
    return `The list broke off after ${count(read, 'record')}. ${troubleWords(rest.trouble).title}. There may be more.`;
  return newestKnown
    ? `There are more. The app read the newest ${read}.`
    : `There are more than the ${read} the app read, and the record system didn’t confirm the order. Newer ones may be missing.`;
}

/** The line under the title of a panel. */
export function summary(key: PanelKey, p: Panel<unknown>): string {
  const { one, many } = NOUNS[key];
  switch (p.is) {
    case 'reading':
      return p.wait ? 'Waiting' : 'Reading';
    case 'nothing':
      return `Looked, and found no ${many}`;
    case 'notAllowed':
      return p.why === 'missing' ? 'Not allowed, so the app didn’t ask' : 'Not allowed';
    case 'failed':
      return 'Not read';
    case 'leftOut':
      return `0 of ${count(total(p), 'record')} shown`;
    case 'found':
    case 'part': {
      const order =
        p.items.length < 2
          ? ''
          : key === 'allergies'
            ? ', most serious first'
            : p.newestKnown
              ? ', newest first'
              : ', order not confirmed';
      return `${count(p.items.length, one, many)}${order}`;
    }
  }
}

/** One word for the list of permissions: what the app did with this one. */
export function deed(p: Panel<unknown>): string {
  switch (p.is) {
    case 'reading':
      return 'Reading now';
    case 'nothing':
      return 'Looked, found nothing';
    case 'notAllowed':
      return p.why === 'missing' ? 'Didn’t ask the server' : 'Asked, and was refused';
    case 'failed':
      return 'Asked, got no records';
    default:
      return `Read ${count(total(p), 'record')}`;
  }
}

/** What somebody who can’t see the screen hears when the chart is there. */
export function gapWords(panels: Panels): string {
  const named = (is: Panel<unknown>['is']) =>
    PANELS.filter((k) => panels[k].is === is).map((k) => NOUNS[k].title);
  const broken = (p: Panel<unknown>) => 'rest' in p && p.rest.is !== 'none';
  const say = (words: string[], end: string) => (words.length > 0 ? `${list(words)}: ${end}.` : '');
  return (
    [
      say(named('notAllowed'), 'not allowed to look'),
      say(named('part'), 'only a part was allowed'),
      say(named('leftOut'), 'no record could be shown'),
      say(named('failed'), 'not read'),
      say(
        PANELS.filter((k) => broken(panels[k])).map((k) => NOUNS[k].title),
        'not the whole list',
      ),
    ]
      .filter(Boolean)
      .join(' ') || 'Every panel was read.'
  );
}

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

/** Cut after the pieces are joined, or ninety short ones would fill the panel. */
export const reactionWords = (a: Allergy) =>
  clean(a.reactions.join(', ')) ?? 'No reaction in words';

/* ---------- Dates and values ---------- */

export const NO_DATE = 'No exact date in the record';

/** “Since” only for the day it began. The day it was written down says something else. */
export function dateWords({ date, dated }: Dated): string {
  const day = when(date);
  if (day === null) return NO_DATE;
  return `${dated === 'start' ? 'Since' : 'Recorded'} ${day}`;
}

const NO_UNIT = 'no unit in the record';
const plain = (a: Amount) => `${a.sign ?? ''}${a.number}`;
const full = (a: Amount) => `${plain(a)} ${a.unit ?? `(${NO_UNIT})`}`;

/** The number and what belongs to it. A value never stands without its unit, or without saying that there is none. */
export function valueWords(v: Value): { readonly main: string; readonly small: string | null } {
  switch (v.is) {
    case 'amount':
      return { main: plain(v), small: v.unit ?? NO_UNIT };
    case 'words':
      return { main: v.text, small: null };
    case 'parts':
      return {
        main:
          clean(
            v.parts
              .map((p) => `${p.name}: ${p.value.is === 'words' ? p.value.text : full(p.value)}`)
              .join('. '),
            600,
          ) ?? '',
        small: null,
      };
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
