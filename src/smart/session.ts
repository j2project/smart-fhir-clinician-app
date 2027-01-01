/**
 * The sign-in. The only file that touches the package, so what the package decides alone is decided here instead:
 * PKCE is required, the “state” has 128 bits of chance, and the server’s settings are read and checked first.
 */
import * as z from 'zod/mini';
import { askFor } from '../permissions';
import { serverById } from './servers';
import type { RecordServer } from './servers';

/** Loaded when somebody signs in. A visitor who stays with the app’s own records never needs it. */
const smart = () => import('fhirclient/browser');

/** Opened from a patient’s chart, or opened by itself. */
export type Way = 'chart' | 'alone';

export interface Pass {
  readonly server: RecordServer;
  readonly way: Way;
  readonly patient: string;
  /** What the server allowed, word for word. It can be less than what was asked for. */
  readonly scope: string;
  readonly endsAt: number;
  readonly token: string;
}

export type Refusal =
  | { readonly is: 'unknownServer'; readonly address: string }
  | { readonly is: 'noLaunchCode' }
  | { readonly is: 'settings'; readonly why: 'noAnswer' | 'noPkce' | 'noSignIn' }
  | { readonly is: 'notStarted' }
  | { readonly is: 'signInError'; readonly code: string }
  | { readonly is: 'wrongState' }
  | { readonly is: 'noPass' }
  | { readonly is: 'noPatient' }
  | { readonly is: 'noPermissions' }
  | { readonly is: 'patientNotAllowed' }
  | { readonly is: 'ranOut'; readonly way: Way };

export const isRefusal = (x: Pass | Refusal): x is Refusal => 'is' in x;

/* ---------- What this tab remembers ---------- */

const MARKER = 'smart-fhir-clinician-app';
const Marker = z.object({
  state: z.string(),
  server: z.string(),
  way: z.enum(['chart', 'alone']),
  /** True until the answer comes back. A “state” counts once. */
  waiting: z.boolean(),
});
type Marker = z.infer<typeof Marker>;

function remembered(key: string): unknown {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null');
  } catch {
    // Damaged or blocked storage counts as empty. The person signs in again.
    return null;
  }
}

function marker(): Marker | null {
  const read = Marker.safeParse(remembered(MARKER));
  return read.success ? read.data : null;
}

/** Takes the pass and everything around it out of this tab. */
export function forget(): void {
  const states = [marker()?.state, remembered('SMART_KEY')];
  try {
    // The last two names are the package’s own.
    for (const key of [...states, MARKER, 'SMART_KEY', 'smart-auth-target'])
      if (typeof key === 'string') sessionStorage.removeItem(key);
  } catch {
    // Blocked storage holds nothing to take out.
  }
}

/* ---------- Going to the sign-in ---------- */

const Settings = z.object({
  authorization_endpoint: z.optional(z.string()),
  token_endpoint: z.optional(z.string()),
  code_challenge_methods_supported: z.optional(z.array(z.string())),
});

const isAt = (address: string | undefined, origin: string) =>
  address !== undefined && URL.canParse(address) && new URL(address).origin === origin;

/** Without an address for the sign-in the package would go on without one. So the settings are read here first. */
async function signInPage(server: RecordServer): Promise<{ address: string } | Refusal> {
  let answer: unknown;
  try {
    const response = await fetch(`${server.base}/.well-known/smart-configuration`, {
      credentials: 'omit',
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) return { is: 'settings', why: 'noAnswer' };
    answer = await response.json();
  } catch {
    return { is: 'settings', why: 'noAnswer' };
  }
  const read = Settings.safeParse(answer);
  if (!read.success) return { is: 'settings', why: 'noSignIn' };
  const {
    authorization_endpoint: address,
    token_endpoint,
    code_challenge_methods_supported,
  } = read.data;
  if (!address || !isAt(address, server.origin) || !isAt(token_endpoint, server.origin))
    return { is: 'settings', why: 'noSignIn' };
  if (!code_challenge_methods_supported?.includes('S256')) return { is: 'settings', why: 'noPkce' };
  return { address };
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

/** Sends the person to the sign-in page. It only gives an answer when that didn’t happen. */
export async function signIn(
  server: RecordServer,
  launch: string | null,
  go: (address: string) => void = (address) => location.assign(address),
): Promise<Refusal | 'leaving'> {
  forget();
  const page = await signInPage(server);
  if (!('address' in page)) return page;
  const state = newState(),
    way: Way = launch === null ? 'alone' : 'chart';
  try {
    const { authorize } = await smart(),
      address = await authorize({
        iss: server.base,
        ...(launch === null ? {} : { launch }),
        clientId: server.clientId,
        scope: askFor(way),
        redirectUri: location.origin + location.pathname,
        pkceMode: 'required',
        stateKey: state,
        completeInTarget: true,
        noRedirect: true,
      });
    // The package reads the settings a second time. This is the address that was checked, or nobody goes there.
    if (typeof address !== 'string' || bare(address) !== bare(page.address))
      throw new Error('another address');
    const to = new URL(address);
    if (to.searchParams.get('state') !== state || !to.searchParams.has('code_challenge'))
      throw new Error('no state or no challenge');
    const mark: Marker = { state, server: server.id, way, waiting: true };
    sessionStorage.setItem(MARKER, JSON.stringify(mark));
    go(to.href);
    return 'leaving';
  } catch {
    forget();
    return { is: 'notStarted' };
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

function toPass(held: Held, mark: Marker): Pass | Refusal {
  const server = serverById(mark.server),
    token = Token.safeParse(held.tokenResponse);
  if (!server || !token.success || held.expiresAt === undefined) return { is: 'noPass' };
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

function kept(pass: Pass | Refusal): Pass | Refusal {
  if (isRefusal(pass)) forget();
  return pass;
}

/** Trades the code for a pass, but only for the sign-in that this tab began. */
export async function comeBack(code: string, state: string): Promise<Pass | Refusal> {
  const mark = marker();
  if (!mark?.waiting || !code || mark.state !== state) {
    forget();
    return { is: 'wrongState' };
  }
  try {
    sessionStorage.setItem(MARKER, JSON.stringify({ ...mark, waiting: false } satisfies Marker));
    const { ready } = await smart();
    // The package puts the code into its request as it is, so it has to be encoded here.
    const client = await ready({ code: encodeURIComponent(code), stateKey: state });
    return kept(toPass(client.state, mark));
  } catch {
    // The reason is text from outside. It stays out of the page.
    return kept({ is: 'noPass' });
  }
}

/** After a reload. Null means that nobody is signed in here. */
export async function resume(now = Date.now()): Promise<Pass | Refusal | null> {
  const mark = marker();
  if (!mark) return null;
  if (mark.waiting) {
    // Somebody went back before the sign-in was finished.
    forget();
    return null;
  }
  try {
    const { ready } = await smart(),
      client = await ready({ stateKey: mark.state }),
      pass = toPass(client.state, mark);
    if (isRefusal(pass)) {
      forget();
      return null;
    }
    return pass.endsAt > now ? pass : kept({ is: 'ranOut', way: mark.way });
  } catch {
    forget();
    return null;
  }
}

/** Whether there is something to resume. It’s asked before the first screen, so it can’t wait. */
export const wasSignedIn = () => marker() !== null;
