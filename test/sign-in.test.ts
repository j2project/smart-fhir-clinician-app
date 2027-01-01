import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { begin } from '../src/launch';
import type { Start } from '../src/launch';
import { askFor } from '../src/permissions';
import { ALONE, ALONE_SETTINGS, FROM_CHART, onTheList } from '../src/smart/servers';
import { comeBack, endVisit, resume, signIn } from '../src/smart/session';
import { forget } from '../src/smart/tab';

const ORIGIN = 'https://launch.smarthealthit.org',
  SETTINGS = {
    authorization_endpoint: `${ORIGIN}/v/r4/auth/authorize`,
    token_endpoint: `${ORIGIN}/v/r4/auth/token`,
    code_challenge_methods_supported: ['S256'],
  },
  TOKEN = {
    access_token: 'the-pass',
    token_type: 'Bearer',
    expires_in: 3600,
    scope: askFor('chart'),
    patient: 'one',
  };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

/** Answers the two questions of a sign-in, and remembers what was sent. */
let sent: { url: string; body: string }[] = [];
let settings: unknown = SETTINGS;
let token: () => Response = () => json(TOKEN);
beforeEach(() => {
  sent = [];
  settings = SETTINGS;
  token = () => json(TOKEN);
  sessionStorage.clear();
  history.replaceState(null, '', '/');
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    sent.push({ url, body: typeof init?.body === 'string' ? init.body : '' });
    if (url === SETTINGS.token_endpoint) return Promise.resolve(token());
    return settings === null
      ? Promise.reject(new TypeError('no network'))
      : Promise.resolve(json(settings));
  });
});
afterEach(() => vi.unstubAllGlobals());

/** Everything in this tab. After a visit only a note may be left, without a pass and without a patient. */
const inTab = () =>
  Object.fromEntries(
    Object.keys(sessionStorage).map((k) => [
      k,
      JSON.parse(sessionStorage.getItem(k) ?? '') as unknown,
    ]),
  );
const onlyNote = (over: 'unfinished' | 'ranOut', way: 'chart' | 'alone' | null) => ({
  'smart-fhir-clinician-app': { over, way },
});

/** Starts a sign-in, and gives back the address the person would be sent to. */
async function start(server = FROM_CHART, launch: string | null = 'a+b/c=') {
  let to = '';
  const answer = await signIn(server, launch, (address) => (to = address));
  return { answer, to: to ? new URL(to) : null };
}
const stateOf = async () => (await start()).to?.searchParams.get('state') ?? '';

describe('the server list', () => {
  it('R1 knows two addresses, and forgives only a slash at the end', () => {
    expect(onTheList(`${ORIGIN}/v/r4/fhir`)).toBe(FROM_CHART);
    expect(onTheList(`${ORIGIN}/v/r4/fhir/`)).toBe(FROM_CHART);
    expect(onTheList(ALONE.base)).toBe(ALONE);
    for (const address of [
      `${ORIGIN}/v/r4/fhir2`,
      `${ORIGIN}/v/r4/fhir/../x`,
      `${ORIGIN}/v/r3/fhir`,
      `${ORIGIN}.example.com/v/r4/fhir`,
      `http://launch.smarthealthit.org/v/r4/fhir`,
      '__proto__',
      '',
    ])
      expect(onTheList(address), address).toBeNull();
  });

  it('says in plain words what the settings in the second address mean', () => {
    const read = JSON.parse(Buffer.from(ALONE_SETTINGS, 'base64url').toString()) as unknown;
    // Launch type 2: a clinician, by itself. No patient chosen. Skip the sign-in name, not the approval. PKCE always.
    expect(read).toEqual([2, '', '', 'AUTO', 1, 0, 0, '', '', '', '', '', '', '', 0, 1]);
  });
});

