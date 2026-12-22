// A recovered tool wait must not outlive the failed turn that started it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runConversation } from './toolLoop.ts';
import type { ChatMessage, ProviderSession, ToolSource } from './types.ts';

const session: ProviderSession = {
  model: 'test', providerId: 'test',
  chat: async () => { throw new Error('unexpected model request'); },
};
const messages: ChatMessage[] = [{
  role: 'assistant', content: '', toolCalls: ['a', 'b'].map((id) => ({ id, name: 'search', arguments: {} })),
}];

test('stopping in resume starts neither another wait nor the catalog', async () => {
  const control = new AbortController();
  const started: string[] = [];
  const tools: ToolSource = {
    resume: (_name, id) => {
      started.push(id);
      control.abort();
      return Promise.resolve('done');
    },
    listTools: async () => { started.push('catalog'); return []; },
    callTool: async () => 'unused',
  };
  await assert.rejects(runConversation({ tools, session, messages, signal: control.signal }), { name: 'AbortError' });
  assert.deepEqual(started, ['a']);
});

for (const failure of ['catalog', 'second resume', 'result callback']) {
  test('release outstanding waits without cancelling server work on failure of ' + failure, async () => {
    const pending: AbortSignal[] = [];
    const tools: ToolSource = {
      resume: (_name, id, options) => {
        if (failure === 'second resume' && id === 'b') {
          throw new Error(failure);
        }
        if (failure === 'result callback' && id === 'a') {
          return Promise.resolve('done');
        }
        pending.push(options!.signal!);
        return new Promise<string>(() => {});
      },
      listTools: async () => {
        if (failure === 'catalog') {
          throw new Error(failure);
        }
        return [{ name: 'search', description: 'Search', inputSchema: { type: 'object' } }];
      },
      callTool: async () => 'unused',
    };
    const onToolResult = () => { throw new Error(failure); };
    await assert.rejects(runConversation({ session, messages, tools, onToolResult }), new RegExp(failure));
    assert.ok(pending.length);
    for (const signal of pending) {
      assert.equal(signal.aborted, true);
      assert.notEqual(signal.reason.name, 'AbortError');
    }
  });
}
