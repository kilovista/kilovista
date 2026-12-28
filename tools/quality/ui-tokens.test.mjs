// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  PALETTE,
  checkUiTokens,
  hasRawColor,
  isAuthoredUiSource,
  validateCss,
  validateTsx,
} from './ui-tokens.mjs';

const shell = 'apps/web/src/ui/Shell.css';
function canonicalShell() {
  const colors = Object.entries(PALETTE).map(([key, value]) => `${key}: ${value};`);
  const names = ['caption', 'label', 'body', 'subtitle', 'title', 'brand', 'reading', 'display'];
  const sizes = ['0.8rem', '0.875rem', '1rem', '1.125rem', '1.5rem', '1.875rem', '2.5rem', '4rem'];
  const types = names.map((name, index) => `--kv-type-${name}: ${sizes[index]};`);
  return `:root {\n${[...colors, ...types].join('\n')}\n}`;
}
const css = (source, file = 'apps/web/src/page.css') => validateCss(source, file);
const tsx = (source) => validateTsx(source, 'apps/web/src/world/WorldScene.tsx');

test('accepts the exact canonical palette and eight canonical type definitions', () => {
  const colors = Object.entries(PALETTE).map(([key, value]) => `${key}: ${value};`);
  const names = ['caption', 'label', 'body', 'subtitle', 'title', 'brand', 'reading', 'display'];
  const sizes = ['0.8rem', '0.875rem', '1rem', '1.125rem', '1.5rem', '1.875rem', '2.5rem', '4rem'];
  const types = names.map((name, index) => `--kv-type-${name}: ${sizes[index]};`);
  assert.deepEqual(css(`:root {\n${[...colors, ...types].join('\n')}\n}`, shell), []);
  for (const name of names) {
    assert.deepEqual(css(`p { font-size: var(--kv-type-${name}); }`), []);
  }
});

test('rejects unknown palettes, relocated palettes, duplicates and changed values', () => {
  const sources = [
    ':root { --another-color: #fff; }',
    ':root { --kv-ink: #ffffff; }',
    '.panel { --kv-ink: #f1f7fc; }',
    ':root, .panel { --kv-ink: #f1f7fc; }',
    '@media screen { :root { --kv-ink: #f1f7fc; } }',
    ':root { --kv-ink: #f1f7fc; } :root { --kv-ink: #f1f7fc; }',
  ];
  for (const source of sources) {
    assert.ok(css(source, shell).length > 0, source);
  }
  assert.equal(css(':root { --kv-ink: #f1f7fc; }').length, 1);
});

test('rejects raw hex forms, gradients, fallbacks, numeric functions and named colours', () => {
  const values = [
    '#abc',
    '#ABCD',
    '#aBcDeF',
    '#12345678',
    'rgb(12 20 30 / .2)',
    'rgba(12, 20, 30, .2)',
    'hsl(20deg 30% 40%)',
    'hsla(20, 30%, 40%, .5)',
    'linear-gradient(var(--kv-ink), #fff)',
    'var(--kv-ink, #fff)',
    'color-mix(in srgb, var(--kv-ink), red)',
    'rebeccapurple',
    'CanvasText',
  ];
  for (const value of values) {
    assert.equal(css(`p { background: ${value}; }`).length, 1, value);
  }
});

test('accepts token aliases, resets, token mixes and quoted non-colour content', () => {
  assert.deepEqual(
    css(`
    :root { --alias: var(--kv-accent); }
    /* color: red; font-size: 32px; */
    @media (min-width: 40rem) {
      p {
        background: color-mix(in srgb, var(--kv-ink) 25%, transparent);
        color: currentColor;
        border-color: inherit;
        outline: none;
        box-shadow: initial;
        stroke: unset;
        fill: revert;
        content: "red #fff font-size: 50px; }";
        background-image: url("/red.svg#fff");
        font-size: /* note */ var(--kv-type-body);
      }
    }
  `),
    [],
  );
});

test('rejects raw fonts, arbitrary variables, fallback sizes and font shorthands', () => {
  const values = [
    '16px',
    '1rem',
    '120%',
    '0',
    'var(--other)',
    'var(--kv-type-body, 1rem)',
    'clamp(1rem, 2vw, 2rem)',
  ];
  for (const value of values) {
    assert.equal(css(`p { font-size: ${value}; }`).length, 1, value);
  }
  for (const value of ['16px Arial', 'var(--kv-type-body) Arial', 'caption']) {
    assert.equal(css(`p { font: ${value}; }`).length, 1, value);
  }
  assert.deepEqual(css('p { font: inherit; font-size: inherit; }'), []);
  assert.ok(css(':root { --kv-type-other: 10rem; }', shell).length > 0);
});

test('reports multiline declaration positions without counting comments as declarations', () => {
  const issues = css('/* red */\n.panel {\n  color:\n    #fff;\n}');
  assert.deepEqual(
    issues.map(({ line, column }) => ({ line, column })),
    [{ line: 3, column: 3 }],
  );
});

