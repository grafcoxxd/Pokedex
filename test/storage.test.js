import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newDb } from 'pg-mem';
import { addCard, exhibitCard } from '../src/binder.js';
import { createStore } from '../src/storage.js';

const seedPath = fileURLToPath(new URL('../data/seed.json', import.meta.url));

test('Postgres-Speicher legt Startdaten an und behält Änderungen', async () => {
  const pg = newDb({ noAstCoverageCheck: true }).adapters.createPg();
  const store = await createStore('fehlt.json', 'postgres://test', pg);
  await store.initialize(seedPath, 'gibt-es-nicht.json');
  await store.mutate((data) => addCard(data, 133, 'Basis', '1', 'de'));

  const reopened = await createStore('fehlt.json', 'postgres://test', pg);
  await reopened.initialize(seedPath, 'gibt-es-nicht.json');
  assert.equal((await reopened.load()).cards.length, 1);
  const second = await store.mutate((data) => addCard(data, 133, 'Basis', '2', 'de', 360));
  await reopened.mutate((data) => exhibitCard(data, second.id));
  const persisted = await store.load();
  assert.equal(persisted.cards.find((card) => card.id === second.id).position, 162);
  assert.equal(persisted.cards.find((card) => card.id !== second.id).position, 360);
});

test('Leere alte Postgres-Sammlung wird beim Schreiben ohne CAS-Konflikt umgestellt', async () => {
  const pg = newDb({ noAstCoverageCheck: true }).adapters.createPg();
  const store = await createStore('fehlt.json', 'postgres://test', pg);
  await store.initialize(seedPath, 'fehlt.json');
  const pool = new pg.Pool();
  const old = await store.load();
  old.version = 1;
  await pool.query('UPDATE collection SET data = $1::jsonb WHERE id = 1', [JSON.stringify(old)]);
  assert.equal((await store.load()).version, 2);
  await store.mutate((data) => addCard(data, 133, 'Basis', '1'));
  const { rows } = await pool.query('SELECT data FROM collection WHERE id = 1');
  assert.equal(rows[0].data.version, 2);
  assert.equal(rows[0].data.cards[0].position, 162);
});
test('Parallele Postgres-Änderungen werden bei Konflikten erneut angewendet', async () => {
  const pg = newDb({ noAstCoverageCheck: true }).adapters.createPg();
  const first = await createStore('fehlt.json', 'postgres://test', pg);
  const second = await createStore('fehlt.json', 'postgres://test', pg);
  await Promise.all([first.initialize(seedPath, 'fehlt.json'), second.initialize(seedPath, 'fehlt.json')]);
  let attempts = 0;
  const add = (dex) => (data) => {
    attempts++;
    return addCard(data, dex, 'Test', String(dex));
  };
  await Promise.all([first.mutate(add(133)), second.mutate(add(25))]);
  assert.deepEqual((await first.load()).cards.map((card) => card.dex).sort((a, b) => a - b), [25, 133]);
  assert.ok(attempts >= 3, 'Eine Änderung muss nach dem Konflikt wiederholt werden');
  await assert.rejects(first.mutate(() => { throw new Error('abgebrochen'); }), /abgebrochen/);
  assert.equal((await second.load()).cards.length, 2);
});

test('Eine verspätete Initialisierung überschreibt keine zwischenzeitlich erstellte Sammlung', async () => {
  const pg = newDb({ noAstCoverageCheck: true }).adapters.createPg();
  let continueInitialization;
  let reachedCheck;
  const checked = new Promise((resolve) => { reachedCheck = resolve; });
  const gate = new Promise((resolve) => { continueInitialization = resolve; });
  class DelayedPool extends pg.Pool {
    async query(sql, params) {
      const result = await super.query(sql, params);
      if (sql === 'SELECT 1 FROM collection WHERE id = 1' && !result.rows.length) {
        reachedCheck();
        await gate;
      }
      return result;
    }
  }
  const delayed = await createStore('fehlt.json', 'postgres://test', { Pool: DelayedPool });
  const other = await createStore('fehlt.json', 'postgres://test', pg);
  const pending = delayed.initialize(seedPath, 'fehlt.json');
  await checked;
  try {
    await other.initialize(seedPath, 'fehlt.json');
    await other.mutate((data) => addCard(data, 133, 'Test', '1'));
  } finally {
    continueInitialization();
  }
  await pending;
  assert.equal((await other.load()).cards.length, 1);
});

test('Kapazitätsgrenze bleibt auch bei gleichzeitigen Postgres-Änderungen erhalten', async () => {
  const pg = newDb({ noAstCoverageCheck: true }).adapters.createPg();
  const first = await createStore('fehlt.json', 'postgres://test', pg);
  const second = await createStore('fehlt.json', 'postgres://test', pg);
  await first.initialize(seedPath, 'fehlt.json');
  await first.mutate((data) => {
    data.cards = Array.from({ length: 172 }, (_, index) =>
      ({ id: `existing-${index}`, dex: 133, set: 'Test', number: String(index),
        position: index ? 188 + index : 162 }));
  });
  const add = (data) => addCard(data, 133, 'Test', 'neu', undefined, 360);
  const results = await Promise.allSettled([first.mutate(add), second.mutate(add)]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.match(results.find((result) => result.status === 'rejected').reason.message, /bereits belegt/);
  assert.equal((await first.load()).cards.length, 173);
});

test('Dateizugriffe mehrerer Speicherinstanzen sind synchronisiert', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pokemon-store-'));
  const path = join(dir, 'collection.json');
  try {
    const first = await createStore(path, '');
    const second = await createStore(path, '');
    await Promise.all([first.initialize(seedPath), second.initialize(seedPath)]);
    await Promise.all(Array.from({ length: 10 }, (_, index) =>
      (index % 2 ? first : second).mutate((data) => addCard(data, 133, 'Test', String(index),
        undefined, data.cards.length ? 189 + index : undefined))));
    assert.equal((await first.load()).cards.length, 10);
    await assert.rejects(first.mutate(() => { throw new Error('abgebrochen'); }), /abgebrochen/);
    await second.mutate((data) => addCard(data, 25, 'Test', '11'));
    assert.equal((await second.load()).cards.length, 11);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
