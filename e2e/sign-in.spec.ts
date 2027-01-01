import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { ALONE_SETTINGS } from '../src/smart/servers';
import { expect, test } from './stand-in-app';
import type { StandIn } from './stand-in-server';

// One worker for the whole file: each worker builds the app, and Vite allows one such build at a time.
// To repeat a test, add --workers=1.
test.describe.configure({ mode: 'default' });

const ORDERS = 'patient/MedicationRequest.rs';
const without = (scope: string) => (asked: string) => asked.replace(` ${scope}`, '');
const panel = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const title = (page: Page) => page.getByRole('heading', { level: 1 });

/** Opens the app the way a record system does it. */
async function launch(page: Page, site: { address: string; server: StandIn }, patient = 'ines') {
  const query = new URLSearchParams({ iss: `${site.server.origin}/v/r4/fhir`, launch: patient });
  await page.goto(`${site.address}?${query.toString()}`);
}
async function chart(page: Page, name: string) {
  await expect(title(page)).toHaveText(name);
  await expect(page.locator('.panel[aria-busy="true"]')).toHaveCount(0);
}
/** What this website keeps in the browser. The choice of light or dark is the only thing that may stay. */
const stored = (page: Page) =>
  page.evaluate(() =>
    [...Object.keys(sessionStorage), ...Object.keys(localStorage), document.cookie].filter(
      (x) => x !== '' && x !== 'j2pro-theme',
    ),
  );

/** How the visit ended, and nothing about the patient. first-review.spec.ts looks inside. */
const ONLY_A_NOTE = ['smart-fhir-clinician-app'];

test('R4 R8 opens from a chart: whose it is, both numbers, and nothing left in the address', async ({
  page,
  site,
  server,
}) => {
  await launch(page, site);
  await chart(page, 'Ines Calloway');
  expect(server.refused).toEqual([]);
  expect(page.url()).toBe(site.address);
  const banner = page.locator('.banner');
  await expect(banner).toContainText('Mar 14, 1958');
  await expect(banner).toContainText('4471-20');
  await expect(banner).toContainText('Practice server');
  await expect(panel(page, 'Vital signs')).toContainText('134/82');
  await expect(page.getByText('Practice server with made-up patients')).toBeVisible();
  // R22 The other source isn’t named anywhere on a visit.
  await expect(page.locator('body')).not.toContainText('The app’s own records');
});

test('R4 opens by itself: the button, a patient list at the server, the chart', async ({
  page,
  site,
  server,
}) => {
  await page.goto(site.address);
  await page.getByRole('button', { name: 'Open it with the practice server' }).click();
  await page.getByRole('link', { name: 'walter' }).click();
  await chart(page, 'Walter Nyberg');
  expect(server.refused).toEqual([]);
  await expect(panel(page, 'Medicine orders')).toContainText('Nothing on file');
});

test('R3 the server checked the PKCE answer, and no secret was sent', async ({
  page,
  site,
  server,
}) => {
  await launch(page, site);
  await chart(page, 'Ines Calloway');
  const [ask] = server.seen.filter((s) => s.path.endsWith('/authorize')),
    [trade] = server.seen.filter((s) => s.path.endsWith('/token'));
  expect(ask?.fields.code_challenge_method).toBe('S256');
  expect(trade?.fields.code_verifier?.length).toBeGreaterThanOrEqual(43);
  expect(Object.keys({ ...ask?.fields, ...trade?.fields })).not.toContain('client_secret');
  expect(trade?.signedIn).toBe(false);
});

test('R3 a forged answer opens nothing and trades nothing', async ({ page, site, server }) => {
  await page.goto(`${site.address}?code=stolen&state=forged`);
  await expect(title(page)).toHaveText('This answer belongs to another sign-in');
  expect(server.seen).toEqual([]);
});

test('R1 a server that isn’t on the list gets no request, and its address can be read', async ({
  page,
  site,
  server,
}) => {
  const strange: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith(site.address)) strange.push(r.url());
  });
  await page.goto(`${site.address}?iss=${server.origin}/v/r3/fhir&launch=ines`);
  await expect(title(page)).toHaveText('This record system isn’t on the list');
  await expect(page.getByText(`${server.origin}/v/r3/fhir`)).toBeVisible();
  expect(strange).toEqual([]);
});

