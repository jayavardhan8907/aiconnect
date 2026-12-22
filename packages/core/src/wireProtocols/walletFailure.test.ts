// A rejected connection still returns a readable error in the caller's protocol.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWalletFetch } from './walletFetch.ts';

async function failed(reason: unknown) {
  const send = createWalletFetch(async () => { throw reason; });
  return send('https://example.org/v1/chat/completions', {
    method: 'POST', body: JSON.stringify({ messages: [{ role: 'user', content: 'Hello' }] }),
  });
}

test('an absent rejection reason does not throw a second error', async () => {
  for (const reason of [null, undefined, Object.create(null)]) {
    const response = await failed(reason);
    assert.equal(response.status, 500);
    assert.equal((await response.json()).error.message, 'AI request failed');
  }
});

test('a network sentinel or out-of-range status does not break Response construction', async () => {
  for (const status of [0, 600, Infinity, 401.5]) {
    assert.equal((await failed({ status, message: 'offline' })).status, 500);
  }
});

test('a rejected operation cannot report success or redirect a client', async () => {
  for (const status of [200, 204, 302, 304]) {
    assert.equal((await failed({ status, message: 'failed' })).status, 500);
  }
});

test('provider errors retain the HTTP status and message', async () => {
  const response = await failed({ status: 429, message: 'limited' });
  assert.equal(response.status, 429);
  assert.equal((await response.json()).error.message, 'limited');
});