test('checks inline styles and SVG attributes while preserving geometry', () => {
  const issues = tsx(`<svg style={{ left: 2, height: '50%', opacity: .5 }}>
    <text fill="#fff" stroke={'red'} fontSize={16} font="12px Arial" />
    <path style={{ background: 'linear-gradient(#abc, transparent)', fontSize: '2rem' }} />
  </svg>`);
  assert.equal(issues.length, 6);
  assert.deepEqual(
    tsx(`<svg style={{ height: 20, opacity: .5 }}>
    <text fill="var(--kv-ink)" stroke="none" fontSize="var(--kv-type-caption)" />
    <text color="currentColor" fontSize="inherit" />
  </svg>`),
    [],
  );
});

test('rejects HTML label colours inside scene files while accepting Three props', () => {
  const issues = tsx(`<group>
    <meshStandardMaterial color="#abc" emissive="red" />
    <ambientLight color="white" />
    <directionalLight color={0xffffff} />
    <Html><span style={{ color: 'red', fontSize: 12 }}>Label</span></Html>
    <span color="blue" />
  </group>`);
  assert.equal(issues.length, 3);
});

test('follows file-local colour maps, style aliases, branches and spreads', () => {
  const issues = tsx(`
    const colors = { pv: '#fff', grid: 'var(--kv-accent)' } as const;
    const base = { color: 'red' };
    const styles = { ...base, fontSize: '1rem' };
    const color = active ? '#abc' : 'var(--kv-ink)';
    const view = <><span style={styles} /><path fill={colors[signal]} />
      <path stroke={color} /></>;
  `);
  assert.equal(issues.length, 4);
});

test('does not inspect strings outside UI props or geometry expressions', () => {
  assert.deepEqual(
    tsx(`const message = 'red #fff';
    const view = <span title="#fff" style={{ left: '12px', height: 20 }} />;`),
    [],
  );
  assert.equal(hasRawColor('var(--red)'), false);
});

test('limits discovery to authored CSS and TSX', () => {
  for (const file of ['apps/web/src/page.css', 'apps/web/src/world/WorldScene.tsx']) {
    assert.equal(isAuthoredUiSource(file), true);
  }
  for (const file of [
    'apps/web/src/generated/client.tsx',
    'apps/web/src/a.test.tsx',
    'apps/web/src/a.spec.tsx',
    'apps/web/src/fixtures/view.tsx',
    'apps/web/src/__tests__/view.tsx',
    'apps/web/src/model.ts',
    'other/page.css',
  ]) {
    assert.equal(isAuthoredUiSource(file), false, file);
  }
});

test('scans working files and skips deleted or ignored files', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'kv-ui-token-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  execFileSync('git', ['init', '-q', root]);
  const directory = path.join(root, 'apps/web/src');
  await mkdir(path.join(directory, 'ui'), { recursive: true });
  await writeFile(path.join(root, shell), canonicalShell());
  await writeFile(path.join(root, '.gitignore'), 'ignored.css\n');
  await writeFile(path.join(directory, 'tracked.css'), 'p { color: red; }');
  await writeFile(path.join(directory, 'removed.css'), 'p { color: red; }');
  execFileSync('git', ['add', '.'], { cwd: root });
  await writeFile(path.join(directory, 'tracked.css'), 'p { color: blue; }');
  await writeFile(path.join(directory, 'new.css'), 'p { font-size: 12px; }');
  await writeFile(path.join(directory, 'ignored.css'), 'p { color: red; }');
  await rm(path.join(directory, 'removed.css'));
  const issues = await checkUiTokens(root);
  assert.deepEqual(
    issues.map(({ file }) => file),
    ['apps/web/src/new.css', 'apps/web/src/tracked.css'],
  );
  const script = new URL('./check-ui-tokens.mjs', import.meta.url).pathname;
  const result = spawnSync(process.execPath, [script], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /apps\/web\/src\/new.css:1:5: Use a type token/);
  await rm(path.join(directory, 'new.css'));
  await rm(path.join(directory, 'tracked.css'));
  const clean = spawnSync(process.execPath, [script], { cwd: root, encoding: 'utf8' });
  assert.equal(clean.status, 0);
  assert.equal(clean.stderr, '');
});

test('resolves each local binding in its lexical scope', () => {
  const issues = tsx(`
    const color = '#fff';
    function safe() { const color = 'var(--kv-ink)'; return <span style={{ color }} />; }
    function unsafe() { return <span style={{ color }} />; }
    function dynamic(color: string) { return <span style={{ color }} />; }
  `);
  assert.equal(issues.length, 1);
});

test('does not exempt arbitrary tags with Three-like names', () => {
  assert.equal(tsx('<fakeMaterial color="red" />').length, 1);
});

test('pinned parser returns actual JSX attribute positions and rejects malformed JSX', () => {
  const issues = tsx('const view = (\n  <svg>\n    <text fill="#fff" />\n  </svg>\n);');
  assert.equal(issues.length, 1);
  assert.equal(issues[0].line, 3);
  assert.equal(issues[0].column, 11);
  assert.match(issues[0].message, /colour token for fill/);
  assert.throws(
    () => tsx('const view = <svg><text></svg>;'),
    /Cannot check malformed TSX: (?!undefined)/,
  );
});