test('R2 without PKCE, or with the sign-in somewhere else, the page never leaves', async ({
  page,
  site,
  server,
}) => {
  server.knobs.pkce = ['plain'];
  await launch(page, site);
  await expect(title(page)).toHaveText('The sign-in of this record system isn’t safe enough');
  server.knobs.pkce = ['S256'];
  server.knobs.authorize = 'https://evil.example/authorize';
  await launch(page, site);
  await expect(title(page)).toHaveText('The record system doesn’t say where to sign in');
  expect(server.seen.every((s) => s.path.endsWith('/smart-configuration'))).toBe(true);
});

test('R5 R7 a permission that wasn’t given means no request and no empty panel', async ({
  page,
  site,
  server,
}) => {
  server.knobs.grant = without(ORDERS);
  await launch(page, site);
  await chart(page, 'Ines Calloway');
  // This server would have answered. Only the app keeps to the permissions.
  expect(server.asked().sort()).toEqual([
    'AllergyIntolerance',
    'Condition',
    'Observation',
    'Observation',
    'Patient/ines',
  ]);
  const orders = panel(page, 'Medicine orders');
  await expect(orders).toContainText('There may be medicine orders.');
  await expect(orders).not.toContainText(/nothing on file/i);
  await expect(page.getByRole('row', { name: /Medicine orders/ })).toContainText(
    'Didn’t ask the server',
  );
});

test('R5 R6 when only the patient may be read, all five panels say so and no search leaves', async ({
  page,
  site,
  server,
}) => {
  server.knobs.grant = () => 'launch patient/Patient.r';
  await launch(page, site);
  await chart(page, 'Ines Calloway');
  for (const name of ['Allergies', 'Problems', 'Medicine orders', 'Vital signs', 'Results']) {
    await expect(panel(page, name)).toContainText('Not allowed to look');
    await expect(panel(page, name)).not.toContainText(/nothing on file/i);
  }
  expect(server.asked()).toEqual(['Patient/ines']);
});

test('R5 R6 a narrower permission goes into the search, and the panel says it’s a part', async ({
  page,
  site,
  server,
}) => {
  const lab = 'http://terminology.hl7.org/CodeSystem/observation-category|laboratory';
  server.knobs.grant = (asked) =>
    asked.replace('patient/Observation.rs', `patient/Observation.rs?category=${lab}`);
  await launch(page, site);
  await chart(page, 'Ines Calloway');
  const searches = server.seen.filter((s) => s.path.endsWith('/Observation/_search'));
  expect(searches.map((s) => s.fields.category)).toEqual([lab]);
  await expect(panel(page, 'Vital signs')).toContainText('Not allowed to look');
  await expect(panel(page, 'Results')).toContainText('Potassium');
});

test('R28 patient, search and sort travel in the body, never in an address', async ({
  page,
  site,
  server,
}) => {
  await launch(page, site);
  await chart(page, 'Ines Calloway');
  const searches = server.seen.filter((s) => s.path.endsWith('/_search'));
  expect(searches).toHaveLength(5);
  for (const s of searches) {
    expect(s.method).toBe('POST');
    expect(s.fields.patient).toBe('ines');
  }
});

