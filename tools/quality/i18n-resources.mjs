// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const pluralSuffix = /_(zero|one|two|few|many|other)$/;

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function leaves(value, prefix = []) {
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, child]) => {
      const parts = [...prefix, key];
      return isObject(child) ? Object.entries(leaves(child, parts)) : [[parts.join('.'), child]];
    }),
  );
}

function tokens(text) {
  return [...text.matchAll(/{{\s*([^},]+)(?:,[^}]+)?\s*}}/g)]
    .map((match) => match[1].trim())
    .sort((left, right) => left.localeCompare(right))
    .join(',');
}

function variants(key, reference, source, categories) {
  if (!pluralSuffix.test(key)) {
    return [[key, reference]];
  }
  const base = key.replace(pluralSuffix, '');
  const forms = categories.map((category) => [
    `${base}_${category}`,
    source[`${base}_${category === 'one' ? 'one' : 'other'}`],
  ]);
  return key.endsWith('_zero') ? [[key, reference], ...forms] : forms;
}

function validText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function translationIssue(key, reference, value) {
  if (!validText(value)) {
    return `${key}: missing or empty translation`;
  }
  if (/PLN|(?<!\p{L})zł(?!\p{L})|[€$]|°[CF]|\d{1,2}:\d{2}/u.test(value)) {
    return `${key}: use a regional formatter`;
  }
  if (!validText(reference) || tokens(value) !== tokens(reference)) {
    return `${key}: interpolation parameters differ`;
  }
  return null;
}

export function checkTranslations(english, translated, language) {
  const source = leaves(english);
  const target = leaves(translated);
  const categories = new Intl.PluralRules(language).resolvedOptions().pluralCategories;
  const expected = new Map(
    Object.entries(source).flatMap(([key, reference]) =>
      variants(key, reference, source, categories),
    ),
  );
  const errors = [...expected]
    .map(([key, reference]) => translationIssue(key, reference, target[key]))
    .filter(Boolean);
  const extra = Object.keys(target)
    .filter((key) => !expected.has(key))
    .map((key) => `${key}: unexpected translation key`);
  return [...errors, ...extra];
}

async function namespaceFiles(root, language) {
  return (await readdir(path.join(root, language))).filter((file) => file.endsWith('.json'));
}

async function readNamespace(root, language, file) {
  return JSON.parse(await readFile(path.join(root, language, file), 'utf8'));
}

async function checkLanguage(root, language, files) {
  const actual = await namespaceFiles(root, language);
  const errors = actual
    .filter((file) => !files.includes(file))
    .map((file) => `${language}/${file}: unexpected namespace`);
  for (const file of files) {
    if (!actual.includes(file)) {
      errors.push(`${language}/${file}: missing namespace`);
      continue;
    }
    const [english, translated] = await Promise.all([
      readNamespace(root, 'en', file),
      readNamespace(root, language, file),
    ]);
    errors.push(
      ...checkTranslations(english, translated, language).map((e) => `${language}/${file}: ${e}`),
    );
  }
  return errors;
}

export async function checkLocaleDirectory(root) {
  const files = await namespaceFiles(root, 'en');
  const errors = [];
  for (const language of ['en', 'pl']) {
    errors.push(...(await checkLanguage(root, language, files)));
  }
  return errors;
}
