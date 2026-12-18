#!/usr/bin/env node
// Stands in for the `bring-mcp` binary: speaks MCP over stdio and answers
// from a JSON file (FAKE_BRING_STATE), read anew for every call so a test
// can change the lists between two polls. Never talks to Bring!.
const fs = require('node:fs');
const readline = require('node:readline');

function state() {
  return JSON.parse(fs.readFileSync(process.env.FAKE_BRING_STATE, 'utf8'));
}

function answer(id, result) {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`);
}

function data(value) {
  return { content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: value };
}

function failure(text) {
  return { content: [{ type: 'text', text }], isError: true };
}

function call(name, args) {
  const now = state();
  if (now.calls_file) {
    fs.appendFileSync(now.calls_file, `${name}\n`);
  }
  if (now.fail && now.fail.includes(name)) {
    return failure(`Failed: ${name}`);
  }
  if (name === 'loadLists') {
    return data({ lists: now.lists.map(({ listUuid, name: listName }) => ({ listUuid, name: listName })) });
  }
  if (name === 'getItems') {
    const list = now.lists.find((entry) => entry.listUuid === args.listUuid);
    if (!list) {
      return failure('Failed to get items: unknown list');
    }
    const withId = (item) => ({ specification: null, ...item, itemId: item.name });
    return data({
      uuid: list.listUuid,
      status: 'SHARED',
      purchase: list.purchase.map(withId),
      recently: (list.recently || []).map(withId),
    });
  }
  if (name === 'saveItem') {
    return data({ success: true, listUuid: args.listUuid, itemName: args.itemName, specification: null });
  }
  return failure(`Unknown tool: ${name}`);
}

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  const message = JSON.parse(line);
  if (message.id === undefined) {
    return;
  }
  if (message.method === 'initialize') {
    answer(message.id, { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'fake', version: '0' } });
  } else if (message.method === 'tools/call') {
    answer(message.id, call(message.params.name, message.params.arguments || {}));
  } else {
    answer(message.id, {});
  }
});
