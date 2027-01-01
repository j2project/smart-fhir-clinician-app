import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/** Every file of the app, with what it imports. The shared parts have their own checks. */
const files = readdirSync('src', { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && /\.tsx?$/.test(f.name))
  .map((f) => path.join(f.parentPath, f.name).replaceAll('\\', '/'))
  .filter((f) => !f.startsWith('src/system/'))
  .map((name) => {
    const code = readFileSync(name, 'utf8');
    return {
      name,
      code,
      uses: [...code.matchAll(/(?:from |import\()'([^']+)'/g)].map((m) => m[1]),
    };
  });
const using = (test: RegExp) =>
  files.filter((f) => f.uses.some((u) => u !== undefined && test.test(u))).map((f) => f.name);

describe('the parts keep to what they may use', () => {
  it('only the sign-in touches the sign-in package', () =>
    expect(using(/^fhirclient/)).toEqual(['src/smart/session.ts']));

  it('only the parts that take something in from outside use Zod', () =>
    expect(using(/^zod/).sort()).toEqual([
      'src/records/check.ts',
      'src/records/reader.ts',
      'src/records/shapes.ts',
      'src/records/values.ts',
      'src/smart/session.ts',
      'src/smart/tab.ts',
    ]));

  it('the rules know nothing about React, and the screens never call the network', () => {
    for (const f of files) {
      if (
        /^src\/(records|smart)\/|^src\/(domain|counts|together|permissions|dates|text|links|(record-|sign-in-)?words)\.ts/.test(
          f.name,
        )
      )
        expect(f.uses, f.name).not.toContain('react');
      if (f.name.startsWith('src/screens/')) expect(f.code, f.name).not.toMatch(/\bfetch\(/);
    }
  });

  it('R19 no text ever becomes code of the page', () => {
    for (const f of files)
      expect(f.code, f.name).not.toMatch(
        /dangerouslySetInnerHTML|innerHTML|insertAdjacentHTML|\beval\(/,
      );
  });
});
