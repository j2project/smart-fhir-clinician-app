/** What both sources of records have in common. The check, the rules and the screens never learn which one is there. */
import type { Rest, Trouble, Wait } from '../domain';
import type { Filter, Granted, RecordType } from '../permissions';

export interface Question {
  readonly type: Exclude<RecordType, 'Patient'>;
  readonly category?: 'vital-signs' | 'laboratory';
  /** Newest first, in the server’s own words. Null where the order comes from the app’s rules. */
  readonly sort: string | null;
  /** The limits of a narrower permission. The search has to repeat them. */
  readonly only: Filter | null;
}

export type Reply<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly trouble: Trouble };

/** Raw records, as they came. Nothing outside src/records may look at them. */
export interface Batch {
  readonly records: readonly unknown[];
  readonly rest: Rest;
}

export interface Listener {
  readonly signal: AbortSignal;
  /** Called when a second try has to wait, so the screen can say so. */
  readonly waiting: (wait: Wait | null) => void;
}

export interface Source {
  readonly kind: 'practice' | 'own';
  /** Whose records these are, and at which address. Each record is compared with both. */
  readonly who: { readonly patient: string; readonly base: string };
  readonly granted: Granted;
  patient(listen: Listener): Promise<Reply<unknown>>;
  search(question: Question, listen: Listener): Promise<Reply<Batch>>;
}
