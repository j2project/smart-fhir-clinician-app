import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/** Whole tasks on the app’s own records. The sign-in has its own file. */
const panel = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const WHEN = 'Show the same chart when';

test('R7 the two-minute path: take one permission away, and the panel and the list both say so', async ({
  page,
}) => {
  await page.goto('/');
  await expect(title(page)).toHaveText('Ines Calloway');
  await expect(panel(page, 'Medicine orders')).toContainText('Metformin 500 mg tablet');
  await page.getByLabel(WHEN).selectOption({ label: 'Medicines weren’t allowed' });
  const orders = panel(page, 'Medicine orders');
  await expect(orders.getByRole('heading', { name: 'Not allowed to look' })).toBeVisible();
  await expect(orders).not.toContainText('Metformin');
  await expect(orders).toContainText('patient/MedicationRequest.rs');
  const row = page.getByRole('row', { name: /Medicine orders/ });
  await expect(row).toContainText('No');
  await expect(row).toContainText('Didn’t ask the server');
});

test('R6 “not allowed”, “nothing on file” and “everything left out” use different words', async ({
  page,
}) => {
  const said: string[] = [];
  for (const [path, name] of [
    ['/#/own/ines/no-medicines', 'Medicine orders'],
    ['/#/own/walter/everything', 'Medicine orders'],
    ['/#/own/dalia/everything', 'Results'],
  ] as const) {
    await page.goto(path);
    said.push((await panel(page, name).getByRole('heading', { level: 3 }).textContent()) ?? '');
  }
  expect(said).toEqual(['Not allowed to look', 'Nothing on file', '3 records, none could be used']);
});

test('R8 the patient stays in sight while the chart scrolls', async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await panel(page, 'Results')
      .getByText('Hemoglobin', { exact: true })
      .first()
      .scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 3000);
    await expect(title(page)).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.banner')).toContainText('4471-20');
  }
});

test('R8 R16 “read at” names the day too, so yesterday’s chart can’t pass for today’s', async ({
  page,
}) => {
  await page.clock.setFixedTime('2026-12-30T15:14:00');
  await page.goto('/#/own/ines/ran-out');
  await expect(page.locator('.banner')).toContainText(/Read Dec 30, 3:14\sPM/);
  await expect(page.getByRole('alert')).toContainText(/Dec 30, 3:14\sPM/);
});

test('F5 a very long name without a space doesn’t push the chart sideways', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/');
  await expect(title(page)).toHaveText('Ines Calloway');
  const wide = await page.evaluate(() => {
    for (const el of document.querySelectorAll(
      '.banner h1, .banner dd, .lines__name, .allergies__name, .value__main, .left-out span',
    ))
      el.textContent = 'x'.repeat(300);
    return document.documentElement.scrollWidth - document.documentElement.clientWidth;
  });
  expect(wide).toBeLessThanOrEqual(0);
});

test('R13 R26 what was left out is counted, and one click shows why', async ({ page }) => {
  await page.goto('/');
  const problems = panel(page, 'Problems');
  await expect(problems.getByText('Entered in error')).toBeHidden();
  await problems.getByText('1 earlier, 1 left out').click();
  await expect(problems.getByText('Entered in error')).toBeVisible();
  await expect(problems.getByText('Viral sore throat')).toBeVisible();
});

test('R6 the drawing in the list says the same as the word beside it', async ({ page }) => {
  await page.goto('/#/own/ines/narrower');
  const rows = page.getByRole('table').getByRole('row');
  await expect(rows).toHaveCount(7);
  const said = await rows.evaluateAll((all) =>
    all.slice(1).map((row) => {
      const lines = [...row.querySelectorAll('.wire path')].map((p) => p.getAttribute('d') ?? '');
      return {
        word: row.querySelector('.ledger__word')?.textContent.trim(),
        arrives: lines.some((d) => d.includes('H50')),
        thinner: row.querySelector('.wire__soft') !== null,
        stopped: lines.some((d) => d.includes('V18')),
      };
    }),
  );
  expect(said.map((x) => x.word).sort()).toEqual(['A part', 'No', 'Yes', 'Yes', 'Yes', 'Yes']);
  for (const x of said)
    expect(x).toEqual({
      word: x.word,
      arrives: x.word !== 'No',
      thinner: x.word === 'A part',
      stopped: x.word === 'No',
    });
});

