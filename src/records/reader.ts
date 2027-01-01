/** Reads from the record server. It only reads, it stays at one address, and it gives up in a way the screens can explain. */
import * as z from 'zod/mini';
import type { Rest, Trouble, Wait } from '../domain';
import { readGranted } from '../permissions';
import type { Pass } from '../smart/session';
import type { Batch, Listener, Question, Reply, Source } from './source';

/** For one panel. A longer list helps nobody on a chart, and the panel says that there is more. */
export const MOST = 200;
const PAGE = 50;
/** A server may send short pages. This keeps one that never stops from going on for ever. */
const MOST_PAGES = 20;
/** Seconds, for a server that doesn’t say how long, or says it where a browser may not read it. */
const WAITS = [5, 20];
/** Nobody waits longer than this in front of a chart. The screen says how long the server asked for. */
const LONGEST = 60;

/** Origin and path, piece by piece. “server.org.example.com” begins like “server.org”. */
export function sameServer(link: string, base: string): boolean {
  if (!URL.canParse(link)) return false;
  const a = new URL(link),
    b = new URL(base);
  return (
    a.origin === b.origin &&
    a.username === '' &&
    a.password === '' &&
    (a.pathname === b.pathname || a.pathname.startsWith(`${b.pathname}/`))
  );
}

/** Seconds from “Retry-After”: a number or a date. */
function asked(header: string | null, now: number): number | null {
  if (header === null) return null;
  if (/^\d{1,9}$/.test(header)) return Number(header);
  const at = Date.parse(header);
  return Number.isNaN(at) ? null : Math.max(0, Math.ceil((at - now) / 1000));
}

export function toTrouble(status: number, retryAfter: string | null, now = Date.now()): Trouble {
  if (status === 401) return { is: 'signedOut' };
  if (status === 403) return { is: 'refused' };
  if (status === 404 || status === 410) return { is: 'notFound' };
  if (status === 429 || status === 503) return { is: 'busy', seconds: asked(retryAfter, now) };
  return status >= 500 ? { is: 'down' } : { is: 'rejected' };
}

/** How long to wait before the next try, or null when there shouldn’t be one. */
function pause(trouble: Trouble, tries: number): Wait | null {
  const fixed = WAITS[tries];
  if (fixed === undefined) return null;
  if (trouble.is === 'down' || trouble.is === 'noAnswer')
    return { seconds: fixed, why: trouble.is };
  if (trouble.is !== 'busy') return null;
  const seconds = trouble.seconds ?? fixed;
  return seconds > LONGEST ? null : { seconds, why: 'busy' };
}

const sleep = (seconds: number, signal: AbortSignal) =>
  new Promise<void>((done) => {
    const timer = setTimeout(done, seconds * 1000);
    signal.addEventListener('abort', () => {
      clearTimeout(timer);
      done();
    });
  });

const Bundle = z.object({
  resourceType: z.literal('Bundle'),
  total: z.optional(z.number()),
  entry: z.optional(
    z.array(
      z.object({
        resource: z.optional(z.unknown()),
        search: z.optional(z.object({ mode: z.optional(z.string()) })),
      }),
    ),
  ),
  link: z.optional(z.array(z.object({ relation: z.string(), url: z.string() }))),
});

const Notes = z.object({ issue: z.array(z.object({ severity: z.string() })) });

/** A server can send a note with the records: “this may not be everything”. Then an empty list isn’t “nothing on file”. */
function warns(note: unknown): boolean {
  const read = Notes.safeParse(note);
  return (
    read.success && read.data.issue.some((i) => ['fatal', 'error', 'warning'].includes(i.severity))
  );
}

/** One page of a search, once its shape is known. */
function toPage(reply: Reply<unknown>): Reply<z.infer<typeof Bundle>> {
  if (!reply.ok) return reply;
  const read = Bundle.safeParse(reply.value);
  return read.success
    ? { ok: true, value: read.data }
    : { ok: false, trouble: { is: 'unreadable' } };
}

export function serverSource(pass: Pass): Source {
  const { base } = pass.server;

  async function once(
    url: string,
    body: URLSearchParams | null,
    signal: AbortSignal,
  ): Promise<Reply<unknown>> {
    let response: Response;
    try {
      response = await fetch(url, {
        ...(body ? { method: 'POST', body } : {}),
        headers: { Authorization: `Bearer ${pass.token}`, Accept: 'application/fhir+json' },
        // No cookies, no copy on the disk, no address of ours, and never on to another address with the pass.
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
      });
    } catch {
      return { ok: false, trouble: { is: 'noAnswer' } };
    }
    if (!response.ok)
      return {
        ok: false,
        trouble: toTrouble(response.status, response.headers.get('Retry-After')),
      };
    try {
      return { ok: true, value: await response.json() };
    } catch {
      return { ok: false, trouble: { is: 'unreadable' } };
    }
  }

  /** Reading twice does no harm, so it’s the one thing that is repeated. */
  async function ask(url: string, body: URLSearchParams | null, listen: Listener) {
    for (let tries = 0; ; tries++) {
      const reply = await once(url, body, listen.signal);
      const wait = reply.ok || listen.signal.aborted ? null : pause(reply.trouble, tries);
      if (!wait) return reply;
      listen.waiting(wait);
      await sleep(wait.seconds, listen.signal);
      listen.waiting(null);
    }
  }

  async function search(question: Question, listen: Listener): Promise<Reply<Batch>> {
    const body = new URLSearchParams({ patient: pass.patient, _count: String(PAGE) });
    if (question.category)
      body.append(
        'category',
        `http://terminology.hl7.org/CodeSystem/observation-category|${question.category}`,
      );
    if (question.sort) body.append('_sort', question.sort);
    for (const [name, value] of question.only ?? []) body.append(name, value);

    const records: unknown[] = [];
    const done = (rest: Rest): Reply<Batch> => ({
      ok: true,
      value: {
        records: records.slice(0, MOST),
        rest: rest.is === 'none' && records.length > MOST ? { is: 'more' } : rest,
      },
    });
    let url = `${base}/${question.type}/_search`,
      warned = false;
    for (let page = 1; ; page++) {
      const got = toPage(await ask(url, page === 1 ? body : null, listen));
      // A list that broke off half way is shown as one, never as a full list.
      if (!got.ok) return page === 1 ? got : done({ is: 'cut', trouble: got.trouble });
      const { entry = [], link = [], total = 0 } = got.value;
      for (const { resource, search: found } of entry) {
        if (found?.mode === 'outcome') warned ||= warns(resource);
        // An entry without a record is one that can’t be read, so it’s counted.
        else if (found?.mode !== 'include') records.push(resource ?? null);
      }
      const next = link.find((l) => l.relation === 'next')?.url;
      if (next === undefined) {
        if (warned) return done({ is: 'cut', trouble: { is: 'warned' } });
        // Some servers count everything they found. Then a missing link can’t hide the rest.
        return done({ is: total > records.length ? 'more' : 'none' });
      }
      if (records.length >= MOST || page >= MOST_PAGES) return done({ is: 'more' });
      if (!sameServer(next, base)) return done({ is: 'cut', trouble: { is: 'strangeLink' } });
      url = next;
    }
  }

  return {
    kind: 'practice',
    who: { patient: pass.patient, base },
    granted: readGranted(pass.scope),
    patient: (listen) => ask(`${base}/Patient/${pass.patient}`, null, listen),
    search,
  };
}
