// Each model step owns its text callback only while that step is active.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runConversation } from './toolLoop.ts';
import type { ProviderSession } from './types.ts';

test('a finished model step cannot append text during the next step or after the turn', async () => {
  const chunks: string[] = [];
  const callbacks: Array<(text: string) => void> = [];
  const session: ProviderSession = {
    providerId: 'test',
    model: 'test',
    chat: async ({ onText }) => {
      assert.ok(onText);
      callbacks.push(onText);
      if (callbacks.length === 1) {
        onText('checking');
        const toolCalls = [{ id: 'a', name: 'lookup', arguments: {} }];
        const message = { role: 'assistant' as const, content: 'checking', toolCalls };
        return { model: 'test', finishReason: 'toolCalls', message };
      }
      callbacks[0]('stale');
      onText('done');
      return { model: 'test', finishReason: 'stop', message: { role: 'assistant', content: 'done' } };
    },
  };
  await runConversation({
    session, messages: [{ role: 'user', content: 'Look up the book' }],
    tools: {
      listTools: async () => [{ name: 'lookup', description: 'Find the book', inputSchema: {} }],
      callTool: async () => 'found',
    },
    onText: (text) => chunks.push(text),
  });
  callbacks[1]('late');
  assert.deepEqual(chunks, ['checking', 'done']);
});

test('stopping from onText drops later chunks even if the provider keeps writing', async () => {
  const controller = new AbortController();
  const chunks: string[] = [];
  const session: ProviderSession = {
    providerId: 'test',
    model: 'test',
    chat: async ({ onText }) => {
      onText?.('first');
      onText?.('ignored');
      return { model: 'test', finishReason: 'stop', message: { role: 'assistant', content: 'first' } };
    },
  };
  await runConversation({
    session, signal: controller.signal, messages: [{ role: 'user', content: 'Hello' }],
    onText: (text) => {
      chunks.push(text);
      controller.abort();
    },
  });
  assert.deepEqual(chunks, ['first']);
});