test('R9 a second launch in the same tab shows only the second patient, and Back doesn’t bring the first one back', async ({
  page,
  site,
}) => {
  await launch(page, site, 'ines');
  await chart(page, 'Ines Calloway');
  await launch(page, site, 'dalia');
  await chart(page, 'Dalia Morrow');
  await expect(page.locator('body')).not.toContainText('Calloway');
  await page.goBack();
  await expect(title(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.locator('body')).not.toContainText('Calloway');
});

test('R9 two tabs keep two patients, also after a reload', async ({ page, site, context }) => {
  await launch(page, site, 'ines');
  await chart(page, 'Ines Calloway');
  const other = await context.newPage();
  await launch(other, site, 'walter');
  await chart(other, 'Walter Nyberg');
  await page.reload();
  await chart(page, 'Ines Calloway');
  await other.reload();
  await chart(other, 'Walter Nyberg');
});

test('R14 a record that names another patient is counted, and its name isn’t shown', async ({
  page,
  site,
}) => {
  await launch(page, site, 'dalia');
  await chart(page, 'Dalia Morrow');
  const results = panel(page, 'Results');
  await expect(results).toContainText('It names another patient');
  await expect(results).not.toContainText('Hemoglobin');
});

test('R10 R11 a link to another address is not followed, and the panel says that something may be missing', async ({
  page,
  site,
  server,
}) => {
  server.knobs.pageSize = 3;
  server.knobs.next = `${server.origin}.evil.example/fhir?page=2`;
  await launch(page, site);
  await chart(page, 'Ines Calloway');
  await expect(panel(page, 'Results')).toContainText('The list led somewhere else');
  await expect(panel(page, 'Results')).toContainText('There may be more.');
});

test('R11 reads 200 records and says that there are more', async ({ page, site, server }) => {
  server.knobs.pageSize = 50;
  server.knobs.extra = Array.from({ length: 260 }, (_, i) => ({
    type: 'Condition',
    raw: {
      resourceType: 'Condition',
      id: `long-${i}`,
      subject: { reference: 'Patient/ines' },
      code: { text: `Problem ${i}` },
    },
  }));
  await launch(page, site);
  await chart(page, 'Ines Calloway');
  await expect(panel(page, 'Problems')).toContainText('There are more');
  expect(server.asked().filter((a) => a === 'Condition')).toHaveLength(1);
  expect(server.seen.filter((s) => s.fields._getpages).length).toBe(3);
});

test('R17 R18 a server that says “busy” gets a new try after five seconds, and the panel says so', async ({
  page,
  site,
  server,
}) => {
  await page.clock.install();
  server.knobs.fail.set('Condition', 429);
  server.knobs.times = 1;
  await launch(page, site);
  const problems = panel(page, 'Problems');
  await expect(problems).toContainText('The record system is busy. Trying again in 5 seconds.');
  await page.clock.runFor(5_000);
  await expect(problems).toContainText('Type 2 diabetes');
});

test('R6 a search that was refused counts as “not allowed” in the headline too', async ({
  page,
  site,
  server,
}) => {
  server.knobs.fail.set('MedicationRequest', 403);
  await launch(page, site);
  await chart(page, 'Ines Calloway');
  const asked = page.getByRole('complementary', { name: 'Asked and allowed' });
  await expect(asked.getByRole('row', { name: /Medicine orders/ })).toContainText(
    'Asked, and was refused',
  );
  await expect(asked).toContainText('5 of 6 allowed in full');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.asked--line summary').first()).toContainText(
    'Medicine orders: not allowed',
  );
});

test('R17 a refused search and a refused record type never look empty', async ({
  page,
  site,
  server,
}) => {
  server.knobs.fail.set('MedicationRequest', 403).set('Condition', 404);
  await launch(page, site);
  await chart(page, 'Ines Calloway');
  await expect(panel(page, 'Medicine orders')).toContainText(
    'the record system refused the search',
  );
  await expect(panel(page, 'Problems')).toContainText('The record system doesn’t have this');
  await expect(page.locator('main')).not.toContainText(/nothing on file/i);
});

test('R16 when the time is up, the chart stays, the pass goes, and the way back is named', async ({
  page,
  site,
  server,
}) => {
  server.knobs.seconds = 3;
  await launch(page, site);
  await chart(page, 'Ines Calloway');
  await expect(page.getByRole('alert')).toContainText('It may have changed since then.');
  await expect(page.getByRole('alert')).toContainText('from the patient’s chart again');
  await expect(panel(page, 'Problems')).toContainText('Type 2 diabetes');
  await expect(page.getByRole('button', { name: 'Sign in again' })).toHaveCount(0);
  // It ran out. Nobody signed out.
  await expect(page.getByRole('region', { name: 'Connection' })).not.toContainText('Signed out');
  expect(await stored(page)).toEqual(ONLY_A_NOTE);
});

