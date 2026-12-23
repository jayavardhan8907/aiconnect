// Tool call history must preserve which result answers which call before dispatch to a provider.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openAiChat } from './openAiChat.ts';

const url = new URL('https://example.org/v1/chat/completions');
const call = { id: 'a', type: 'function', function: { name: 'search', arguments: '{}' } };
const answer = { role: 'assistant', tool_calls: [call] };
const result = { role: 'tool', tool_call_id: 'a', content: 'Found' };
const question = { role: 'user', content: 'Search' };
const bad = { status: 400 };

test('a second result cannot answer an already completed call', () => {
  assert.throws(() => openAiChat.read({ messages: [question, answer, result, result] }, url), bad);
});

test('parallel calls cannot overwrite the name of an outstanding call', () => {
  const other = { ...call, function: { name: 'reserve', arguments: '{}' } };
  const messages = [question, { ...answer, tool_calls: [call, other] }, result];
  assert.throws(() => openAiChat.read({ messages }, url), bad);
});

test('a fresh turn may reuse a completed id', () => {
  const messages = [question, answer, result, question, answer, result];
  assert.equal(openAiChat.read({ messages }, url).request.messages.length, 6);
});