describe('going to the sign-in', () => {
  it('R3 sends everything SMART asks for, and the launch code unchanged', async () => {
    const { answer, to } = await start();
    expect(answer).toBe('leaving');
    expect(`${to?.origin ?? ''}${to?.pathname ?? ''}`).toBe(SETTINGS.authorization_endpoint);
    const q = Object.fromEntries(to?.searchParams ?? []);
    expect(q).toMatchObject({
      response_type: 'code',
      client_id: FROM_CHART.clientId,
      redirect_uri: `${location.origin}/`,
      aud: FROM_CHART.base,
      launch: 'a+b/c=',
      code_challenge_method: 'S256',
    });
    expect(q.code_challenge).toMatch(/^[\w-]{43}$/);
  });

  it('R3 makes a new “state” each time, with 128 bits', async () => {
    const all = new Set([await stateOf(), await stateOf(), await stateOf()]);
    expect(all.size).toBe(3);
    // 22 signs of 6 bits hold the 16 random bytes.
    for (const state of all) expect(state).toMatch(/^[\w-]{22}$/);
  });

  it('R4 asks for exactly the permissions in the table, for both ways in', async () => {
    expect((await start()).to?.searchParams.get('scope')).toBe(askFor('chart'));
    const alone = (await start(ALONE, null)).to?.searchParams;
    expect(alone?.get('scope')).toBe(askFor('alone'));
    expect(alone?.has('launch')).toBe(false);
  });

  it.each([
    ['no PKCE at all', { code_challenge_methods_supported: undefined }, 'noPkce'],
    ['only the weak kind', { code_challenge_methods_supported: ['plain'] }, 'noPkce'],
    ['no address for the sign-in', { authorization_endpoint: undefined }, 'noSignIn'],
    ['an empty address', { authorization_endpoint: '' }, 'noSignIn'],
    ['no address for the pass', { token_endpoint: undefined }, 'noSignIn'],
    ['a sign-in somewhere else', { authorization_endpoint: 'https://evil.example/a' }, 'noSignIn'],
    ['a pass from somewhere else', { token_endpoint: 'https://evil.example/t' }, 'noSignIn'],
    ['an address that isn’t one', { authorization_endpoint: 'sign-in' }, 'noSignIn'],
  ])('R2 refuses a server whose settings have %s', async (_, x, why) => {
    settings = { ...SETTINGS, ...x };
    const { answer, to } = await start();
    expect(answer).toEqual({ is: 'settings', why, way: 'chart' });
    expect(to).toBeNull();
    expect(inTab()).toEqual(onlyNote('unfinished', 'chart'));
  });

  it('R2 refuses settings that can’t be read', async () => {
    settings = null;
    expect((await start()).answer).toMatchObject({ is: 'settings', why: 'noAnswer' });
    settings = ['not', 'settings'];
    expect((await start()).answer).toMatchObject({ is: 'settings', why: 'noSignIn' });
  });

  it('says so when the browser blocks storage', async () => {
    const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect((await start()).answer).toMatchObject({ is: 'notStarted' });
    blocked.mockRestore();
  });
});

describe('the package asks for the settings once more', () => {
  const second = (x: object) => {
    let asked = 0;
    vi.stubGlobal('fetch', () =>
      Promise.resolve(json(++asked === 1 ? SETTINGS : { ...SETTINGS, ...x })),
    );
  };
  it.each([
    ['another place for the sign-in', { authorization_endpoint: 'https://evil.example/a' }],
    ['another page at the same place', { authorization_endpoint: `${ORIGIN}/other` }],
    ['another place for the pass', { token_endpoint: 'https://evil.example/t' }],
  ])('R2 stops when they name %s then', async (_, x) => {
    second(x);
    // The package keeps the first answer for as long as it’s loaded, so this test needs a new one.
    vi.resetModules();
    const fresh = await import('../src/smart/session');
    let to = '';
    const answer = await fresh.signIn(FROM_CHART, 'x', (address) => (to = address));
    expect(answer).toMatchObject({ is: 'notStarted' });
    expect(to).toBe('');
  });
});

