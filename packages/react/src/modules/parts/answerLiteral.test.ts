// Text that resembles Markdown must survive both a complete answer and a streamed one.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerBlocks } from './answerMarkdown.ts';
import { readAnswer } from './answerReading.ts';

for (const [name, source, expected] of [
  ['final spaces in a fixed-width record', '~~~\nx  \n~~~', 'x  '],
  ['a blank line at the end of a sample', '~~~\nx\n\n~~~', 'x\n'],
  ['a four-space indented fence inside a sample', '~~~\nx\n    ~~~\ny\n~~~', 'x\n    ~~~\ny'],
  ['a fence followed by non-breaking space', '~~~\nx\n~~~\u00a0\ny\n~~~', 'x\n~~~\u00a0\ny'],
  ['a literal non-breaking space in indented code', '  ~~~\n\u00a0x\n  ~~~', '\u00a0x'],
  ['the remaining columns of a partially consumed tab', '  ~~~\n\tx\n  ~~~', '  x'],
] as const) {
  test('preserve ' + name, () => {
    const expectedBlocks = [{ kind: 'code', language: '', text: expected }];
    assert.deepEqual(answerBlocks(source), expectedBlocks);
    const prior = readAnswer(source.slice(0, -1), true);
    assert.deepEqual(readAnswer(source, false, prior).blocks, expectedBlocks);
  });
}

test('a divider prefix in streamed code is already literal', () => {
  assert.deepEqual(answerBlocks('~~~\n**', true), [{ kind: 'code', language: '', text: '**' }]);
});

test('a partial table delimiter inside code remains visible', () => {
  assert.deepEqual(answerBlocks('~~~\na|b\n|:-', true), [{ kind: 'code', language: '', text: 'a|b\n|:-' }]);
});

test('a partial fence of the other kind inside code is literal', () => {
  assert.deepEqual(answerBlocks('~~~\n``', true), [{ kind: 'code', language: '', text: '``' }]);
});

test('an empty quotation separates the two paragraphs around it', () => {
  const blocks = answerBlocks('first\n>\nsecond');
  assert.deepEqual(blocks.map((block) => block.kind), ['paragraph', 'paragraph']);
});

for (const [name, text] of [
  ['a hash followed by non-breaking space', '#\u00a0invoice'],
  ['a minus followed by non-breaking space', '-\u00a012 degrees'],
  ['a ten-digit identifier before a period', '1234567890. Invoice'],
] as const) {
  test('keep literal text for ' + name, () => {
    assert.deepEqual(answerBlocks(text), [{ kind: 'paragraph', runs: [{ kind: 'text', text }] }]);
  });
}
