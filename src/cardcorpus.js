import { normalizeSetName, scoreSet } from './set-matching.js';

const root = 'https://raw.githubusercontent.com/cardcorpus/pokemon-card-dataset/main/v1';
const catalogs = { de: 'german', en: 'english', ja: 'japanese', ko: 'korean', 'zh-cn': 'zh-hans', 'zh-tw': 'zh-hant' };
const setIdPattern = /^(?:english|german|japanese|korean|zh-hans|zh-hant)\/[a-z0-9][a-z0-9-]*$/;
const caches = new WeakMap();

async function json(url, fetcher) {
  let cache = caches.get(fetcher);
  if (!cache) {
    cache = new Map();
    caches.set(fetcher, cache);
  }
  const cached = cache.get(url);
  if (cached && cached.expires > Date.now()) return cached.promise;
  const entry = { expires: Infinity };
  entry.promise = readJson(url, fetcher).then((value) => {
    entry.expires = Date.now() + 5 * 60 * 1000;
    return value;
  }, (error) => {
    if (cache.get(url) === entry) cache.delete(url);
    throw error;
  });
  cache.set(url, entry);
  if (cache.size > 2000) cache.delete(cache.keys().next().value);
  return entry.promise;
}

async function readJson(url, fetcher) {
  let response;
  try {
    response = await fetcher(url, { signal: AbortSignal.timeout(15000) });
  } catch (error) {
    throw new Error(`CardCorpus ist nicht erreichbar: ${error.message}`);
  }
  if (!response.ok) throw new Error(`CardCorpus-Datenabfrage meldet HTTP ${response.status}.`);
  try {
    return await response.json();
  } catch {
    throw new Error('Ungültige Antwort bei der Karten-Zuordnung.');
  }
}

function numberKey(value) {
  if (typeof value !== 'string') return null;
  const number = value.trim();
  return /^\d+$/.test(number) ? number.replace(/^0+(?=\d)/, '') : number.toUpperCase();
}

function uniqueNumber(cards, number, getNumber) {
  const key = numberKey(number?.split('/')[0]);
  if (!key) return null;
  const matches = cards.filter((card) => numberKey(getNumber(card)) === key);
  return matches.length === 1 ? matches[0] : null;
}

async function setIndex(language, fetcher) {
  const catalog = catalogs[language];
  if (!catalog) throw new Error('Diese Kartensprache wird von CardCorpus nicht unterstützt.');
  const index = await json(`${root}/sets/${catalog}.json`, fetcher);
  if (index?.catalog !== catalog || !Array.isArray(index.sets)) throw new Error('Ungültige CardCorpus-Setliste.');
  return index.sets.filter((set) => set?.catalog === catalog &&
    typeof set.id === 'string' && setIdPattern.test(set.id) && set.id.startsWith(`${catalog}/`));
}

async function readSet(id, language, fetcher) {
  const catalog = catalogs[language];
  if (!catalog || typeof id !== 'string' || !setIdPattern.test(id) || !id.startsWith(`${catalog}/`)) {
    throw new Error('Ungültige CardCorpus-Set-ID oder Kartensprache.');
  }
  const source = await json(`${root}/sets/${id}.json`, fetcher);
  if (source?.id !== id || !Array.isArray(source.cards)) throw new Error('Ungültige CardCorpus-Kartenliste.');
  return source;
}

function imageUrl(entry) {
  const id = entry?.picture?.front?.image;
  return typeof id === 'string' && /^[a-f0-9]{32}$/.test(id)
    ? `https://img.cardcorpus.com/s1/480/${id}.avif` : null;
}

function catalogCard(card, source, language) {
  if (!card || typeof card.id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.+-]{0,99}$/.test(card.id) ||
      typeof card.name !== 'string' || !card.name.trim() || typeof card.number?.short !== 'string') {
    throw new Error('Ungültige CardCorpus-Kartendaten.');
  }
  return {
    id: `${source.id}:${card.id}`, provider: 'cardcorpus', language, name: card.name,
    set: source.name || source.code || source.id, setId: source.id, setCode: source.code,
    number: card.number.printed || card.number.short,
    image: imageUrl(card), corpusImage: imageUrl(card), corpusId: `${source.id}:${card.id}`,
    isPokemon: typeof card.cardType === 'string' ? card.cardType === 'pokemon' : null,
    dexIds: Array.isArray(card.species) ? [...new Set(card.species.map((species) => species?.id)
      .filter((id) => Number.isInteger(id) && id > 0))] : [],
    suffixVerified: false, comparison: false,
  };
}

