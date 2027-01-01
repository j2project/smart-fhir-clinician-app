import { createHash } from 'node:crypto';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** The same address as in src/smart/servers.ts. A browser test compares the two. */
const PRACTICE_ORIGIN = 'https://launch.smarthealthit.org';

/** Only for the browser tests: a record server on this computer. Every other build ignores the setting. */
function standIn(mode: string): string {
  const address = process.env.STAND_IN_SERVER;
  if (mode !== 'stand-in' || !address) return '';
  if (!/^http:\/\/localhost:\d{1,5}$/.test(address))
    throw new Error('The stand-in server has to be on this computer');
  return address;
}

const hash = (code: string) =>
  // A browser reads every line break as \n before it compares.
  `'sha256-${createHash('sha256').update(code.replaceAll('\r\n', '\n')).digest('base64')}'`;

/**
 * GitHub Pages sends no headers, so the content policy stands in the page itself.
 * The app’s own small scripts and styles are named by their hash. Nothing else may run, and nothing may be sent elsewhere.
 */
function contentPolicy(server: string): Plugin {
  return {
    name: 'content-policy',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const hashes = (find: RegExp) =>
          [...new Set([...html.matchAll(find)].map((m) => hash(m[1] ?? '')))].join(' ');
        const policy = [
          "default-src 'none'",
          `script-src 'self' ${hashes(/<script>([\s\S]*?)<\/script>/g)}`,
          `style-src 'self' ${hashes(/<style>([\s\S]*?)<\/style>/g)}`,
          "img-src 'self' data:",
          "font-src 'self'",
          "manifest-src 'self'",
          `connect-src 'self' ${server}`,
          "base-uri 'none'",
          "form-action 'none'",
        ].join('; ');
        const first = '<meta charset="utf-8" />';
        if (!html.includes(first)) throw new Error('No place for the content policy');
        return html.replace(
          first,
          `${first}\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`,
        );
      },
    },
  };
}

// base './' lets the build run from any folder, including GitHub Pages.
export default defineConfig(({ mode }) => {
  const address = standIn(mode);
  return {
    base: './',
    plugins: [react(), contentPolicy(address || PRACTICE_ORIGIN)],
    define: { __STAND_IN__: JSON.stringify(address) },
    // The build with the stand-in never lands in the folder that is published.
    build: {
      outDir: mode === 'stand-in' ? 'test-results/stand-in' : 'dist',
      sourcemap: false,
      // The sign-in package writes the code and the pass to the console with this call. `npm run dev` still does.
      rolldownOptions: { treeshake: { manualPureFunctions: ['console.debug'] } },
    },
    test: {
      environment: 'jsdom',
      include: ['test/**/*.test.{ts,tsx}'],
      // The rules, the reading and the sign-in. The browser tests cover the screens.
      coverage: {
        provider: 'v8',
        include: ['src/*.ts', 'src/records/*.ts', 'src/smart/*.ts'],
        reporter: ['text'],
        thresholds: { lines: 95, branches: 90 },
      },
    },
  };
});
