/** The launch page: reads the address once, takes everything out of it, and decides what this visit is. */
import { accessTo, readGranted } from './permissions';
import { onTheList } from './smart/servers';
import { comeBack, isRefusal, lastWay, refuse, resume, signIn } from './smart/session';
import type { Pass, Reason, Refusal, Way } from './smart/session';
import { hadVisit } from './smart/tab';

export type Start =
  | { readonly is: 'own' }
  | { readonly is: 'visit'; readonly pass: Pass }
  | { readonly is: 'refused'; readonly why: Refusal };

const OWN: Start = { is: 'own' };
const refused = (reason: Reason, way: Way | null): Start => ({
  is: 'refused',
  why: refuse(reason, way),
});

/** The page is on its way to the sign-in, or somebody chose something else. Nothing comes after that. */
const nothingMore = () => new Promise<never>(() => undefined);

const opened = (x: Pass | Refusal | 'left'): Start | Promise<never> => {
  if (x === 'left') return nothingMore();
  if (isRefusal(x)) return { is: 'refused', why: x };
  const access = accessTo('patient', readGranted(x.scope));
  // Without this permission the app can’t say whose chart it is.
  return access.is === 'none'
    ? refused({ is: 'patientNotAllowed', why: access.why }, x.way)
    : { is: 'visit', pass: x };
};

async function fromChart(address: string, launch: string): Promise<Start> {
  const server = onTheList(address);
  if (!server) return refused({ is: 'unknownServer', address }, 'chart');
  const answer = await signIn(server, launch);
  return typeof answer === 'string' ? nothingMore() : { is: 'refused', why: answer };
}

/** An answer at once when nothing has to be asked, so the app’s own records are there with the first screen. */
export function begin(): Start | Promise<Start> {
  const asked = new URLSearchParams(location.search);
  const [iss, launch, code, state, error] = ['iss', 'launch', 'code', 'state', 'error'].map(
    (name) => asked.get(name),
  );
  // The package reads the address too, also “patientId” and other names. After this line there is nothing left to read.
  if (location.search) history.replaceState(null, '', location.pathname + location.hash);

  if (typeof iss === 'string' || typeof launch === 'string') {
    // The old visit goes first, whatever comes next. Two patients must never meet in one tab.
    if (!iss) return refused({ is: 'unknownServer', address: '' }, 'chart');
    if (!launch)
      return refused(
        onTheList(iss) ? { is: 'noLaunchCode' } : { is: 'unknownServer', address: iss },
        'chart',
      );
    return fromChart(iss, launch);
  }
  if (typeof error === 'string') return refused({ is: 'signInError', code: error }, lastWay());
  if (typeof code === 'string' || typeof state === 'string')
    return comeBack(code ?? '', state ?? '').then(opened);
  if (hadVisit()) return resume().then((x) => (x ? opened(x) : OWN));
  return OWN;
}
