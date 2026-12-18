const test = require('node:test');
const assert = require('node:assert/strict');

const { listChanges, parseMarker } = require('../capabilities/bring-shopping/container/list_changes');

const HOME = '11111111-1111-4111-8111-111111111111';
const PARTY = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-12-18T10:00:00Z');
const token = () => 'abcd1234';

const item = (name, specification = null) => ({ name, specification, itemId: name });
const home = (purchase, recently = []) => ({ listUuid: HOME, name: 'Zuhause', purchase, recently });

test('the first look reports nothing and returns the lists as they are', () => {
  const first = listChanges(undefined, [home([item('Milch', '2 l'), item('Eier')])], NOW, token);
  assert.deepEqual(first.changes, []);
  assert.deepEqual(first.lists, [
    {
      list_uuid: HOME,
      list_name: 'Zuhause',
      to_buy: [
        { name: 'Milch', specification: '2 l' },
        { name: 'Eier', specification: null },
      ],
    },
  ]);
  assert.match(first.marker, /^v1\.abcd1234\.0\|/);
});

test('added, ticked-off and removed items are told apart', () => {
  const first = listChanges(undefined, [home([item('Milch'), item('Brot'), item('Salz')])], NOW, token);
  const second = listChanges(
    first.marker,
    [home([item('Milch'), item('Butter', '250 g'), item('Eier')], [item('Brot')])],
    NOW,
    token,
  );
  assert.equal(second.changes.length, 1);
  const [change] = second.changes;
  assert.deepEqual(change.added, [
    { name: 'Butter', specification: '250 g' },
    { name: 'Eier', specification: null },
  ]);
  assert.deepEqual(change.ticked_off, ['Brot']);
  assert.equal(change.removed_count, 1);
  assert.equal(change.summary, '+ Butter (250 g), Eier · ✓ Brot · −1');
  assert.deepEqual(change.to_buy, ['Milch', 'Butter (250 g)', 'Eier']);
  assert.equal(change.list_name, 'Zuhause');
  assert.equal(change.checked_at, '2026-12-18T10:00:00.000Z');
});

test('nothing changed means no item and the same marker', () => {
  const first = listChanges(undefined, [home([item('Milch')])], NOW, token);
  const second = listChanges(first.marker, [home([item('Milch', 'jetzt 2 l')], [item('Brot')])], NOW, token);
  assert.deepEqual(second.changes, []);
  assert.equal(second.marker, first.marker);
});

test('the marker holds no item or list names', () => {
  const { marker } = listChanges(undefined, [home([item('Milch'), item('Geschenk für Anna')])], NOW, token);
  for (const text of ['Milch', 'Geschenk', 'Anna', 'Zuhause']) {
    assert.ok(!marker.includes(text), text);
  }
  assert.match(marker, /^[0-9a-z.|:,-]+$/);
});

test('every change has its own id, and the same look gives the same id again', () => {
  const start = listChanges(undefined, [home([])], NOW, token);
  const milkOn = listChanges(start.marker, [home([item('Milch')])], NOW, token);
  const again = listChanges(start.marker, [home([item('Milch')])], NOW, token);
  assert.equal(milkOn.changes[0].id, again.changes[0].id);

  const milkOff = listChanges(milkOn.marker, [home([], [item('Milch')])], NOW, token);
  const milkOnNextWeek = listChanges(milkOff.marker, [home([item('Milch')])], NOW, token);
  const ids = [milkOn, milkOff, milkOnNextWeek].map((look) => look.changes[0].id);
  assert.equal(new Set(ids).size, 3);
  assert.equal(milkOnNextWeek.changes[0].summary, '+ Milch');
});

test('a list that appears later is a starting point; a list that is gone is dropped', () => {
  const first = listChanges(undefined, [home([item('Milch')])], NOW, token);
  const party = { listUuid: PARTY, name: 'Party', purchase: [item('Chips')], recently: [] };
  const second = listChanges(first.marker, [home([item('Milch')]), party], NOW, token);
  assert.deepEqual(second.changes, []);
  const third = listChanges(second.marker, [{ ...party, purchase: [item('Chips'), item('Cola')] }], NOW, token);
  assert.deepEqual(third.changes.map((change) => [change.list_name, change.summary]), [['Party', '+ Cola']]);
  assert.ok(!third.marker.includes(HOME));
});

test('a marker that cannot be read starts over instead of failing', () => {
  for (const broken of ['', 'nonsense', 'v2.abcd1234.0', `v1.abcd1234.0|${HOME}:zz`, 42, null]) {
    assert.equal(parseMarker(broken), null);
    const look = listChanges(broken, [home([item('Milch')])], NOW, token);
    assert.deepEqual(look.changes, []);
  }
});

test('a long change still gives a title that fits', () => {
  const first = listChanges(undefined, [home([])], NOW, token);
  const many = Array.from({ length: 40 }, (_unused, index) => item(`Ein ziemlich langer Artikelname ${index}`));
  const [change] = listChanges(first.marker, [home(many)], NOW, token).changes;
  assert.ok(change.summary.length <= 150);
  assert.equal(change.added.length, 40);
});
