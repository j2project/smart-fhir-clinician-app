/**
 * The app, built once more for the stand-in server and served from a folder of its own.
 * It’s the same build as the public one, with one other address. It lands outside the repo and is deleted afterwards.
 */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { test as base } from '@playwright/test';
import { StandIn } from './stand-in-server';

/** The same kind of folder as on GitHub Pages. */
const FOLDER = '/smart-fhir-clinician-app/';
const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

async function buildFor(server: string, folder: string) {
  const vite = path.resolve('node_modules/vite/bin/vite.js');
  await promisify(execFile)(
    process.execPath,
    // Several workers build at once. Each has a folder of its own, so none has to wait for another.
    [vite, 'build', '--mode', 'stand-in', '--outDir', folder, '--emptyOutDir', '--bypass-lock'],
    { env: { ...process.env, NODE_ENV: 'production', STAND_IN_SERVER: server } },
  );
}

/** Only files, only from this folder. */
function serve(folder: string) {
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost'),
      name = pathname.slice(FOLDER.length) || 'index.html',
      file = path.join(folder, name);
    if (!pathname.startsWith(FOLDER) || !file.startsWith(folder))
      return void response.writeHead(404).end();
    readFile(file).then(
      (data) =>
        response
          .writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'text/plain' })
          .end(data),
      () => response.writeHead(404).end(),
    );
  });
  return new Promise<{ address: string; stop: () => void }>((ok) =>
    server.listen(0, 'localhost', () => {
      const at = server.address();
      ok({
        address: `http://localhost:${typeof at === 'object' && at ? at.port : 0}${FOLDER}`,
        stop: () => {
          server.closeAllConnections();
          server.close();
        },
      });
    }),
  );
}

interface Site {
  readonly address: string;
  readonly folder: string;
  readonly server: StandIn;
}

/** Both servers take any free port, so several test runs can work side by side. */
export const test = base.extend<{ server: StandIn }, { site: Site }>({
  site: [
    // eslint-disable-next-line no-empty-pattern -- Playwright reads the names it should pass on from this pattern
    async ({}, run) => {
      const server = await new StandIn().start(),
        folder = await mkdtemp(path.join(tmpdir(), 'stand-in-app-'));
      await buildFor(server.origin, folder);
      const app = await serve(folder);
      await run({ address: app.address, folder, server });
      app.stop();
      server.stop();
      await rm(folder, { recursive: true, force: true });
    },
    { scope: 'worker', timeout: 90_000 },
  ],
  // Automatic, so a test that doesn’t name the server can’t inherit what the test before it changed.
  server: [
    async ({ site }, run) => {
      site.server.reset();
      await run(site.server);
    },
    { auto: true },
  ],
});
export { expect } from '@playwright/test';
