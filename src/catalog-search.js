import { getCard, getSetCards, searchCards, searchMatchingSets } from './tcgdex.js';
import { getChineseCard, getChineseSetCards, hasChineseSetCards, searchChineseCards, searchMatchingChineseSets } from './ptcg.js';
import { enrichBoosterSet, getCardCorpusCard, getCardCorpusSet, hasCardCorpusSetCards,
  searchCardCorpusCards, searchCardCorpusSets } from './cardcorpus.js';
import { normalizeSetName } from './set-matching.js';

const availabilityCaches = new WeakMap();
const availabilityTtl = 5 * 60 * 1000;

async function enrich(result, id, language, fetcher) {
  try {
    return await enrichBoosterSet(result, id, language, fetcher);
  } catch (error) {
    return { ...result, warnings: [`CardCorpus: ${error.message}`] };
  }
}

async function setHasCards(item, fetcher) {
  if (item.provider === 'cardcorpus') return hasCardCorpusSetCards(item.id, item.language, fetcher);
  if (item.provider === 'ptcg') return hasChineseSetCards(item.id, fetcher);
  const detail = await getSetCards(item.id, item.language, fetcher);
  if (detail.cards.length) return true;
  if (item.language !== 'ko') return false;
  const comparison = await getSetCards(item.id, 'ja', fetcher, true);
  return Boolean(comparison && comparison.cards.length);
}

function cachedSetHasCards(item, fetcher) {
  let cache = availabilityCaches.get(fetcher);
  if (!cache) {
    cache = new Map();
    availabilityCaches.set(fetcher, cache);
  }
  const key = JSON.stringify([item.provider, item.language, item.id]);
  const existing = cache.get(key);
  if (existing && existing.expires > Date.now()) return existing.promise;
  const entry = { expires: Infinity };
  entry.promise = setHasCards(item, fetcher).then((value) => {
    entry.expires = Date.now() + availabilityTtl;
    return value;
  }, (error) => {
    if (cache.get(key) === entry) cache.delete(key);
    throw error;
  });
  cache.delete(key);
  cache.set(key, entry);
  if (cache.size > 2000) cache.delete(cache.keys().next().value);
  return entry.promise;
}

async function availableSets(source, page, fetcher) {
  const available = [];
  const warnings = [];
  const matches = await source.search();
  let index = 0;
  while (index < matches.length && available.length <= page * 15) {
    const batchSize = Math.min(5, page * 15 + 1 - available.length);
    const batch = matches.slice(index, index + batchSize);
    index += batch.length;
    const checks = await Promise.allSettled(batch.map((item) => cachedSetHasCards(item, fetcher)));
    for (const [batchIndex, check] of checks.entries()) {
      if (check.status === 'fulfilled') {
        if (check.value) available.push(batch[batchIndex]);
      } else {
        available.push({ ...batch[batchIndex], unverified: true });
        warnings.push(`${source.name}, ${batch[batchIndex].name}: Kartenliste konnte nicht geprüft werden: ${check.reason.message}`);
      }
    }
  }
  return { sets: available.slice((page - 1) * 15, page * 15),
    hasMore: available.length > page * 15, warnings };
}

export async function searchBoosterSets(set, language, page = 1, fetcher = fetch) {
  if (!Number.isInteger(page) || page < 1 || page > 1000) throw new Error('Ungültige Suchseite.');
  checkSetLanguage(set, language);
  const sources = [{ name: 'TCGdex', search: () => searchMatchingSets(set, language, fetcher) }];
  sources.push({ name: 'CardCorpus', search: () => searchCardCorpusSets(set, language, fetcher) });
  if (language === 'zh-cn') sources.push({ name: 'PTCG-card-data', search: () => searchMatchingChineseSets(set, fetcher) });
  if (language === 'ko') sources.push({
    name: 'TCGdex (japanischer Vergleich)',
    search: async () => (await searchMatchingSets(set, 'ja', fetcher))
      .map((item) => ({ ...item, comparison: true })),
  });
  const results = await Promise.allSettled(sources.map((source) => availableSets(source, page, fetcher)));
  const sets = [];
  const warnings = [];
  let hasMore = false;
  for (const [index, result] of results.entries()) {
    if (result.status === 'rejected') {
      warnings.push(`${sources[index].name}: ${result.reason.message}`);
    } else {
      sets.push(...result.value.sets);
      hasMore ||= result.value.hasMore;
      warnings.push(...result.value.warnings);
    }
  }
  if (results.every((result) => result.status === 'rejected')) throw new Error(warnings.join(' '));
  const corpus = sets.filter((set) => set.provider === 'cardcorpus');
  const unique = [...corpus, ...sets.filter((set) => set.provider !== 'cardcorpus' &&
    !corpus.some((other) => !other.unverified && other.language === set.language &&
      ((other.code && other.code.toUpperCase() === set.id.toUpperCase()) ||
        normalizeSetName(other.name) === normalizeSetName(set.name))))];
  return { sets: unique, page, hasMore, warnings };
}

