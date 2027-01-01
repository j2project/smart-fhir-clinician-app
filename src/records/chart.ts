/** Reads one chart: first the patient, then each panel the permissions allow. A panel nobody may read is never asked for. */
import { RULES } from '../counts';
import { BY_DATE, BY_RISK, PANELS, failedPanel, toPanel } from '../domain';
import type {
  Panel,
  PanelKey,
  Panels,
  Patient,
  Read,
  Records,
  Rest,
  Sorting,
  Trouble,
  Wait,
} from '../domain';
import { ASKED, accessTo } from '../permissions';
import type { Granted } from '../permissions';
import { checkAllergies, checkMeasures, checkOrders, checkPatient, checkProblems } from './check';
import type { Checked, Who } from './check';
import type { Question, Source } from './source';

export interface Chart {
  readonly patient:
    | { readonly is: 'reading'; readonly wait: Wait | null }
    | { readonly is: 'read'; readonly who: Patient }
    | { readonly is: 'failed'; readonly trouble: Trouble };
  readonly panels: Panels;
  /** When the reading began. What was read is at least this fresh. */
  readonly readAt: number | null;
}

const READING = { is: 'reading', wait: null } as const;

/** Panels without a permission say so from the first moment. They never look as if something were on its way. */
export function emptyChart(granted: Granted): Chart {
  const first = <K extends PanelKey>(k: K): Panel<Records[K]> => {
    const access = accessTo(k, granted);
    return access.is === 'none' ? { is: 'notAllowed', why: access.why } : READING;
  };
  return {
    patient: READING,
    panels: {
      allergies: first('allergies'),
      problems: first('problems'),
      orders: first('orders'),
      vitals: first('vitals'),
      results: first('results'),
    },
    readAt: null,
  };
}

interface Kind<T> {
  readonly sort: string | null;
  readonly check: (raw: readonly unknown[], who: Who) => Checked<T>;
  readonly order: Sorting<T>;
}

const KINDS: { readonly [K in PanelKey]: Kind<Records[K]> } = {
  allergies: { sort: null, check: checkAllergies, order: BY_RISK },
  problems: { sort: '-recorded-date', check: checkProblems, order: BY_DATE },
  orders: { sort: '-authoredon', check: checkOrders, order: BY_DATE },
  vitals: { sort: '-date', check: checkMeasures, order: BY_DATE },
  results: { sort: '-date', check: checkMeasures, order: BY_DATE },
};

const worse = (a: Rest, b: Rest): Rest => (a.is === 'cut' || b.is === 'none' ? a : b);

const idOf = (raw: unknown) =>
  typeof raw === 'object' && raw !== null && 'id' in raw && typeof raw.id === 'string'
    ? raw.id
    : null;

type Change = (change: (c: Chart) => Chart) => void;

async function readPanel<K extends PanelKey>(
  key: K,
  source: Source,
  signal: AbortSignal,
  waiting: (wait: Wait | null) => void,
): Promise<Panel<Records[K]>> {
  const kind: Kind<Records[K]> = KINDS[key],
    rule: (typeof RULES)[K] = RULES[key],
    access = accessTo(key, source.granted),
    allowed = source.granted.get(key),
    asked = ASKED.find((a) => a.part === key);
  if (access.is === 'none') return { is: 'notAllowed', why: access.why };
  if (!allowed || !asked || asked.type === 'Patient') return { is: 'notAllowed', why: 'missing' };
  const raw: unknown[] = [],
    seen = new Set<string>();
  let rest: Rest = { is: 'none' };
  // One search for each narrower permission. Together they never ask for more than was allowed.
  for (const only of allowed.is === 'all' ? [null] : allowed.filters) {
    const question: Question = {
      type: asked.type,
      ...(asked.category ? { category: asked.category } : {}),
      sort: kind.sort,
      only,
    };
    const reply = await source.search(question, { signal, waiting });
    if (!reply.ok) {
      if (raw.length === 0) return failedPanel(reply.trouble);
      rest = { is: 'cut', trouble: reply.trouble };
      break;
    }
    // A record that fits two permissions comes twice, and counts once.
    for (const r of reply.value.records) {
      const id = idOf(r);
      if (id === null || !seen.has(id)) raw.push(r);
      if (id !== null) seen.add(id);
    }
    rest = worse(rest, reply.value.rest);
  }
  const read: Read<Records[K]> = { ...kind.check(raw, source.who), rest };
  return toPanel(read, access, rule, kind.order);
}

/** Reads one panel, and says so while it waits. It’s also what “Try again” does. */
export async function readAgain(
  key: PanelKey,
  source: Source,
  change: Change,
  signal: AbortSignal,
): Promise<void> {
  const put = (panel: Panel<Records[PanelKey]>) => {
    // An old answer must not replace a newer chart.
    if (!signal.aborted) change((c) => ({ ...c, panels: { ...c.panels, [key]: panel } }));
  };
  put(READING);
  put(await readPanel(key, source, signal, (wait) => put({ is: 'reading', wait })));
}

export async function readChart(
  source: Source,
  change: Change,
  signal: AbortSignal,
  now: () => number = Date.now,
): Promise<void> {
  const readAt = now();
  const set = (patient: Chart['patient']) => {
    if (!signal.aborted) change((c) => ({ ...c, patient, readAt }));
  };
  const reply = await source.patient({
    signal,
    waiting: (wait) => set({ is: 'reading', wait }),
  });
  if (!reply.ok) {
    set({ is: 'failed', trouble: reply.trouble });
    return;
  }
  // No record is asked for, or shown, before it’s clear whose chart this is.
  const who = checkPatient(reply.value, source.who);
  if (typeof who === 'string') {
    set({ is: 'failed', trouble: { is: who } });
    return;
  }
  set({ is: 'read', who });
  await Promise.all(
    PANELS.filter((k) => accessTo(k, source.granted).is !== 'none').map((k) =>
      readAgain(k, source, change, signal),
    ),
  );
}

/** Whether the server said that the sign-in is over. */
export function saidSignedOut({ patient, panels }: Chart): boolean {
  const over = (t: Trouble) => t.is === 'signedOut';
  return (
    (patient.is === 'failed' && over(patient.trouble)) ||
    PANELS.some((k) => {
      const p = panels[k];
      if (p.is === 'failed') return over(p.trouble);
      return 'rest' in p && p.rest.is === 'cut' && over(p.rest.trouble);
    })
  );
}
