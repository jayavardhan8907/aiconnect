// Verify the chunks the protocol receives when a provider and its caller finish at different times.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askWallet } from './walletAnswer.ts';
import type { ProviderSession } from '../types.ts';

function ask(chat: ProviderSession['chat'], signal?: AbortSignal) {
  return askWallet({ providerId: 'test', model: 'test', chat }, { messages: [], signal });
}

async function collect(texts: AsyncGenerator<string>) {
  const chunks: string[] = [];
  for await (const text of texts) {
    chunks.push(text);
  }
  return chunks;
}

function reply(content: string) {
  return { model: 'test', finishReason: 'stop' as const, message: { role: 'assistant' as const, content } };
}

test('a keepalive before a tool-only answer creates no text item', async () => {
  const answer = ask(async ({ onText }) => {
    onText?.('');
    const toolCalls = [{ name: 'search', arguments: {}, id: 'c' }];
    return { ...reply(''), finishReason: 'toolCalls', message: { ...reply('').message, toolCalls } };
  });
  assert.deepEqual(await collect(answer.texts()), []);
});

test('a late callback cannot append text to a settled answer', async () => {
  let emit: ((delta: string) => void) | undefined;
  const answer = ask(async ({ onText }) => {
    emit = onText;
    return reply('done');
  });
  await answer.result;
  emit?.('late');
  assert.deepEqual(await collect(answer.texts()), ['done']);
});
