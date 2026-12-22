// Tool budgets and actual results determine whether the loop can finish without text.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runConversation } from './toolLoop.ts';
import type { ProviderSession, ToolSource } from './types.ts';

const tools: ToolSource = {
  listTools: async () => [{ name: 'search', description: 'Search', inputSchema: { type: 'object' } }],
  callTool: async () => 'Found',
};

test('invalid tool budgets are refused before contacting the provider', async () => {
  let requests = 0;
  const session: ProviderSession = {
    providerId: 'test', model: 'test',
    chat: async () => {
      requests += 1;
      return { message: { role: 'assistant', content: 'Done' }, finishReason: 'stop', model: 'test' };
    },
  };
  for (const maxToolCalls of [1.5, -1, NaN, Infinity]) {
    await assert.rejects(runConversation({ session, tools, messages: [], maxToolCalls }), RangeError);
  }
  assert.equal(requests, 0);
  await runConversation({ session, tools, messages: [], maxToolCalls: 0 });
  assert.equal(requests, 1);
});

test('a refused call alone cannot turn an empty final answer into a success', async () => {
  let step = 0;
  const session: ProviderSession = {
    providerId: 'test', model: 'test',
    chat: async () => {
      if (step++ === 0) {
        const toolCalls = [{ id: 'a', name: 'unavailable', arguments: {} }];
        return { message: { role: 'assistant', content: '', toolCalls }, finishReason: 'toolCalls', model: 'test' };
      }
      return { message: { role: 'assistant', content: '' }, finishReason: 'stop', model: 'test' };
    },
  };
  await assert.rejects(runConversation({ session, tools, messages: [{ role: 'user', content: 'Find' }] }),
    { code: 'answer_interrupted' });
});
