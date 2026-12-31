// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const images = ['server', 'worker', 'web'];

export function pinImages(compose, repository, digests) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) {
    throw new Error('Invalid repository');
  }
  let result = compose;
  for (const [index, component] of images.entries()) {
    const digest = digests[index];
    const ref = 'ghcr.io/kilovista/kilovista/' + component + ':latest';
    if (!/^sha256:[0-9a-f]{64}$/.test(digest) || result.split(ref).length !== 2) {
      throw new Error('Expected one image and a registry digest for ' + component);
    }
    result = result.replace(
      ref,
      'ghcr.io/' + repository.toLowerCase() + '/' + component + '@' + digest,
    );
  }
  for (const [line] of result.matchAll(/^\s*image:.*$/gm)) {
    if (!/@sha256:[0-9a-f]{64}$/.test(line)) {
      throw new Error('Every release image must be immutable');
    }
  }
  return result;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const compose = await readFile(new URL('../../compose.yaml', import.meta.url), 'utf8');
  process.stdout.write(pinImages(compose, process.argv[2], process.argv.slice(3)));
}
