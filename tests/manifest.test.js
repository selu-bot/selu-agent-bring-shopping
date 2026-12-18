// The manifest and the locale bundles, checked against what the Selu server
// reads (provider contract 1). A wrong entry there is left out without
// stopping the install, so nothing but these tests would notice a mistake.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { ROOT, CAPABILITY, MANIFEST, readYaml, SLOT } = require('./helpers');

const TOOLS = new Map(MANIFEST.tools.map((tool) => [tool.name, tool]));
const BLOCK = MANIFEST.proactivity;
const ID = /^[a-z0-9_-]{1,48}$/;
const PATH = /^\$(\.[\w-]+|\[(\*|\d+)\])+$/;
const RESERVED = ['event', 'task', 'thing', 'person', 'media', 'place', 'focus', 'device', 'time', 'loop', 'share'];
const BLOCK_KEYS = ['contract', 'label', 'signals', 'watchers', 'listeners', 'context', 'serves'];
const KIND_KEYS = ['kind', 'label', 'seen_in', 'description', 'importance', 'urgency', 'sensitivity', 'may_interrupt', 'coalesce_s', 'plain_card', 'item', 'detail'];
const ITEM_KEYS = ['id', 'title', 'occurred_at', 'people', 'topic', 'refs', 'times', 'hints'];
const WATCHER_KEYS = ['id', 'label', 'tool', 'args', 'items', 'emits', 'cursor', 'min_interval_s', 'max_interval_s'];

const bothLanguages = (label, max = 120) =>
  label && ['en', 'de'].every((lang) => typeof label[lang] === 'string' && label[lang].trim() && label[lang].length <= max);
const slots = (text) => [...text.matchAll(SLOT)].map((match) => match[1]);
const isValueSpec = (raw) => (raw.trim().startsWith('$') ? PATH.test(raw.trim()) : slots(raw).length > 0);
const onlyKnown = (object, known) => Object.keys(object).filter((key) => !known.includes(key));

test('the tools are declared in the manifest, each with a risk class', () => {
  assert.equal(MANIFEST.tool_source, undefined, 'discovered tools cannot be watched');
  assert.ok(MANIFEST.tools.length > 0);
  assert.equal(TOOLS.size, MANIFEST.tools.length, 'tool names are unique');
  for (const tool of MANIFEST.tools) {
    assert.ok(['read', 'write', 'external', 'destructive'].includes(tool.risk), tool.name);
    assert.equal(tool.recommended_policy, tool.risk === 'read' ? 'allow' : 'ask', tool.name);
    assert.ok(tool.description.trim().length > 20, tool.name);
    assert.equal(tool.input_schema.type, 'object', tool.name);
    for (const required of tool.input_schema.required || []) {
      assert.ok(required in tool.input_schema.properties, `${tool.name}.${required}`);
    }
  }
});

test('the proactivity block is one the server accepts whole', () => {
  assert.equal(BLOCK.contract, 1);
  assert.match(MANIFEST.id, ID);
  assert.ok(bothLanguages(BLOCK.label));
  assert.deepEqual(onlyKnown(BLOCK, BLOCK_KEYS), []);

  const kinds = new Set();
  for (const kind of BLOCK.signals) {
    assert.deepEqual(onlyKnown(kind, KIND_KEYS), []);
    assert.match(kind.kind, /^[a-z0-9_-]+(\.[a-z0-9_-]+)*$/);
    assert.ok(kind.kind.length <= 64);
    assert.ok(!RESERVED.includes(kind.kind.split('.')[0]), kind.kind);
    assert.ok(!kinds.has(kind.kind));
    kinds.add(kind.kind);
    assert.ok(bothLanguages(kind.label) && bothLanguages(kind.seen_in));
    assert.ok(kind.description.length <= 600, `description has ${kind.description.length} characters`);
    assert.ok(['low', 'normal', 'high'].includes(kind.importance));
    assert.ok(['now', 'today', 'whenever'].includes(kind.urgency));
    assert.ok(['normal', 'private'].includes(kind.sensitivity));
    assert.deepEqual(onlyKnown(kind.item, ITEM_KEYS), []);
    assert.ok(isValueSpec(kind.item.id) && isValueSpec(kind.item.title));
    assert.match(kind.item.occurred_at, PATH);
    for (const topic of kind.item.topic) {
      assert.match(topic, PATH);
    }
  }

  const ids = new Set();
  for (const watcher of BLOCK.watchers) {
    assert.deepEqual(onlyKnown(watcher, WATCHER_KEYS), []);
    assert.match(watcher.id, ID);
    assert.ok(!ids.has(watcher.id));
    ids.add(watcher.id);
    assert.ok(bothLanguages(watcher.label));
    assert.equal(TOOLS.get(watcher.tool)?.risk, 'read', 'a watcher needs a declared read tool');
    assert.ok(kinds.has(watcher.emits));
    assert.match(watcher.items, PATH);
    for (const cursorPath of Object.values(watcher.cursor)) {
      assert.match(cursorPath, PATH);
    }
    // Every argument is one the tool takes; a cursor placeholder names a declared cursor value.
    for (const [name, value] of Object.entries(watcher.args)) {
      assert.ok(name in TOOLS.get(watcher.tool).input_schema.properties, name);
      for (const slot of typeof value === 'string' ? slots(value) : []) {
        const [scope, key] = slot.split('.');
        assert.equal(scope, 'cursor');
        assert.ok(key in watcher.cursor, slot);
      }
    }
    assert.ok(watcher.min_interval_s >= 60 && watcher.max_interval_s <= 86400);
    assert.ok(watcher.min_interval_s <= watcher.max_interval_s);
  }
});

