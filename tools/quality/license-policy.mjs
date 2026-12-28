// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { worktreeFiles } from './worktree-files.mjs';

export const APACHE = 'Apache-2.0';
export const CC_BY = 'CC-BY-4.0';
export const CC0 = 'CC0-1.0';

const KILOVISTA_COPYRIGHT = '2026 Kilovista contributors';
const GRADLE_COPYRIGHT = '2015 the original authors';
const SPDX_LICENSE_TAG = 'SPDX-' + 'License-Identifier';
const CC0_DATA_PREFIXES = ['validation/cases/'];

const CENTRAL_RULES = [
  {
    paths: ['**/*.json', '**/*.lockfile', 'pnpm-lock.yaml'],
    suffixes: ['.json', '.lockfile'],
    files: ['pnpm-lock.yaml'],
    copyright: KILOVISTA_COPYRIGHT,
    license: APACHE,
  },
  {
    paths: [
      'apps/web/public/favicon.ico',
      'apps/web/public/apple-touch-icon.png',
      'apps/web/public/icon-192.png',
      'apps/web/public/icon-512.png',
      'apps/web/public/site.webmanifest',
      'apps/web/public/welcome-0.webp',
      'apps/web/public/welcome-1.webp',
      'apps/web/public/welcome-2.webp',
    ],
    files: [
      'apps/web/public/favicon.ico',
      'apps/web/public/apple-touch-icon.png',
      'apps/web/public/icon-192.png',
      'apps/web/public/icon-512.png',
      'apps/web/public/site.webmanifest',
      'apps/web/public/welcome-0.webp',
      'apps/web/public/welcome-1.webp',
      'apps/web/public/welcome-2.webp',
    ],
    copyright: KILOVISTA_COPYRIGHT,
    license: APACHE,
  },
  {
    paths: ['gradlew', 'gradlew.bat', 'gradle/wrapper/**'],
    prefixes: ['gradle/wrapper/'],
    files: ['gradlew', 'gradlew.bat'],
    copyright: GRADLE_COPYRIGHT,
    license: APACHE,
  },
  {
    paths: ['docs/images/*.webp', 'docs/images/*.jpg', 'docs/images/avatar.png'],
    glob: true,
    copyright: KILOVISTA_COPYRIGHT,
    license: CC_BY,
  },
  {
    paths: ['validation/cases/**'],
    prefixes: CC0_DATA_PREFIXES,
    copyright: KILOVISTA_COPYRIGHT,
    license: CC0,
  },
];

function startsWithAny(file, prefixes = []) {
  return prefixes.some((prefix) => file.startsWith(prefix));
}

function endsWithAny(file, suffixes = []) {
  return suffixes.some((suffix) => file.endsWith(suffix));
}

function centralRuleMatches(file, rule) {
  return [
    rule.glob && rule.paths.some((pattern) => path.matchesGlob(file, pattern)),
    rule.files?.includes(file),
    startsWithAny(file, rule.prefixes),
    endsWithAny(file, rule.suffixes),
  ].includes(true);
}

export function expectedLicense(file) {
  if (startsWithAny(file, CC0_DATA_PREFIXES)) {
    return CC0;
  }
  if (file.endsWith('.md') || file.startsWith('docs/')) {
    return CC_BY;
  }
  return APACHE;
}

function isPolicyFile(file) {
  return (
    file === 'LICENSE' || file === 'REUSE.toml' || /^LICENSES\/[A-Za-z0-9-.]+\.txt$/.test(file)
  );
}

function centralRuleFor(file) {
  return CENTRAL_RULES.findLast((rule) => centralRuleMatches(file, rule));
}

function validateCentralRule(file, rule) {
  const errors = [];
  const license = expectedLicense(file);
  if (rule.license !== license) {
    errors.push(`${file}: central SPDX rule uses ${rule.license}; expected ${license}.`);
  }
  return errors;
}

export function validateFileMetadata(file, source) {
  if (isPolicyFile(file)) {
    return [];
  }

  const rule = centralRuleFor(file);
  if (rule) {
    return validateCentralRule(file, rule);
  }

  return validateInlineMetadata(file, source);
}

function validateInlineMetadata(file, source) {
  const header = source.split(/\r?\n/u).slice(0, 20).join('\n');
  const license = expectedLicense(file);
  const errors = [];

  if (!header.includes(`SPDX-FileCopyrightText: ${KILOVISTA_COPYRIGHT}`)) {
    errors.push(`${file}: missing SPDX-FileCopyrightText in the first 20 lines.`);
  }
  if (!header.includes(`${SPDX_LICENSE_TAG}: ${license}`)) {
    errors.push(`${file}: missing ${SPDX_LICENSE_TAG}: ${license} in the first 20 lines.`);
  }

  return errors;
}

function formatTomlArray(values) {
  return `[${values.map((value) => `"${value}"`).join(', ')}]`;
}

export function expectedReuseToml() {
  const sections = CENTRAL_RULES.map(
    (rule) => `[[annotations]]
path = ${formatTomlArray(rule.paths)}
precedence = "override"
SPDX-FileCopyrightText = "${rule.copyright}"
SPDX-License-Identifier = "${rule.license}"
`,
  );

  return `version = 1\n\n${sections.join('\n')}`;
}

async function validateRepositoryFile(root, file) {
  if (isPolicyFile(file) || centralRuleFor(file)) {
    return validateFileMetadata(file, '');
  }

  const source = await readFile(path.join(root, file), 'utf8');
  return validateFileMetadata(file, source);
}

async function validateReuseToml(root) {
  const actual = await readFile(path.join(root, 'REUSE.toml'), 'utf8');
  return actual === expectedReuseToml()
    ? []
    : ['REUSE.toml does not match the centrally annotated SPDX policy.'];
}

export async function checkLicensePolicy(root) {
  const files = worktreeFiles(root, true).sort();
  const fileErrors = await Promise.all(files.map((file) => validateRepositoryFile(root, file)));
  return [...(await validateReuseToml(root)), ...fileErrors.flat()];
}
