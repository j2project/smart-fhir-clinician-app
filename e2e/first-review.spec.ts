/** What the first independent review found, as whole tasks in the browser. The single rules are in test/first-review.test.ts. */
import { chromium } from '@playwright/test';
import type { ConsoleMessage, Page } from '@playwright/test';
import { expect, test } from './stand-in-app';
import type { StandIn } from './stand-in-server';

test.describe.configure({ mode: 'default' });

interface Site {
  address: string;
  server: StandIn;
}
const panel = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const OWN = 'Use the app’s own records';

const launch = (page: Page, site: Site, patient = 'ines') =>
  page.goto(
    `${site.address}?${new URLSearchParams({ iss: `${site.server.origin}/v/r4/fhir`, launch: patient }).toString()}`,
  );
async function chart(page: Page, name = 'Ines Calloway') {
  await expect(title(page)).toHaveText(name);
  await expect(page.locator('.panel[aria-busy="true"]')).toHaveCount(0);
}
const openAlone = (page: Page) =>
  page.getByRole('button', { name: 'Open it with the practice server' }).click();

const TERMS = 'http://terminology.hl7.org/CodeSystem';
const code = (system: string, value: string, text?: string) => ({
  coding: [{ system, code: value }],
  ...(text === undefined ? {} : { text }),
});
const loinc = (value: string, text: string) => code('http://loinc.org', value, text);
const allergy = (id: string, x: object) => ({
  resourceType: 'AllergyIntolerance',
  id,
  patient: { reference: 'Patient/ines' },
  clinicalStatus: code(`${TERMS}/allergyintolerance-clinical`, 'active'),
  recordedDate: '2025-01-01',
  ...x,
});
const measure = (id: string, category: string, x: object) => ({
  resourceType: 'Observation',
  id,
  status: 'final',
  subject: { reference: 'Patient/ines' },
  category: [code(`${TERMS}/observation-category`, category)],
  ...x,
});

test('R23 a sign-in, a reload and a sign-out write no code, pass or patient to the console', async ({
  page,
  site,
  server,
}) => {
  const heard: Promise<string>[] = [];
  const whole = async (m: ConsoleMessage) => {
    const args = await Promise.all(m.args().map((a) => a.jsonValue().catch(() => '')));
    return `${m.type()} ${m.text()} ${JSON.stringify(args)}`;
  };
  page.on('console', (m) => heard.push(whole(m)));
  await launch(page, site);
  await chart(page);
  await page.reload();
  await chart(page);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('region', { name: 'Demo controls' })).toBeVisible();
  // This one has to arrive, or the test would listen to nothing.
  await page.evaluate(() => console.debug('the test listens'));
  await expect.poll(() => heard.length).toBeGreaterThan(0);
  const said = (await Promise.all(heard)).join('\n');
  expect(said).toContain('the test listens');
  const trade = server.seen.find((s) => s.path.endsWith('/token'))?.fields ?? {};
  const secrets = [trade.code, trade.code_verifier, ...server.passes, 'ines'];
  expect(secrets).toHaveLength(4);
  for (const secret of secrets) expect(said).not.toContain(secret ?? 'missing');
});

test('R25 “no known allergies” that nobody confirmed has a mark and isn’t green', async ({
  page,
  site,
  server,
}) => {
  const none = (state?: string) =>
    allergy('none', {
      code: code('http://snomed.info/sct', '716186003'),
      ...(state
        ? { verificationStatus: code(`${TERMS}/allergyintolerance-verification`, state) }
        : {}),
    });
  const note = panel(page, 'Allergies').locator('.j-note');
  for (const [state, tone, mark] of [
    ['confirmed', 'supported', ''],
    ['unconfirmed', 'check', 'Not confirmed.'],
    [undefined, 'check', 'Not clear if it’s confirmed.'],
  ] as const) {
    server.knobs.records.set('AllergyIntolerance', [none(state)]);
    await launch(page, site);
    await chart(page);
    await expect(note).toContainText('No known allergies.');
    await expect(note).toHaveAttribute('data-tone', tone);
    await expect(note).toContainText(mark);
  }
});

