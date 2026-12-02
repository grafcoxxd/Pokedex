const root = 'https://raw.githubusercontent.com/cardcorpus/pokemon-card-dataset/main/v1';
const catalogs = { ja: 'japanese', 'zh-cn': 'zh-hans' };
const setIdPattern = /^(?:japanese|zh-hans|german)\/[a-z0-9][a-z0-9-]*$/;

async function json(url, fetcher) {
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
  const key = numberKey(number);
  if (!key) return null;
  const matches = cards.filter((card) => numberKey(getNumber(card)) === key);
  return matches.length === 1 ? matches[0] : null;
}

export async function enrichBoosterSet(result, setCode, language, fetcher = fetch) {
  const catalog = catalogs[language];
  if (!catalog || !result.cards.length) return result;

  const index = await json(`${root}/sets/${catalog}.json`, fetcher);
  if (index?.catalog !== catalog || !Array.isArray(index.sets)) throw new Error('Ungültige CardCorpus-Setliste.');
  const matches = index.sets.filter((set) => set.catalog === catalog &&
    typeof set.code === 'string' && set.code.toUpperCase() === setCode.toUpperCase() &&
    typeof set.id === 'string' && setIdPattern.test(set.id));
  if (matches.length !== 1) return result;

  const source = await json(`${root}/sets/${matches[0].id}.json`, fetcher);
  if (source.id !== matches[0].id || !Array.isArray(source.cards)) throw new Error('Ungültige CardCorpus-Kartenliste.');
  const mapped = result.cards.map((card) => ({
    card,
    source: uniqueNumber(source.cards, card.number, (candidate) => candidate?.number?.short),
  }));
  const warnings = [];
  const files = new Map();
  function load(path) {
    if (!files.has(path)) files.set(path, json(`${root}/${path}`, fetcher));
    return files.get(path);
  }
  const germanNames = new Map();
  const paintings = [...new Set(mapped.map(({ source: card }) => card?.painting?.id)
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
          const groups = painting.cards.filter((group) => group.some((pointer) =>
            pointer?.$kind === 'card' && pointer.set === source.id && pointer.id === card.id));
          if (groups.length !== 1) continue;
          const links = groups[0].filter((pointer) => pointer?.$kind === 'card' &&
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
    const imageId = entry.picture?.front?.image;
    const corpusImage = typeof imageId === 'string' && /^[a-f0-9]{32}$/.test(imageId)
      ? `https://img.cardcorpus.com/s1/480/${imageId}.avif` : null;
    const germanName = germanNames.get(entry);
    return {
      ...card,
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
  return { ...result, cards, warnings };
}
