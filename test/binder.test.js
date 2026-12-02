import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { addCard, BINDER_CAPACITY, clearBinder, exhibitCard, loadDatabase, positions, removeCard, renameBinder, saveDatabase, search, validate } from '../src/binder.js';

const seedPath = fileURLToPath(new URL('../data/seed.json', import.meta.url));

test('Startdaten enthalten die komplette übermittelte Liste und passende Querverweise', async () => {
  const data = await loadDatabase(seedPath);
  assert.equal(data.binders.length, 4);
  assert.equal(data.binders.reduce((sum, binder) => sum + binder.entries.length, 0), 558);
  for (const [id, first, last] of [[1, 1, 151], [2, 152, 251], [3, 252, 386], [4, 387, 493]]) {
    const binder = data.binders.find((item) => item.id === id);
    for (let dex = first; dex <= last; dex++) {
      assert.equal(binder.entries.filter((entry) => entry.dex === dex).length, 1, `#${dex}`);
    }
  }
  assert.deepEqual(search(data, 475)[0].slots[0], { page: 4, slot: 6, card: null });
  assert.equal(search(data, 475)[0].homeBinder, 'Hoenn');
  assert.deepEqual(search(data, 475)[0].placeholders, [
    { binder: 'Sinnoh', page: 10, slot: 8, card: null },
  ]);
  assert.equal(search(data, 'FEELINARA')[0].homeBinder, 'Kanto');
  assert.equal(search(data, 'porygon-z')[0].dex, 474);
  assert.equal(search(data, '#025')[0].name, 'Pikachu');
  assert.equal(search(data, 'bisasam')[0].dex, 1);
});

test('Zusatzkarten belegen gewählte Fächer ohne andere Standorte zu verschieben', async () => {
  const data = await loadDatabase(seedPath);
  const before = search(data, 134)[0].slots[0];
  const originalPlaceholder = search(data, 470)[0].placeholders[0];
  const originalOtherBinder = search(data, 152)[0].slots[0];
  for (let i = 0; i < 4; i++) addCard(data, 133, 'Testset', `${i + 1}/100`, undefined, i ? 188 + i : undefined);
  const four = search(data, 133)[0];
  assert.equal(four.slots.length, 4);
  assert.deepEqual(four.slots.map((slot) => slot.card.number), ['1/100', '2/100', '3/100', '4/100']);
  assert.deepEqual(four.slots.map(({ page, slot }) => [page, slot]), [[18, 9], [21, 9], [22, 1], [22, 2]]);
  assert.deepEqual(search(data, 134)[0].slots[0], before);
  const fifth = addCard(data, 133, 'Testset', '5/100', undefined, 360);
  assert.deepEqual(search(data, 134)[0].slots[0], before);
  assert.equal(search(data, 133)[0].slots.length, 5);
  assert.deepEqual(search(data, 470)[0].placeholders[0], originalPlaceholder);
  assert.deepEqual(search(data, 152)[0].slots[0], originalOtherBinder);
  removeCard(data, fifth.id);
  assert.deepEqual(search(data, 134)[0].slots[0], before);
});

test('Umbenennen und Leeren betreffen nur den Heimat-Binder', async () => {
  const data = await loadDatabase(seedPath);
  addCard(data, 133, 'Test', '1');
  addCard(data, 133, 'Test', '2', undefined, 360);
  addCard(data, 475, 'Test', '3');
  const original = search(await loadDatabase(seedPath), 134)[0].slots[0];
  assert.equal(renameBinder(data, 1, '  Meine Karten  '), 'Meine Karten');
  assert.equal(search(data, 133)[0].homeBinder, 'Meine Karten');
  assert.throws(() => renameBinder(data, 1, 'johto'), /bereits verwendet/);
  assert.throws(() => renameBinder(data, 1, ' '.repeat(2)), /Bindername/);
  assert.throws(() => renameBinder(data, 1, 'x'.repeat(41)), /Bindername/);
  assert.throws(() => clearBinder(data, 99), /nicht gefunden/);
  assert.equal(clearBinder(data, 4), 0);
  assert.equal(search(data, 475)[0].slots[0].card.number, '3');
  assert.equal(clearBinder(data, 1), 2);
  assert.equal(data.binders[0].name, 'Meine Karten');
  assert.deepEqual(search(data, 133)[0].slots[0].card, null);
  assert.deepEqual(search(data, 134)[0].slots[0], original);
  assert.equal(search(data, 475)[0].slots[0].card.number, '3');
  assert.equal(search(data, 475)[0].placeholders.length, 1);
  validate(data);
});

test('Dex-Karten können mit Zusatzkarten getauscht oder nach Löschung ersetzt werden', async () => {
  const data = await loadDatabase(seedPath);
  const original = search(data, 282)[0].slots[0];
  const first = addCard(data, 282, 'Set', '1');
  const extra = addCard(data, 282, 'Set', '2', undefined, 360);
  const another = addCard(data, 475, 'Set', '3');
  const anotherPosition = another.position;
  exhibitCard(data, extra.id);
  assert.equal(first.position, 360);
  assert.equal(search(data, 282)[0].slots[0].card.id, extra.id);
  assert.equal(another.position, anotherPosition);
  assert.throws(() => exhibitCard(data, extra.id), /bereits/);
  removeCard(data, extra.id);
  assert.deepEqual(search(data, 282)[0].slots[0], original);
  assert.equal(search(data, 282)[0].slots[1].card.id, first.id);
  assert.throws(() => addCard(data, 282, 'Set', '4'), /außerhalb/);
  exhibitCard(data, first.id);
  assert.equal(search(data, 282)[0].slots[0].card.id, first.id);
  assert.equal(search(data, 282)[0].slots.length, 1);
  validate(data);
});