test('R6 two panels that share one permission say which part of it they mean', async ({ page }) => {
  await page.goto('/#/own/ines/narrower');
  await expect(panel(page, 'Vital signs').locator('.gate')).toContainText(
    'Not allowedpatient/Observation.rs (vital-signs)',
  );
  await expect(panel(page, 'Results').locator('.gate')).toContainText(
    'Allowedpatient/Observation.rs (laboratory)',
  );
});

test('H11 text at twice the size still fits a phone, and nothing is cut off', async ({ page }) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/#/own/ines/narrower');
    await expect(title(page)).toHaveText('Ines Calloway');
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
    await page.locator('.asked--line summary').first().click();
    const wrong = await page.evaluate(() => {
      const root = document.documentElement,
        out: string[] = root.scrollWidth > root.clientWidth ? [`page: ${root.scrollWidth}`] : [];
      for (const el of document.querySelectorAll('body *')) {
        if (el.closest('.vh') || !el.checkVisibility()) continue;
        if (el.getBoundingClientRect().right > root.clientWidth + 1)
          out.push(
            `${el.tagName} ${el.getAttribute('class') ?? ''}: ${el.textContent.slice(0, 30)}`,
          );
      }
      return out;
    });
    expect(wrong, String(width)).toEqual([]);
  }
});

test('every choice in the demo controls can be read in full', async ({ page }) => {
  await page.goto('/');
  for (const width of [1440, 1280, 1200, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    // A browser cuts the text of a closed list without a sign, and no layout check notices.
    const cut = await page.locator('.mode select').evaluateAll((all) =>
      all.flatMap((el) => {
        if (!(el instanceof HTMLSelectElement)) return [];
        const style = getComputedStyle(el),
          pen = document.createElement('canvas').getContext('2d'),
          arrow = 20;
        if (!pen) return ['no canvas'];
        pen.font = style.font;
        const room =
          el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - arrow;
        return [...el.options].map((o) => o.text).filter((t) => pen.measureText(t).width > room);
      }),
    );
    expect(cut, `at ${width} px`).toEqual([]);
  }
});

test('R25 “no known allergies” beside an allergy is shown as a disagreement', async ({ page }) => {
  await page.goto('/#/own/walter/everything');
  const allergies = panel(page, 'Allergies');
  await expect(allergies).toContainText('These records don’t agree');
  await expect(allergies).toContainText('No known allergies.');
  await expect(allergies).toContainText('Peanut');
  await page.goto('/#/own/dalia/everything');
  await expect(panel(page, 'Allergies')).toContainText('Nobody asked about allergies yet.');
});

test('R15 half a blood pressure says which half it is', async ({ page }) => {
  await page.goto('/#/own/dalia/everything');
  await expect(panel(page, 'Vital signs')).toContainText('only the upper number');
});

test('R21 needs no network once the page is there, and each change takes less than a second', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await expect(title(page)).toHaveText('Ines Calloway');
  await context.setOffline(true);
  for (const patient of ['walter', 'dalia', 'ines'])
    for (const demo of ['no-medicines', 'no-allergies', 'narrower', 'ran-out', 'everything']) {
      const ms = await page.evaluate(
        async ([p, d]) => {
          const t = performance.now();
          location.hash = `#/own/${p}/${d}`;
          await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok)));
          while (
            document.querySelector('.panel[aria-busy="true"]') ||
            !document.querySelector('.panel')
          )
            await new Promise((ok) => requestAnimationFrame(ok));
          return performance.now() - t;
        },
        [patient, demo] as const,
      );
      expect(ms, `${patient}, ${demo}`).toBeLessThan(1000);
    }
});

test('R20 R21 the app’s own records send nothing to anybody', async ({ page, baseURL }) => {
  const strange: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith(baseURL ?? '?') && !r.url().startsWith('data:')) strange.push(r.url());
  });
  await page.goto('/');
  await page.getByRole('combobox', { name: 'Patient' }).selectOption('walter');
  await expect(title(page)).toHaveText('Walter Nyberg');
  expect(strange).toEqual([]);
  // The choice of light or dark is the only thing that is kept.
  expect(
    await page.evaluate(() => [...Object.keys(sessionStorage), ...Object.keys(localStorage)]),
  ).toEqual(['j2pro-theme']);
});