test('R11 R12 R13 a newer value that was left out is named, and every part of a record is shown', async ({
  page,
  site,
  server,
}) => {
  const potassium = (id: string, value: number, x: object) =>
    measure(id, 'laboratory', {
      code: loinc('2823-3', 'Potassium'),
      valueQuantity: { value, unit: 'mmol/L' },
      ...x,
    });
  const part = (c: object, value: number, unit: string) => ({
    code: c,
    valueQuantity: { value, unit },
  });
  server.knobs.records.set('Observation', [
    potassium('old', 4.1, { effectiveDateTime: '2026-06-01' }),
    potassium('new', 6.9, { effectiveDateTime: '2026-12-30', status: 'unknown' }),
    measure('bp', 'vital-signs', {
      effectiveDateTime: '2026-12-30',
      code: loinc('85354-9', 'Blood pressure'),
      component: [
        part(loinc('8480-6', 'Systolic'), 120, 'mmHg'),
        part(loinc('8462-4', 'Diastolic'), 80, 'mmHg'),
        part(loinc('8867-4', 'Heart rate'), 141, '/min'),
        { code: loinc('2708-6', 'Oxygen') },
      ],
    }),
  ]);
  await launch(page, site);
  await chart(page);
  const results = panel(page, 'Results');
  await expect(results).toContainText('A newer one was left out');
  await expect(results).not.toContainText(/^The latest value of each kind$/);
  await results.getByText('1 left out', { exact: true }).click();
  await expect(results).toContainText('It’s not clear if it’s final. Dec 30, 2026');
  const vitals = panel(page, 'Vital signs');
  await expect(vitals).toContainText('120/80');
  await expect(vitals).toContainText('In the same record: Heart rate: 141 /min');
  await expect(vitals).toContainText('1 part left out: no value this app can read');
});

test('a reaction’s severity stands beside a low risk, and no order is claimed for the list', async ({
  page,
  site,
  server,
}) => {
  const reaction = [{ severity: 'severe', manifestation: [{ text: 'Anaphylaxis' }] }];
  server.knobs.records.set('AllergyIntolerance', [
    allergy('a', { code: { text: 'Peanut' }, criticality: 'low', reaction }),
    allergy('b', { code: { text: 'Latex' } }),
  ]);
  await launch(page, site);
  await chart(page);
  const allergies = panel(page, 'Allergies');
  await expect(allergies).toContainText('Low risk');
  await expect(allergies).toContainText('Severity of the reaction: severe');
  await expect(allergies.locator('.panel__head')).toContainText(/2 allergy records$/);
});

test('R9 a reload in the middle of a sign-in never opens the demo by itself', async ({
  page,
  site,
  server,
}) => {
  server.knobs.hang.add('token');
  await launch(page, site, 'dalia');
  await expect.poll(() => server.seen.some((s) => s.path.endsWith('/token'))).toBe(true);
  for (let i = 0; i < 2; i++) {
    await page.reload();
    await expect(title(page)).toHaveText('The sign-in wasn’t finished');
    await expect(page.locator('main')).toContainText('Go back to the patient’s chart');
    await expect(page.locator('body')).not.toContainText('Calloway');
  }
  await page.getByRole('button', { name: OWN }).click();
  await chart(page);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Demo controls' })).toBeVisible();
});

test('R9 R16 a reload after the sign-in ran out says that, and the tab keeps only a note', async ({
  page,
  site,
  server,
}) => {
  server.knobs.seconds = 2;
  await launch(page, site);
  await expect(page.getByRole('alert')).toContainText('The sign-in ran out');
  expect(await page.evaluate(() => Object.entries(sessionStorage))).toEqual([
    ['smart-fhir-clinician-app', JSON.stringify({ over: 'ranOut', way: 'chart' })],
  ]);
  await page.reload();
  await expect(title(page)).toHaveText('The sign-in ran out');
  await expect(page.locator('body')).not.toContainText('Calloway');
});

test('R9 R16 opened by itself, Back and another patient lead to a new sign-in, not to a chart', async ({
  page,
  site,
}) => {
  await page.goto(site.address);
  await openAlone(page);
  await page.getByRole('link', { name: 'walter' }).click();
  await chart(page, 'Walter Nyberg');
  await page.goBack();
  await page.getByRole('link', { name: 'dalia' }).click();
  await expect(title(page)).toHaveText('This answer belongs to another sign-in');
  await expect(page.locator('main')).not.toContainText('patient’s chart');
  await page.getByRole('button', { name: 'Sign in again' }).click();
  await page.getByRole('link', { name: 'dalia' }).click();
  await chart(page, 'Dalia Morrow');
});

test('R17 R23 the way out is there from the start, and a late answer changes nothing', async ({
  page,
  site,
  server,
}) => {
  for (const what of ['settings', 'token'] as const) {
    server.knobs.hang.add(what);
    await launch(page, site, 'dalia');
    await expect
      .poll(() =>
        server.seen.some((s) => s.path.includes(what === 'token' ? '/token' : 'smart-conf')),
      )
      .toBe(true);
    await expect(title(page)).toHaveText('Opening the practice server');
    await page.getByRole('button', { name: OWN }).click();
    await chart(page);
    const before = server.seen.length;
    server.letGo();
    await page.waitForTimeout(500);
    await expect(title(page)).toHaveText('Ines Calloway');
    await expect(page.getByRole('region', { name: 'Demo controls' })).toBeVisible();
    expect(server.seen).toHaveLength(before);
    expect(await page.evaluate(() => Object.keys(sessionStorage))).toEqual([]);
    server.reset();
  }
});

