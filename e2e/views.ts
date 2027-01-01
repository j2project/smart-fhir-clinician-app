import type { Page } from '@playwright/test';

/** Every screen and state a person can meet. The accessibility, layout and picture scripts all use this list. */
export interface View {
  name: string;
  path: string;
  go?: (page: Page) => Promise<void>;
}

/** Waits until this text is on the page, so nothing is measured before it’s drawn. */
const seen = (text: string) => (page: Page) => page.getByText(text).first().waitFor();

export async function openEveryList(page: Page) {
  await seen('Metformin 500 mg tablet')(page);
  const closed = page.locator('main details:not([open]) > summary');
  // Each click opens one, so the first closed one is always another one.
  while (await closed.count()) await closed.first().click();
}

const own = (who: string, what: string) => `/#/own/${who}/${what}`;
const from = (query: Record<string, string>) => `/?${new URLSearchParams(query).toString()}`;

export const VIEWS: readonly View[] = [
  { name: 'Chart', path: '/', go: seen('Metformin 500 mg tablet') },
  { name: 'Chart, every list open', path: '/', go: openEveryList },
  // The seven cases of a panel. “Found” is the first view above.
  {
    name: 'Chart, medicines not allowed',
    path: own('ines', 'no-medicines'),
    go: seen('There may be medicine orders.'),
  },
  {
    name: 'Chart, allergies not allowed',
    path: own('ines', 'no-allergies'),
    go: seen('There may be allergy records.'),
  },
  {
    name: 'Asked and allowed',
    path: own('ines', 'narrower'),
    go: seen('Only a part was allowed: the problem list.'),
  },
  {
    name: 'Chart, nothing on file',
    path: own('walter', 'everything'),
    go: seen('Nothing on file'),
  },
  {
    name: 'Chart, everything left out',
    path: own('dalia', 'everything'),
    go: seen('3 records, none could be used'),
  },
  {
    name: 'Chart, still reading',
    path: own('ines', 'waiting'),
    go: seen('Reading medicine orders'),
  },
  {
    name: 'Chart, server stopped answering',
    path: own('ines', 'no-answer'),
    go: seen('The record system doesn’t answer'),
  },
  {
    name: 'Chart, sign-in ran out',
    path: own('ines', 'ran-out'),
    go: seen('What you see was read'),
  },
  {
    name: 'Server not on the list',
    path: from({ iss: 'https://records.example.com/fhir', launch: 'abc' }),
    go: seen('Nothing was sent to this one.'),
  },
  {
    name: 'Sign-in came back with an error',
    path: from({ error: 'access_denied', state: 'abc' }),
    go: seen('Nothing was read.'),
  },
  {
    name: 'Answer of another sign-in',
    path: from({ code: 'abc', state: 'abc' }),
    go: seen('This answer belongs to another sign-in'),
  },
  { name: 'No page', path: '/#/somewhere', go: seen('There is no page at this address') },
  {
    // Last, because this tab then remembers a visit.
    name: 'Tab after a visit',
    path: '/',
    go: async (page) => {
      await page.evaluate(() =>
        sessionStorage.setItem('smart-fhir-clinician-app', '{"over":"ranOut","way":"alone"}'),
      );
      await page.reload();
      await seen('The sign-in ran out')(page);
    },
  },
];