test('Back goes to the chart before, and a wrong address says so', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('combobox', { name: 'Patient' }).selectOption('dalia');
  await expect(title(page)).toHaveText('Dalia Morrow');
  await page.goBack();
  await expect(title(page)).toHaveText('Ines Calloway');
  await page.goto('/#/own/nobody');
  await expect(title(page)).toHaveText('There is no page at this address');
  await page.getByRole('button', { name: 'Use the app’s own records' }).click();
  await expect(title(page)).toHaveText('Ines Calloway');
});

test('R24 the demo works with the keyboard, and the choice keeps the focus', async ({ page }) => {
  await page.goto('/');
  const what = page.getByLabel(WHEN);
  await what.focus();
  await page.keyboard.press('ArrowDown');
  await expect(panel(page, 'Medicine orders')).toContainText('Not allowed to look');
  await expect(page.getByLabel(WHEN)).toBeFocused();
});

test('R24 “Try again” names its panel, keeps the focus, and survives a double click', async ({
  page,
}) => {
  await page.goto('/#/own/ines/no-answer');
  const again = page.getByRole('button', { name: 'Try again: medicine orders' });
  await again.dblclick();
  await expect(panel(page, 'Medicine orders')).toContainText('The record system doesn’t answer');
  await expect(
    page.locator('[data-panel="orders"], [data-panel="orders"] button').and(page.locator(':focus')),
  ).toHaveCount(1);
  await expect(panel(page, 'Allergies')).toContainText('Penicillin');
});

test('R24 a screen reader hears that the chart is there, and what is missing', async ({ page }) => {
  await page.goto('/#/own/ines/no-allergies');
  await expect(
    page.getByText('The chart is here. Allergies: not allowed to look.', { exact: true }),
  ).toBeAttached();
});

test('R24 on a phone, one line names the gap, and one tap opens the list', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/own/ines/no-medicines');
  const line = page.locator('.asked--line summary').first();
  await expect(line).toContainText('Medicine orders: not allowed');
  await expect(page.getByRole('table')).toBeHidden();
  await line.click();
  await expect(page.getByRole('row', { name: /Medicine orders/ })).toBeVisible();
});

test('R23 the title doesn’t name the patient, and a link out opens a tab that can’t reach back', async ({
  page,
}) => {
  await page.goto('/');
  await expect(title(page)).toHaveText('Ines Calloway');
  expect(await page.title()).not.toContain('Ines');
  const link = page.getByRole('link', { name: 'j2pro.net' }).last();
  await link.evaluate((a) => a.addEventListener('click', (e) => e.preventDefault()));
  await link.click();
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', /noopener/);
  await expect(link).toHaveAttribute('rel', /noreferrer/);
});

test('R22 the app’s own records are called that in the first line and beside the patient', async ({
  page,
}) => {
  for (const path of ['/', '/#/own/walter/ran-out', '/#/own/dalia/no-answer']) {
    await page.goto(path);
    await expect(page.locator('.banner__read dt')).toHaveText('The app’s own records');
    await expect(page.getByText('The app’s own records, all made up.').first()).toBeVisible();
    await expect(page.getByText(/^Practice server/)).toHaveCount(0);
  }
});

test('the demo controls say what a visitor can see here', async ({ page }) => {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('region', { name: 'Demo controls' })).toContainText(
      'take a permission away, and the panel says so',
    );
  }
});

test('H11 at twice the text size no name of a value is cut inside a word', async ({ page }) => {
  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await expect(title(page)).toHaveText('Ines Calloway');
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
    const cut = await page.locator('.measures .lines__name').evaluateAll((all) =>
      all.flatMap((el) => {
        const text = el.firstChild;
        if (!text) return [];
        return [...(text.textContent ?? '').matchAll(/\S+/g)].flatMap((m) => {
          const range = document.createRange();
          range.setStart(text, m.index);
          range.setEnd(text, m.index + m[0].length);
          const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
          return lines.size > 1 ? [m[0]] : [];
        });
      }),
    );
    expect(cut, `at ${width} px`).toEqual([]);
  }
});

test('R22 the first line always says that nothing here is for clinical use', async ({ page }) => {
  for (const path of ['/', '/#/own/walter/ran-out', '/?iss=https://records.example.com&launch=x']) {
    await page.goto(path);
    await expect(page.getByText(/Not for clinical use\./).first()).toBeVisible();
  }
});
