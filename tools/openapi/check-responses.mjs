// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import Ajv2020 from 'ajv/dist/2020.js';

const source = new URL('../../validation/openapi/1.0.0/openapi.json', import.meta.url);
// Expose OpenAPI components as JSON Schema definitions without relaxing strict keyword checks.
const { paths, components } = JSON.parse(readFileSync(source, 'utf8'), (key, value) =>
  key === '$ref' ? value.replace('#/components/schemas/', '#/$defs/') : value,
);
const ajv = new Ajv2020({ strict: true, strictTypes: false });
ajv.addFormat('uuid', /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i);
const progress = new URL(components.schemas.ProgressEvent.$ref, source);
for (const file of [new URL('common.defs.json', progress), progress]) {
  const schema = JSON.parse(readFileSync(file, 'utf8'));
  ajv.addSchema(schema);
  if (file === progress) {
    components.schemas.ProgressEvent.$ref = schema.$id;
  }
}

export function checkBody(schema, value, label) {
  const validate = ajv.compile({ $defs: components.schemas, ...schema });
  assert.ok(validate(value), label + ' ' + ajv.errorsText(validate.errors));
}

function checkStream(events, body, label) {
  let count = 0;
  for (const frame of body.split(/\r?\n\r?\n/)) {
    const lines = frame.split(/\r?\n/).filter((line) => line && !line.startsWith(':'));
    if (!lines.length) {
      continue;
    }
    const kind = lines
      .find((line) => line.startsWith('event:'))
      ?.slice(6)
      .trim();
    assert.ok(Object.hasOwn(events, kind), label + ' unknown event ' + kind);
    const data = lines.filter((line) => line.startsWith('data:')).map((line) => line.slice(5));
    const payload = JSON.parse(data.join('\n'));
    assert.equal(payload.kind, kind);
    checkBody(events[kind], payload, label);
    count++;
  }
  assert.ok(count > 0, label + ' empty stream');
}

function operation(route) {
  const [method, path] = route.split(' ');
  const responses = paths[path]?.[method.toLowerCase()]?.responses;
  assert.ok(responses, 'Undocumented ' + route);
  return responses;
}

function checkEmpty(responses, status, type, body, label) {
  assert.equal(body, '', label);
  // A 304 can retain the selected representation's media type.
  if (status === 304 && type) {
    assert.ok(responses[200].content[type.split(';')[0]], label);
  } else {
    assert.equal(type, null, label);
  }
}

function checkResponse({ route, status, type, body, headers }) {
  const responses = operation(route);
  const label = route + ' ' + status;
  const response = responses[status];
  assert.ok(response, label);
  for (const [name, header] of Object.entries(response.headers ?? {})) {
    const key = Object.keys(headers).find(
      (candidate) => candidate.toLowerCase() === name.toLowerCase(),
    );
    if (header.required || key) {
      assert.ok(key, label + ' missing ' + name);
      checkBody(header.schema, headers[key], label + ' ' + name);
    }
  }
  if (!response.content) {
    checkEmpty(responses, status, type, body, label);
    return;
  }
  const media = type?.split(';')[0];
  const content = response.content[media];
  assert.ok(content, label + ' unexpected content type ' + type);
  const stream = media === 'text/event-stream';
  checkBody(content.schema, stream ? body : JSON.parse(body), label);
  if (stream) {
    checkStream(content['x-sse-events'], body, label);
  }
}

function documentedStatuses() {
  const expected = new Set();
  for (const [path, item] of Object.entries(paths)) {
    for (const [method, operation] of Object.entries(item)) {
      if (!operation.responses) {
        continue;
      }
      const route = method.toUpperCase() + ' ' + path;
      Object.keys(operation.responses).forEach((status) => expected.add(route + ' ' + status));
    }
  }
  return expected;
}

function checkCoverage({ routes, responses }) {
  const expected = documentedStatuses();
  routes.forEach(operation);
  for (const response of responses) {
    checkResponse(response);
    expected.delete(response.route + ' ' + response.status);
  }
  assert.deepEqual([...expected], [], 'Missing MockMvc checks');
}

if (process.argv[1] === import.meta.filename) {
  const batch = JSON.parse(readFileSync(0, 'utf8'));
  if (Array.isArray(batch)) {
    batch.forEach(checkResponse);
  } else {
    checkCoverage(batch);
  }
}
