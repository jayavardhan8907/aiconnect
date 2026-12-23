import assert from 'node:assert/strict';
import { test } from 'node:test';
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
