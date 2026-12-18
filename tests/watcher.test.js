// The watcher as Selu runs it: the declared tool, called through the real
// RPC entry point with the arguments the manifest declares, against a fake
// bring-mcp - and the result read with the manifest's own paths.
const test = require('node:test');
const assert = require('node:assert/strict');

const { MANIFEST, fakeBring, readPath, valueOf, renderArgs } = require('./helpers');
const { answerInvoke } = require('../capabilities/bring-shopping/container/server');

const WATCHER = MANIFEST.proactivity.watchers[0];
const KIND = MANIFEST.proactivity.signals.find((kind) => kind.kind === WATCHER.emits);
const LOGIN = { MAIL: 'someone@example.test', PW: 'not-a-real-password' };
const HOME = '11111111-1111-4111-8111-111111111111';
const PARTY = '22222222-2222-4222-8222-222222222222';

const bring = fakeBring();
test.after(() => bring.remove());

async function invoke(tool, args, config = LOGIN) {
  const response = await answerInvoke({
    tool_name: tool,
    args_json: Buffer.from(JSON.stringify(args)),
    config_json: Buffer.from(JSON.stringify(config)),
    session_id: 'watch-user',
    capability_id: 'bring-shopping',
  });
  return {
    error: response.error,
    result: response.error ? null : JSON.parse(response.result_json.toString('utf8')),
  };
}

// One poll, the way the server makes it: arguments from the stored cursor,
// items at the declared path, the declared cursor values kept for next time.
async function poll(cursor) {
  const { error, result } = await invoke(WATCHER.tool, renderArgs(WATCHER.args, { cursor }));
  assert.equal(error, '');
  const items = readPath(WATCHER.items, result);
  assert.ok(Array.isArray(items), 'an array at the declared items path');
  const next = { ...cursor };
  for (const [name, path] of Object.entries(WATCHER.cursor)) {
    const value = readPath(path, result);
    if (value !== undefined) {
      next[name] = value;
    }
  }
  const read = items.map((item) => ({
    id: valueOf(KIND.item.id, item),
    title: valueOf(KIND.item.title, item),
    occurred_at: valueOf(KIND.item.occurred_at, item),
    topic: KIND.item.topic.map((path) => valueOf(path, item)),
  }));
  return { result, read, cursor: next };
}

test('two polls: the first takes stock, the second reports what changed on each list', async () => {
  bring.set({
    lists: [
      { listUuid: HOME, name: 'Zuhause', purchase: [{ name: 'Milch', specification: '2 l' }, { name: 'Brot' }] },
      { listUuid: PARTY, name: 'Party', purchase: [] },
    ],
  });
  const first = await poll({});
  assert.deepEqual(first.read, []);
  assert.equal(typeof first.cursor.marker, 'string');
  assert.deepEqual(first.result.lists.map((list) => [list.list_name, list.to_buy.length]), [
    ['Zuhause', 2],
    ['Party', 0],
  ]);

  bring.set({
    lists: [
      {
        listUuid: HOME,
        name: 'Zuhause',
        purchase: [{ name: 'Milch', specification: '2 l' }, { name: 'Eier', specification: '10' }],
        recently: [{ name: 'Brot' }],
      },
      { listUuid: PARTY, name: 'Party', purchase: [{ name: 'Chips' }] },
    ],
  });
  const second = await poll(first.cursor);
  assert.deepEqual(second.read.map((item) => item.title), ['Zuhause: + Eier (10) · ✓ Brot', 'Party: + Chips']);
  for (const item of second.read) {
    assert.ok(item.id && item.id.length <= 255);
    assert.ok(item.title.length <= 200);
    assert.ok(!Number.isNaN(Date.parse(item.occurred_at)));
    assert.ok(item.topic.every((text) => typeof text === 'string' && text));
  }
  assert.equal(new Set(second.read.map((item) => item.id)).size, 2);
  // Small enough to be kept whole next to the signal (16 KB).
  for (const item of second.result.changes) {
    assert.ok(Buffer.byteLength(JSON.stringify(item)) < 16 * 1024);
  }

  // Asked again with the old cursor (it was not stored), the same items
  // come back under the same ids, so the server knows them.
  const repeated = await poll(first.cursor);
  assert.deepEqual(repeated.read.map((item) => item.id), second.read.map((item) => item.id));

  const third = await poll(second.cursor);
  assert.deepEqual(third.read, []);
});

test('the watcher only reads', async () => {
  bring.set({ lists: [{ listUuid: HOME, name: 'Zuhause', purchase: [{ name: 'Milch' }] }] });
  const before = bring.calls().length;
  await poll({});
  assert.deepEqual([...new Set(bring.calls().slice(before))].sort(), ['getItems', 'loadLists']);
});

test('a list that cannot be read fails the poll instead of looking empty', async () => {
  bring.set({ lists: [{ listUuid: HOME, name: 'Zuhause', purchase: [{ name: 'Milch' }] }], fail: ['getItems'] });
  const { error } = await invoke(WATCHER.tool, {});
  assert.match(error, /could not be read/);
  assert.ok(!error.includes('Milch'));
});

test('without the Bring! login the call says so', async () => {
  const { error } = await invoke(WATCHER.tool, {}, {});
  assert.match(error, /Missing required credentials/);
});

test('a bring-mcp tool is passed through, and its failure is an error', async () => {
  bring.set({ lists: [{ listUuid: HOME, name: 'Zuhause', purchase: [] }] });
  const saved = await invoke('saveItem', { listUuid: HOME, itemName: 'Milch' });
  assert.equal(saved.error, '');
  assert.equal(saved.result.structuredContent.itemName, 'Milch');

  bring.set({ lists: [], fail: ['saveItem'] });
  const failed = await invoke('saveItem', { listUuid: HOME, itemName: 'Milch' });
  assert.equal(failed.error, 'Failed: saveItem');
});
