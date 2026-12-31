// SPDX-FileCopyrightText: 2026 Kilovista contributors
// SPDX-License-Identifier: Apache-2.0

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const documentPath = resolve(root, 'validation/openapi/1.0.0/openapi.json');
const outputArgument = process.argv.indexOf('--output');
const outputPath =
  outputArgument < 0
    ? resolve(root, 'apps/web/src/api/client.ts')
    : resolve(process.argv[outputArgument + 1]);
const document = JSON.parse(readFileSync(documentPath, 'utf8'));
const components = document.components.schemas;
const progressPath = '../../schema/result/1.0.0/progress-event.schema.json';
const progress = JSON.parse(readFileSync(resolve(dirname(documentPath), progressPath), 'utf8'));
const common = JSON.parse(
  readFileSync(resolve(dirname(documentPath), dirname(progressPath), 'common.defs.json'), 'utf8'),
);

const componentNames = new Map(
  Object.keys(components).map((name) => ['#/components/schemas/' + name, name]),
);

function reference(ref, source) {
  if (componentNames.has(ref)) {
    return componentNames.get(ref);
  }
  if (ref === progressPath) {
    return typeOf(progress, progress);
  }
  return definitionType(ref, source);
}

function definitionType(ref, source) {
  const [file, pointer] = ref.split('#');
  const target = new Map([
    ['', source],
    ['common.defs.json', common],
  ]).get(file);
  const name = /^\/\$defs\/(\w+)$/.exec(pointer)?.[1];
  const definition = target?.$defs[name];
  if (!definition) {
    throw new Error('Unsupported schema reference ' + ref);
  }
  return typeOf(definition, target);
}

function objectType(schema, source) {
  if (schema.additionalProperties) {
    return 'Record<string,' + typeOf(schema.additionalProperties, source) + '>';
  }
  const fields = Object.entries(schema.properties).map(([key, value]) => {
    const optional = schema.required.includes(key) ? '' : '?';
    return JSON.stringify(key) + optional + ':' + typeOf(value, source);
  });
  return '{' + fields.join(';') + '}';
}

const primitives = new Map([
  ['integer', 'number'],
  ['number', 'number'],
  ['boolean', 'boolean'],
  ['string', 'string'],
  ['null', 'null'],
]);

function structuralType(schema, source) {
  if (schema.type === 'array') {
    return 'Array<' + typeOf(schema.items, source) + '>';
  }
  if (schema.type === 'object') {
    return objectType(schema, source);
  }
  if (primitives.has(schema.type)) {
    return primitives.get(schema.type);
  }
  throw new Error('Unsupported schema ' + JSON.stringify(schema));
}

function typeOf(schema, source) {
  if (schema.$ref) {
    return reference(schema.$ref, source);
  }
  return valueType(schema, source);
}

function valueType(schema, source) {
  if (schema.const !== undefined) {
    return JSON.stringify(schema.const);
  }
  if (schema.enum) {
    return schema.enum.map((value) => JSON.stringify(value)).join('|');
  }
  if (schema.oneOf) {
    return schema.oneOf.map((item) => typeOf(item, source)).join('|');
  }
  return structuralType(schema, source);
}

const declarations = Object.entries(components).map(
  ([name, schema]) => 'export type ' + name + ' = ' + typeOf(schema) + ';',
);

function successContent(responses) {
  return (responses[200] ?? responses[202]).content;
}

function renderUrl(path, operation, args) {
  const parameters = operation.parameters ?? [];
  const route = path.replace(/\{(\w+)\}/g, (_, name) => {
    const parameter = parameters.find((item) => item.name === name);
    args.push(name + ': ' + (parameter ? typeOf(parameter.schema) : 'string'));
    if (parameter?.schema.type === 'integer') {
      return '${' + name + '}';
    }
    return '${encodeURIComponent(' + name + ')}';
  });
  const query = parameters
    .filter((p) => p.in === 'query')
    .map((p) => {
      args.push(p.name + ': ' + typeOf(p.schema));
      return p.name + '=${encodeURIComponent(' + p.name + ')}';
    });
  const suffix = query.length ? ' + `?' + query.join('&') + '`' : '';
  return 'new URL(`' + route + '`' + suffix + ',baseUrl).toString()';
}
function renderBody(operation, args, options) {
  args.push('input: ' + typeOf(operation.requestBody.content['application/json'].schema));
  const headers = ["'Content-Type':'application/json'"];
  if (operation.parameters?.some((p) => p.in === 'header' && p.name === 'Idempotency-Key')) {
    args.push('idempotencyKey: string');
    headers.push("'Idempotency-Key':idempotencyKey");
  }
  options.push('headers:{' + headers.join(',') + '}', 'body:JSON.stringify(input)');
}