async function matchingSets(query, language, fetcher, similar = false) {
  if (typeof query !== 'string' || !query.trim() || query.length > 200) {
    throw new Error('Bitte einen Setnamen oder ein Setkürzel eingeben.');
  }
  const normalized = normalizeSetName(query);
  const sets = await setIndex(language, fetcher);
  return sets.map((set) => {
    const aliases = [set.code, set.printedCode, set.englishName, set.id.split('/')[1]].filter(Boolean);
    const score = similar ? scoreSet(query, set.name || set.code || set.id, aliases)
      : Number([set.code, set.printedCode, set.id].some((value) =>
        typeof value === 'string' && value.toUpperCase() === query.trim().toUpperCase()) ||
        [set.name, set.englishName].some((value) =>
          typeof value === 'string' && normalized && normalizeSetName(value).includes(normalized)));
    return { set, score };
  }).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score).map(({ set }) => set);
}

export async function searchCardCorpusSets(query, language, fetcher = fetch) {
  return (await matchingSets(query, language, fetcher, true)).map((set) => ({
    id: set.id, name: set.name || set.code || set.id, code: set.code,
    provider: 'cardcorpus', language,
  }));
}

export async function hasCardCorpusSetCards(id, language, fetcher = fetch) {
  return (await readSet(id, language, fetcher)).cards.length > 0;
}

export async function getCardCorpusSet(id, language, fetcher = fetch) {
  const source = await readSet(id, language, fetcher);
  return enrichCards({ name: source.name || source.code || id,
    total: Number.isInteger(source.actualTotal) ? source.actualTotal : null,
    cards: source.cards.map((card) => catalogCard(card, source, language)) }, source, fetcher);
}

export async function getCardCorpusCard(id, language, fetcher = fetch) {
  if (typeof id !== 'string' || id.split(':').length !== 2) throw new Error('Ungültige CardCorpus-Karten-ID.');
  const [setId, cardId] = id.split(':');
  const source = await readSet(setId, language, fetcher);
  const matches = source.cards.filter((card) => card?.id === cardId);
  if (matches.length !== 1) throw new Error('CardCorpus-Karte nicht eindeutig gefunden.');
  return catalogCard(matches[0], source, language);
}

function cardGroup(painting, setId, cardId) {
  if (!Array.isArray(painting?.cards) || painting.cards.some((group) => !Array.isArray(group))) {
    throw new Error('Ungültige CardCorpus-Motivdaten.');
  }
  const groups = painting.cards.filter((group) => group.some((pointer) =>
    pointer?.$kind === 'card' && pointer.set === setId && pointer.id === cardId));
  return groups.length === 1 ? groups[0] : [];
}

export async function getCardCorpusComparison(id, language, targetLanguage, fetcher = fetch) {
  const original = await getCardCorpusCard(id, language, fetcher);
  const source = await readSet(original.setId, language, fetcher);
  const entry = source.cards.find((card) => `${source.id}:${card.id}` === id);
  const paintingId = entry.painting?.id;
  if (typeof paintingId !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(paintingId)) return null;
  const painting = await json(`${root}/paintings/${paintingId}.json`, fetcher);
  if (painting?.id !== paintingId) throw new Error('Ungültige CardCorpus-Motivdaten.');
  const links = cardGroup(painting, source.id, entry.id).filter((pointer) =>
    pointer?.$kind === 'card' && typeof pointer.set === 'string' &&
    pointer.set.startsWith(`${catalogs[targetLanguage]}/`) && setIdPattern.test(pointer.set) &&
    typeof pointer.id === 'string');
  for (const link of links) {
    const candidate = await getCardCorpusCard(`${link.set}:${link.id}`, targetLanguage, fetcher);
    if (candidate.image && candidate.image !== original.image) return candidate;
  }
  return null;
}

export async function searchCardCorpusCards(set, number, language, page = 1, fetcher = fetch) {
  if (!Number.isInteger(page) || page < 1 || page > 1000) throw new Error('Ungültige Suchseite.');
  if (typeof number !== 'string' || number.length > 100 ||
      !/^[\p{L}\d._-]+(?:\s*\/\s*\d+)?$/u.test(number.trim())) {
    throw new Error('Bitte eine gültige Kartennummer eingeben, z. B. 001/189 oder TG12.');
  }
  const [local, total] = number.trim().split(/\s*\/\s*/);
  const sets = await matchingSets(set, language, fetcher);
  const cards = [];
  const warnings = [];
  for (const match of sets.slice((page - 1) * 15, page * 15)) {
    const source = await readSet(match.id, language, fetcher);
    const matches = source.cards.filter((card) => {
      const printed = card?.number?.printed?.split(/\s*\/\s*/);
      return numberKey(card?.number?.short) === numberKey(local) &&
        (!total || printed?.length !== 2 || numberKey(printed[1]) === numberKey(total));
    }).map((card) => ({ ...catalogCard(card, source, language),
      suffixVerified: Boolean(total && card.number.printed?.includes('/')) }));
    const enriched = await enrichCards({ cards: matches }, source, fetcher);
    cards.push(...enriched.cards);
    warnings.push(...enriched.warnings);
  }
  return { cards, warnings, totalSets: sets.length, page, hasMore: page * 15 < sets.length };
}

