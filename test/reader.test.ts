import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Wait } from '../src/domain';
import { emptyChart, readChart, saidSignedOut } from '../src/records/chart';
import type { Chart } from '../src/records/chart';
import { MOST, sameServer, serverSource, toTrouble } from '../src/records/reader';
import type { Question } from '../src/records/source';
import { FROM_CHART } from '../src/smart/servers';
import type { Pass } from '../src/smart/session';

const BASE = FROM_CHART.base,
  FULL =
    'launch patient/Patient.r patient/AllergyIntolerance.rs patient/Condition.rs patient/MedicationRequest.rs patient/Observation.rs';
const pass = (scope = FULL): Pass => ({
  server: FROM_CHART,
  way: 'chart',
  patient: 'one',
  scope,
  endsAt: 0,
  token: 'the-pass',
});

const fetched = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const answer = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers });
const condition = (id: string, date = '2026-01-01') => ({
  resourceType: 'Condition',
  id,
  subject: { reference: 'Patient/one' },
  recordedDate: date,
});
const bundle = (records: unknown[], next?: string, mode?: string) => ({
  resourceType: 'Bundle',
  type: 'searchset',
  entry: records.map((resource) => ({ resource, ...(mode ? { search: { mode } } : {}) })),
  link: next ? [{ relation: 'next', url: next }] : [],
});
const many = (n: number, from = 0) =>
  Array.from({ length: n }, (_, i) => condition(`c${from + i}`));

const waits: (Wait | null)[] = [];
const listen = (signal = new AbortController().signal) => ({
  signal,
  waiting: (w: Wait | null) => waits.push(w),
});
const PROBLEMS: Question = { type: 'Condition', sort: '-recorded-date', only: null };
const search = (q = PROBLEMS, signal?: AbortSignal) =>
  serverSource(pass()).search(q, listen(signal));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', fetched);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  fetched.mockReset();
  waits.length = 0;
});

