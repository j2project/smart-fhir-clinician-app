/**
 * A small record server for the browser tests, on this computer only. Node, without a package.
 * Like the practice server, it checks the sign-in strictly and does NOT enforce permissions:
 * who has a pass gets everything. So a test can count what the app asks for.
 */
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { OWN } from '../src/records/own-data';
import type { OwnPatient } from '../src/records/own-data';

export interface Seen {
  readonly method: string;
  /** Without the address of the server, and without a query. */
  readonly path: string;
  /** What was sent: the query of a page request, the body of the others. */
  readonly fields: Readonly<Record<string, string>>;
  readonly signedIn: boolean;
}

/** What a test can change. `fresh` gives the friendly server. */
const fresh = () => ({
  pkce: ['S256'],
  /** The addresses in the settings. A test can take one away or move it. */
  authorize: null as string | null,
  /** Turns the permissions that were asked for into the ones that are given. */
  grant: (asked: string) => asked,
  seconds: 3600,
  /** An answer other than the records, for one record type. “hang up” ends the connection. */
  fail: new Map<string, number | 'hang up'>(),
  /** Fails only this many times, then answers. */
  times: Infinity,
  pageSize: Infinity,
  /** Extra records of the same patient, for long lists. */
  extra: [] as { type: string; raw: object }[],
  /** The address of the next page, when a test wants a strange one. */
  next: null as string | null,
  /** Questions that get no answer until `letGo` is called. */
  hang: new Set<'settings' | 'token'>(),
  /** Other records in place of the patient’s own, for one record type. */
  records: new Map<string, object[]>(),
  /** More fields for the patient’s own record. */
  person: {} as object,
});
export type Knobs = ReturnType<typeof fresh>;

interface Launch {
  readonly challenge: string;
  readonly client: string;
  readonly back: string;
  readonly scope: string;
  readonly patient: OwnPatient;
}

const isPatient = (x: string | undefined): x is OwnPatient =>
  x !== undefined && Object.hasOwn(OWN, x);
const random = () => randomBytes(16).toString('base64url');

async function bodyOf(request: IncomingMessage): Promise<string> {
  const parts: Buffer[] = [];
  for await (const part of request) parts.push(part as Buffer);
  return Buffer.concat(parts).toString();
}

