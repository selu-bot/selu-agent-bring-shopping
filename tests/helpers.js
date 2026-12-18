const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const YAML = require('yaml');

const ROOT = path.resolve(__dirname, '..');
const CAPABILITY = path.join(ROOT, 'capabilities', 'bring-shopping');

function readYaml(...parts) {
  return YAML.parse(fs.readFileSync(path.join(ROOT, ...parts), 'utf8'));
}

const MANIFEST = readYaml('capabilities', 'bring-shopping', 'manifest.yaml');

// A directory with a `bring-mcp` on the PATH that is the fake, and a state
// file the test writes the lists into.
function fakeBring() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-bring-'));
  const bin = path.join(dir, 'bring-mcp');
  fs.writeFileSync(bin, `#!/bin/sh\nexec "${process.execPath}" "${path.join(__dirname, 'fake-bring-mcp.js')}"\n`);
  fs.chmodSync(bin, 0o755);
  const stateFile = path.join(dir, 'state.json');
  const callsFile = path.join(dir, 'calls.txt');
  fs.writeFileSync(callsFile, '');
  process.env.PATH = `${dir}${path.delimiter}${process.env.PATH}`;
  process.env.FAKE_BRING_STATE = stateFile;
  return {
    set(state) {
      fs.writeFileSync(stateFile, JSON.stringify({ ...state, calls_file: callsFile }));
    },
    calls() {
      return fs.readFileSync(callsFile, 'utf8').split('\n').filter(Boolean);
    },
    remove() {
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

// --- What the Selu server does with a declaration (contract 1), in small ---

const SLOT = /\{\{\s*([\w-]+(?:\.[\w-]+)*)\s*\}\}/g;

function readPath(pathText, value) {
  let at = value;
  for (const key of pathText.replace(/^\$\.?/, '').split('.').filter(Boolean)) {
    at = at !== null && typeof at === 'object' ? at[key] : undefined;
  }
  return at;
}

function scalarText(value) {
  return ['string', 'number', 'boolean'].includes(typeof value) ? String(value) : '';
}

// `{{a.b}}` filled from `scope`; a placeholder with nothing behind it is empty.
function fill(template, scope) {
  return template.replace(SLOT, (_all, slot) => scalarText(readPath(slot, scope))).trim();
}

// A path (`$.a`) or a template, read from one item.
function valueOf(spec, item) {
  return spec.trim().startsWith('$') ? readPath(spec, item) : fill(spec, item);
}

// Declared arguments for a call; a templated string that comes out empty is left out.
function renderArgs(args, scope) {
  const out = {};
  for (const [key, declared] of Object.entries(args || {})) {
    if (typeof declared !== 'string') {
      out[key] = declared;
      continue;
    }
    const filled = fill(declared, scope);
    if (!(filled === '' && declared.includes('{{'))) {
      out[key] = filled;
    }
  }
  return out;
}

module.exports = { ROOT, CAPABILITY, MANIFEST, readYaml, fakeBring, SLOT, readPath, fill, valueOf, renderArgs };
