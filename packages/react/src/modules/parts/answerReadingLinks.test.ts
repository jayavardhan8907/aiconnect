// A settled block may contain links in several places. Check the reader again as tools return more pages.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAnswerReader } from './answerReading.ts';
import type { AnswerBlock } from './answerMarkdown.ts';

const first = 'https://books.example/one';
const second = 'https://books.example/two';
const links = `[One](${first}) and [Two](${second})`;

// Check only the links in the rendered tree, independently of the code that filters the blocks.
function destinations(block: AnswerBlock): string[] {
  const found: string[] = [];
  JSON.stringify(block, (key, value) => {
    if (key === 'href' && typeof value === 'string') {
      found.push(value);
    }
    return value;
  });
  return found;
}

for (const [name, source] of [
  ['quoted table', `> | Books |\n> | --- |\n> | ${links} |`],
  ['nested list', `1. Books\n   - ${links}`],
  ['formatted heading', `## **${links}**`],
] as const) {
  test(`the reader rechecks a partly allowed ${name} until both links can be drawn`, () => {
    const read = createAnswerReader();
    const pages = new Set([first]);
    const allowed = (href: string) => pages.has(href);
    const text = `${source}\n\nNext paragraph\n\nMore`;
    const [partial] = read(text, true, allowed);
    assert.deepEqual(destinations(partial), [first]);

    pages.add(second);
    const [complete] = read(text, true, allowed);
    assert.deepEqual(destinations(complete), [first, second]);
    assert.deepEqual(destinations(partial), [first]);
    assert.equal(read(`${text} words`, true, allowed)[0], complete);

    // A different conversation may allow a different subset, even for identical text.
    const [changed] = read(`${text} words`, false, (href) => href === second);
    assert.deepEqual(destinations(changed), [second]);
    assert.deepEqual(destinations(complete), [first, second]);
  });
}
