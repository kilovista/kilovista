// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checkSourceFiles, findOverlongLines } from './source-lines.mjs';

async function repository(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'kilovista-source-lines-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  execFileSync('git', ['init', '-q', root]);
  return root;
}

async function sourceFile(root, file, source = 'x'.repeat(101)) {
  const target = path.join(root, file);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, source);
  return target;
}

test('reports an overlong source line', () => {
  const violations = findOverlongLines('short\n123456', 5);

  assert.deepEqual(violations, [{ line: 2, length: 6 }]);
});

test('allows a long URL', () => {
  const violations = findOverlongLines('https://example.com/a/very/long/path', 10);

  assert.deepEqual(violations, []);
});

test('excludes ignored build scripts without changing their contents', async (t) => {
  const root = await repository(t);
  await writeFile(path.join(root, '.gitignore'), 'build/\n');
  const script = await sourceFile(root, 'build/measure.mjs');

  assert.deepEqual(await checkSourceFiles(root), []);
  assert.equal(await readFile(script, 'utf8'), 'x'.repeat(101));
});

test('checks force-tracked source under ignored build directories', async (t) => {
  const root = await repository(t);
  await writeFile(path.join(root, '.gitignore'), '**/build/\n');
  const names = ['build/measure.mjs', 'apps/server/build/Source.java'];
  for (const name of names) {
    await sourceFile(root, name);
  }
  execFileSync('git', ['add', '--force', ...names], { cwd: root });

  assert.deepEqual(
    await checkSourceFiles(root),
    [...names].sort().map((file) => ({ file: path.join(root, file), line: 1, length: 101 })),
  );
});

test('checks untracked source, including filenames with spaces and newlines', async (t) => {
  const root = await repository(t);
  const overlong = await sourceFile(root, 'tools/new source\nfile.mjs');
  await sourceFile(root, 'tools/valid.ts', 'x'.repeat(100));
  await sourceFile(root, 'data/fixture.json');
  await sourceFile(root, 'pnpm-lock.yaml');

  assert.deepEqual(await checkSourceFiles(root), [{ file: overlong, line: 1, length: 101 }]);
});

test('checks tracked working-tree contents rather than staged contents', async (t) => {
  const root = await repository(t);
  const file = await sourceFile(root, 'apps/web/source.ts', 'short');
  execFileSync('git', ['add', '.'], { cwd: root });
  await writeFile(file, 'x'.repeat(101));

  assert.deepEqual(await checkSourceFiles(root), [{ file, line: 1, length: 101 }]);
});

test('skips tracked source removed from the working tree', async (t) => {
  const root = await repository(t);
  const file = await sourceFile(root, 'apps/web/removed.ts');
  execFileSync('git', ['add', '.'], { cwd: root });
  await rm(file);

  assert.deepEqual(await checkSourceFiles(root), []);
});

test('reports unreadable tracked source instead of silently skipping it', async (t) => {
  const root = await repository(t);
  const file = await sourceFile(root, 'apps/web/source.ts');
  execFileSync('git', ['add', '.'], { cwd: root });
  await rm(file);
  await mkdir(file);

  await assert.rejects(checkSourceFiles(root), { code: 'EISDIR' });
});
