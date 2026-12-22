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

test('a final response that completes a streamed prefix supplies only the missing suffix', async () => {
  const answer = ask(async ({ onText }) => {
    onText?.('one');
    onText?.(' two');
    return reply('one two three');
  });
  assert.deepEqual(await collect(answer.texts()), ['one', ' two', ' three']);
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

test('stopping before start rejects with the exact reason even when the provider ignores the signal', async () => {
  const control = new AbortController();
  let release!: (value: ReturnType<typeof reply>) => void;
  const answer = ask(() => new Promise((resolve) => { release = resolve; }), control.signal);
  const stopped = new Error('stopped');
  control.abort(stopped);
  release(reply('late'));
  await assert.rejects(answer.result, (e: unknown) => e === stopped);
  await assert.rejects(answer.started, (e: unknown) => e === stopped);
});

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
