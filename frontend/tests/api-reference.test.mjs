// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import Ajv from 'ajv';
import { buildOpenApiDocument } from '../src/components/api/openapi.ts';

const base = 'https://installation.example/api/v1';
const document = buildOpenApiDocument(base);
const operations = Object.entries(document.paths).flatMap(([path, methods]) =>
  Object.entries(methods).map(([method, operation]) => ({ path, method, ...operation })));
const ajv = new Ajv({ strict: false });
ajv.addFormat('uri', value => URL.canParse(value));

test('every registered public Go route is documented, with no extra route', async () => {
  const main = await readFile(new URL('../../backend/main.go', import.meta.url), 'utf8');
  const registered = [...main.matchAll(/v1\.(GET|POST|PUT|DELETE)\("([^\"]+)"/g)]
    .map(([, method, path]) => `${method} ${path.replace(/:(\w+)/g, '{$1}')}`).sort();
  const documented = operations.map(({ method, path }) => `${method.toUpperCase()} ${path}`).sort();
  assert.deepEqual(documented, registered);
  assert.equal(new Set(operations.map(operation => operation.operationId)).size, operations.length);
});

test('path parameters and pagination produce usable requests against this installation', () => {
  assert.equal(document.servers[0].url, base);
  assert.deepEqual(document.security, [{ bearerAuth: [] }, { apiKeyHeader: [] }]);
  const tags = new Set(document.tags.map(tag => tag.name));
  for (const operation of operations) {
    assert.ok(operation.tags.every(tag => tags.has(tag)));
    const names = [...operation.path.matchAll(/\{(\w+)\}/g)].map(match => match[1]);
    const parameters = operation.parameters.filter(parameter => parameter.in === 'path');
    assert.deepEqual(parameters.map(parameter => parameter.name), names);
    for (const parameter of parameters) {
      assert.equal(parameter.required, true);
      assert.ok(parameter.example, `${operation.path}: ${parameter.name} needs a usable example`);
    }
  }
  const contacts = document.paths['/contacts'].get.parameters;
  assert.equal(contacts.find(parameter => parameter.name === 'per_page').schema.maximum, 500);
  assert.equal(contacts.find(parameter => parameter.name === 'per_page').schema.default, 50);
});

test('all example request bodies validate and required fields follow handler contracts', () => {
  for (const operation of operations) {
    if (!operation.requestBody) continue;
    const { schema, example } = operation.requestBody.content['application/json'];
    const validate = ajv.compile(schema);
    assert.ok(validate(example), `${operation.operationId}: ${JSON.stringify(validate.errors)}`);
  }
  const body = (path, method = 'post') => document.paths[path][method].requestBody.content['application/json'].schema;
  const message = ajv.compile(body('/messages'));
  assert.ok(message({ to: '6281234567890', text: 'Halo' }));
  assert.ok(message({ to: '6281234567890', type: 'image', media_url: 'https://example.com/photo.jpg' }));
  assert.equal(message({ to: '6281234567890', type: 'image' }), false);
  assert.equal(message({ to: '6281234567890', type: 'contact' }), false);
  const group = ajv.compile(body('/groups/{jid}/messages'));
  assert.ok(group({ type: 'text', text: 'Halo grup' }));
  assert.equal(group({ type: 'contact', contact_number: '6281234567890' }), false);
  assert.deepEqual(body('/contacts').required, ['number']);
  assert.equal(ajv.compile(body('/contacts/{number}', 'put'))({}), false);
  assert.deepEqual(body('/otp/request').required, ['to']);
  assert.deepEqual(body('/otp/verify').required, ['to', 'code']);
  assert.deepEqual(body('/broadcasts').required, ['message', 'recipients']);
});

test('media download stays binary and OTP verification remains HTTP 200', () => {
  for (const path of ['/media/{cid}', '/messages/{message_id}/media']) {
    assert.equal(document.paths[path].get.responses['200'].content['*/*'].schema.format, 'binary');
  }
  const verify = document.paths['/otp/verify'].post.responses['200'].content['application/json'];
  const validate = ajv.compile(verify.schema);
  assert.ok(validate({ verified: true }));
  assert.ok(validate({ verified: false, reason: 'Kode salah.' }));
  assert.equal(validate({ verified: false }), false);
  assert.ok(verify.examples.invalid.value.reason);
  assert.ok(document.paths['/status'].get.responses['401']);
  assert.ok(document.paths['/status'].get.responses['429'].headers['Retry-After']);
});

test('audited request edge cases and response details are accurate', () => {
  const body = (path, method = 'post') => document.paths[path][method].requestBody.content['application/json'].schema;
  const message = ajv.compile(body('/messages'));
  assert.equal(message({ to: '628123', text: '   ' }), false);
  assert.equal(message({ to: '', text: 'Halo' }), false);
  assert.ok(message({ to: '628123', type: 'image', media_url: 'http://example.com/image.jpg' }));
  assert.equal(message({ to: '628123', type: 'image', media_url: 'ftp://example.com/image.jpg' }), false);
  assert.equal(ajv.compile(body('/contacts/{number}', 'put'))({ unknown: 'ignored' }), false);
  assert.ok(ajv.compile(body('/otp/request'))({ to: '628123', length: 99, minutes: 0 }));
  const response = path => document.paths[path].post.responses['200'].content['application/json'];
  assert.equal(response('/groups/{jid}/messages').example.message_id, '');
  assert.ok(document.paths['/messages'].post.description.includes('message_id kosong'));
  assert.equal(response('/check').example.data.length, 2);
  assert.equal(response('/check').example.data[0].input, '+6281234567890');
  assert.deepEqual(response('/broadcasts/{id}/cancel').schema.properties.status.enum, ['cancel_requested', 'cancelled']);
  assert.equal(response('/broadcasts/{id}/cancel').examples.pending.value.status, 'cancelled');
  assert.ok(document.paths['/broadcasts'].post.responses['400'].description.includes('offline'));
  assert.equal(document.paths['/media/{cid}'].get.responses['404'].content, undefined);
  assert.ok(document.paths['/messages/{message_id}/media'].get.responses['404'].content['application/json']);
  for (const path of ['/contacts', '/chats', '/chats/{number}/messages', '/broadcasts', '/broadcasts/{id}/recipients']) {
    assert.ok(document.paths[path].get.parameters.find(parameter => parameter.name === 'limit'));
  }
});

test('documented error codes cover each handler and message delivery helper', async () => {
  const root = new URL('../../backend/handlers/', import.meta.url);
  const files = await Promise.all(['api_public.go', 'api_resources.go', 'api_broadcast.go', 'api_otp.go'].map(name => readFile(new URL(name, root), 'utf8')));
  const source = files.join('\n');
  const main = await readFile(new URL('../../backend/main.go', import.meta.url), 'utf8');
  for (const [, method, goPath, handler] of main.matchAll(/v1\.(GET|POST|PUT|DELETE)\("([^\"]+)", handlers\.(\w+)\)/g)) {
    const start = source.indexOf(`func ${handler}(`);
    assert.ok(start >= 0, handler);
    const end = source.indexOf('\nfunc ', start + 1);
    const fn = source.slice(start, end < 0 ? undefined : end);
    const codes = [...fn.matchAll(/c\.(?:JSON|AbortWithStatus)\((\d{3})/g)].map(match => match[1]);
    if (fn.includes('deliverAPIMessage(')) codes.push('400', '409', '502');
    const operation = document.paths[goPath.replace(/:(\w+)/g, '{$1}')][method.toLowerCase()];
    for (const code of codes) assert.ok(operation.responses[code], `${method} ${goPath} missing HTTP ${code}`);
  }
});

test('response examples use actual Go JSON field names and broadcast states', async () => {
  const wa = await readFile(new URL('../../backend/services/wa.go', import.meta.url), 'utf8');
  for (const [name, path, method] of [['WAGroup', '/groups', 'get'], ['NumberCheck', '/check', 'post']]) {
    const definition = wa.split(`type ${name} struct {`)[1].split('\n}')[0];
    const keys = [...definition.matchAll(/json:"([^",]+)"/g)].map(match => match[1]).sort();
    const sample = document.paths[path][method].responses['200'].content['application/json'].example.data[0];
    assert.deepEqual(Object.keys(sample).sort(), keys);
  }
  const models = await readFile(new URL('../../backend/models/broadcast.go', import.meta.url), 'utf8');
  const statuses = [...models.matchAll(/Broadcast\w+\s*= "([^"]+)"/g)].map(match => match[1]);
  const description = document.paths['/broadcasts'].get.parameters.find(parameter => parameter.name === 'status').description;
  for (const status of statuses) assert.ok(description.includes(status), `Missing broadcast status ${status}`);
});
