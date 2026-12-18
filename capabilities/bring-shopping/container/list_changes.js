// What changed on the Bring! lists since the last look.
//
// Selu polls `checkListChanges` again and again and keeps nothing but one
// short text between two polls: the marker this module writes and reads.
// The container itself remembers nothing. The marker holds, per list, a
// fingerprint of every item that is waiting to be bought - no item names,
// no list names - plus a random token and a counter that make the id of
// every reported change unique and repeatable.

const crypto = require('node:crypto');

const MARKER_VERSION = 'v1';
const MAX_LISTS = 20;
const MAX_NAMES_IN_SUMMARY = 6;
const MAX_SUMMARY_CHARS = 150;
const MAX_ITEMS_IN_CHANGE = 100;

function fingerprint(listUuid, itemName) {
  return crypto
    .createHash('sha256')
    .update(`${String(listUuid).toLowerCase()}\n${itemName}`)
    .digest('hex')
    .slice(0, 10);
}

// "v1.<token>.<count>|<list uuid>:<fp>,<fp>|<list uuid>:"
function parseMarker(raw) {
  if (typeof raw !== 'string') {
    return null;
  }
  const [head, ...rest] = raw.trim().split('|');
  const match = /^v1\.([0-9a-f]{8})\.(\d{1,12})$/.exec(head);
  if (!match) {
    return null;
  }
  const lists = new Map();
  for (const part of rest) {
    const at = part.indexOf(':');
    if (at < 1) {
      return null;
    }
    const uuid = part.slice(0, at);
    const prints = part.slice(at + 1);
    if (!/^[0-9a-f-]{1,64}$/.test(uuid) || !/^([0-9a-f]{10}(,[0-9a-f]{10})*)?$/.test(prints)) {
      return null;
    }
    lists.set(uuid, new Set(prints ? prints.split(',') : []));
  }
  return { token: match[1], count: Number(match[2]), lists };
}

function writeMarker(token, count, lists) {
  const parts = [`${MARKER_VERSION}.${token}.${count}`];
  for (const [uuid, prints] of lists) {
    parts.push(`${uuid}:${[...prints].sort().join(',')}`);
  }
  return parts.join('|');
}

function label(item) {
  const spec = typeof item.specification === 'string' ? item.specification.trim() : '';
  return spec ? `${item.name} (${spec})` : item.name;
}

function nameList(names) {
  const shown = names.slice(0, MAX_NAMES_IN_SUMMARY).join(', ');
  const more = names.length - MAX_NAMES_IN_SUMMARY;
  return more > 0 ? `${shown} +${more}` : shown;
}

// One line without words of any language, because the tool is not told
// which language the user reads: "+ Milk (2 l), Eggs · ✓ Bread · −1".
function summarize(added, tickedOff, removedCount) {
  const parts = [];
  if (added.length > 0) {
    parts.push(`+ ${nameList(added.map(label))}`);
  }
  if (tickedOff.length > 0) {
    parts.push(`✓ ${nameList(tickedOff)}`);
  }
  if (removedCount > 0) {
    parts.push(`−${removedCount}`);
  }
  const text = parts.join(' · ');
  return text.length > MAX_SUMMARY_CHARS ? `${text.slice(0, MAX_SUMMARY_CHARS - 1)}…` : text;
}

function cleanItems(items) {
  const seen = new Set();
  const out = [];
  for (const item of Array.isArray(items) ? items : []) {
    const name = item && typeof item.name === 'string' ? item.name.trim() : '';
    if (!name || seen.has(name)) {
      continue;
    }
    seen.add(name);
    const spec = typeof item.specification === 'string' ? item.specification.trim() : '';
    out.push({ name, specification: spec || null });
  }
  return out;
}

// `lists`: [{ listUuid, name, purchase: [{name, specification}], recently: [...] }]
// as Bring! holds them now. `since`: the marker of the look before, if any.
function listChanges(since, lists, now = new Date(), newToken = () => crypto.randomBytes(4).toString('hex')) {
  const before = parseMarker(since);
  const token = before ? before.token : newToken();
  let count = before ? before.count : 0;
  const checkedAt = now.toISOString();

  const nextLists = new Map();
  const changes = [];
  const state = [];

  for (const list of lists.slice(0, MAX_LISTS)) {
    const uuid = String(list.listUuid).toLowerCase();
    const listName = typeof list.name === 'string' && list.name.trim() ? list.name.trim() : 'Bring!';
    const toBuy = cleanItems(list.purchase);
    const recently = cleanItems(list.recently);
    const prints = new Set(toBuy.map((item) => fingerprint(uuid, item.name)));
    nextLists.set(uuid, prints);
    state.push({ list_uuid: uuid, list_name: listName, to_buy: toBuy });

    // A list seen for the first time is the starting point, not news.
    const known = before ? before.lists.get(uuid) : undefined;
    if (!known) {
      continue;
    }

    const added = toBuy.filter((item) => !known.has(fingerprint(uuid, item.name)));
    const gone = [...known].filter((print) => !prints.has(print));
    // What is no longer waiting was either ticked off - then Bring! keeps it
    // under "recently" and its name can be told - or taken off the list.
    const recentByPrint = new Map(recently.map((item) => [fingerprint(uuid, item.name), item.name]));
    const tickedOff = gone.filter((print) => recentByPrint.has(print)).map((print) => recentByPrint.get(print));
    const removedCount = gone.length - tickedOff.length;
    if (added.length === 0 && gone.length === 0) {
      continue;
    }

    count += 1;
    changes.push({
      id: `${uuid}:${token}-${count}`,
      list_uuid: uuid,
      list_name: listName,
      summary: summarize(added, tickedOff, removedCount),
      added: added.slice(0, MAX_ITEMS_IN_CHANGE),
      ticked_off: tickedOff.slice(0, MAX_ITEMS_IN_CHANGE),
      removed_count: removedCount,
      to_buy: toBuy.slice(0, MAX_ITEMS_IN_CHANGE).map(label),
      to_buy_count: toBuy.length,
      checked_at: checkedAt,
    });
  }

  return {
    changes,
    lists: state,
    marker: writeMarker(token, count, nextLists),
    checked_at: checkedAt,
  };
}

module.exports = { listChanges, parseMarker, fingerprint };