export class StandIn {
  readonly seen: Seen[] = [];
  /** Why the sign-in page or the token address said no. A test looks here first. */
  readonly refused: string[] = [];
  knobs = fresh();
  origin = '';
  /** Every pass that was given out, so a test can look for it where it doesn’t belong. */
  readonly passes: string[] = [];
  #held: (() => void)[] = [];
  #codes = new Map<string, Launch>();
  #passes = new Map<string, OwnPatient>();
  #pages = new Map<string, unknown[]>();
  #server = createServer((request, response) => {
    this.#answer(request, response).catch((e: unknown) => {
      this.refused.push(String(e));
      response.destroy();
    });
  });

  async start(): Promise<this> {
    await new Promise<void>((ok) => this.#server.listen(0, 'localhost', ok));
    const address = this.#server.address();
    if (address === null || typeof address === 'string') throw new Error('No port');
    this.origin = `http://localhost:${address.port}`;
    return this;
  }

  stop() {
    this.#server.closeAllConnections();
    this.#server.close();
  }

  reset() {
    this.letGo();
    this.seen.length = 0;
    this.refused.length = 0;
    this.passes.length = 0;
    this.knobs = fresh();
    for (const kept of [this.#codes, this.#passes, this.#pages]) kept.clear();
  }

  /** Every pass stops working at once, as when a server ends a session early. */
  endPasses() {
    this.#passes.clear();
  }

  /** Answers everything that was kept waiting. */
  letGo() {
    this.knobs.hang.clear();
    for (const go of this.#held.splice(0)) go();
  }

  async #hang(what: 'settings' | 'token') {
    if (this.knobs.hang.has(what)) await new Promise<void>((go) => this.#held.push(go));
  }

  /** The record requests, as “Condition” or “Patient/ines”. */
  asked(): string[] {
    return this.seen.flatMap((s) => {
      const [, what] = /\/fhir\/(.+?)(?:\/_search)?$/.exec(s.path) ?? [];
      return what && !what.startsWith('.well-known') ? [what] : [];
    });
  }

  async #answer(request: IncomingMessage, response: ServerResponse) {
    const url = new URL(request.url ?? '/', this.origin),
      method = request.method ?? '';
    // The way the practice server answers other websites, seen on December 31, 2026.
    const from = request.headers.origin;
    if (from) {
      response.setHeader('access-control-allow-origin', from);
      response.setHeader('access-control-allow-credentials', 'true');
    }
    if (method === 'OPTIONS') {
      response.setHeader('access-control-allow-methods', 'GET,HEAD,PUT,PATCH,POST,DELETE');
      const wants = request.headers['access-control-request-headers'];
      if (wants) response.setHeader('access-control-allow-headers', wants);
      return void response.writeHead(204).end();
    }
    const body = await bodyOf(request),
      auth = request.headers.authorization;
    const fields = Object.fromEntries(body ? new URLSearchParams(body) : url.searchParams);
    this.seen.push({ method, path: url.pathname, fields, signedIn: auth !== undefined });

    if (url.pathname.endsWith('/fhir/.well-known/smart-configuration')) {
      const at = `${this.origin}/v/r4/auth`;
      await this.#hang('settings');
      this.#json(response, 200, {
        authorization_endpoint: this.knobs.authorize ?? `${at}/authorize`,
        token_endpoint: `${at}/token`,
        code_challenge_methods_supported: this.knobs.pkce,
        capabilities: ['launch-ehr', 'launch-standalone', 'client-public'],
      });
      return;
    }
    if (url.pathname === '/v/r4/auth/authorize') {
      this.#authorize(url, response);
      return;
    }
    if (url.pathname === '/v/r4/auth/token') {
      await this.#hang('token');
      this.#token(fields, response);
      return;
    }
    const [, path] = /^\/v\/r4\/(?:sim\/[\w-]+\/)?fhir(.*)$/.exec(url.pathname) ?? [];
    if (path !== undefined) {
      this.#records(path, fields, auth, response);
      return;
    }
    response.writeHead(404).end();
  }

  #json(response: ServerResponse, status: number, body: unknown) {
    response.setHeader('content-type', 'application/json; charset=utf-8');
    response.writeHead(status).end(JSON.stringify(body));
  }

  #authorize(url: URL, response: ServerResponse) {
    const q = (key: string) => url.searchParams.get(key) ?? '',
      base = `${this.origin}/v/r4/`;
    const wrong = [
      q('response_type') !== 'code' && 'response_type',
      !q('client_id') && 'client_id',
      !q('redirect_uri').startsWith('http://localhost:') && 'redirect_uri',
      !(q('aud').startsWith(base) && q('aud').endsWith('/fhir')) && 'aud',
      q('state').length < 22 && 'state',
      q('code_challenge_method') !== 'S256' && 'code_challenge_method',
      !/^[\w-]{43}$/.test(q('code_challenge')) && 'code_challenge',
      !q('scope') && 'scope',
    ].filter((x) => x !== false);
    const page = (status: number, html: string) => {
      response.setHeader('content-type', 'text/html; charset=utf-8');
      response
        .writeHead(status)
        .end(`<!doctype html><html lang="en"><title>Stand-in</title>${html}`);
    };
    if (wrong.length > 0) {
      this.refused.push(`authorize: ${wrong.join(', ')}`);
      page(400, `<h1>Refused: ${wrong.join(', ')}</h1>`);
      return;
    }
    // Opened from a chart, the launch code says who. By itself, a page asks.
    const patient = q('launch') || q('pick');
    if (!isPatient(patient)) {
      const pick = Object.keys(OWN).map((who) => {
        const next = new URL(url);
        next.searchParams.set('pick', who);
        return `<li><a href="${next.href.replaceAll('&', '&amp;')}">${who}</a>`;
      });
      page(200, `<h1>Pick a patient</h1><ul>${pick.join('')}</ul>`);
      return;
    }
    const code = random();
    this.#codes.set(code, {
      challenge: q('code_challenge'),
      client: q('client_id'),
      back: q('redirect_uri'),
      scope: q('scope'),
      patient,
    });
    const back = new URL(q('redirect_uri'));
    back.searchParams.set('code', code);
    back.searchParams.set('state', q('state'));
    response.writeHead(302, { location: back.href }).end();
  }

  #token(fields: Readonly<Record<string, string>>, response: ServerResponse) {
    const code = fields.code ?? '',
      launch = this.#codes.get(code);
    // A code works once, also when the rest is wrong.
    this.#codes.delete(code);
    const answer = createHash('sha256')
      .update(fields.code_verifier ?? '')
      .digest('base64url');
    const wrong = [
      fields.grant_type !== 'authorization_code' && 'grant_type',
      !launch && 'code',
      launch && launch.challenge !== answer && 'code_verifier',
      launch && launch.client !== fields.client_id && 'client_id',
      launch && launch.back !== fields.redirect_uri && 'redirect_uri',
    ].filter((x) => typeof x === 'string');
    if (!launch || wrong.length > 0) {
      this.refused.push(`token: ${wrong.join(', ')}`);
      this.#json(response, 400, { error: 'invalid_grant', error_description: 'No' });
      return;
    }
    const pass = random();
    this.#passes.set(pass, launch.patient);
    this.passes.push(pass);
    this.#json(response, 200, {
      access_token: pass,
      token_type: 'Bearer',
      expires_in: this.knobs.seconds,
      scope: this.knobs.grant(launch.scope),
      patient: launch.patient,
      need_patient_banner: true,
    });
  }

  #records(
    path: string,
    fields: Readonly<Record<string, string>>,
    auth: string | undefined,
    response: ServerResponse,
  ) {
    const patient = this.#passes.get(auth?.replace('Bearer ', '') ?? '');
    if (!patient) return void response.writeHead(401).end('Unauthorized');
    const type = path.split('/')[1] ?? '',
      fail = this.knobs.fail.get(type);
    if (fail !== undefined && this.knobs.times-- > 0)
      return fail === 'hang up' ? void response.destroy() : void response.writeHead(fail).end('No');

    if (type === 'Patient') {
      const who = OWN[patient].find((r) => r.type === 'Patient')?.raw;
      if (path !== `/Patient/${patient}`) return void response.writeHead(404).end();
      this.#json(response, 200, { ...who, ...this.knobs.person });
      return;
    }
    const kept = this.#pages.get(fields._getpages ?? '');
    if (kept) {
      this.#page(response, kept);
      return;
    }
    if (fields.patient !== patient) {
      this.#page(response, []);
      return;
    }
    const category = fields.category?.split('|').at(-1);
    const other = this.knobs.records.get(type);
    const found = other
      ? other.filter((r) => category === undefined || JSON.stringify(r).includes(category))
      : OWN[patient]
          .filter((r) => r.type === type && (category === undefined || r.tag === category))
          .map((r): unknown => r.raw);
    this.#page(response, [
      ...found,
      ...this.knobs.extra.filter((x) => x.type === type).map((x) => x.raw),
    ]);
  }

  #page(response: ServerResponse, records: readonly unknown[]) {
    const now = records.slice(0, this.knobs.pageSize),
      later = records.slice(this.knobs.pageSize),
      link: { relation: string; url: string }[] = [];
    if (later.length > 0) {
      const id = random();
      this.#pages.set(id, later);
      const url = this.knobs.next ?? `${this.origin}/v/r4/fhir?_getpages=${id}`;
      link.push({ relation: 'next', url });
    }
    this.#json(response, 200, {
      resourceType: 'Bundle',
      type: 'searchset',
      link,
      entry: now.map((resource) => ({ resource, search: { mode: 'match' } })),
    });
  }
}