test('R17 after ten seconds without an answer the page says so', async ({ page, site, server }) => {
  await page.clock.install();
  server.knobs.hang.add('token');
  await launch(page, site);
  await expect.poll(() => server.seen.some((s) => s.path.endsWith('/token'))).toBe(true);
  await page.clock.runFor(10_100);
  await expect(title(page)).toHaveText('The sign-in couldn’t be finished');
  await expect(page.locator('main')).toContainText('within ten seconds');
});

test('a double click on “Open it with the practice server” doesn’t stop the sign-in again', async ({
  context,
  site,
  server,
}) => {
  for (const width of [320, 390, 768, 1440]) {
    // A new tab each time. The old one remembers the sign-in that it left.
    const page = await context.newPage();
    await page.setViewportSize({ width, height: 800 });
    server.knobs.hang.add('settings');
    await page.goto(site.address);
    const box = await page
      .getByRole('button', { name: 'Open it with the practice server' })
      .boundingBox();
    if (!box) throw new Error('No button');
    await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2, { delay: 40 });
    await expect(title(page)).toHaveText('Opening the practice server');
    // Whatever the layout is: where the two buttons meet, the second click lands on this one.
    await page
      .getByRole('button', { name: 'Use the app’s own records' })
      .dispatchEvent('click', { detail: 2 });
    await expect(title(page)).toHaveText('Opening the practice server');
    server.letGo();
    await expect(page.getByRole('link', { name: 'walter' })).toBeVisible();
    await page.close();
  }
});

test('R24 a screen reader hears that the patient couldn’t be read', async ({
  page,
  site,
  server,
}) => {
  server.knobs.fail.set('Patient', 404);
  await launch(page, site);
  await expect(title(page)).toHaveText('The record system doesn’t have this');
  await expect(page.getByRole('status').last()).toHaveText(
    'The record system doesn’t have this. No record is shown.',
  );
});

test('R8 a patient record that was replaced says so before anything else', async ({
  page,
  site,
  server,
}) => {
  server.knobs.person = {
    active: false,
    link: [{ type: 'replaced-by', other: { reference: 'Patient/two' } }],
  };
  await launch(page, site);
  await chart(page);
  const words = 'This patient record isn’t active, and it was replaced by another one.';
  expect((await page.locator('main').innerText()).trim().startsWith(words)).toBe(true);
  await expect(page.locator('.banner')).toContainText('Replaced by another one');
  await expect(page.getByRole('status').last()).toContainText(words);
});

test('R8 R12 a patient record in a wrong shape isn’t called somebody else’s', async ({
  page,
  site,
  server,
}) => {
  server.knobs.person = { birthDate: 1958 };
  await launch(page, site);
  await expect(title(page)).toHaveText('The answer couldn’t be read');
  server.knobs.person = { id: 'two' };
  await launch(page, site);
  await expect(title(page)).toHaveText('This isn’t the right patient’s record');
});

test('R5 R6 a permission with a limit the app can’t use isn’t called a missing one', async ({
  page,
  site,
  server,
}) => {
  server.knobs.grant = (asked) =>
    asked.replace('patient/Condition.rs', 'patient/Condition.rs?_tag=public');
  await launch(page, site);
  await chart(page);
  const problems = panel(page, 'Problems');
  await expect(problems).toContainText('gave it a permission that this app can’t use');
  await expect(problems).not.toContainText('Not allowed');
  await expect(page.getByRole('row', { name: /Problems/ })).toContainText('Not usable');
  expect(server.asked()).not.toContain('Condition');
});

test('R9 a page that Chrome kept in memory doesn’t bring back the patient before', async ({
  site,
}) => {
  // Playwright switches that memory off. This Chrome has it, the way a person’s own does.
  // The small browser that CI uses for the other tests never has it, so CI takes the whole Chromium here.
  const browser = await chromium.launch({
    channel: process.env.CI ? 'chromium' : 'chrome',
    ignoreDefaultArgs: ['--disable-back-forward-cache'],
  });
  try {
    const page = await browser.newPage();
    await page.addInitScript(() =>
      window.addEventListener('pageshow', (e) => {
        if (e.persisted) localStorage.setItem('came-from-memory', 'yes');
      }),
    );
    await launch(page, site, 'ines');
    await chart(page);
    await launch(page, site, 'dalia');
    await chart(page, 'Dalia Morrow');
    for (let back = 0; back < 2; back++) {
      await page.goBack();
      await expect(title(page)).toHaveText('Dalia Morrow');
      await expect(page.locator('body')).not.toContainText('Calloway');
    }
    // Without this the test would prove nothing about that memory.
    expect(await page.evaluate(() => localStorage.getItem('came-from-memory'))).toBe('yes');
  } finally {
    await browser.close();
  }
});
