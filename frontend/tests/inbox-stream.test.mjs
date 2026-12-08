// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { inboxStreamHealthy, subscribeInboxEvents } from '../src/services/inboxStream.ts';

test('many account listeners share one stream, deduplicate replay, reconnect and clean up', async () => {
  const originalFetch = globalThis.fetch;
  const originalStorage = globalThis.localStorage;
  const requests = [];
  globalThis.localStorage = { getItem: () => 'fixture-only' };
  globalThis.fetch = async (url, options) => {
    const request = { url: String(url), signal: options.signal, send: null };
    requests.push(request);
    const stream = new ReadableStream({ start(controller) {
      request.send = event => controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`));
      options.signal.addEventListener('abort', () => controller.error(new DOMException('Aborted', 'AbortError')), { once: true });
    } });
    return new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } });
  };
  const first = [], second = [], duplicate = [];
  const off1 = subscribeInboxEvents(1, event => first.push(event), () => {});
  const off2 = subscribeInboxEvents(2, event => second.push(event), () => {});
  const offDuplicate = subscribeInboxEvents(1, event => duplicate.push(event), () => {});
  try {
    await wait(130);
    assert.equal(requests.length, 1);
    assert.match(requests[0].url, /agents=1%2C2/);
    requests[0].send({ kind: 'ready', revision: 10, agent_id: 0 });
    requests[0].send({ kind: 'incoming', revision: 11, agent_id: 2, sender: '628222', message_id: 'm1' });
    requests[0].send({ kind: 'incoming', revision: 11, agent_id: 2, sender: '628222', message_id: 'm1' });
    await wait(10);
    assert.equal(inboxStreamHealthy(), true);
    assert.deepEqual(first.map(event => event.kind), ['reset']);
    assert.deepEqual(duplicate.map(event => event.kind), ['reset']);
    assert.deepEqual(second.map(event => event.kind), ['reset', 'incoming']);
    off2(); await wait(130);
    assert.equal(requests[0].signal.aborted, true);
    assert.equal(requests.length, 2);
    assert.match(requests[1].url, /agents=1&since=11/);
    // A server restart resets the revision; the next live event must survive.
    requests[1].send({ kind: 'ready', revision: 0, agent_id: 1 });
    requests[1].send({ kind: 'incoming', revision: 1, agent_id: 1, sender: '628111' });
    await wait(10);
    assert.equal(first.at(-1).kind, 'incoming');
    offDuplicate(); await wait(100);
    assert.equal(requests.length, 2, 'removing duplicate listener must not reconnect');
    off1(); await wait(100);
    assert.equal(requests[1].signal.aborted, true);
    assert.equal(inboxStreamHealthy(), false);
  } finally {
    off1(); off2(); offDuplicate(); await wait(100);
    globalThis.fetch = originalFetch;
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});