export async function getBoosterSet(id, language, provider, fetcher = fetch) {
  if (provider === 'cardcorpus') return getCardCorpusSet(id, language, fetcher);
  if (provider === 'tcgdex') {
    const result = await getSetCards(id, language, fetcher);
    if (language === 'ko' && !result.cards.length) {
      const comparison = await getSetCards(id, 'ja', fetcher, true);
      if (comparison && comparison.cards.length) {
        return enrich({ ...comparison, comparison: true, originalName: result.name }, id, 'ja', fetcher);
      }
    }
    return enrich(result, id, language, fetcher);
  }
  if (provider === 'ptcg' && language === 'zh-cn') {
    return enrich(await getChineseSetCards(id, fetcher), id, language, fetcher);
  }
  throw new Error('Ungültige Katalogquelle oder Kartensprache.');
}

export async function getCardCorpusExtra(id, language, provider, fetcher = fetch) {
  if (!['de', 'en', 'ja', 'ko', 'zh-cn', 'zh-tw'].includes(language)) throw new Error('Diese Kartensprache wird von CardCorpus nicht unterstützt.');
  if (provider === 'cardcorpus') return { card: await getCardCorpusCard(id, language, fetcher), warnings: [] };
  const original = provider === 'tcgdex' ? await getCard(id, language, fetcher)
    : provider === 'ptcg' && language === 'zh-cn' ? await getChineseCard(id, fetcher) : null;
  if (!original) throw new Error('Ungültige Katalogquelle oder Kartensprache.');
  if (!original.setId) throw new Error('Die Quelle meldet keine gültige Set-ID für die CardCorpus-Zuordnung.');
  const result = await enrich({ name: original.set, cards: [original] }, original.setId, language, fetcher);
  const matches = result.cards.filter((card) => card.id === id);
  return { card: matches.length === 1 ? matches[0] : null, warnings: result.warnings || [] };
}

function checkSetLanguage(set, language) {
  if (typeof set !== 'string' || !set.trim()) throw new Error('Bitte einen Setnamen oder ein Setkürzel eingeben.');
  if (/^CBB\d+C$/i.test(set.trim()) && language !== 'zh-cn') {
    throw new Error('Dieses Set gehört zu Chinesisch (vereinfacht). Bitte diese Kartensprache auswählen.');
  }
}

export async function searchCatalog(set, number, language, page = 1, fetcher = fetch) {
  checkSetLanguage(set, language);
  const sources = [{ name: 'TCGdex', provider: 'tcgdex', language }];
  if (language === 'zh-cn') sources.push({ name: 'PTCG-card-data', provider: 'ptcg', language });
  if (language === 'ko') sources.push({ name: 'TCGdex (japanischer Vergleich)', provider: 'tcgdex', language: 'ja', comparison: true });
  sources.push({ name: 'CardCorpus', provider: 'cardcorpus', language });

  const results = await Promise.allSettled(sources.map((source) => source.provider === 'cardcorpus'
    ? searchCardCorpusCards(set, number, source.language, page, fetcher)
    : source.provider === 'ptcg'
    ? searchChineseCards(set, number, page, fetcher)
    : searchCards(set, number, source.language, fetcher, page)));
  const cards = [];
  const warnings = [];
  let totalSets = 0;
  let hasMore = false;
  for (const [index, result] of results.entries()) {
    const source = sources[index];
    if (result.status === 'rejected') {
      warnings.push(`${source.name}: ${result.reason.message}`);
      continue;
    }
    totalSets += result.value.totalSets;
    hasMore ||= result.value.hasMore;
    warnings.push(...(result.value.warnings || []).map((warning) => `${source.name}: ${warning}`));
    cards.push(...result.value.cards.map((card) => ({
      ...card, provider: source.provider, comparison: Boolean(source.comparison),
    })));
  }
  if (results.every((result) => result.status === 'rejected')) throw new Error(warnings.join(' '));
  const groups = new Map();
  for (const card of cards) {
    if (card.provider === 'cardcorpus' || !card.setId) continue;
    const key = JSON.stringify([card.provider, card.language, card.setId]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(card);
  }
  const batches = [...groups.values()];
  for (let i = 0; i < batches.length; i += 3) {
    await Promise.all(batches.slice(i, i + 3).map(async (group) => {
      try {
        const { language: lang, setId } = group[0];
        const detail = await enrich({ name: group[0].set, cards: group }, setId, lang, fetcher);
        warnings.push(...(detail.warnings || []));
        for (const card of group) {
          const matches = detail.cards.filter((entry) => entry.id === card.id);
          if (matches.length !== 1) continue;
          if (matches[0].corpusImage) card.corpusImage = matches[0].corpusImage;
          if (matches[0].germanName) card.germanName = matches[0].germanName;
          if (matches[0].corpusId) card.corpusId = matches[0].corpusId;
        }
      } catch (error) {
        warnings.push(`CardCorpus: ${error.message}`);
      }
    }));
  }
  const linked = new Set(cards.filter((card) => card.provider !== 'cardcorpus').map((card) => card.corpusId).filter(Boolean));
  const originals = new Map(cards.filter((card) => card.provider === 'cardcorpus').map((card) => [card.id, card]));
  for (const card of cards) {
    if (card.provider !== 'cardcorpus' && originals.get(card.corpusId)?.suffixVerified) card.suffixVerified = true;
  }
  const unique = cards.filter((card) => card.provider !== 'cardcorpus' || !linked.has(card.id));
  unique.sort((a, b) => Number(a.comparison) - Number(b.comparison));
  return { cards: unique, page, totalSets, hasMore, warnings: [...new Set(warnings)] };
}
