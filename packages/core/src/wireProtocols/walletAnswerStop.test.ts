// Verify the chunks the protocol receives when a provider and its caller finish at different times.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askWallet } from './walletAnswer.ts';
import type { ProviderSession } from '../types.ts';

function ask(chat: ProviderSession['chat'], signal?: AbortSignal) {
  return askWallet({ providerId: 'test', model: 'test', chat }, { messages: [], signal });
}

function reply(content: string) {
  return { model: 'test', finishReason: 'stop' as const, message: { role: 'assistant' as const, content } };
}

test('stopping while a reader is paused discards its remaining queue', async () => {
  const control = new AbortController();
  const answer = ask(async ({ onText }) => {
    onText?.('first');
    onText?.('second');
    return reply('firstsecond');
  }, control.signal);
  const stream = answer.texts();
  assert.equal((await stream.next()).value, 'first');
  control.abort();
  await assert.rejects(stream.next(), { name: 'AbortError' });
});
