import { randomUUID } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const BINDER_NAMES = new Map([
  [1, 'Kanto'],
  [2, 'Johto'],
  [3, 'Hoenn'],
  [4, 'Sinnoh'],
]);

export const BINDER_CAPACITY = 40 * 9;

export function validate(data) {
  if (data?.version === 1 && Array.isArray(data.cards)) {
    if (data.cards.length) {
      throw new Error('Die alte Sammlung enthält Karten ohne feste Fächer. Bitte die Binder vor der Umstellung mit der bisherigen App leeren.');
    }
    data = { ...data, version: 2 };
  }
  if (!data || data.version !== 2 || !Array.isArray(data.binders) || !Array.isArray(data.cards)) {
    throw new Error('Ungültiges Datenbankformat.');
  }
  const binders = new Set();
  const homes = new Map();
  const references = [];
  for (const binder of data.binders) {
    if (!BINDER_NAMES.has(binder.id) || typeof binder.name !== 'string' ||
        !binder.name.trim() || binder.name !== binder.name.trim() || binder.name.length > 40 ||
        binders.has(binder.id) || !Array.isArray(binder.entries)) {
      throw new Error('Ungültiger oder doppelter Binder.');
    }
    binders.add(binder.id);
    const seen = new Set();
    for (const [index, entry] of binder.entries.entries()) {
      if (!Number.isInteger(entry.dex) || entry.dex < 1 || typeof entry.name !== 'string' ||
          !entry.name.trim() || !['home', 'placeholder'].includes(entry.kind) || seen.has(entry.dex)) {
        throw new Error(`Ungültiger oder doppelter Eintrag in ${binder.name}.`);
      }
      seen.add(entry.dex);
      if (entry.kind === 'home') {
        if (homes.has(entry.dex)) throw new Error(`Mehrere Heimat-Binder für #${entry.dex}.`);
        homes.set(entry.dex, { binder, entry, position: index + 1 });
      } else {
        references.push({ binder, entry });
      }
    }
  }
  for (const { binder, entry } of references) {
    const home = homes.get(entry.dex);
    if (!home || home.binder.id === binder.id || home.entry.name !== entry.name) {
      throw new Error(`Ungültiger Platzhalter für #${entry.dex} in ${binder.name}.`);
    }
  }
  const ids = new Set();
  const occupied = new Set();
  for (const card of data.cards) {
    if (!card || typeof card.id !== 'string' || !card.id.trim() || ids.has(card.id) ||
        !homes.has(card.dex) || typeof card.set !== 'string' || !card.set.trim() ||
        typeof card.number !== 'string' || !card.number.trim()) {
      throw new Error('Ungültige oder doppelte Karte.');
    }
    const home = homes.get(card.dex);
    const key = `${home.binder.id}:${card.position}`;
    if (!Number.isInteger(card.position) || card.position < 1 || card.position > BINDER_CAPACITY ||
        (card.position <= home.binder.entries.length && card.position !== home.position) ||
        occupied.has(key)) {
      throw new Error('Ungültiges, reserviertes oder bereits belegtes Kartenfach.');
    }
    occupied.add(key);
    if (card.tcgdex !== undefined && (!card.tcgdex || typeof card.tcgdex.id !== 'string' ||
        !/^[A-Za-z0-9][A-Za-z0-9_.+-]{0,99}$/.test(card.tcgdex.id) || !['de', 'en', 'ja', 'ko', 'zh-tw', 'zh-cn'].includes(card.tcgdex.language) ||
        typeof card.tcgdex.name !== 'string' ||
        (card.tcgdex.image !== null && (typeof card.tcgdex.image !== 'string' ||
          !/^https:\/\/assets\.tcgdex\.net\/(?:[a-zA-Z0-9_.+%-]+\/){4}low\.webp$/.test(card.tcgdex.image))))) {
      throw new Error('Ungültige TCGdex-Kartenverknüpfung.');
    }
    if (card.ptcg !== undefined && (!card.ptcg || typeof card.ptcg.id !== 'string' ||
        !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}:[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(card.ptcg.id) ||
        card.ptcg.language !== 'zh-cn' || typeof card.ptcg.name !== 'string' || card.ptcg.image !== null)) {
      throw new Error('Ungültige PTCG-Kartenverknüpfung.');
    }
    if (card.cardcorpus !== undefined) {
      const link = card.cardcorpus;
      const catalogs = { de: 'german', en: 'english', ja: 'japanese', ko: 'korean', 'zh-cn': 'zh-hans', 'zh-tw': 'zh-hant' };
      if (!link || typeof link.id !== 'string' ||
          !/^(?:english|german|japanese|korean|zh-hans|zh-hant)\/[a-z0-9][a-z0-9-]*:[A-Za-z0-9][A-Za-z0-9_.+-]{0,99}$/.test(link.id) ||
          !catalogs[link.language] || !link.id.startsWith(`${catalogs[link.language]}/`) ||
          typeof link.name !== 'string' || (link.image !== null && (typeof link.image !== 'string' ||
            !/^https:\/\/img\.cardcorpus\.com\/s1\/480\/[a-f0-9]{32}\.avif$/.test(link.image)))) {
        throw new Error('Ungültige CardCorpus-Kartenverknüpfung.');
      }
    }
    if ([card.tcgdex, card.ptcg, card.cardcorpus].filter(Boolean).length > 1) throw new Error('Karte hat mehrere Katalogverknüpfungen.');
    if (card.cardLanguage !== undefined && !['de', 'en', 'ja', 'ko', 'zh-tw', 'zh-cn'].includes(card.cardLanguage)) {
      throw new Error('Ungültige Kartensprache.');
    }
    if (card.holo !== undefined && typeof card.holo !== 'boolean') throw new Error('Ungültige Glanz-Angabe.');
    ids.add(card.id);
  }
  return data;
}