describe('asking', () => {
  it('R28 searches by POST, with the patient in the body and not in the address', async () => {
    fetched.mockResolvedValue(answer(bundle([])));
    await search({
      type: 'Observation',
      category: 'laboratory',
      sort: '-date',
      only: [['status', 'final']],
    });
    const [url, init] = fetched.mock.calls[0] ?? [];
    expect(url).toBe(`${BASE}/Observation/_search`);
    expect(init?.method).toBe('POST');
    expect(Object.fromEntries(init?.body as URLSearchParams)).toEqual({
      patient: 'one',
      _count: '50',
      category: 'http://terminology.hl7.org/CodeSystem/observation-category|laboratory',
      _sort: '-date',
      status: 'final',
    });
  });

  it('sends the pass in a header, no cookies, and follows no redirect with it', async () => {
    fetched.mockResolvedValue(answer(bundle([])));
    await search();
    expect(fetched.mock.calls[0]?.[1]).toMatchObject({
      headers: { Authorization: 'Bearer the-pass' },
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
  });

  it('shows records and not the notes a server adds to them', async () => {
    const found = bundle([condition('a')], undefined, 'match'),
      note = bundle([{ resourceType: 'OperationOutcome' }], undefined, 'outcome');
    fetched.mockResolvedValue(answer({ ...found, entry: [...found.entry, ...note.entry] }));
    expect(await search()).toEqual({
      ok: true,
      value: { records: [condition('a')], rest: { is: 'none' } },
    });
  });
});

describe('more pages', () => {
  it('R10 accepts only a link to the same server, compared piece by piece', () => {
    for (const link of [`${BASE}?_getpages=1`, `${BASE}/Condition?page=2`])
      expect(sameServer(link, BASE), link).toBe(true);
    for (const link of [
      `${BASE}.evil.example/x`,
      BASE.replace('.org', '.org.example.com'),
      `${BASE}2?_getpages=1`,
      BASE.replace('https', 'http'),
      BASE.replace('.org', '.org:8443'),
      BASE.replace('https://', 'https://user:word@'),
      `${BASE}/../auth/token`,
      `${BASE}/%2e%2e/auth/token`,
      '/v/r4/fhir?_getpages=1',
      'javascript:alert(1)',
      '',
    ])
      expect(sameServer(link, BASE), link).toBe(false);
  });

  it('R10 doesn’t send the pass to another address, and says that the list broke off', async () => {
    fetched.mockResolvedValue(answer(bundle(many(2), 'https://elsewhere.example/fhir?page=2')));
    expect(await search()).toMatchObject({
      ok: true,
      value: { rest: { is: 'cut', trouble: { is: 'strangeLink' } } },
    });
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it('R11 follows the pages and stops after 200 records, and says that there are more', async () => {
    let page = 0;
    fetched.mockImplementation(() =>
      Promise.resolve(answer(bundle(many(50, page++ * 50), `${BASE}?_getpages=${page}`))),
    );
    const reply = await search();
    expect(fetched).toHaveBeenCalledTimes(4);
    expect(reply.ok && reply.value.records).toHaveLength(MOST);
    expect(reply).toMatchObject({ value: { rest: { is: 'more' } } });
  });

  it('R11 cuts one very long page at 200 too', async () => {
    fetched.mockResolvedValue(answer(bundle(many(201))));
    const reply = await search();
    expect(reply.ok && reply.value.records).toHaveLength(MOST);
    expect(reply).toMatchObject({ value: { rest: { is: 'more' } } });
  });

  it('R11 stops at a server that sends empty pages for ever', async () => {
    fetched.mockImplementation(() => Promise.resolve(answer(bundle([], `${BASE}?again`))));
    expect(await search()).toMatchObject({ value: { records: [], rest: { is: 'more' } } });
    expect(fetched.mock.calls.length).toBeLessThanOrEqual(20);
  });

  it('R11 keeps what came before a page that failed, and says so', async () => {
    fetched
      .mockResolvedValueOnce(answer(bundle(many(2), `${BASE}?_getpages=1`)))
      .mockResolvedValueOnce(answer('', 401));
    expect(await search()).toMatchObject({
      value: { rest: { is: 'cut', trouble: { is: 'signedOut' } } },
    });
  });
});

describe('a list that isn’t whole', () => {
  it('R12 an entry without a record is counted too', async () => {
    fetched.mockResolvedValue(
      answer({ ...bundle(many(1)), entry: [{ resource: condition('a') }, {}] }),
    );
    const reply = await search();
    expect(reply.ok && reply.value.records).toHaveLength(2);
  });

  it('R11 says that there are more when the server counted more than it sent', async () => {
    fetched.mockResolvedValue(answer({ ...bundle(many(2)), total: 5 }));
    expect(await search()).toMatchObject({ value: { rest: { is: 'more' } } });
    fetched.mockResolvedValue(answer({ ...bundle(many(2)), total: 2 }));
    expect(await search()).toMatchObject({ value: { rest: { is: 'none' } } });
  });

  it.each(['fatal', 'error', 'warning'])(
    'R7 a note of the kind “%s” is passed on, so an empty list isn’t “nothing on file”',
    async (severity) => {
      const note = { resourceType: 'OperationOutcome', issue: [{ severity, code: 'incomplete' }] };
      fetched.mockResolvedValue(answer(bundle([note], undefined, 'outcome')));
      expect(await search()).toMatchObject({
        value: { records: [], rest: { is: 'cut', trouble: { is: 'warned' } } },
      });
    },
  );

  it('R7 a note that only informs changes nothing', async () => {
    const issue = [{ severity: 'information', code: 'informational' }];
    fetched.mockResolvedValue(
      answer(bundle([{ resourceType: 'OperationOutcome', issue }], undefined, 'outcome')),
    );
    expect(await search()).toMatchObject({ value: { rest: { is: 'none' } } });
  });
});

describe('when it fails', () => {
  it.each([
    [401, 'signedOut'],
    [403, 'refused'],
    [404, 'notFound'],
    [410, 'notFound'],
    [429, 'busy'],
    [503, 'busy'],
    [500, 'down'],
    [502, 'down'],
    [400, 'rejected'],
    [422, 'rejected'],
  ])('R17 turns %i into “%s”', (status, is) => expect(toTrouble(status, null).is).toBe(is));

  it('R17 names an answer that isn’t a list of records', async () => {
    for (const body of ['<html>', { resourceType: 'OperationOutcome' }, []]) {
      fetched.mockResolvedValue(answer(body));
      expect(await search()).toEqual({ ok: false, trouble: { is: 'unreadable' } });
    }
  });

  it.each([401, 403, 404, 400])('R18 asks only once after a %i', async (status) => {
    fetched.mockResolvedValue(answer('', status));
    await search();
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it('R18 tries again after 5 and after 20 seconds, and then stops', async () => {
    fetched.mockImplementation(() => Promise.reject(new TypeError('no network')));
    const reply = search();
    await vi.advanceTimersByTimeAsync(4_999);
    expect(fetched).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetched).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(19_999);
    expect(fetched).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(await reply).toEqual({ ok: false, trouble: { is: 'noAnswer' } });
    expect(fetched).toHaveBeenCalledTimes(3);
    expect(waits.filter(Boolean)).toEqual([
      { seconds: 5, why: 'noAnswer' },
      { seconds: 20, why: 'noAnswer' },
    ]);
  });

  it('R18 waits as long as the server asks, in seconds or as a date', async () => {
    vi.setSystemTime('2026-12-31T10:00:00Z');
    fetched
      .mockResolvedValueOnce(answer('', 429, { 'Retry-After': '7' }))
      .mockResolvedValueOnce(answer('', 503, { 'Retry-After': 'Thu, 31 Dec 2026 10:00:20 GMT' }))
      .mockResolvedValueOnce(answer(bundle([])));
    const reply = search();
    await vi.advanceTimersByTimeAsync(7_000);
    expect(fetched).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(12_999);
    expect(fetched).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(await reply).toMatchObject({ ok: true });
  });

  it('R18 doesn’t keep anybody waiting for longer than a minute', async () => {
    fetched.mockResolvedValue(answer('', 429, { 'Retry-After': '600' }));
    expect(await search()).toEqual({ ok: false, trouble: { is: 'busy', seconds: 600 } });
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it('stops waiting when the chart is closed', async () => {
    fetched.mockImplementation(() => Promise.reject(new TypeError('no network')));
    const stop = new AbortController(),
      reply = search(PROBLEMS, stop.signal);
    await vi.advanceTimersByTimeAsync(1_000);
    stop.abort();
    await reply;
    expect(fetched).toHaveBeenCalledTimes(2);
  });
});

describe('a whole chart', () => {
  const patient = { resourceType: 'Patient', id: 'one', name: [{ family: 'One' }] };
  async function chart(scope: string, answers: (url: string, body: string) => Response) {
    fetched.mockImplementation((url, init) =>
      Promise.resolve(
        answers(url, init.body instanceof URLSearchParams ? init.body.toString() : ''),
      ),
    );
    const source = serverSource(pass(scope));
    let now: Chart = emptyChart(source.granted);
    const done = readChart(source, (f) => (now = f(now)), new AbortController().signal);
    await vi.runAllTimersAsync();
    await done;
    return now;
  }
  const asked = () => fetched.mock.calls.map(([url]) => url.slice(BASE.length + 1));

  it('R5 sends no request for a record type that wasn’t allowed', async () => {
    const now = await chart('patient/Patient.r patient/Condition.rs', (url) =>
      answer(url.includes('/Patient/') ? patient : bundle([])),
    );
    expect(asked()).toEqual(['Patient/one', 'Condition/_search']);
    expect(now.panels.orders).toEqual({ is: 'notAllowed', why: 'missing' });
    expect(now.panels.problems).toEqual({ is: 'nothing' });
  });

  it('R5 repeats each narrower permission in its own search, and shows a record once', async () => {
    const scope =
      'patient/Patient.r patient/Condition.rs?category=a patient/Condition.rs?category=b';
    const now = await chart(scope, (url) =>
      answer(url.includes('/Patient/') ? patient : bundle([condition('same')])),
    );
    const bodies = fetched.mock.calls.flatMap(([, init]) =>
      init.body instanceof URLSearchParams ? [init.body.get('category')] : [],
    );
    expect(bodies).toEqual(['a', 'b']);
    expect(now.panels.problems).toMatchObject({ is: 'part', items: [{ record: { id: 'same' } }] });
  });

  it('R12 counts a record that can’t be used once, also when two searches bring it', async () => {
    const scope =
      'patient/Patient.r patient/Condition.rs?category=a patient/Condition.rs?category=b';
    const other = { ...condition('x'), subject: { reference: 'Patient/two' } };
    const now = await chart(scope, (url) =>
      answer(url.includes('/Patient/') ? patient : bundle([other])),
    );
    expect(now.panels.problems).toMatchObject({ is: 'part', leftOut: [{ id: 'left-out-0' }] });
    expect('leftOut' in now.panels.problems && now.panels.problems.leftOut).toHaveLength(1);
  });

  it('R14 shows nothing when the server sends another patient', async () => {
    const now = await chart(FULL, () => answer({ ...patient, id: 'two' }));
    expect(now.patient).toEqual({ is: 'failed', trouble: { is: 'otherPatient' } });
    expect(asked()).toEqual(['Patient/one']);
  });

  it('R16 notices a 401 for the patient, for one panel, and half way through a list', async () => {
    const page = `${BASE}?_getpages=1`;
    const cases: ((url: string) => Response)[] = [
      () => answer('', 401),
      (url) => (url.includes('/Patient/') ? answer(patient) : answer('', 401)),
      (url) =>
        url === page
          ? answer('', 401)
          : answer(url.includes('/Patient/') ? patient : bundle(many(1), page)),
    ];
    for (const c of cases) expect(saidSignedOut(await chart(FULL, c))).toBe(true);
    expect(
      saidSignedOut(
        await chart(FULL, (u) => answer(u.includes('/Patient/') ? patient : bundle([]))),
      ),
    ).toBe(false);
  });
});