export async function enrichBoosterSet(result, setCode, language, fetcher = fetch) {
  const catalog = catalogs[language];
  if (!catalog || !result.cards.length) return result;

  const sets = await setIndex(language, fetcher);
  const codes = sets.filter((set) => typeof set.code === 'string' &&
    set.code.toUpperCase() === setCode.toUpperCase());
  const matches = codes.length ? codes : sets.filter((set) =>
    [set.name, set.englishName].some((name) => typeof name === 'string' && result.name &&
      normalizeSetName(name) === normalizeSetName(result.name)));
  if (matches.length !== 1) return result;

  return enrichCards(result, await readSet(matches[0].id, language, fetcher), fetcher);
}

async function enrichCards(result, source, fetcher) {
  const mapped = result.cards.map((card) => ({
    card,
    source: uniqueNumber(source.cards, card.number, (candidate) => candidate?.number?.short),
  }));
  const requested = [...mapped];
  for (const entry of source.cards) {
    if (mapped.some((item) => item.source === entry)) continue;
    const sameName = requested.find((item) => item.source?.name && item.source.name === entry?.name);
    if (sameName) mapped.push({ card: { name: sameName.card.name }, source: entry });
  }
  const warnings = [];
  const files = new Map();
  function load(path) {
    if (!files.has(path)) files.set(path, json(`${root}/${path}`, fetcher));
    return files.get(path);
  }
  const germanNames = new Map();
  const german = source.id.startsWith('german/');
  if (german) {
    for (const { source: card } of mapped) {
      if (typeof card?.name === 'string') germanNames.set(card, card.name);
    }
  }
  const paintings = german ? [] : [...new Set(mapped.map(({ source: card }) => card?.painting?.id)
    .filter((id) => typeof id === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(id)))];
  for (let i = 0; i < paintings.length; i += 3) {
    await Promise.all(paintings.slice(i, i + 3).map(async (id) => {
      try {
        const painting = await load(`paintings/${id}.json`);
        if (painting?.id !== id || !Array.isArray(painting.cards) ||
            painting.cards.some((group) => !Array.isArray(group))) {
          throw new Error('Ungültige CardCorpus-Motivdaten.');
        }
        for (const { source: card } of mapped.filter((item) => item.source?.painting?.id === id)) {
          const links = cardGroup(painting, source.id, card.id).filter((pointer) => pointer?.$kind === 'card' &&
            typeof pointer.set === 'string' && pointer.set.startsWith('german/') &&
            setIdPattern.test(pointer.set) && typeof pointer.id === 'string');
          const names = new Set();
          for (const link of links) {
            const german = await load(`sets/${link.set}.json`);
            if (german?.id !== link.set || !Array.isArray(german.cards)) {
              throw new Error('Ungültige deutsche CardCorpus-Kartenliste.');
            }
            const matches = german.cards.filter((entry) => entry?.id === link.id &&
              entry.language === 'de' && typeof entry.name === 'string' && entry.name.trim());
            if (matches.length === 1) names.add(matches[0].name);
          }
          if (names.size === 1) germanNames.set(card, names.values().next().value);
        }
      } catch (error) {
        warnings.push(`Deutsche Kartennamen: ${error.message}`);
      }
    }));
  }

  const cards = mapped.map(({ card, source: entry }) => {
    if (!entry) return card;
    const corpusImage = imageUrl(entry);
    const germanName = germanNames.get(entry);
    return {
      ...card,
      corpusId: `${source.id}:${entry.id}`,
      ...(corpusImage ? { corpusImage } : {}),
      ...(germanName ? { germanName } : {}),
    };
  });
  const translations = new Map();
  for (const [index, card] of cards.entries()) {
    const sourceName = mapped[index].source?.name;
    if (!card.germanName || typeof sourceName !== 'string' || !sourceName.trim()) continue;
    const key = JSON.stringify([card.name, sourceName]);
    if (!translations.has(key)) translations.set(key, new Set());
    translations.get(key).add(card.germanName);
  }
  for (const [index, card] of cards.entries()) {
    const sourceName = mapped[index].source?.name;
    if (card.germanName || typeof sourceName !== 'string' || !sourceName.trim()) continue;
    const names = translations.get(JSON.stringify([card.name, sourceName]));
    if (names?.size === 1) card.germanName = names.values().next().value;
  }
  return { ...result, cards: cards.slice(0, result.cards.length), warnings };
}
