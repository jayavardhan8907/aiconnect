// Storage may reject reads or writes independently. The active source can still use its in-memory task.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TaskRecord } from './taskRecord.ts';

test('the last saved task survives a failed read but a successful empty read retires it', (t) => {
  const record = new TaskRecord('site');
  const blocked = () => { throw new Error('storage unavailable'); };
  const sessionStorage = { setItem: () => {}, getItem: (): string | null => blocked() };
  Object.assign(globalThis, { window: { sessionStorage } });
  t.after(() => Reflect.deleteProperty(globalThis, 'window'));
  record.set('c1', 'active');
  assert.equal(record.get('c1'), 'active');
  sessionStorage.getItem = () => null;
  assert.equal(record.get('c1'), null);
  sessionStorage.getItem = blocked;
  assert.equal(record.get('c1'), null);
});

test('a failed write keeps the current local task available', (t) => {
  const sessionStorage = {
    setItem: () => { throw new Error('full'); },
    getItem: () => null,
  };
  Object.assign(globalThis, { window: { sessionStorage } });
  t.after(() => Reflect.deleteProperty(globalThis, 'window'));
  const record = new TaskRecord('site');
  record.set('c1', 'active');
  assert.equal(record.get('c1'), 'active');
  record.delete('c1');
  assert.equal(record.get('c1'), null);
});

test('a replacement task invalidates the old fallback when storage becomes unreadable', (t) => {
  const sessionStorage = { setItem: () => {}, getItem: () => 'replacement' };
  Object.assign(globalThis, { window: { sessionStorage } });
  t.after(() => Reflect.deleteProperty(globalThis, 'window'));
  const record = new TaskRecord('site');
  record.set('c1', 'first');
  assert.equal(record.get('c1'), 'replacement');
  sessionStorage.getItem = () => { throw new Error('blocked'); };
  assert.equal(record.get('c1'), null);
});
