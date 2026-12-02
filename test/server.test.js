import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDatabase } from '../src/binder.js';

test('Webserver liefert und speichert gleichzeitige Änderungen zuverlässig', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pokemon-web-'));
  const path = join(dir, 'collection.json');
  const serverPath = fileURLToPath(new URL('../src/server.js', import.meta.url));
  const child = spawn(process.execPath, [serverPath], {
    env: { ...process.env, BINDER_DB: path, DATABASE_URL: '', PORT: '0', HOST: '127.0.0.1', EDIT_PASSWORD: 'Test-Passwort ü' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let errors = '';
  child.stderr.on('data', (chunk) => { errors += chunk; });
  try {
    const port = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', (code) => reject(new Error(`Server beendet: ${code} ${errors}`)));
      child.stdout.on('data', (chunk) => {
        const match = String(chunk).match(/127\.0\.0\.1:(\d+)/);
        if (match) resolve(match[1]);
      });
    });
    const url = `http://127.0.0.1:${port}`;
    assert.match(await (await fetch(url)).text(), /Pokédex<\/small>/);
    for (const region of ['kanto', 'johto', 'hoenn', 'sinnoh']) {
      const response = await fetch(`${url}/region-maps/${region}.png`);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), 'image/png');
      assert.deepEqual(Buffer.from(await response.arrayBuffer()),
        await readFile(new URL(`../public/region-maps/${region}.png`, import.meta.url)));
    }
    const initial = await (await fetch(`${url}/api/binders`)).json();
    assert.equal(initial.capacity, 360);
    assert.equal(initial.binders.length, 4);
    const unknownPokemon = await fetch(`${url}/api/pokedex/999999`);
    assert.equal(unknownPokemon.status, 404);
    const missingSet = await fetch(`${url}/api/card-search?number=041%2F081&language=ko`);
    assert.equal(missingSet.status, 400);
    assert.match((await missingSet.json()).error, /Setnamen/);
    const invalidBoosterSearch = await fetch(`${url}/api/booster-sets?language=de&set=`);
    assert.equal(invalidBoosterSearch.status, 400);
    const invalidBoosterSet = await fetch(`${url}/api/booster-set?provider=ptcg&language=de&id=CBB4C`);
    assert.equal(invalidBoosterSet.status, 400);
    const post = (number, position) => fetch(`${url}/api/cards`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dex: 133, set: 'Testset', number, cardLanguage: 'ko', position }),
    });
    assert.equal((await post('1')).status, 201);
    const responses = await Promise.all([post('2', 189), post('3', 190)]);
    assert.deepEqual(responses.map((response) => response.status), [201, 201]);
    const cards = (await loadDatabase(path)).cards;
    assert.equal(cards.length, 3);
    assert.equal(cards[0].cardLanguage, 'ko');
    const invalidLanguage = await fetch(`${url}/api/cards`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dex: 133, set: 'Test', number: '4', cardLanguage: 'invalid' }),
    });
    assert.equal(invalidLanguage.status, 400);
    assert.equal((await loadDatabase(path)).cards.length, 3);
    const bad = await fetch(`${url}/api/cards`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{',
    });
    assert.equal(bad.status, 400);
    const rejected = await fetch(`${url}/api/cards`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://example.com' },
      body: JSON.stringify({ dex: 133, set: 'Test', number: '4' }),
    });
    assert.equal(rejected.status, 403);
    const cardUrl = `${url}/api/cards/${cards[0].id}`;
    for (const method of ['PUT', 'PATCH', 'DELETE']) {
      assert.equal((await fetch(cardUrl, { method })).status, 401);
      assert.equal((await fetch(cardUrl, { method, headers: { 'X-Edit-Password': 'falsch' } })).status, 401);
    }
    assert.equal((await loadDatabase(path)).cards.length, 3);
    const password = encodeURIComponent('Test-Passwort ü');
    const edit = await fetch(cardUrl, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-Edit-Password': password },
      body: JSON.stringify({ holo: true }),
    });
    assert.equal(edit.status, 200);
    assert.equal((await loadDatabase(path)).cards[0].holo, true);
    assert.equal((await post('reserviert', 1)).status, 400);
    assert.equal((await post('fehlt')).status, 400);
    const exhibitUrl = `${url}/api/cards/${cards[1].id}`;
    assert.equal((await fetch(exhibitUrl, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ exhibit: true }),
    })).status, 401);
    const swapped = await fetch(exhibitUrl, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-Edit-Password': password },
      body: JSON.stringify({ exhibit: true }),
    });
    assert.equal(swapped.status, 200);
    const afterSwap = await loadDatabase(path);
    assert.equal(afterSwap.cards[0].position, cards[1].position);
    assert.equal(afterSwap.cards[1].position, cards[0].position);
    assert.equal((await fetch(cardUrl, {
      method: 'DELETE', headers: { Origin: 'https://example.com', 'X-Edit-Password': password },
    })).status, 403);
    assert.equal((await fetch(cardUrl, { method: 'DELETE', headers: { 'X-Edit-Password': password } })).status, 200);
    assert.equal((await loadDatabase(path)).cards.length, 2);
    const binderUrl = `${url}/api/binders/1`;
    const rename = (headers, name) => fetch(binderUrl, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ name }),
    });
    assert.equal((await rename({}, 'Testbinder')).status, 401);
    assert.equal((await rename({ 'X-Edit-Password': password, Origin: 'https://example.com' }, 'Testbinder')).status, 403);
    assert.equal((await rename({ 'X-Edit-Password': password }, 'Johto')).status, 400);
    assert.equal((await rename({ 'X-Edit-Password': password }, 'Testbinder')).status, 200);
    assert.equal((await loadDatabase(path)).binders[0].name, 'Testbinder');
    assert.equal((await fetch(binderUrl, { method: 'DELETE' })).status, 401);
    const cleared = await fetch(binderUrl, { method: 'DELETE', headers: { 'X-Edit-Password': password } });
    assert.equal(cleared.status, 200);
    assert.equal((await cleared.json()).removed, 2);
    const reloaded = await loadDatabase(path);
    assert.equal(reloaded.cards.length, 0);
    assert.equal(reloaded.binders[0].name, 'Testbinder');
    for (let i = 0; i < 10; i++) {
      assert.equal((await fetch(cardUrl, { method: 'DELETE', headers: { 'X-Edit-Password': 'falsch' } })).status, 401);
    }
    assert.equal((await fetch(cardUrl, { method: 'DELETE', headers: { 'X-Edit-Password': password } })).status, 429);
  } finally {
    const exited = once(child, 'exit');
    child.kill();
    await exited;
    await rm(dir, { recursive: true, force: true });
  }
});

