// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';

function schema(name) {
  const file = new URL(`../../validation/schema/result/1.0.0/${name}.json`, import.meta.url);
  return JSON.parse(readFileSync(file, 'utf8'));
}

const ajv = new Ajv2020({ allErrors: true });
ajv.addSchema(schema('common.defs'));
const validate = ajv.compile(schema('progress-event.schema'));
if (!validate(JSON.parse(readFileSync(0, 'utf8')))) {
  throw new Error(ajv.errorsText(validate.errors));
}
