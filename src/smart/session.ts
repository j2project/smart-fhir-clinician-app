/**
 * The sign-in. The only file that touches the package, so what the package decides alone is decided here instead:
 * PKCE is required, the “state” has 128 bits of chance, and the server’s settings are read and checked first.
 */
import * as z from 'zod/mini';
import { askFor } from '../permissions';
import type { Gap } from '../domain';
import { serverById } from './servers';
import type { RecordServer } from './servers';
import { dropLate, hadVisit, keep, leaveNote, marker, note, thisRound } from './tab';
import type { Marker, Way } from './tab';

export type { Way } from './tab';

/** Loaded when somebody signs in. A visitor who stays with the app’s own records never needs it. */
const smart = () => import('fhirclient/browser');

export interface Pass {
  readonly server: RecordServer;
  readonly way: Way;
  readonly patient: string;
  /** What the server allowed, word for word. It can be less than what was asked for. */
  readonly scope: string;
  readonly endsAt: number;
  readonly token: string;
}

export type Reason =
  | { readonly is: 'unknownServer'; readonly address: string }
  | { readonly is: 'noLaunchCode' }
  | { readonly is: 'settings'; readonly why: 'noAnswer' | 'noPkce' | 'noSignIn' }
  | { readonly is: 'notStarted' }
  | { readonly is: 'signInError'; readonly code: string }
  | { readonly is: 'wrongState' }
  | { readonly is: 'noPass'; readonly why: 'noAnswer' | 'failed' }
  | { readonly is: 'noPatient' }
  | { readonly is: 'noPermissions' }
  | { readonly is: 'patientNotAllowed'; readonly why: Gap }
  /** The page was loaded again, or left, before a chart was there. */
  | { readonly is: 'unfinished' }
  | { readonly is: 'ranOut' };
/** The way in decides the way back. Null when this tab doesn’t know it. */
export type Refusal = Reason & { readonly way: Way | null };

export const isRefusal = (x: Pass | Refusal): x is Refusal => 'is' in x;

/** Ends the visit. The tab remembers that there was one, so a reload never turns into the demo by itself. */
export function refuse(reason: Reason, way: Way | null): Refusal {
  leaveNote({ over: reason.is === 'ranOut' ? 'ranOut' : 'unfinished', way });
  return { ...reason, way };
}

/** The way into the visit this tab has or had. */
export const lastWay = (): Way | null => marker()?.way ?? note()?.way ?? null;

/* ---------- Waiting, but not for ever ---------- */

/** For each step of the sign-in. */
const MOST_SECONDS = 10;
class TooLate extends Error {}

