/** The launch page: reads the address once, takes everything out of it, and decides what this visit is. */
import { accessTo, readGranted } from './permissions';
import { onTheList } from './smart/servers';
import { comeBack, forget, isRefusal, resume, signIn, wasSignedIn } from './smart/session';
import type { Pass, Refusal } from './smart/session';

export type Start =
  | { readonly is: 'own' }
  | { readonly is: 'visit'; readonly pass: Pass }
  | { readonly is: 'refused'; readonly why: Refusal };

const OWN: Start = { is: 'own' };
const refused = (why: Refusal): Start => ({ is: 'refused', why });

/** The page is on its way to the sign-in. Nothing comes after that. */
const leaving = () => new Promise<never>(() => undefined);

const opened = (x: Pass | Refusal): Start => {
  if (isRefusal(x)) return refused(x);
  if (accessTo('patient', readGranted(x.scope)).is === 'all') return { is: 'visit', pass: x };
  // Without this permission the app can’t say whose chart it is.
  forget();
  return refused({ is: 'patientNotAllowed' });
};

async function fromChart(address: string, launch: string): Promise<Start> {
  const server = onTheList(address);
  if (!server) return refused({ is: 'unknownServer', address });
  const answer = await signIn(server, launch);
  return answer === 'leaving' ? leaving() : refused(answer);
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
    forget();
    if (!iss) return refused({ is: 'unknownServer', address: '' });
    if (!launch)
      return refused(
        onTheList(iss) ? { is: 'noLaunchCode' } : { is: 'unknownServer', address: iss },
      );
    return fromChart(iss, launch);
  }
  if (typeof error === 'string') {
    forget();
    return refused({ is: 'signInError', code: error });
  }
  if (typeof code === 'string' || typeof state === 'string')
    return comeBack(code ?? '', state ?? '').then(opened);
  if (wasSignedIn()) return resume().then((x) => (x ? opened(x) : OWN));
  return OWN;
}