test('Neun Steckplätze je Seite, Platzhalter und leere Pokémon belegen je ein Fach', async () => {
  const data = await loadDatabase(seedPath);
  const binder = positions(data)[0];
  assert.deepEqual(binder.entries[0].slots[0], { page: 1, slot: 1, card: null });
  assert.deepEqual(binder.entries[8].slots[0], { page: 1, slot: 9, card: null });
  assert.deepEqual(binder.entries[9].slots[0], { page: 2, slot: 1, card: null });
  const placeholder = positions(data)[3].entries.find((entry) => entry.dex === 475);
  addCard(data, 475, 'Set A', '001');
  addCard(data, 475, 'Set A', '002', undefined, 360);
  assert.equal(positions(data)[3].entries.find((entry) => entry.dex === 475).slots.length, 1);
  assert.deepEqual(positions(data)[3].entries.find((entry) => entry.dex === 475), placeholder);
});

test('Kapazität 360 zählt Reservierungen und erlaubt die erste Karte im reservierten Fach', async () => {
  const data = await loadDatabase(seedPath);
  const binder = positions(data)[0];
  const additional = BINDER_CAPACITY - binder.entries.length;
  for (let i = 0; i <= additional; i++) {
    data.cards.push({ id: `test-${i}`, dex: 133, set: 'Test', number: String(i),
      position: i ? binder.entries.length + i : 162 });
  }
  assert.equal(positions(data)[0].entries.reduce((sum, entry) => sum + entry.slots.length, 0), 360);
  assert.throws(() => addCard(data, 133, 'Test', 'extra', undefined, 360), /bereits belegt/);
  assert.doesNotThrow(() => addCard(data, 134, 'Test', 'erste'));
  assert.throws(() => addCard(data, 134, 'Test', 'zweite', undefined, 360), /bereits belegt/);
  assert.doesNotThrow(() => addCard(data, 152, 'Test', 'anderer Binder'));
  removeCard(data, 'test-1');
  assert.doesNotThrow(() => addCard(data, 133, 'Test', 'frei geworden', undefined, 189));
});

test('Karten bleiben beim erneuten Laden erhalten und Initialisieren überschreibt nichts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pokemon-binder-'));
  try {
    const path = join(dir, 'collection.json');
    const data = await loadDatabase(seedPath);
    await saveDatabase(path, data, { create: true });
    const card = addCard(data, 133, 'Basis', '123/102');
    await saveDatabase(path, data);
    const reloaded = await loadDatabase(path);
    assert.deepEqual(reloaded.cards, [card]);
    await assert.rejects(saveDatabase(path, await loadDatabase(seedPath), { create: true }), { code: 'EEXIST' });
    assert.deepEqual((await loadDatabase(path)).cards, [card]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('CLI initialisiert, speichert und entfernt eine Karte', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pokemon-binder-cli-'));
  try {
    const path = join(dir, 'collection.json');
    const cli = fileURLToPath(new URL('../src/cli.js', import.meta.url));
    const run = (...args) => execFileSync(process.execPath, [cli, ...args], {
      encoding: 'utf8',
      env: { ...process.env, BINDER_DB: path },
    });
    run('init');
    const before = search(await loadDatabase(path), 134)[0].slots[0];
    run('add-card', '133', 'Testset', '1/100');
    run('add-card', '133', 'Testset', '2/100', '40', '9');
    const data = await loadDatabase(path);
    assert.equal(data.cards.length, 2);
    assert.deepEqual(search(data, 134)[0].slots[0], before);
    assert.match(run('search', 'Evoli'), /Testset 2\/100/);
    run('remove-card', data.cards[1].id);
    assert.deepEqual(search(await loadDatabase(path), 134)[0].slots[0], before);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('Reservierte, belegte und ungültige Zusatzfächer werden abgelehnt', async () => {
  const data = await loadDatabase(seedPath);
  assert.throws(() => addCard(data, 133, 'Set', '1', undefined, 360), /erste Karte/);
  const first = addCard(data, 133, 'Set', '1');
  for (const position of [undefined, 0, 1, 188, 361, 189.5, '360']) {
    assert.throws(() => addCard(data, 133, 'Set', '2', undefined, position), /außerhalb/);
  }
  addCard(data, 133, 'Set', '2', undefined, 360);
  addCard(data, 134, 'Set', '3');
  assert.throws(() => addCard(data, 134, 'Set', '4', undefined, 360), /bereits belegt/);
  first.position = 360;
  assert.throws(() => validate(data), /Kartenfach/);
});

test('Alte nichtleere Sammlungen werden nicht stillschweigend neu einsortiert', async () => {
  const data = await loadDatabase(seedPath);
  data.version = 1;
  data.cards.push({ id: 'legacy', dex: 133, set: 'Set', number: '1' });
  assert.throws(() => validate(data), /vor der Umstellung/);
});

test('Ungültige Referenzen und unbekannte Karten werden abgelehnt', async () => {
  const data = await loadDatabase(seedPath);
  assert.throws(() => addCard(data, 99999, 'Set', '1'), /Kein Pokémon/);
  assert.throws(() => addCard(data, 133, '', '1'), /Set und Kartennummer/);
  assert.throws(() => removeCard(data, 'unbekannt'), /nicht gefunden/);
  assert.throws(() => search(data, ''), /Bitte einen Namen/);
  const placeholder = data.binders[3].entries.find((entry) => entry.dex === 475);
  placeholder.name = 'Falsch';
  assert.throws(() => validate(data), /Ungültiger Platzhalter/);
});