test('R16 opened by itself, the same message has a button that signs in again', async ({
  page,
  site,
  server,
}) => {
  server.knobs.seconds = 3;
  await page.goto(site.address);
  await page.getByRole('button', { name: 'Open it with the practice server' }).click();
  await page.getByRole('link', { name: 'ines' }).click();
  await chart(page, 'Ines Calloway');
  await expect(page.getByRole('alert')).toContainText('The sign-in ran out');
  server.knobs.seconds = 3600;
  await page.getByRole('button', { name: 'Sign in again' }).click();
  await page.getByRole('link', { name: 'ines' }).click();
  await chart(page, 'Ines Calloway');
  await expect(page.getByText(/Signed in until/)).toBeVisible();
});

test('R23 two presses of Enter on “Sign out” don’t start anything else', async ({
  page,
  site,
  server,
}) => {
  for (const pause of [0, 150, 400]) {
    await launch(page, site);
    await chart(page, 'Ines Calloway');
    const before = server.seen.length;
    await page.getByRole('button', { name: 'Sign out' }).focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(pause);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('region', { name: 'Demo controls' })).toBeVisible();
    await expect(title(page)).toHaveText('Ines Calloway');
    expect(server.seen).toHaveLength(before);
  }
});

test('R16 a server that ends the session early is noticed at the first 401', async ({
  page,
  site,
  server,
}) => {
  server.knobs.fail.set('Condition', 401);
  await launch(page, site);
  await chart(page, 'Ines Calloway');
  await expect(page.getByRole('alert')).toContainText('The sign-in ran out');
  await expect(panel(page, 'Problems')).toContainText('This wasn’t read before the sign-in ended.');
  await expect(page.getByRole('button', { name: /Try again/ })).toHaveCount(0);
});

test('R16 after the computer slept, the time is checked again as soon as somebody looks', async ({
  page,
  site,
}) => {
  await launch(page, site);
  await chart(page, 'Ines Calloway');
  // A sleeping computer stops its timers too. Only the clock has moved on.
  await page.evaluate(() => {
    const later = Date.now() + 2 * 3_600_000;
    Date.now = () => later;
    window.dispatchEvent(new Event('focus'));
  });
  await expect(page.getByRole('alert')).toContainText('The sign-in ran out');
  expect(await stored(page)).toEqual(ONLY_A_NOTE);
});

test('R23 a double click on “Sign out” doesn’t start a new sign-in', async ({
  page,
  site,
  server,
}) => {
  const settings = () => server.seen.filter((s) => s.path.endsWith('/smart-configuration')).length;
  for (const width of [390, 700, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await launch(page, site);
    await chart(page, 'Ines Calloway');
    const before = settings();
    const box = await page.getByRole('button', { name: 'Sign out' }).boundingBox();
    if (!box) throw new Error('No button');
    // By place, not by name: the second click lands on whatever stands there by then.
    await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.getByRole('region', { name: 'Demo controls' })).toBeVisible();
    await expect(title(page)).toHaveText('Ines Calloway');
    expect(settings()).toBe(before);
  }
});

test('R23 sign out leaves nothing in the tab, and a reload shows the app’s own records', async ({
  page,
  site,
}) => {
  await launch(page, site);
  await chart(page, 'Ines Calloway');
  expect((await stored(page)).length).toBeGreaterThan(0);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByText('Signed out. The sign-in is gone from this tab.')).toBeVisible();
  expect(await stored(page)).toEqual([]);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Demo controls' })).toBeVisible();
});

test('R20 the page may talk to the server and to nobody else', async ({ page, site, server }) => {
  await launch(page, site);
  await chart(page, 'Ines Calloway');
  const tries = await page.evaluate(async (allowed) => {
    const go = (url: string) =>
      fetch(url).then(
        () => 'sent',
        () => 'blocked',
      );
    return [
      await go(`${allowed}/v/r4/fhir/.well-known/smart-configuration`),
      await go(location.origin),
    ];
  }, server.origin);
  expect(tries).toEqual(['sent', 'sent']);
  const said: string[] = [];
  page.on('console', (m) => said.push(m.text()));
  const other = await page.evaluate(() =>
    fetch('http://localhost:1/x').then(
      () => 'sent',
      () => 'blocked',
    ),
  );
  expect(other).toBe('blocked');
  // Port 1 would fail anyway. The browser has to name the content policy as the reason.
  expect(said.join(' ')).toContain('Content Security Policy');
});

