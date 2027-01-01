/** The records that come with the app, behind the same interface as a server. No sign-in and no network. */
import type { Trouble } from '../domain';
import { askFor, readGranted } from '../permissions';
import { OWN } from './own-data';
import type { OwnPatient } from './own-data';
import type { Batch, Listener, Reply, Source } from './source';

/** What the demo control can change about the same chart. */
export type Demo =
  'everything' | 'no-medicines' | 'no-allergies' | 'narrower' | 'ran-out' | 'no-answer' | 'waiting';

const CATEGORY = 'http://terminology.hl7.org/CodeSystem';
const without = (type: string) =>
  askFor('chart')
    .split(' ')
    .filter((scope) => !scope.startsWith(`patient/${type}.`))
    .join(' ');

/** What a server would answer. The app reads it the same way it reads a real answer. */
export const SCOPES: Readonly<Record<Demo, string>> = {
  everything: askFor('chart'),
  'no-medicines': without('MedicationRequest'),
  'no-allergies': without('AllergyIntolerance'),
  narrower: [
    'launch patient/Patient.r patient/AllergyIntolerance.rs patient/MedicationRequest.rs',
    `patient/Condition.rs?category=${CATEGORY}/condition-category|problem-list-item`,
    `patient/Observation.rs?category=${CATEGORY}/observation-category|laboratory`,
  ].join(' '),
  'ran-out': askFor('chart'),
  'no-answer': askFor('chart'),
  waiting: askFor('chart'),
};

/** “own/ines/no-medicines” in the address. Null when it names nothing. */
export function readRoute(route: string): { patient: OwnPatient; demo: Demo } | null {
  if (route === '') return { patient: 'ines', demo: 'everything' };
  const isPatient = (x: string): x is OwnPatient => Object.hasOwn(OWN, x),
    isDemo = (x: string): x is Demo => Object.hasOwn(SCOPES, x);
  const [first, patient = '', demo = 'everything', ...more] = route.split('/');
  return first === 'own' && isPatient(patient) && isDemo(demo) && more.length === 0
    ? { patient, demo }
    : null;
}

const FIRST: readonly string[] = ['AllergyIntolerance', 'Condition'];
const STOPPED: Trouble = { is: 'noAnswer' };

export function ownSource(patient: OwnPatient, demo: Demo): Source {
  const records = OWN[patient];
  return {
    kind: 'own',
    who: { patient, base: 'https://own.invalid' },
    granted: readGranted(SCOPES[demo]),
    patient: () =>
      Promise.resolve({ ok: true, value: records.find((r) => r.type === 'Patient')?.raw }),
    search(question, listen: Listener): Promise<Reply<Batch>> {
      const late = !FIRST.includes(question.type);
      if (late && demo === 'no-answer') return Promise.resolve({ ok: false, trouble: STOPPED });
      // It never answers, so the waiting panels can be looked at. Leaving the chart ends it.
      if (late && demo === 'waiting')
        return new Promise((done) =>
          listen.signal.addEventListener('abort', () => done({ ok: false, trouble: STOPPED })),
        );
      const tag =
        question.category ??
        question.only
          ?.find(([name]) => name === 'category')?.[1]
          .split('|')
          .at(-1);
      const found = records.filter(
        (r) => r.type === question.type && (tag === undefined || r.tag === tag),
      );
      return Promise.resolve({
        ok: true,
        value: { records: found.map((r) => r.raw), rest: { is: 'none' } },
      });
    },
  };
}
