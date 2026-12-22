// Tool call history must preserve which result answers which call before dispatch to a provider.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { geminiContents } from './geminiContents.ts';
import { openAiChat } from './openAiChat.ts';
import { createOpenAiResponses } from './openAiResponses.ts';
import { anthropicMessages } from './anthropicMessages.ts';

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

test('a missing Anthropic tool_use id cannot match a missing tool_use_id', () => {
  const messages = [
    question,
    { role: 'assistant', content: [{ type: 'tool_use', name: 'search', input: {} }] },
    { role: 'user', content: [{ type: 'tool_result', content: 'Found' }] },
  ];
  assert.throws(() => anthropicMessages.read({ messages }, url), bad);
});

test('Responses history requires a string call_id on both sides', () => {
  const input = [
    { type: 'function_call', name: 'search', call_id: 7, arguments: '{}' },
    { type: 'function_call_output', call_id: 7, output: 'Found' },
  ];
  assert.throws(() => createOpenAiResponses().read({ input }, url), bad);
});

test('an unnamed function cannot enter the model catalog', () => {
  const tools = [{ type: 'function', function: { parameters: { type: 'object' } } }];
  assert.throws(() => openAiChat.read({ messages: [question], tools }, url), bad);
});

test('two declarations cannot select different schemas under the same function name', () => {
  const first = { type: 'function', function: { name: 'search' } };
  const second = { type: 'function', function: { name: 'search', parameters: { type: 'object', required: ['q'] } } };
  assert.throws(() => openAiChat.read({ messages: [question], tools: [first, second] }, url), bad);
});

function gemini(calls: object[], responses: object[]) {
  const contents = [
    { role: 'model', parts: calls.map((functionCall) => ({ functionCall })) },
    { role: 'user', parts: responses.map((functionResponse) => ({ functionResponse })) },
  ];
  return geminiContents.read({ contents }, url).request.messages;
}

const search = { name: 'search', id: 'a' };
const found = { ...search, response: { title: 'Dune' } };

test('a response with the right id and the wrong function name is refused', () => {
  assert.throws(() => gemini([search], [{ ...found, name: 'reserve' }]), bad);
});

test('multipart results cannot absorb a piece from another function', () => {
  assert.throws(() => gemini([search], [found, { ...found, name: 'reserve' }]), bad);
});

test('an anonymous response leaves an explicitly addressed parallel call for its own result', () => {
  const other = { ...search, id: 'b' };
  const messages = gemini([search, other], [{ name: 'search', response: { title: 'Other' } }, found]);
  assert.deepEqual(messages.flatMap((m) => m.role === 'tool' ? [m.toolCallId] : []), ['b', 'a']);
});

test('parallel Gemini calls must have distinct explicit ids', () => {
  assert.throws(() => gemini([search, search], [found, found]), bad);
});

test('a tool response must be a structured object, not a stringified document', () => {
  assert.throws(() => gemini([search], [{ ...found, response: '{"title":"Dune"}' }]), bad);
});

test('a tool declaration cannot silently discard a second built-in tool', () => {
  const tools = [{ functionDeclarations: [{ name: 'search' }], googleSearch: {} }];
  assert.throws(() => geminiContents.read({ contents: [{ parts: [{ text: 'Find' }] }], tools }, url), bad);
});

test('generated ids leave room for an explicit id later in the turn', () => {
  const calls = [{ name: 'stock' }, { name: 'search', id: 'call_1' }];
  const messages = gemini(calls, [{ ...found, id: 'call_1' }, { name: 'stock', response: { count: 2 } }]);
  const ids = messages.flatMap((m) => m.role === 'tool' ? [m.toolCallId] : []);
  assert.equal(new Set(ids).size, 2);
});