test('accepts each type token in TSX and checks raw filter and decoration colours', () => {
  for (const name of [
    'caption',
    'label',
    'body',
    'subtitle',
    'title',
    'brand',
    'reading',
    'display',
  ]) {
    assert.deepEqual(tsx(`<text fontSize="var(--kv-type-${name})" />`), []);
  }
  assert.equal(css('p { filter: drop-shadow(0 0 2px #fff); }').length, 1);
  assert.equal(css('p { text-decoration: underline red; }').length, 1);
});

test('requires a complete canonical Shell palette and type scale', () => {
  const complete = canonicalShell();
  assert.deepEqual(css(complete, shell), []);
  assert.equal(css(complete.replace('--kv-error: #ff6c75;', ''), shell).length, 1);
  assert.equal(css(complete.replace('--kv-type-body: 1rem;', ''), shell).length, 1);
  assert.equal(css('', shell).length, 22);
});

test('normalizes CSS standard property names without changing case-sensitive custom names', () => {
  assert.equal(css('p { FONT-SIZE: 33px; Font: caption; }').length, 2);
  assert.deepEqual(css('p { FONT-SIZE: var(--kv-type-body); }'), []);
  const changed = canonicalShell().replace('--kv-ink:', '--KV-INK:');
  assert.equal(css(changed, shell).length, 2);
});

test('rejects modern colour functions, variable channels and named shorthand colours', () => {
  const values = [
    'oklch(60% .2 20)',
    'oklab(.6 .1 .2)',
    'lab(50% 20 20)',
    'lch(50% 10 20)',
    'color(srgb 1 0 0)',
    'color(display-p3 1 0 0)',
    'hwb(120 10% 20%)',
    'device-cmyk(0 1 1 0)',
    'rgb(var(--r), 0, 0)',
    'hsl(var(--hue) 50% 50%)',
    'rgb(calc(10 * 2) 0 0)',
  ];
  for (const value of values) {
    assert.equal(css(`p { color: ${value}; }`).length, 1, value);
    assert.equal(tsx(`<path fill="${value}" />`).length, 1, value);
  }
  assert.equal(css('p { column-rule: 1px solid red; border-inline: 1px solid blue; }').length, 2);
  assert.equal(css(':root { --alias: color(srgb 1 0 0); }').length, 1);
  assert.deepEqual(css('p { color: light-dark(var(--kv-ink), var(--kv-panel)); }'), []);
});

test('preserves numeric colour-adjacent geometry styles', () => {
  assert.deepEqual(
    tsx(`<span style={{borderRadius:12, borderWidth:2, borderTopWidth:1,
    outlineOffset:2, strokeWidth:3, strokeDashoffset:0, opacity:.5, left:0, height:20}}/>`),
    [],
  );
  assert.equal(tsx('<span style={{borderColor:"red", outlineColor:"blue"}}/>').length, 2);
});

test('checks unary font numbers, logical styles, conditional styles and map shorthands', () => {
  assert.equal(tsx('<text fontSize={-12}/>').length, 1);
  assert.equal(tsx('<text fontSize={+12}/>').length, 1);
  assert.equal(tsx('<span style={on && {color:"red"}}/>').length, 1);
  assert.equal(tsx('<span style={override || {color:"red"}}/>').length, 1);
  assert.equal(tsx('<span style={override ?? {color:"red"}}/>').length, 1);
  assert.equal(tsx('<span style={on ? {color:"red"} : {color:"var(--kv-ink)"}}/>').length, 1);
  assert.equal(tsx('const red="#fff";const map={red};const a=<path fill={map[key]}/>;').length, 1);
});

test('requires the canonical Shell source in the scanned checkout', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'kv-ui-token-missing-shell-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  execFileSync('git', ['init', '-q', root]);
  const issues = await checkUiTokens(root);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].file, shell);
  assert.match(issues[0].message, /Missing canonical Shell/);
});

test('rejects unresolved UI fonts without evaluating imported values or functions', () => {
  const sources = [
    'import {size} from "./type"; const view=<text fontSize={size}/>;',
    'const view=<text fontSize={computeSize(16)}/>;',
    'const view=<span style={{font:externalFont}}/>;',
    'const view=<span style={{fontSize:externalSize ?? "var(--kv-type-body)"}}/>;',
    'const view=<text fontSize={active ? "var(--kv-type-body)" : importedSize}/>;',
  ];
  for (const source of sources) {
    assert.ok(
      tsx(source).some(({ message }) => message.includes('type token')),
      source,
    );
  }
  assert.deepEqual(tsx('const size="var(--kv-type-body)";const view=<text fontSize={size}/>;'), []);
});

test('reserves the range input, thumb styling and font stack for shared controls', () => {
  assert.equal(css('p { font-family: Arial, sans-serif; }').length, 1);
  assert.equal(css('input::-webkit-slider-thumb { width:20px; }').length, 1);
  assert.equal(css('input[type="range"] { margin:0; }').length, 1);
  assert.equal(tsx('<input type="range" />').length, 1);
});