async function inTime<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, no) => {
    timer = setTimeout(() => no(new TooLate()), MOST_SECONDS * 1000);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** The package can’t be stopped half way. What it writes after the visit is over goes out again. */
function tidy(work: Promise<unknown>, round: number, state: string) {
  const look = () => {
    if (thisRound() !== round) dropLate(state);
  };
  work.then(look, look);
}

/* ---------- Going to the sign-in ---------- */

const Settings = z.object({
  authorization_endpoint: z.optional(z.string()),
  token_endpoint: z.optional(z.string()),
  code_challenge_methods_supported: z.optional(z.array(z.string())),
});

const isAt = (address: string | undefined, origin: string) =>
  address !== undefined && URL.canParse(address) && new URL(address).origin === origin;

interface SignInPage {
  readonly address: string;
  readonly tokenAddress: string;
}

/** Without an address for the sign-in the package would go on without one. So the settings are read here first. */
async function signInPage(server: RecordServer): Promise<SignInPage | Reason> {
  let answer: unknown;
  try {
    const ask = async (): Promise<unknown> => {
      const response = await fetch(`${server.base}/.well-known/smart-configuration`, {
        credentials: 'omit',
      });
      if (!response.ok) throw new Error('no settings');
      return response.json();
    };
    answer = await inTime(ask());
  } catch {
    return { is: 'settings', why: 'noAnswer' };
  }
  const read = Settings.safeParse(answer);
  if (!read.success) return { is: 'settings', why: 'noSignIn' };
  const {
    authorization_endpoint: address,
    token_endpoint: tokenAddress,
    code_challenge_methods_supported,
  } = read.data;
  if (!address || !tokenAddress || ![address, tokenAddress].every((x) => isAt(x, server.origin)))
    return { is: 'settings', why: 'noSignIn' };
  if (!code_challenge_methods_supported?.includes('S256')) return { is: 'settings', why: 'noPkce' };
  return { address, tokenAddress };
}

const bare = (address: string) => new URL(address).origin + new URL(address).pathname;

/** 16 random bytes: 128 bits. SMART asks for at least 122, and the package’s own has about 95. */
function newState(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

const Prepared = z.object({ tokenUri: z.string() });

/** The address of the sign-in, ready to go to. */
async function prepare(
  server: RecordServer,
  launch: string | null,
  scope: string,
  state: string,
  page: SignInPage,
): Promise<string> {
  const { authorize } = await smart(),
    address = await authorize({
      iss: server.base,
      ...(launch === null ? {} : { launch }),
      clientId: server.clientId,
      scope,
      redirectUri: location.origin + location.pathname,
      pkceMode: 'required',
      stateKey: state,
      completeInTarget: true,
      noRedirect: true,
    });
  // The package reads the settings a second time. Both addresses have to be the ones that were checked.
  const held = Prepared.safeParse(JSON.parse(sessionStorage.getItem(state) ?? 'null'));
  if (typeof address !== 'string' || bare(address) !== bare(page.address))
    throw new Error('another address');
  if (!held.success || held.data.tokenUri !== page.tokenAddress)
    throw new Error('another address for the pass');
  const to = new URL(address);
  if (to.searchParams.get('state') !== state || !to.searchParams.has('code_challenge'))
    throw new Error('no state or no challenge');
  return to.href;
}

/** Sends the person to the sign-in page. “Left” means that somebody chose something else in the meantime. */
export async function signIn(
  server: RecordServer,
  launch: string | null,
  go: (address: string) => void = (address) => location.assign(address),
): Promise<Refusal | 'leaving' | 'left'> {
  const way: Way = launch === null ? 'alone' : 'chart';
  leaveNote({ over: 'unfinished', way });
  const round = thisRound(),
    page = await signInPage(server);
  if (thisRound() !== round) return 'left';
  if ('is' in page) return refuse(page, way);
  const state = newState();
  try {
    const work = prepare(server, launch, askFor(way), state, page);
    tidy(work, round, state);
    const to = await inTime(work);
    if (thisRound() !== round) return 'left';
    keep({ state, server: server.id, way, waiting: true });
    go(to);
    return 'leaving';
  } catch {
    return thisRound() === round ? refuse({ is: 'notStarted' }, way) : 'left';
  }
}

/* ---------- Coming back with a pass ---------- */

/** An id goes into an address, so it can’t be “..” or hold a slash. */
const Id = z.string().check(z.regex(/^(?!\.+$)[A-Za-z0-9.-]{1,64}$/));

interface Held {
  readonly expiresAt?: number | undefined;
  readonly tokenResponse?: unknown;
}

const Token = z.object({ access_token: z.string().check(z.minLength(1)) });

function toPass(held: Held, mark: Marker): Pass | Reason {
  const server = serverById(mark.server),
    token = Token.safeParse(held.tokenResponse);
  if (!server || !token.success || held.expiresAt === undefined)
    return { is: 'noPass', why: 'failed' };
  const patient = z.object({ patient: Id }).safeParse(held.tokenResponse);
  if (!patient.success) return { is: 'noPatient' };
  // SMART requires the server to say what it allowed. Without that, nothing may be read.
  const allowed = z.object({ scope: z.string() }).safeParse(held.tokenResponse);
  if (!allowed.success) return { is: 'noPermissions' };
  return {
    server,
    way: mark.way,
    patient: patient.data.patient,
    scope: allowed.data.scope,
    endsAt: held.expiresAt * 1000,
    token: token.data.access_token,
  };
}

/** Trades the code for a pass, but only for the sign-in that this tab began. */
export async function comeBack(code: string, state: string): Promise<Pass | Refusal | 'left'> {
  const mark = marker();
  if (!mark?.waiting || !code || mark.state !== state)
    return refuse({ is: 'wrongState' }, lastWay());
  const round = thisRound();
  try {
    keep({ ...mark, waiting: false });
    const trade = async () => {
      const { ready } = await smart();
      // The package puts the code into its request as it is, so it has to be encoded here.
      return ready({ code: encodeURIComponent(code), stateKey: state });
    };
    const work = trade();
    tidy(work, round, state);
    const pass = toPass((await inTime(work)).state, mark);
    if (thisRound() !== round) return 'left';
    return 'is' in pass ? refuse(pass, mark.way) : pass;
  } catch (e) {
    if (thisRound() !== round) return 'left';
    // The reason is text from outside. It stays out of the page.
    return refuse({ is: 'noPass', why: e instanceof TooLate ? 'noAnswer' : 'failed' }, mark.way);
  }
}

/** After a reload. Null only when nobody tried to sign in here since somebody chose the app’s own records. */
export async function resume(now = Date.now()): Promise<Pass | Refusal | 'left' | null> {
  if (!hadVisit()) return null;
  const mark = marker(),
    before = note();
  if (before) return { is: before.over, way: before.way };
  // Somebody went back before the sign-in was finished, or what was kept is damaged.
  if (!mark || mark.waiting) return refuse({ is: 'unfinished' }, mark?.way ?? null);
  const round = thisRound();
  try {
    const { ready } = await smart(),
      pass = toPass((await ready({ stateKey: mark.state })).state, mark);
    if (thisRound() !== round) return 'left';
    if ('is' in pass) return refuse({ is: 'unfinished' }, mark.way);
    return pass.endsAt > now ? pass : refuse({ is: 'ranOut' }, mark.way);
  } catch {
    return thisRound() === round ? refuse({ is: 'unfinished' }, mark.way) : 'left';
  }
}

/** A pass that ran out opens nothing any more, so this tab doesn’t keep it. */
export const endVisit = (way: Way) => leaveNote({ over: 'ranOut', way });
