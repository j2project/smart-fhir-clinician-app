/** Every sentence that says what happened. Plain functions, so a test can compare the words with the facts. */
import { PANELS } from './domain';
import type { Panel, PanelKey, Panels, Patient, Rest, Shown, Trouble, Wait } from './domain';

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
        text: 'The record system sent another patient than the one who was opened. Nothing is shown.',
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

/** What somebody has to know before they read anything else. */
export function patientWarnings({ active, replaced, conditional }: Patient): string[] {
  const state = [!active && 'isn’t active', replaced && 'was replaced by another one'].filter(
    (x) => x !== false,
  );
  return [
    ...(state.length > 0
      ? [
          `This patient record ${state.join(', and it ')}. Check in the record system which one is right.`,
        ]
      : []),
    ...(conditional
      ? [
          'This patient record carries a condition this app doesn’t know. Check it in the record system.',
        ]
      : []),
  ];
}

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
      return {
        missing: 'Not allowed, so the app didn’t ask',
        unusable: 'The app can’t use the permission, so it didn’t ask',
        refused: 'Not allowed',
      }[p.why];
    case 'failed':
      return 'Not read';
    case 'leftOut':
      return `0 of ${count(total(p), 'record')} shown`;
    case 'found':
    case 'part': {
      const order = !p.sorted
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
      return p.why === 'refused' ? 'Asked, and was refused' : 'Didn’t ask the server';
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
  const closed = (why: 'unusable' | null) =>
    PANELS.filter((k) => {
      const p = panels[k];
      return p.is === 'notAllowed' && (p.why === 'unusable') === (why !== null);
    }).map((k) => NOUNS[k].title);
  const broken = (p: Panel<unknown>) => 'rest' in p && p.rest.is !== 'none';
  const say = (words: string[], end: string) => (words.length > 0 ? `${list(words)}: ${end}.` : '');
  return (
    [
      say(closed(null), 'not allowed to look'),
      say(closed('unusable'), 'the app can’t use the permission'),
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
