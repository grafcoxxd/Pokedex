import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePokemon } from '../src/pokemon-resolution.js';

test('National-Dex-Angaben aus dem Katalog werden dedupliziert übernommen', async () => {
  const result = await resolvePokemon({ dexIds: [282, 282], provider: 'tcgdex' }, () => {
    throw new Error('PokéAPI darf nicht aufgerufen werden');
  });
  assert.deepEqual(result, { dexIds: [282], source: 'catalog' });
  assert.deepEqual(await resolvePokemon({ dexIds: [281, 282], provider: 'tcgdex' }),
    { dexIds: [281, 282], source: 'catalog' });
});

test('Deutsche Karten ohne Dex-Angabe werden über den Pokémon-Namen erkannt', async () => {
  const names = [{ dex: 133, name: 'Evoli' }, { dex: 6, name: 'Glurak' }, { dex: 25, name: 'Pikachu' }];
  const base = { dexIds: [], provider: 'tcgdex', language: 'de', isPokemon: true };
  assert.deepEqual(await resolvePokemon({ ...base, name: 'Evoli' }, fetch, names), { dexIds: [133], source: 'name' });
  assert.deepEqual(await resolvePokemon({ ...base, name: 'Mega-Glurak-ex' }, fetch, names), { dexIds: [6], source: 'name' });
  assert.deepEqual(await resolvePokemon({ ...base, name: 'Pikachu & Evoli' }, fetch, names), { dexIds: [25, 133], source: 'name' });
  assert.deepEqual(await resolvePokemon({ ...base, name: 'Hyperball' }, fetch, names), { dexIds: [], source: null });
});

test('Trainerkarten und Karten mit unbekannter Kategorie werden nicht anhand des Namens zugeordnet', async () => {
  const names = [{ dex: 35, name: 'Piepi' }];
  const card = { dexIds: [], provider: 'tcgdex', language: 'de', name: 'Piepi-Puppe' };
  assert.deepEqual(await resolvePokemon({ ...card, isPokemon: false }, fetch, names),
    { dexIds: [], source: 'non-pokemon' });
  assert.match((await resolvePokemon({ ...card, isPokemon: null }, fetch, names)).error, /Kartenkategorie.*unbekannt/);
  assert.deepEqual(await resolvePokemon({ ...card, isPokemon: false, dexIds: [35] }, fetch, names),
    { dexIds: [], source: 'non-pokemon' });
});

test('Englischer PTCG-Pokémonname wird exakt mit PokéAPI abgeglichen', async () => {
  const card = { dexIds: [], provider: 'ptcg', englishName: 'Infernape' };
  const fetcher = async (url) => {
    assert.equal(url, 'https://pokeapi.co/api/v2/pokemon-species/infernape');
    return { ok: true, json: async () => ({ id: 392, names: [{ name: 'Infernape', language: { name: 'en' } }] }) };
  };
  assert.deepEqual(await resolvePokemon(card, fetcher), { dexIds: [392], source: 'pokeapi' });
  assert.deepEqual(await resolvePokemon({ ...card, englishName: 'Infernape ex' }, fetcher), { dexIds: [], source: null });
  const wrongName = async () => ({ ok: true, json: async () => ({ id: 392, names: [{ name: 'Other', language: { name: 'en' } }] }) });
  assert.deepEqual(await resolvePokemon(card, wrongName), { dexIds: [], source: null });
  assert.deepEqual(await resolvePokemon(card, async () => ({ ok: false, status: 404 })), { dexIds: [], source: null });
  await assert.rejects(resolvePokemon(card, async () => { throw new Error('offline'); }), /PokéAPI.*offline/);
  await assert.rejects(resolvePokemon(card, async () => ({ ok: false, status: 503 })), /HTTP 503/);
});