describe('a server that doesn’t answer', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => vi.useRealTimers());
  const never = () => new Promise<Response>(() => undefined);

  it('R17 ends the wait for the settings after ten seconds', async () => {
    vi.stubGlobal('fetch', never);
    const going = signIn(ALONE, null, () => undefined);
    await vi.advanceTimersByTimeAsync(9_900);
    expect(await Promise.race([going, Promise.resolve('waiting')])).toBe('waiting');
    await vi.advanceTimersByTimeAsync(200);
    expect(await going).toEqual({ is: 'settings', why: 'noAnswer', way: 'alone' });
  });

  it('R17 R23 ends the wait for the pass after ten seconds, and a pass that comes later isn’t kept', async () => {
    const state = await stateOf();
    let late: (r: Response) => void = () => undefined;
    vi.stubGlobal('fetch', () => new Promise<Response>((ok) => (late = ok)));
    const going = comeBack('code', state);
    await vi.advanceTimersByTimeAsync(10_100);
    expect(await going).toEqual({ is: 'noPass', why: 'noAnswer', way: 'chart' });
    late(json(TOKEN));
    await vi.advanceTimersByTimeAsync(100);
    expect(inTab()).toEqual(onlyNote('unfinished', 'chart'));
  });

  it('R23 a pass that comes after somebody left changes nothing', async () => {
    const state = await stateOf();
    let late: (r: Response) => void = () => undefined;
    vi.stubGlobal('fetch', () => new Promise<Response>((ok) => (late = ok)));
    const going = comeBack('code', state);
    await vi.advanceTimersByTimeAsync(1_000);
    forget();
    late(json(TOKEN));
    expect(await going).toBe('left');
    await vi.advanceTimersByTimeAsync(100);
    expect(inTab()).toEqual({});
  });

  it('R23 settings that come after somebody left send nobody away', async () => {
    let late: (r: Response) => void = () => undefined;
    vi.stubGlobal('fetch', () => new Promise<Response>((ok) => (late = ok)));
    let to = '';
    const going = signIn(ALONE, null, (address) => (to = address));
    forget();
    late(json(SETTINGS));
    expect(await going).toBe('left');
    expect(to).toBe('');
    expect(inTab()).toEqual({});
  });
});

describe('coming back', () => {
  it('R3 trades the code for a pass, with the answer to the challenge', async () => {
    const state = await stateOf();
    const pass = await comeBack('a+b&c=d', state);
    expect(pass).toMatchObject({
      way: 'chart',
      patient: 'one',
      token: 'the-pass',
      server: FROM_CHART,
    });
    const body = new URLSearchParams(sent.at(-1)?.body);
    expect(body.get('code_verifier')).toMatch(/^[\w-]{43,128}$/);
    // The package would let “&c=d” become a field of its own.
    expect(body.get('code')).toBe('a+b&c=d');
    expect(body.has('c')).toBe(false);
    expect([...body.keys()]).not.toContain('client_secret');
  });

  it('R3 stops at another “state”, a missing one, and a second use of the same one', async () => {
    const state = await stateOf();
    const before = sent.length;
    // All three keep the way in, so the way back can be named.
    expect(await comeBack('code', 'another')).toEqual({ is: 'wrongState', way: 'chart' });
    expect(await comeBack('code', '')).toEqual({ is: 'wrongState', way: 'chart' });
    // The first wrong answer already ended this sign-in.
    expect(await comeBack('code', state)).toEqual({ is: 'wrongState', way: 'chart' });
    expect(sent).toHaveLength(before);

    const good = await stateOf();
    await comeBack('code', good);
    expect(await comeBack('code', good)).toEqual({ is: 'wrongState', way: 'chart' });
    expect(inTab()).toEqual(onlyNote('unfinished', 'chart'));
  });

  it.each([
    ['no patient', { patient: undefined }, 'noPatient'],
    ['a patient that isn’t an id', { patient: '../Patient' }, 'noPatient'],
    ['two dots as a patient', { patient: '..' }, 'noPatient'],
    ['no word about permissions', { scope: undefined }, 'noPermissions'],
    ['an empty pass', { access_token: '' }, 'noPass'],
  ])('refuses a pass with %s, and keeps nothing', async (_, x, is) => {
    token = () => json({ ...TOKEN, ...x });
    expect(await comeBack('code', await stateOf())).toMatchObject({ is });
    expect(inTab()).toEqual(onlyNote('unfinished', 'chart'));
  });

  it('refuses when the server doesn’t accept the code, without its text', async () => {
    token = () => json({ error: 'invalid_grant', error_description: 'Call 555-0100' }, 400);
    expect(await comeBack('code', await stateOf())).toEqual({
      is: 'noPass',
      why: 'failed',
      way: 'chart',
    });
  });
});

