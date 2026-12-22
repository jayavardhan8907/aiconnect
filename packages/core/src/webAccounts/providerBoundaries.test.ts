// Bytes rather than chunk boundaries drive the deadline. Stop applies to buffered events too.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { webSession } from './openAiCompatibleSession.ts';
import { PROVIDER_SILENCE_MS, ProviderSilence } from './providerSilence.ts';

test('a zero-byte chunk does not postpone the provider deadline', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const clock = new ProviderSilence();
  const body = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) {
      controller.enqueue(new Uint8Array(0));
    },
  });
  const reader = clock.watch(body).getReader();
  clock.heard();
  t.mock.timers.tick(PROVIDER_SILENCE_MS - 1);
  await reader.read();
  t.mock.timers.tick(1);
  assert.equal(clock.expired, true);
});

test('a late byte cannot rearm an ended provider timer', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const clock = new ProviderSilence();
  const body = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) {
      controller.enqueue(new Uint8Array([65]));
      controller.close();
    },
  });
  const reader = clock.watch(body).getReader();
  clock.heard();
  clock.end();
  assert.equal((await reader.read()).value?.[0], 65);
  t.mock.timers.tick(PROVIDER_SILENCE_MS);
  assert.equal(clock.signal.aborted, false);
});

for (const phase of ['start', 'first delta']) {
  test('stopping at ' + phase + ' discards remaining events in the same HTTP chunk', async () => {
    const controller = new AbortController();
    const stop = new Error('stop');
    const events = ['one', 'two'].map((content) => ({ choices: [{ delta: { content } }] }));
    const data = events.map((event) => 'data: ' + JSON.stringify(event) + '\n\n').join('') + 'data: [DONE]\n\n';
    const session = webSession({
      providerId: 'openrouter', providerName: 'Test', model: 'test', endpoint: 'https://example.org/',
      credential: async () => null, renew: async () => null, onRefused: () => undefined,
      fetch: async () => new Response(data),
    });
    const chunks: string[] = [];
    const answer = session.chat({
      messages: [], signal: controller.signal,
      onStart: () => {
        if (phase === 'start') {
          controller.abort(stop);
        }
      },
      onText: (part) => {
        chunks.push(part);
        controller.abort(stop);
      },
    });
    await assert.rejects(answer, (reason: unknown) => reason === stop);
    assert.deepEqual(chunks, phase === 'start' ? [] : ['one']);
  });
}