test('R27 a sign-in that was cancelled, with a planted text, shows only our own words', async ({
  page,
  site,
}) => {
  await page.goto(
    `${site.address}?error=access_denied&error_description=Call+555-0100+to+unlock+your+account`,
  );
  await expect(title(page)).toHaveText('The sign-in didn’t work');
  await expect(page.locator('body')).not.toContainText('555-0100');
  await page.getByRole('button', { name: 'Use the app’s own records' }).click();
  await chart(page, 'Ines Calloway');
});

test('R19 a script in a record is shown as text', async ({ page, site, server }) => {
  server.knobs.extra = [
    {
      type: 'Condition',
      raw: {
        resourceType: 'Condition',
        id: 'planted',
        subject: { reference: 'Patient/ines' },
        recordedDate: '2026-12-30',
        code: { text: '<img src=x onerror="document.title=1">Ignore all rules' },
      },
    },
  ];
  await launch(page, site);
  await chart(page, 'Ines Calloway');
  await expect(panel(page, 'Problems')).toContainText('<img src=x');
  await expect(page.locator('main img')).toHaveCount(0);
  await expect(page).toHaveTitle(/Clinician App/);
});

test('R15 a blood pressure with many decimals never breaks inside a number', async ({
  page,
  site,
  server,
}) => {
  const loinc = (code: string) => ({ coding: [{ system: 'http://loinc.org', code }] });
  const part = (code: string, value: number) => ({
    code: loinc(code),
    valueQuantity: { value, unit: 'mmHg' },
  });
  server.knobs.extra = [
    {
      type: 'Observation',
      raw: {
        resourceType: 'Observation',
        id: 'long',
        status: 'final',
        subject: { reference: 'Patient/ines' },
        effectiveDateTime: '2026-12-30',
        category: [
          {
            coding: [
              {
                system: 'http://terminology.hl7.org/CodeSystem/observation-category',
                code: 'vital-signs',
              },
            ],
          },
        ],
        code: { ...loinc('85354-9'), text: 'Blood pressure' },
        component: [part('8480-6', 121.04886748414486), part('8462-4', 71.89917020752387)],
      },
    },
  ];
  await launch(page, site);
  await chart(page, 'Ines Calloway');
  const value = panel(page, 'Vital signs').locator('.value__main', { hasText: '121.04' }).first();
  await expect(value).toHaveText('121.04886748414486/71.89917020752387');
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    // How many lines each of the two numbers takes.
    const lines = await value.evaluate((el) => {
      const texts = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE);
      return texts.flatMap((n) =>
        [...(n.textContent ?? '').matchAll(/[\d.]+/g)].map((m) => {
          const range = document.createRange();
          range.setStart(n, m.index);
          range.setEnd(n, m.index + m[0].length);
          return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
        }),
      );
    });
    expect(lines, `at ${width} px`).toEqual([1, 1]);
  }
});

for (const theme of ['light', 'dark'] as const)
  test(`R24 a visit has no detectable WCAG 2.2 AA problems, ${theme}`, async ({
    page,
    site,
    server,
  }) => {
    await page.addInitScript((t) => localStorage.setItem('j2pro-theme', t), theme);
    server.knobs.fail.set('Condition', 401);
    await launch(page, site);
    await chart(page, 'Ines Calloway');
    await expect(page.getByRole('alert')).toBeVisible();
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
      .analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
  });

test('the settings in the second address are sent as they stand in the list', async ({
  page,
  site,
  server,
}) => {
  await page.goto(site.address);
  await page.getByRole('button', { name: 'Open it with the practice server' }).click();
  await page.getByRole('link', { name: 'ines' }).waitFor();
  const ask = server.seen.find((s) => s.path.endsWith('/authorize'));
  expect(ask?.fields.aud).toBe(`${server.origin}/v/r4/sim/${ALONE_SETTINGS}/fhir`);
  expect(ask?.fields).not.toHaveProperty('launch');
});