export async function loadDatabase(path) {
  return validate(JSON.parse(await readFile(path, 'utf8')));
}

export async function saveDatabase(path, data, { create = false } = {}) {
  data = validate(data);
  const content = `${JSON.stringify(data, null, 2)}\n`;
  if (create) {
    await writeFile(path, content, { encoding: 'utf8', flag: 'wx' });
    return;
  }
  const temporary = join(dirname(path), `.binder-${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, content, { encoding: 'utf8', flag: 'wx' });
    await rename(temporary, path);
  } catch (error) {
    const { unlink } = await import('node:fs/promises');
    await unlink(temporary).catch((cleanupError) => {
      if (cleanupError.code !== 'ENOENT') {
        console.error(`Temporäre Datei konnte nicht entfernt werden: ${cleanupError.message}`);
      }
    });
    throw error;
  }
}

export function positions(data) {
  data = validate(data);
  const cardGroups = new Map();
  for (const card of data.cards) {
    const cards = cardGroups.get(card.dex) ?? [];
    cards.push(card);
    cardGroups.set(card.dex, cards);
  }
  return data.binders.map((binder) => {
    return {
      id: binder.id,
      name: binder.name,
      entries: binder.entries.map((entry, index) => {
        const cards = entry.kind === 'home' ? (cardGroups.get(entry.dex) ?? []) : [];
        const dexPosition = index + 1;
        const slot = (position, card) => ({
          page: Math.floor((position - 1) / 9) + 1,
          slot: (position - 1) % 9 + 1,
          card,
        });
        const slots = [slot(dexPosition, cards.find((card) => card.position === dexPosition) ?? null),
          ...cards.filter((card) => card.position !== dexPosition)
            .sort((a, b) => a.position - b.position).map((card) => slot(card.position, card))];
        return { ...entry, slots };
      }),
    };
  });
}

function normalize(text) {
  return text.toLocaleLowerCase('de').normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

export function search(data, query) {
  const term = String(query).trim();
  if (!term) throw new Error('Bitte einen Namen oder eine National-Dex-Nummer angeben.');
  const numeric = /^#?\d+$/.test(term);
  const dex = numeric ? Number(term.replace(/^#/, '')) : null;
  const all = positions(data);
  const matches = [];
  for (const binder of all) {
    for (const entry of binder.entries) {
      if (entry.kind !== 'home' || (numeric ? entry.dex !== dex : !normalize(entry.name).includes(normalize(term)))) {
        continue;
      }
      const placeholders = all.flatMap((other) =>
        other.entries.filter((item) => item.kind === 'placeholder' && item.dex === entry.dex)
          .map((item) => ({ binder: other.name, ...item.slots[0] })));
      matches.push({ dex: entry.dex, name: entry.name, homeBinder: binder.name, slots: entry.slots, placeholders });
    }
  }
  return matches;
}

export function addCard(data, dex, set, number, cardLanguage, position) {
  validate(data);
  const home = data.binders.find((binder) =>
    binder.entries.some((entry) => entry.kind === 'home' && entry.dex === dex));
  if (!Number.isInteger(dex) || !home) {
    throw new Error(`Kein Pokémon mit National-Dex-Nummer ${dex} vorhanden.`);
  }
  if (typeof set !== 'string' || !set.trim() || typeof number !== 'string' || !number.trim()) {
    throw new Error('Set und Kartennummer müssen angegeben werden.');
  }
  if (cardLanguage !== undefined && !['de', 'en', 'ja', 'ko', 'zh-tw', 'zh-cn'].includes(cardLanguage)) {
    throw new Error('Ungültige Kartensprache.');
  }
  const dexPosition = home.entries.findIndex((entry) => entry.kind === 'home' && entry.dex === dex) + 1;
  const first = !data.cards.some((card) => card.dex === dex);
  if (first) {
    if (position !== undefined && position !== dexPosition) {
      throw new Error('Die erste Karte gehört in das feste Fach der Dex-Sektion.');
    }
    position = dexPosition;
  } else {
    if (!Number.isInteger(position) || position <= home.entries.length || position > BINDER_CAPACITY) {
      throw new Error('Bitte ein Fach außerhalb der Dex-Sektion wählen (Seite 1–40, Fach 1–9).');
    }
    const dexes = new Set(home.entries.filter((entry) => entry.kind === 'home').map((entry) => entry.dex));
    if (data.cards.some((card) => dexes.has(card.dex) && card.position === position)) {
      throw new Error('Dieses Fach ist bereits belegt. Bitte die Standorte aktualisieren und ein anderes Fach wählen.');
    }
  }
  const card = { id: randomUUID(), dex, set: set.trim(), number: number.trim(), position };
  if (cardLanguage !== undefined) card.cardLanguage = cardLanguage;
  data.cards.push(card);
  return card;
}

export function exhibitCard(data, id) {
  validate(data);
  const card = data.cards.find((item) => item.id === id);
  if (!card) throw new Error(`Karte ${id} nicht gefunden.`);
  const binder = data.binders.find((item) =>
    item.entries.some((entry) => entry.kind === 'home' && entry.dex === card.dex));
  const position = binder.entries.findIndex((entry) => entry.kind === 'home' && entry.dex === card.dex) + 1;
  if (card.position === position) throw new Error('Diese Karte liegt bereits in der Dex-Sektion.');
  const previous = data.cards.find((item) => item.dex === card.dex && item.position === position);
  if (previous) previous.position = card.position;
  card.position = position;
  return card;
}

export function renameBinder(data, id, name) {
  validate(data);
  const binder = data.binders.find((item) => item.id === id);
  if (!binder) throw new Error('Binder nicht gefunden.');
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 40) {
    throw new Error('Der Bindername muss zwischen 1 und 40 Zeichen lang sein.');
  }
  const trimmed = name.trim();
  if (data.binders.some((item) => item.id !== id && item.name.toLocaleLowerCase('de') === trimmed.toLocaleLowerCase('de'))) {
    throw new Error('Dieser Bindername wird bereits verwendet.');
  }
  binder.name = trimmed;
  return binder.name;
}

export function clearBinder(data, id) {
  validate(data);
  const binder = data.binders.find((item) => item.id === id);
  if (!binder) throw new Error('Binder nicht gefunden.');
  const homes = new Set(binder.entries.filter((entry) => entry.kind === 'home').map((entry) => entry.dex));
  const before = data.cards.length;
  data.cards = data.cards.filter((card) => !homes.has(card.dex));
  return before - data.cards.length;
}

export function setHolo(data, id, holo) {
  validate(data);
  if (typeof holo !== 'boolean') throw new Error('Ungültige Glanz-Angabe.');
  const card = data.cards.find((item) => item.id === id);
  if (!card) throw new Error(`Karte ${id} nicht gefunden.`);
  if (holo) card.holo = true;
  else delete card.holo;
  return card;
}

export function removeCard(data, id) {
  validate(data);
  const index = data.cards.findIndex((card) => card.id === id);
  if (index < 0) throw new Error(`Karte ${id} nicht gefunden.`);
  return data.cards.splice(index, 1)[0];
}

export function linkCard(data, id, catalogCard, cardLanguage) {
  validate(data);
  const card = data.cards.find((item) => item.id === id);
  if (!card) throw new Error(`Karte ${id} nicht gefunden.`);
  const key = catalogCard.provider === 'cardcorpus' ? 'cardcorpus' : catalogCard.provider === 'ptcg' ? 'ptcg' : 'tcgdex';
  const previous = { tcgdex: card.tcgdex, ptcg: card.ptcg, cardcorpus: card.cardcorpus, cardLanguage: card.cardLanguage };
  delete card.tcgdex;
  delete card.ptcg;
  delete card.cardcorpus;
  card[key] = { id: catalogCard.id, language: catalogCard.language,
    name: catalogCard.name, image: catalogCard.image };
  if (cardLanguage !== undefined) card.cardLanguage = cardLanguage;
  try {
    validate(data);
  } catch (error) {
    delete card[key];
    if (previous.tcgdex !== undefined) card.tcgdex = previous.tcgdex;
    if (previous.ptcg !== undefined) card.ptcg = previous.ptcg;
    if (previous.cardcorpus !== undefined) card.cardcorpus = previous.cardcorpus;
    if (previous.cardLanguage === undefined) delete card.cardLanguage;
    else card.cardLanguage = previous.cardLanguage;
    throw error;
  }
  return card;
}
