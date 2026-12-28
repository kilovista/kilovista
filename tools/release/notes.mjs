// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

/** The changelog section of one version, without its heading. */
export function releaseNotes(changelog, version) {
  const sections = changelog.split(/^## /m).slice(1);
  const section = sections.find((text) => text.startsWith(`[${version}] - `));
  const notes = section?.slice(section.indexOf('\n')).trim();
  if (!notes) {
    throw new Error(`CHANGELOG.md has no entry for ${version}.`);
  }
  return notes;
}

/** The files whose version differs from the released one. */
export function staleVersions(files, version) {
  return Object.entries(files)
    .filter(([, text]) => /^\s*"?version"?(?::| =) "([^"]+)"/m.exec(text)?.[1] !== version)
    .map(([file]) => file);
}

async function main(tag) {
  const version = tag.replace(/^v/, '');
  const names = ['package.json', 'apps/web/package.json', 'build.gradle.kts'];
  const files = await Promise.all(names.map(async (name) => [name, await readFile(name, 'utf8')]));
  const stale = staleVersions(Object.fromEntries(files), version);
  if (stale.length) {
    throw new Error(`The version is not ${version} in ${stale.join(', ')}.`);
  }
  console.log(releaseNotes(await readFile('CHANGELOG.md', 'utf8'), version));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await main(process.argv[2] ?? '');
}