describe('a reload', () => {
  const HOUR = 3_600_000;
  it('keeps the visit until the pass ends, and then takes it out of the tab', async () => {
    await comeBack('code', await stateOf());
    expect(await resume()).toMatchObject({ token: 'the-pass' });
    expect(await resume(Date.now() + HOUR + 1000)).toEqual({ is: 'ranOut', way: 'chart' });
    expect(inTab()).toEqual(onlyNote('ranOut', 'chart'));
  });

  it('R9 a tab that had a visit says so, and never turns into the demo by itself', async () => {
    expect(await resume()).toBeNull();
    for (const x of ['{', '7', '{"state":7}', 'null']) {
      sessionStorage.setItem('smart-fhir-clinician-app', x);
      expect(await resume(), x).toEqual({ is: 'unfinished', way: null });
    }
    await start(ALONE, null);
    for (let reload = 0; reload < 2; reload++)
      expect(await resume()).toEqual({ is: 'unfinished', way: 'alone' });
    await comeBack('code', await stateOf());
    endVisit('chart');
    for (let reload = 0; reload < 2; reload++)
      expect(await resume()).toEqual({ is: 'ranOut', way: 'chart' });
    // Only a person’s own choice ends that.
    forget();
    expect(await resume()).toBeNull();
  });

  it('R23 leaves nothing behind when it’s told to forget', async () => {
    await comeBack('code', await stateOf());
    expect(sessionStorage.length).toBeGreaterThan(0);
    forget();
    expect(sessionStorage).toHaveLength(0);
    expect(localStorage).toHaveLength(0);
  });
});

describe('the launch page', () => {
  const open = async (query: string): Promise<Start> => {
    history.replaceState(null, '', `/${query}`);
    return begin();
  };
  const iss = (x: string) => encodeURIComponent(x);

  it('R1 refuses a server that isn’t on the list, and sends nothing', async () => {
    const address = 'https://evil.example/fhir';
    expect(await open(`?iss=${iss(address)}&launch=x`)).toEqual({
      is: 'refused',
      why: { is: 'unknownServer', address, way: 'chart' },
    });
    expect(sent).toHaveLength(0);
  });

  it('R1 needs both the server and the launch code', async () => {
    expect(await open(`?iss=${iss(FROM_CHART.base)}`)).toMatchObject({
      why: { is: 'noLaunchCode' },
    });
    expect(await open('?launch=x')).toMatchObject({ why: { is: 'unknownServer' } });
    expect(await open('?iss=&launch=x')).toMatchObject({ why: { is: 'unknownServer' } });
    expect(await open('?iss=https://evil.example')).toMatchObject({ why: { is: 'unknownServer' } });
    expect(sent).toHaveLength(0);
  });

  it('takes everything out of the address, before the package could read it', async () => {
    await open(
      `?error=x&patientId=someone&clientId=other&fhirServiceUrl=${iss('https://evil.example')}`,
    );
    expect(location.search).toBe('');
  });

  it('R27 keeps the code of an error, and none of the server’s text', async () => {
    await comeBack('code', await stateOf());
    expect(await open('?error=access_denied&error_description=Call+555-0100')).toEqual({
      is: 'refused',
      why: { is: 'signInError', code: 'access_denied', way: 'chart' },
    });
    expect(inTab()).toEqual(onlyNote('unfinished', 'chart'));
  });

  it('opens the visit after a good answer, and again after a reload', async () => {
    const state = await stateOf();
    expect(await open(`?code=abc&state=${state}`)).toMatchObject({ is: 'visit' });
    expect(await open('')).toMatchObject({ is: 'visit' });
  });

  it('stops when it may not read who the patient is, and drops the pass', async () => {
    token = () => json({ ...TOKEN, scope: 'patient/Condition.rs' });
    const state = await stateOf();
    expect(await open(`?code=abc&state=${state}`)).toMatchObject({
      why: { is: 'patientNotAllowed', why: 'missing' },
    });
    expect(inTab()).toEqual(onlyNote('unfinished', 'chart'));
  });

  it('R9 forgets the old visit before it looks at the new one, also when the new one is refused', async () => {
    await comeBack('code', await stateOf());
    await open('?iss=https://evil.example&launch=x');
    expect(inTab()).toEqual(onlyNote('unfinished', 'chart'));
  });

  it('shows the app’s own records at once when nobody is signing in', () => {
    expect(begin()).toEqual({ is: 'own' });
  });
});
