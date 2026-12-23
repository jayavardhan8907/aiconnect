// Keep Gemini function responses paired with the intended tool call.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { geminiContents } from './geminiContents.ts';

const url = new URL('https://example.org/v1beta/models/test:generateContent');
const bad = { status: 400 };

function gemini(calls: object[], responses: object[]) {
  const contents = [
    { role: 'model', parts: calls.map((functionCall) => ({ functionCall })) },
    { role: 'user', parts: responses.map((functionResponse) => ({ functionResponse })) },
  ];
  return geminiContents.read({ contents }, url).request.messages;
}

const search = { name: 'search', id: 'a' };
const found = { ...search, response: { title: 'Dune' } };

test('a tool response must be a structured object, not a stringified document', () => {
  assert.throws(() => gemini([search], [{ ...found, response: '{"title":"Dune"}' }]), bad);
});

test('structured response fields survive serialization', () => {
  const tool = gemini([search], [found]).find((message) => message.role === 'tool');
  assert.equal(tool?.content, JSON.stringify(found.response));
});