test('Ohne konfiguriertes Passwort sind Änderungen gesperrt, Hinzufügen bleibt möglich', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pokemon-web-'));
  const path = join(dir, 'collection.json');
  const child = spawn(process.execPath, [fileURLToPath(new URL('../src/server.js', import.meta.url))], {
    env: { ...process.env, BINDER_DB: path, DATABASE_URL: '', PORT: '0', HOST: '127.0.0.1', EDIT_PASSWORD: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let errors = '';
  child.stderr.on('data', (chunk) => { errors += chunk; });
  try {
    const port = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', (code) => reject(new Error(`Server beendet: ${code} ${errors}`)));
      child.stdout.on('data', (chunk) => {
        const match = String(chunk).match(/127\.0\.0\.1:(\d+)/);
        if (match) resolve(match[1]);
      });
    });
    const url = `http://127.0.0.1:${port}/api/cards`;
    const added = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dex: 133, set: 'Test', number: '1', cardLanguage: 'de' }),
    });
    assert.equal(added.status, 201);
    const { card } = await added.json();
    const denied = await fetch(`${url}/${card.id}`, { method: 'DELETE', headers: { 'X-Edit-Password': 'anything' } });
    assert.equal(denied.status, 503);
    assert.match((await denied.json()).error, /EDIT_PASSWORD/);
    assert.equal((await loadDatabase(path)).cards.length, 1);
  } finally {
    const exited = once(child, 'exit');
    child.kill();
    await exited;
    await rm(dir, { recursive: true, force: true });
  }
});

