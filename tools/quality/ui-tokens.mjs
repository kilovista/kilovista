// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

export const PALETTE = Object.freeze({
  '--kv-primary': '#0766c2',
  '--kv-primary-deep': '#06499d',
  '--kv-white': '#ffffff',
  '--kv-background': '#061a30',
  '--kv-panel': '#082440',
  '--kv-raised': '#0d304f',
  '--kv-ink': '#f1f7fc',
  '--kv-muted': '#b9d2e4',
  '--kv-line': '#245779',
  '--kv-accent': '#12d2f5',
  '--kv-focus': '#ffc44d',
  '--kv-energy-storage': '#32e69a',
  '--kv-energy-ev': '#c1a3f4',
  '--kv-error': '#ff6c75',
});
const THREE_COLOR_TAGS = new Set(
  `ambientLight directionalLight hemisphereLight pointLight
rectAreaLight spotLight lightProbe meshBasicMaterial meshDepthMaterial meshDistanceMaterial
meshLambertMaterial meshMatcapMaterial meshNormalMaterial meshPhongMaterial
meshPhysicalMaterial meshStandardMaterial meshToonMaterial pointsMaterial
lineBasicMaterial lineDashedMaterial shadowMaterial shaderMaterial rawShaderMaterial`.split(/\s+/),
);
const SHELL_FILE = 'apps/web/src/ui/Shell.css';
const COLOR_FUNCTION = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|device-cmyk)\s*\(/i;
const COLOR_PROPERTIES = new Set(
  `color background backgroundColor backgroundImage
outline outlineColor boxShadow textShadow fill stroke stopColor floodColor lightingColor
columnRule columnRuleColor textDecoration textDecorationColor textEmphasis textEmphasisColor
caretColor accentColor scrollbarColor WebkitTextFillColor WebkitTextStroke
WebkitTextStrokeColor filter backdropFilter shapeOutside`
    .toLowerCase()
    .split(/\s+/),
);
for (const side of [
  '',
  'top',
  'right',
  'bottom',
  'left',
  'block',
  'blockstart',
  'blockend',
  'inline',
  'inlinestart',
  'inlineend',
]) {
  COLOR_PROPERTIES.add(`border${side}`);
  COLOR_PROPERTIES.add(`border${side}color`);
}
const TYPE_NAMES = ['caption', 'label', 'body', 'subtitle', 'title', 'brand', 'reading', 'display'];
const TYPE_VALUES = [
  '0.8rem',
  '0.875rem',
  '1rem',
  '1.125rem',
  '1.5rem',
  '1.875rem',
  '2.5rem',
  '4rem',
];
const COLOR_NAMES = new Set(
  `aliceblue antiquewhite aqua aquamarine azure beige bisque black
blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral
cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen
darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon
darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink
deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro
ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory
khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan
lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen
lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen
magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen
mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream
mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid
palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum
powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown
seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen
steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen
accentcolor accentcolortext activetext buttonborder buttonface buttontext canvas canvastext
field fieldtext graytext highlight highlighttext linktext mark marktext selecteditem
selecteditemtext visitedtext activeborder activecaption appworkspace background buttonhighlight
buttonshadow captiontext inactiveborder inactivecaption inactivecaptiontext infobackground infotext
menu menutext scrollbar threedface threedhighlight threedlightshadow threedshadow threeddarkshadow
window windowframe windowtext`.split(/\s+/),
);

function maskTrivia(source) {
  return source.replace(/\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, (match) =>
    match.replace(/[^\n]/g, ' '),
  );
}

export function hasRawColor(value) {
  const text = maskTrivia(value).replace(/var\(\s*--[\w-]+/gi, 'var(');
  if (hasRawColorSyntax(text)) {
    return true;
  }
  return (text.toLowerCase().match(/[a-z][a-z-]*/g) ?? []).some((word) => COLOR_NAMES.has(word));
}

function isTypeValue(value) {
  return value === 'inherit' || TYPE_NAMES.some((name) => value === `var(--kv-type-${name})`);
}

function hasRawColorSyntax(value) {
  const text = maskTrivia(value);
  return /#[\da-f]{3,8}\b/i.test(text) || COLOR_FUNCTION.test(text);
}

function isColorProperty(property) {
  return (
    property.startsWith('--') || COLOR_PROPERTIES.has(property.replaceAll('-', '').toLowerCase())
  );
}

function violation(source, file, offset, message) {
  const lines = source.slice(0, offset).split('\n');
  return { file, line: lines.length, column: lines.at(-1).length + 1, message };
}

function canonicalSpec(property) {
  const color = Object.hasOwn(PALETTE, property);
  if (!color && !property.startsWith('--kv-type-')) {
    return null;
  }
  const expected = color
    ? PALETTE[property]
    : TYPE_VALUES[TYPE_NAMES.indexOf(property.slice('--kv-type-'.length))];
  return { color, expected };
}

function canonicalMessage(entry, spec, context) {
  const value = spec.color ? entry.value.toLowerCase() : entry.value;
  const valid = [
    isCanonicalRoot(entry, context),
    spec.expected !== undefined,
    !context.found.has(entry.property),
    value === spec.expected,
  ].every(Boolean);
  context.found.add(entry.property);
  if (valid) {
    return null;
  }
  return `Use ${entry.property} once in Shell.css :root: ${spec.expected ?? 'an approved type'}.`;
}

function isCanonicalRoot(entry, context) {
  return context.shell && entry.scopes.length === 1 && entry.scopes[0] === ':root';
}

function parseCssDeclaration(state, end) {
  const raw = state.clean.slice(state.start, end);
  const match = /^\s*([\w-]+)\s*:\s*([\s\S]*?)\s*$/.exec(raw);
  if (!match) {
    return;
  }
  const [, rawProperty, original] = match;
  state.entries.push({
    property: rawProperty.startsWith('--') ? rawProperty : rawProperty.toLowerCase(),
    value: original.replace(/\s*!important\s*$/i, '').trim(),
    offset: state.start + raw.indexOf(rawProperty),
    scopes: [...state.scopes],
  });
}

const CSS_BOUNDARIES = {
  '{': (state, index) => {
    state.scopes.push(state.clean.slice(state.start, index).trim());
    state.start = index + 1;
  },
  ';': (state, index) => {
    parseCssDeclaration(state, index);
    state.start = index + 1;
  },
  '}': (state, index) => {
    parseCssDeclaration(state, index);
    state.scopes.pop();
    state.start = index + 1;
  },
};

function advanceCss(state, index) {
  const character = state.clean[index];
  const change = { '(': 1, ')': -1 }[character];
  if (change) {
    state.parentheses += change;
    return;
  }
  if (state.parentheses === 0) {
    CSS_BOUNDARIES[character]?.(state, index);
  }
}

function cssDeclarations(source) {
  const state = { clean: maskTrivia(source), start: 0, parentheses: 0, scopes: [], entries: [] };
  for (let index = 0; index < state.clean.length; index += 1) {
    advanceCss(state, index);
  }
  return state.entries;
}

function rawCssColor(entry) {
  return (
    hasRawColorSyntax(entry.value) || (isColorProperty(entry.property) && hasRawColor(entry.value))
  );
}

function invalidCssFont(entry) {
  const rules = { 'font-size': isTypeValue, font: (value) => value === 'inherit' };
  const validate = rules[entry.property];
  return validate ? !validate(entry.value) : false;
}

function cssMessages(entry) {
  return [
    { invalid: rawCssColor(entry), message: `Use a colour token for ${entry.property}.` },
    {
      invalid: invalidCssFont(entry),
      message: `Use a type token for ${entry.property}; font shorthand permits inherit only.`,
    },
  ]
    .filter((result) => result.invalid)
    .map((result) => result.message);
}

function inspectCssEntry(entry, context) {
  const spec = canonicalSpec(entry.property);
  const messages = spec ? [canonicalMessage(entry, spec, context)] : cssMessages(entry);
  for (const message of messages.filter(Boolean)) {
    context.issues.push(violation(context.source, context.file, entry.offset, message));
  }
}

function missingCanonical(context) {
  if (!context.shell) {
    return [];
  }
  const names = [...Object.keys(PALETTE), ...TYPE_NAMES.map((type) => `--kv-type-${type}`)];
  return names
    .filter((name) => !context.found.has(name))
    .map((name) =>
      violation(
        context.source,
        context.file,
        0,
        `Missing canonical Shell.css :root declaration ${name}.`,
      ),
    );
}

export function validateCss(source, file) {
  const context = {
    source,
    file,
    shell: file.replaceAll('\\', '/') === SHELL_FILE,
    found: new Set(),
    issues: controlIssues(source, file),
  };
  for (const entry of cssDeclarations(source)) {
    inspectCssEntry(entry, context);
  }
  return [...context.issues, ...missingCanonical(context)];
}

function unwrap(ts, node) {
  const wrappers = [
    ts.SyntaxKind.ParenthesizedExpression,
    ts.SyntaxKind.AsExpression,
    ts.SyntaxKind.SatisfiesExpression,
    ts.SyntaxKind.NonNullExpression,
  ];
  while (node && wrappers.includes(node.kind)) {
    node = node.expression;
  }
  return node;
}

function memberValue(ts, property) {
  return ts.isPropertyAssignment(property) ? property.initializer : property.name;
}

function supportedMember(ts, property) {
  return ts.isPropertyAssignment(property) || ts.isShorthandPropertyAssignment(property);
}

function resolveProperty(ts, property, key, resolve) {
  if (!supportedMember(ts, property)) {
    return [];
  }
  const name = property.name.getText().replace(/^['"]|['"]$/g, '');
  if (key && name !== key) {
    return [];
  }
  return resolve(memberValue(ts, property));
}

function resolveMember(ts, object, key, resolve) {
  if (!ts.isObjectLiteralExpression(object)) {
    return [];
  }
  return object.properties.flatMap((property) => resolveProperty(ts, property, key, resolve));
}

function resolveBinary(ts, node, resolve) {
  const logical = [
    ts.SyntaxKind.AmpersandAmpersandToken,
    ts.SyntaxKind.BarBarToken,
    ts.SyntaxKind.QuestionQuestionToken,
  ];
  if (!logical.includes(node.operatorToken.kind)) {
    return [node];
  }
  return node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
    ? resolve(node.right)
    : [...resolve(node.left), ...resolve(node.right)];
}

// Resolution is file-local; it does not execute functions or inspect imported modules.
function createResolver(ts, binding) {
  const members = (node, key, resolve) =>
    resolve(node.expression).flatMap((object) => resolveMember(ts, object, key, resolve));
  const handlers = new Map([
    [
      ts.SyntaxKind.Identifier,
      (node, resolve) => {
        const value = binding(node);
        return value ? resolve(value) : [node];
      },
    ],
    [ts.SyntaxKind.BinaryExpression, (node, resolve) => resolveBinary(ts, node, resolve)],
    [
      ts.SyntaxKind.ConditionalExpression,
      (node, resolve) => [...resolve(node.whenTrue), ...resolve(node.whenFalse)],
    ],
    [
      ts.SyntaxKind.PropertyAccessExpression,
      (node, resolve) => members(node, node.name.text, resolve),
    ],
    [
      ts.SyntaxKind.ElementAccessExpression,
      (node, resolve) =>
        members(
          node,
          ts.isStringLiteral(node.argumentExpression) ? node.argumentExpression.text : undefined,
          resolve,
        ),
    ],
  ]);
  const resolve = (input, seen = new Set()) => {
    const node = unwrap(ts, input);
    if (!node || seen.has(node)) {
      return [];
    }
    const next = new Set([...seen, node]);
    const handler = handlers.get(node.kind);
    return handler ? handler(node, (child) => resolve(child, next)) : [node];
  };
  return resolve;
}

// TypeScript 7 parses through its native API; the virtual project never writes to disk.
function parseTsx(require, source) {
  const { API } = require('typescript/sync');
  const { createFileSystem } = require('typescript/fs');
  const config = '/kv-ui-tokens/tsconfig.json';
  const file = '/kv-ui-tokens/view.tsx';
  const settings = { compilerOptions: { jsx: 'preserve', noLib: true }, files: ['view.tsx'] };
  const fileSystem = createFileSystem([
    [config, JSON.stringify(settings)],
    [file, source],
  ]);
  const api = new API({ cwd: '/kv-ui-tokens' });
  try {
    const snapshot = api.createSnapshot({ openProjects: [config], fileSystem });
    try {
      const program = snapshot.getProjects()[0].program;
      return checkedTree(program, file);
    } finally {
      snapshot.dispose();
    }
  } finally {
    api.close();
  }
}

function checkedTree(program, file) {
  const diagnostics = program.getSyntacticDiagnostics(file);
  if (diagnostics.length > 0) {
    throw new Error(`Cannot check malformed TSX: ${diagnostics[0].text}`);
  }
  const tree = program.getSourceFile(file);
  if (!tree) {
    throw new Error('TypeScript did not return the token gate virtual TSX source.');
  }
  return tree;
}

function isScope(ts, node) {
  return [ts.isBlock, ts.isSourceFile, ts.isFunctionLikeDeclaration].some((predicate) =>
    predicate(node),
  );
}

function scopeOf(ts, node) {
  let scope = node.parent;
  while (scope && !isScope(ts, scope)) {
    scope = scope.parent;
  }
  return scope;
}

function isBinding(ts, node) {
  return (
    [ts.SyntaxKind.VariableDeclaration, ts.SyntaxKind.Parameter].includes(node.kind) &&
    ts.isIdentifier(node.name)
  );
}

function collectScopes(ts, tree) {
  const scopes = new Map();
  const collect = (node) => {
    if (isBinding(ts, node)) {
      const scope = scopeOf(ts, node);
      if (!scopes.has(scope)) {
        scopes.set(scope, new Map());
      }
      scopes.get(scope).set(node.name.text, node.initializer);
    }
    node.forEachChild(collect);
  };
  collect(tree);
  return scopes;
}

function findBinding(scopes, node) {
  for (let scope = node.parent; scope; scope = scope.parent) {
    const names = scopes.get(scope);
    if (names?.has(node.text)) {
      return names.get(node.text);
    }
  }
  return undefined;
}

function numericNode(ts, node) {
  return (
    ts.isNumericLiteral(node) ||
    (ts.isPrefixUnaryExpression(node) && ts.isNumericLiteral(node.operand))
  );
}

function literalValue(context, node) {
  if (context.ts.isStringLiteralLikeNode(node)) {
    return node.text;
  }
  if (numericNode(context.ts, node)) {
    return Number(node.getText(context.tree));
  }
  return undefined;
}

function propertyKind(property) {
  if (['fontSize', 'font'].includes(property)) {
    return 'type';
  }
  return isColorProperty(property) ? 'colour' : null;
}

function invalidType(property, literal) {
  if (typeof literal !== 'string') {
    return true;
  }
  return property === 'font' ? literal !== 'inherit' : !isTypeValue(literal);
}

function invalidColor(literal) {
  if (literal === undefined) {
    return false;
  }
  return typeof literal === 'number' || hasRawColor(literal);
}

function invalidLiteral(context, property, node) {
  const literal = literalValue(context, node);
  return propertyKind(property) === 'type' ? invalidType(property, literal) : invalidColor(literal);
}

function invalidResolved(context, property, expression) {
  const nodes = context.resolve(expression);
  if (nodes.length === 0) {
    return propertyKind(property) === 'type';
  }
  return nodes.some((node) => invalidLiteral(context, property, node));
}

function inspectProperty(context, property, expression, location) {
  const kind = propertyKind(property);
  if (!kind) {
    return;
  }
  if (invalidResolved(context, property, expression)) {
    context.issues.push(
      violation(
        context.source,
        context.file,
        location.getStart(context.tree),
        `Use a ${kind} token for ${property}.`,
      ),
    );
  }
}

function styleProperty(ts, property) {
  if (ts.isPropertyAssignment(property)) {
    return {
      name: property.name.getText().replace(/^['"]|['"]$/g, ''),
      expression: property.initializer,
    };
  }
  if (ts.isShorthandPropertyAssignment(property)) {
    return { name: property.name.text, expression: property.name };
  }
  return null;
}

function inspectStyleProperty(context, property, seen) {
  if (context.ts.isSpreadAssignment(property)) {
    inspectStyle(context, property.expression, seen);
    return;
  }
  const entry = styleProperty(context.ts, property);
  if (entry) {
    inspectProperty(context, entry.name, entry.expression, property);
  }
}

function inspectStyle(context, expression, seen = new Set()) {
  for (const node of context.resolve(expression)) {
    if (!context.ts.isObjectLiteralExpression(node)) {
      continue;
    }
    if (seen.has(node)) {
      continue;
    }
    const next = new Set([...seen, node]);
    node.properties.forEach((property) => inspectStyleProperty(context, property, next));
  }
}

function attributeValue(ts, attribute) {
  return ts.isJsxExpression(attribute.initializer)
    ? attribute.initializer.expression
    : attribute.initializer;
}

function inspectAttribute(context, attribute) {
  const name = attribute.name.getText(context.tree);
  const expression = attributeValue(context.ts, attribute);
  if (name === 'style') {
    inspectStyle(context, expression);
    return;
  }
  if (['fill', 'stroke', 'color', 'fontSize', 'font'].includes(name)) {
    inspectProperty(context, name, expression, attribute);
  }
}

function attributeWithValue(ts, node) {
  return ts.isJsxAttribute(node) && node.initializer;
}

function inspectTag(context, node) {
  if (THREE_COLOR_TAGS.has(node.tagName.getText(context.tree))) {
    return;
  }
  node.attributes.properties
    .filter((attribute) => attributeWithValue(context.ts, attribute))
    .forEach((attribute) => inspectAttribute(context, attribute));
}

function inspectTree(context) {
  const openings = [
    context.ts.SyntaxKind.JsxOpeningElement,
    context.ts.SyntaxKind.JsxSelfClosingElement,
  ];
  const visit = (node) => {
    if (openings.includes(node.kind)) {
      inspectTag(context, node);
    }
    node.forEachChild(visit);
  };
  visit(context.tree);
}

export function validateTsx(source, file, root = process.cwd()) {
  const require = createRequire(path.join(root, 'apps/web/package.json'));
  const ts = require('typescript/ast');
  if (typeof ts.isJsxAttribute !== 'function' || typeof ts.isStringLiteralLikeNode !== 'function') {
    throw new Error('UI token gate requires the pinned TypeScript 7 AST API.');
  }
  const tree = parseTsx(require, source);
  const scopes = collectScopes(ts, tree);
  const resolve = createResolver(ts, (node) => findBinding(scopes, node));
  const context = { ts, tree, source, file, resolve, issues: controlIssues(source, file) };
  inspectTree(context);
  return context.issues;
}

export function isAuthoredUiSource(file) {
  return (
    file.startsWith('apps/web/src/') &&
    /\.(css|tsx)$/.test(file) &&
    !/(?:^|\/)(?:generated|__tests__|__fixtures__|fixtures)(?:\/|$)/.test(file) &&
    !/\.(?:test|spec)\.tsx$/.test(file)
  );
}

async function sourceOrNull(root, file) {
  try {
    return await readFile(path.join(root, file), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

function rawCssControl(source, file) {
  const css = file === SHELL_FILE ? source.replace('font-family: var(--kv-font);', '') : source;
  const font = /font-family\s*:|(?<![-\w])font\s*:\s*(?!\s*inherit\b)[^;{}]*,/i.exec(css);
  if (font || file === 'apps/web/src/ui/Controls.css') {
    return font;
  }
  return /::-(?:webkit-slider|moz-range)|\[type\s*=\s*['"]?range/i.exec(css);
}
function rawControl(source, file) {
  if (file.endsWith('.css')) {
    return rawCssControl(source, file);
  }
  const font = /fontFamily\s*:/.exec(source);
  if (font || file === 'apps/web/src/ui/Slider.tsx') {
    return font;
  }
  return /type\s*=\s*\{?\s*['"]range['"]/.exec(source);
}

function controlIssues(source, file) {
  const match = rawControl(source, file);
  return match ? [violation(source, file, match.index, 'Use the shared font and Slider.')] : [];
}

async function inspectSource(root, file) {
  const source = await sourceOrNull(root, file);
  if (source === null) {
    return [];
  }
  return file.endsWith('.css') ? validateCss(source, file) : validateTsx(source, file, root);
}

export async function checkUiTokens(root) {
  const output = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', 'apps/web/src'],
    { cwd: root, encoding: 'utf8' },
  );
  const files = [...new Set(output.split('\0').filter(isAuthoredUiSource))].sort((left, right) =>
    left.localeCompare(right),
  );
  const issues = [];
  if (!files.includes(SHELL_FILE)) {
    issues.push(
      violation('', SHELL_FILE, 0, 'Missing canonical Shell.css palette and type tokens.'),
    );
  }
  for (const file of files) {
    issues.push(...(await inspectSource(root, file)));
  }
  return issues;
}