function renderMethod(path, verb, operation) {
  const args = [];
  const url = renderUrl(path, operation, args);
  const content = successContent(operation.responses);
  const events = content['text/event-stream']?.['x-sse-events'];
  let call;
  if (events) {
    args.push('lastEventId?: string', 'signal?: AbortSignal');
    call = 'streamSse<' + typeOf(events.snapshot) + '>(transport,' + url + ',lastEventId,signal)';
  } else {
    const options = ['method: ' + JSON.stringify(verb.toUpperCase())];
    if (operation.requestBody) {
      renderBody(operation, args, options);
    }
    args.push('signal?: AbortSignal');
    options.push('signal');
    call =
      'requestJson<' +
      typeOf(content['application/json'].schema) +
      '>(transport,' +
      url +
      ',{' +
      options.join(',') +
      '})';
  }
  return operation.operationId + '(' + args.join(',') + '){return ' + call + ';},';
}

const methods = Object.entries(document.paths).flatMap(([path, item]) =>
  Object.entries(item)
    .filter(([verb]) => verb !== 'parameters')
    .map(([verb, operation]) => renderMethod(path, verb, operation)),
);

const runtime = `export interface SseEvent<T> {
  id: string;
  event: string;
  data: T;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: unknown,
    public readonly retryAfter: string | null = null,
  ) {
    super(\`Kilovista API returned HTTP \${status}\`);
  }
}

async function requestJson<T>(transport: typeof fetch, url: string, init: RequestInit): Promise<T> {
  return (await (await requestResponse(transport, url, init)).json()) as T;
}

async function requestResponse(transport: typeof fetch, url: string, init: RequestInit) {
  const response = await transport(url, init);
  if (!response.ok) {
    const text = await response.text();
    let body: unknown = text;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    throw new ApiError(response.status, body, response.headers.get('Retry-After'));
  }
  return response;
}

async function* streamSse<T>(
  transport: typeof fetch,
  url: string,
  lastEventId?: string,
  signal?: AbortSignal,
): AsyncGenerator<SseEvent<T>> {
  const reader = await openSse(transport, url, lastEventId, signal);
  const decoder = new TextDecoder();
  let buffer = "";
  let afterCr = false;
  try {
    while (true) {
      const chunk = await reader.read();
      let text = decoder.decode(chunk.value, { stream: !chunk.done });
      if (text) {
        if (afterCr && text.startsWith("\\n")) {
          text = text.slice(1);
        }
        afterCr = text.endsWith("\\r");
        buffer += text.replaceAll(/\\r\\n?/g, "\\n");
      }
      let boundary = buffer.indexOf("\\n\\n");
      while (boundary >= 0) {
        const frame = parseSseFrame<T>(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 2);
        if (frame) {
          yield frame;
        }
        boundary = buffer.indexOf("\\n\\n");
      }
      if (chunk.done) {
        break;
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

async function openSse(
  transport: typeof fetch,
  url: string,
  lastEventId?: string,
  signal?: AbortSignal,
) {
  const headers = lastEventId ? { "Last-Event-ID": lastEventId } : undefined;
  const response = await transport(url, { headers, signal });
  if (!response.ok) {
    throw new ApiError(response.status, await response.text(), response.headers.get('Retry-After'));
  }
  if (!response.body) {
    throw new Error("Progress response has no body");
  }
  return response.body.getReader();
}

function sseField(line: string) {
  const colon = line.indexOf(":");
  if (colon < 0) {
    return { field: line, value: "" };
  }
  const raw = line.slice(colon + 1);
  return { field: line.slice(0, colon), value: raw.startsWith(" ") ? raw.slice(1) : raw };
}

function parseSseFrame<T>(frame: string): SseEvent<T> | null {
  let id = "";
  let event = "";
  const data: string[] = [];
  for (const line of frame.split("\\n")) {
    const { field, value } = sseField(line);
    if (field === "data") { data.push(value); }
    if (field === "event") { event = value; }
    if (field === "id" && !value.includes("\\0")) { id = value; }
  }
  // Kilovista progress events carry their own run-scoped id and event type.
  const json = data.join("\\n");
  return id && event && json ? { id, event, data: JSON.parse(json) as T } : null;
}

export function createKilovistaClient(baseUrl: string, transport: typeof fetch = fetch) {
  return {
${methods.join('\n')}
  };
}
`;

const banner =
  '// SPDX-FileCopyrightText: 2026 Kilovista contributors\n' +
  '// SPDX-License-Identifier: Apache-2.0\n' +
  '// Generated from validation/openapi/1.0.0/openapi.json. Do not edit.\n';
const raw = banner + declarations.join('\n\n') + '\n\n' + runtime;
const { format } = await import('oxfmt');
const formatterOptions = JSON.parse(readFileSync(resolve(root, '.oxfmtrc.json'), 'utf8'));
const formatted = await format('apps/web/src/api/client.ts', raw, formatterOptions);
if (formatted.errors.length > 0) {
  const messages = formatted.errors.map((error) => error.message).join('; ');
  throw new Error(`Generated API client formatting failed: ${messages}`);
}
const expected = formatted.code;
if (process.argv.includes('--check')) {
  const current = readFileSync(outputPath, 'utf8');
  if (current !== expected) {
    throw new Error('Generated API client is stale; run pnpm generate:openapi');
  }
} else {
  writeFileSync(outputPath, expected);
}