test('Zwei Server und CLI synchronisieren Dateizugriffe und lehnen Trainerkarten ab', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pokemon-multiserver-'));
  const path = join(dir, 'collection.json');
  const serverPath = fileURLToPath(new URL('../src/server.js', import.meta.url));
  const cliPath = fileURLToPath(new URL('../src/cli.js', import.meta.url));
  const env = { ...process.env, BINDER_DB: path, DATABASE_URL: '', PORT: '0',
    HOST: '127.0.0.1', EDIT_PASSWORD: 'test' };
  const preload = `data:text/javascript,${encodeURIComponent(`
    globalThis.fetch = async (url) => ({
      ok: true, json: async () => url.includes('cardcorpus') ? {
        id: 'korean/eevee-heroes', cards: [
          { id: '067', name: 'Trainer', number: { short: '067' }, cardType: 'trainer' }
        ]
      } : ({
        id: 'base1-70', name: 'Piepi-Puppe', localId: '70', category: 'Trainer', set: { name: 'Grundset' }
      })
    });
  `)}`;
  const children = [];
  function startServer(mock) {
    const child = spawn(process.execPath, [...(mock ? ['--import', preload] : []), serverPath], {
      env, stdio: ['ignore', 'pipe', 'pipe'],
    });
    children.push(child);
    let errors = '';
    child.stderr.on('data', (chunk) => { errors += chunk; });
    return new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', (code) => reject(new Error(`Server beendet: ${code} ${errors}`)));
      child.stdout.on('data', (chunk) => {
        const match = String(chunk).match(/127\.0\.0\.1:(\d+)/);
        if (match) resolve(`http://127.0.0.1:${match[1]}`);
      });
    });
  }
  try {
    const [first, second] = await Promise.all([startServer(true), startServer(false)]);
    const cardUrl = `${first}/api/catalog-card?id=base1-70&language=de&provider=tcgdex&resolvePokemon=1`;
    const lookup = await fetch(cardUrl);
    assert.equal(lookup.status, 400);
    assert.match((await lookup.json()).error, /Trainer- und Energiekarten/);
    const rejected = await fetch(`${first}/api/cards`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dex: 35, number: '70', catalog: { id: 'base1-70', language: 'de', provider: 'tcgdex' } }),
    });
    assert.equal(rejected.status, 400);
    const corpusLink = { id: 'korean/eevee-heroes:067', language: 'ko', provider: 'cardcorpus' };
    const corpusLookup = await fetch(`${first}/api/catalog-card?${new URLSearchParams(corpusLink)}&resolvePokemon=1`);
    assert.equal(corpusLookup.status, 400);
    assert.match((await corpusLookup.json()).error, /Trainer- und Energiekarten/);
    const corpusRejected = await fetch(`${first}/api/cards`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dex: 101, number: '067', catalog: corpusLink }),
    });
    assert.equal(corpusRejected.status, 400);
    assert.match((await corpusRejected.json()).error, /Trainer- und Energiekarten/);
    const post = (url, number, position) => fetch(`${url}/api/cards`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dex: 133, set: 'Test', number, position }),
    });
    assert.equal((await post(first, 'erste')).status, 201);
    const cli = spawn(process.execPath, [cliPath, 'add-card', '25', 'CLI', '1'], {
      env, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let cliErrors = '';
    cli.stderr.on('data', (chunk) => { cliErrors += chunk; });
    const requests = Array.from({ length: 11 }, (_, index) =>
      post(index % 2 ? first : second, String(index), 189 + index));
    const [responses, [code]] = await Promise.all([Promise.all(requests), once(cli, 'exit')]);
    assert.equal(code, 0, cliErrors);
    assert.ok(responses.every((response) => response.status === 201));
    const data = await loadDatabase(path);
    assert.equal(data.cards.length, 13);
    assert.equal(data.cards.filter((card) => card.dex === 25).length, 1);
    for (const url of [first, second]) {
      const view = await (await fetch(`${url}/api/binders`)).json();
      const entries = view.binders.flatMap((binder) => binder.entries);
      assert.equal(entries.find((entry) => entry.dex === 133 && entry.kind === 'home').slots.length, 12);
    }
    const conflict = await Promise.all([post(first, 'Konflikt A', 300), post(second, 'Konflikt B', 300)]);
    assert.deepEqual(conflict.map((response) => response.status).sort(), [201, 400]);
    assert.equal((await loadDatabase(path)).cards.filter((card) => card.position === 300).length, 1);
    const link = await fetch(`${first}/api/cards/${data.cards[0].id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Edit-Password': 'test' },
      body: JSON.stringify({ id: 'base1-70', language: 'de', provider: 'tcgdex' }),
    });
    assert.equal(link.status, 400);
    assert.equal((await loadDatabase(path)).cards.length, 14);
  } finally {
    await Promise.all(children.map(async (child) => {
      if (child.exitCode !== null) return;
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }));
    await rm(dir, { recursive: true, force: true });
  }
});
