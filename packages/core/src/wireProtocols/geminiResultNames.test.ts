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

test('a response with the right id and the wrong function name is refused', () => {
  assert.throws(() => gemini([search], [{ ...found, name: 'reserve' }]), bad);
});

test('multipart results cannot absorb a piece from another function', () => {
  assert.throws(() => gemini([search], [found, { ...found, name: 'reserve' }]), bad);
});

test('multiple pieces from the same function remain one result', () => {
  const messages = gemini([search], [found, found]);
  assert.equal(messages.filter((message) => message.role === 'tool').length, 1);
});
