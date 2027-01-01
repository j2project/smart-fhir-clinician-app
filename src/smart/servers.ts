/** The record servers this app may talk to. Any other address is refused before a request leaves the page. */

export interface RecordServer {
  readonly id: string;
  readonly base: string;
  /** The sign-in and the pass have to come from here too. */
  readonly origin: string;
  /** A made-up name. A page has no secret: everybody can read its code. */
  readonly clientId: string;
}

export const PRACTICE_ORIGIN = 'https://launch.smarthealthit.org';

/** Only the build for the browser tests replaces this, see vite.config.ts. In a public build it’s an empty text. */
declare const __STAND_IN__: string;
const standIn = typeof __STAND_IN__ === 'string' ? __STAND_IN__ : '';
const origin = standIn || PRACTICE_ORIGIN;

/**
 * The practice server wants its settings in the address when nobody opened a chart there.
 * These say: a clinician signs in, picks a patient from a list and confirms. PKCE is always checked.
 */
export const ALONE_SETTINGS = 'WzIsIiIsIiIsIkFVVE8iLDEsMCwwLCIiLCIiLCIiLCIiLCIiLCIiLCIiLDAsMV0';

const clientId = 'smart-fhir-clinician-app-demo';

/** Opened from a chart, and opened by itself. */
export const FROM_CHART: RecordServer = {
  id: 'from-chart',
  base: `${origin}/v/r4/fhir`,
  origin,
  clientId,
};
export const ALONE: RecordServer = {
  id: 'alone',
  base: `${origin}/v/r4/sim/${ALONE_SETTINGS}/fhir`,
  origin,
  clientId,
};
const SERVERS: readonly RecordServer[] = [FROM_CHART, ALONE];

/** Whole addresses are compared, never the beginning. A slash at the end is the only difference that’s forgiven. */
export const onTheList = (address: string): RecordServer | null =>
  SERVERS.find((s) => address === s.base || address === `${s.base}/`) ?? null;

export const serverById = (id: string): RecordServer | null =>
  SERVERS.find((s) => s.id === id) ?? null;
