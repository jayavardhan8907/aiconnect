// A replayed result must not answer an already completed call in either history format.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anthropicMessages } from './anthropicMessages.ts';
import { createOpenAiResponses } from './openAiResponses.ts';

function responses(duplicate: boolean) {
  const call = { type: 'function_call', name: 'search', call_id: 'id1', arguments: '{}' };
  const result = { type: 'function_call_output', call_id: 'id1', output: 'first' };
  const next = { ...result, output: 'second' };
  const input = duplicate ? [call, result, next] : [call, result, call, next];
  return createOpenAiResponses().read({ input }, new URL('https://example.org/v1/responses')).request.messages;
}

function anthropic(duplicate: boolean) {
  const call = { role: 'assistant', content: [{ type: 'tool_use', name: 'search', id: 'id1', input: {} }] };
  const result = { type: 'tool_result', tool_use_id: 'id1', content: 'first' };
  const next = { ...result, content: 'second' };
  const messages = duplicate
    ? [call, { role: 'user', content: [result, next] }]
    : [call, { role: 'user', content: [result] }, call, { role: 'user', content: [next] }];
  return anthropicMessages.read({ messages }, new URL('https://example.org/v1/messages')).request.messages;
}

for (const read of [responses, anthropic]) {
  test(read.name + ' rejects a second result for a completed call', () => {
    assert.throws(() => read(true), { status: 400 });
  });

  test(read.name + ' lets a later turn reuse a completed call id', () => {
    const results = read(false).filter((message) => message.role === 'tool');
    assert.deepEqual(results.map((message) => message.content), ['first', 'second']);
  });
}
