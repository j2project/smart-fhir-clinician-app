import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';
import { ALONE, FROM_CHART, PRACTICE_ORIGIN } from '../src/smart/servers';

/** The files that get published, read from the disk. */
const files = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => ({ name: f.name, data: readFileSync(path.join(f.parentPath, f.name)) }));
const text = files
  .filter((f) => /\.(html|js|css|webmanifest|svg|json)$/.test(f.name))
  .map((f) => ({ name: f.name, text: f.data.toString() }));
const page = text.find((f) => f.name === 'index.html')?.text ?? '';

test('the public build knows nothing about the stand-in server', () => {
  expect(text.length).toBeGreaterThan(3);
  for (const f of text) {
    // React’s own code names “localhost” nowhere, and neither may ours.
    expect(f.text, f.name).not.toMatch(/localhost|127\.0\.0\.1|stand-in/i);
  }
  expect(files.filter((f) => f.name.endsWith('.map'))).toEqual([]);
});

test('R23 the public build writes nothing of the sign-in to the console', () => {
  for (const f of text) {
    expect(f.text, f.name).not.toMatch(/console\.(debug|log|info|dir|table)/);
  }
});

test('R20 the content policy names the server from the list, and only that one', () => {
  const policy = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(page)?.[1] ?? '';
  const rule = (name: string) =>
    policy
      .split('; ')
      .find((r) => r.startsWith(name))
      ?.split(' ')
      .slice(1);
  expect(rule('connect-src')).toEqual(["'self'", PRACTICE_ORIGIN]);
  for (const server of [FROM_CHART, ALONE]) {
    expect(server.origin).toBe(PRACTICE_ORIGIN);
    expect(new URL(server.base).origin).toBe(PRACTICE_ORIGIN);
  }
  expect(rule('default-src')).toEqual(["'none'"]);
  expect(rule('script-src')?.join(' ')).not.toMatch(/unsafe|\*|https?:/);
  expect(rule('style-src')?.join(' ')).not.toMatch(/unsafe|\*|https?:/);
  // It has to stand before the first script, or that script runs without it.
  expect(page.indexOf('Content-Security-Policy')).toBeLessThan(page.indexOf('<script'));
});

test('Q4 the first page loads less than 200 kB', () => {
  const named = [...page.matchAll(/(?:src|href)="\.\/(assets\/[^"]+)"/g)].map((m) => m[1] ?? ''),
    fonts = files.filter((f) => f.name.endsWith('.woff2')).map((f) => f.name);
  const first = new Set(['index.html', ...named.map((n) => path.basename(n)), ...fonts]);
  const bytes = files
    .filter((f) => first.has(f.name))
    // Fonts are packed already.
    .reduce((n, f) => n + (f.name.endsWith('.woff2') ? f.data.length : gzipSync(f.data).length), 0);
  expect(first.size).toBeGreaterThanOrEqual(5);
  expect(bytes / 1000).toBeLessThan(200);
  test
    .info()
    .annotations.push({ type: 'measured', description: `${(bytes / 1000).toFixed(1)} kB` });
});
