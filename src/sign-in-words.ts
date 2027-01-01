/** What the page says when a sign-in didn’t happen or ran out, and the way back. */
import type { Refusal, Way } from './smart/session';
import type { Said } from './words';

/** The known codes, in our own words. The server’s own text could come from anybody who sends a link. */
const ERRORS = new Map([
  ['access_denied', 'The sign-in was cancelled, or the record system said no.'],
  ['invalid_scope', 'The record system doesn’t offer the permissions this app asks for.'],
  ['unauthorized_client', 'The record system doesn’t know this app.'],
  ['invalid_client', 'The record system doesn’t know this app.'],
  ['invalid_request', 'The record system didn’t accept the request. The launch may be too old.'],
  ['server_error', 'The record system had a problem of its own.'],
  ['temporarily_unavailable', 'The record system is busy at the moment.'],
]);

const FROM_CHART = 'Go back to the patient’s chart and open the app from there again.';

/** Opened by itself, there is no chart to go back to. Only some tabs know how they were opened. */
const back = (way: Way | null) =>
  way === 'chart'
    ? FROM_CHART
    : way === 'alone'
      ? 'Sign in again to pick a patient.'
      : 'If you came from a patient’s chart, open the app from there again. If not, sign in again.';

export const wayBack = (way: Way) =>
  way === 'chart'
    ? 'Open the app from the patient’s chart again. The launch code worked only once.'
    : 'Sign in again to read the records as they are now.';

/** Whether a new sign-in can help, and can start here. From a chart it starts there. */
export function canSignInAgain(r: Refusal): boolean {
  if (r.way === 'chart' || r.is === 'unknownServer' || r.is === 'noLaunchCode') return false;
  // After this one the page has to be loaded again first.
  if (r.is === 'notStarted') return false;
  return r.is !== 'settings' || r.why === 'noAnswer';
}

export function refusalWords(r: Refusal): Said {
  switch (r.is) {
    case 'unknownServer':
      return {
        title: 'This record system isn’t on the list',
        text: 'The app only talks to record systems it knows. Nothing was sent to this one.',
      };
    case 'noLaunchCode':
      return {
        title: 'The launch code is missing',
        text: `The record system opened the app without saying for which patient. ${FROM_CHART}`,
      };
    case 'settings':
      return {
        title: {
          noAnswer: 'The record system doesn’t answer',
          noPkce: 'The sign-in of this record system isn’t safe enough',
          noSignIn: 'The record system doesn’t say where to sign in',
        }[r.why],
        text: {
          noAnswer: 'Its settings couldn’t be read, so nobody was signed in. Try again later.',
          noPkce:
            'It doesn’t offer PKCE with S256. Without that, somebody else could use the answer of the sign-in. The app stops here.',
          noSignIn:
            'Its settings name no address for that, or one that isn’t its own. The app stops here.',
        }[r.why],
      };
    case 'notStarted':
      return {
        title: 'The sign-in couldn’t be started',
        text: 'The record system may have stopped answering, or your browser blocks storage for this page. The app needs it until the sign-in is done. Load this page again, then try once more.',
      };
    case 'signInError':
      return {
        title: 'The sign-in didn’t work',
        text: `${ERRORS.get(r.code) ?? 'The record system sent an error this app doesn’t know.'} Nothing was read. ${back(r.way)}`,
      };
    case 'wrongState':
      return {
        title: 'This answer belongs to another sign-in',
        text: `It isn’t the one this tab was waiting for, so the app didn’t use it. ${back(r.way)}`,
      };
    case 'noPass':
      return {
        title: 'The sign-in couldn’t be finished',
        text: `${r.why === 'noAnswer' ? 'The record system didn’t answer the last step within ten seconds.' : 'The last step didn’t work.'} Nothing was read. ${back(r.way)}`,
      };
    case 'noPatient':
      return {
        title: 'No patient was named',
        text: `The sign-in worked, but the record system didn’t say whose chart to open. Nothing was read. ${back(r.way)}`,
      };
    case 'noPermissions':
      return {
        title: 'The record system didn’t say what it allows',
        text: 'Without that the app can’t know what it may read, so it read nothing.',
      };
    case 'patientNotAllowed':
      return {
        title: {
          missing: 'The app may not read who the patient is',
          unusable: 'The app can’t use its permission to read who the patient is',
        }[r.why],
        text: 'Without a name at the top, nobody can be sure whose chart this is. So the app stops here and read nothing.',
      };
    case 'unfinished':
      return {
        title: 'The sign-in wasn’t finished',
        text: `No chart is open in this tab. ${back(r.way)}`,
      };
    case 'ranOut':
      return { title: 'The sign-in ran out', text: r.way ? wayBack(r.way) : back(null) };
  }
}