test('both languages word every tool, and every changing tool in both forms', () => {
  const bundles = { de: readYaml('i18n', 'de.yaml'), en: readYaml('i18n', 'en.yaml') };
  const changing = MANIFEST.tools.filter((tool) => tool.risk !== 'read');
  for (const [lang, bundle] of Object.entries(bundles)) {
    for (const key of ['name', 'description', 'long_description']) {
      assert.ok(bundle.agent[key], `${lang} agent.${key}`);
    }
    const named = bundle.capabilities[MANIFEST.id];
    assert.deepEqual(Object.keys(named.tools).sort(), [...TOOLS.keys()].sort(), `${lang} tool names`);
    for (const [tool, text] of Object.entries(named.tools)) {
      assert.ok(text.display_name, `${lang} ${tool}`);
    }
    assert.deepEqual(Object.keys(named.credentials).sort(), MANIFEST.credentials.map((entry) => entry.name).sort());

    const worded = bundle.approval.tools;
    assert.deepEqual(
      Object.keys(worded).sort(),
      changing.map((tool) => `${MANIFEST.id}__${tool.name}`).sort(),
      `${lang} approval texts`,
    );
    for (const tool of changing) {
      const text = worded[`${MANIFEST.id}__${tool.name}`];
      assert.ok(text.label && text.message && text.done, `${lang} ${tool.name}`);
      // The server fills placeholders in `done` only, from the call's arguments,
      // and drops the line when one is empty: so only required text arguments.
      assert.deepEqual(slots(text.label + text.message), [], `${lang} ${tool.name}`);
      for (const slot of slots(text.done)) {
        assert.ok(tool.input_schema.required.includes(slot), `${lang} ${tool.name} {{${slot}}}`);
        assert.equal(tool.input_schema.properties[slot].type, 'string');
      }
      assert.ok(text.done.length <= 200 && !/[.:]$/.test(text.done));
    }
    // Words a person never reads (Selu's AGENTS.md).
    const texts = [];
    const collect = (value) =>
      typeof value === 'string' ? texts.push(value) : Object.values(value || {}).forEach(collect);
    collect(bundle);
    assert.doesNotMatch(texts.join('\n'), /\b(agent|plugin|trigger|connector)\b/i, lang);
  }
});

test('every credential is a field a person can fill in, in both languages', () => {
  assert.deepEqual(
    MANIFEST.credentials.map(({ name, scope, required }) => ({ name, scope, required })),
    // Stored values hang on these: a renamed key or a changed scope loses them.
    [{ name: 'MAIL', scope: 'user', required: true }, { name: 'PW', scope: 'user', required: true }],
  );
  for (const credential of MANIFEST.credentials) {
    assert.deepEqual(onlyKnown(credential, ['name', 'scope', 'credential_type', 'required', 'label', 'description']), []);
    // Only `text` is shown while typing; a password never is.
    assert.equal(credential.credential_type, credential.name === 'MAIL' ? 'text' : undefined, credential.name);
    const wordings = [credential, ...['en', 'de'].map((lang) =>
      readYaml('i18n', `${lang}.yaml`).capabilities[MANIFEST.id].credentials[credential.name])];
    for (const wording of wordings) {
      assert.ok(wording.label.trim() && wording.label.length <= 40, credential.name);
      assert.ok(wording.description.trim().length > wording.label.length, credential.name);
      assert.ok(!(wording.label + wording.description).includes(credential.name), 'no key names');
    }
  }
});

test('the package ships what it declares', () => {
  const agent = readYaml('agent.yaml');
  for (const locale of agent.i18n.supported_locales) {
    assert.ok(fs.existsSync(path.join(ROOT, 'i18n', `${locale}.yaml`)), locale);
  }
  const dockerfile = fs.readFileSync(path.join(CAPABILITY, 'container', 'Dockerfile'), 'utf8');
  for (const file of ['server.js', 'list_changes.js', 'capability.proto']) {
    assert.ok(dockerfile.includes(`COPY ${file} .`), file);
  }
  assert.match(dockerfile, /ARG BRING_MCP_NPM_VERSION=\d+\.\d+\.\d+/, 'bring-mcp is pinned');
});
