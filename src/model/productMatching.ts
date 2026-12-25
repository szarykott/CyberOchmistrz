import { normalizeName } from './cookbook';
import type { SupplyData } from './supply';

const fold = (name: string) => normalizeName(name).normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ł', 'l');
const aliases = new Map([
  ['kartofle', 'ziemniaki'], ['ziemniak', 'ziemniaki'], ['pomidor', 'pomidory'],
  ['kmin rzymski', 'kumin'], ['jablko', 'jablka'], ['banan', 'banany']
]);

function key(name: string) {
  const text = fold(name);
  const words: string[] = text.match(/[\p{L}\d]+/gu) ?? [];
  return {
    text, words, sorted: [...words].sort().join(' '),
    numbers: (text.match(/\d+(?:[.,]\d+)?\s*(?:kg|ml|mg|g|l|%)?/g) ?? [])
      .map(value => value.replace(',', '.').replaceAll(' ', '')).join('|')
  };
}

function oneEdit(a: string, b: string) {
  if (a.length > b.length) return oneEdit(b, a);
  if (b.length - a.length > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.slice(i) === b.slice(i + 1);
  return a.slice(i + 1) === b.slice(i + 1)
    || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

type Key = ReturnType<typeof key>;
const reasons = ['Wariant pisowni', 'Te same słowa', 'Forma lub synonim', 'Możliwa literówka', 'Nazwa z dopiskiem'];

function compare(a: Key, b: Key, sameCategory: boolean) {
  if (a.numbers !== b.numbers) return;
  if (a.text === b.text) return 0;
  if (a.sorted && a.sorted === b.sorted) return 1;
  if ((aliases.get(a.text) ?? a.text) === (aliases.get(b.text) ?? b.text)) return 2;
  const [short, long] = a.words.length < b.words.length ? [a, b] : [b, a];
  if (short.words.length < long.words.length) {
    const rest = long.words.slice();
    for (const word of short.words) {
      const index = rest.indexOf(word);
      if (index < 0) return;
      rest.splice(index, 1);
    }
    // A generic short word such as "sos" is insufficient evidence.
    if (short.sorted.length >= 4) return 4;
    return;
  }
  if (['bez', 'nie', 'z', 'uht'].some(word => a.words.includes(word) !== b.words.includes(word))) return;
  // Very short names need corroboration from the category.
  if ((Math.min(a.sorted.length, b.sorted.length) >= 5 || sameCategory) && oneEdit(a.sorted, b.sorted)) return 3;
}

export function findCandidates(item: Pick<SupplyData, 'name' | 'category'>, options: readonly SupplyData[]) {
  const target = key(item.name);
  return options.flatMap(product => {
    const rank = compare(target, key(product.name), fold(product.category) === fold(item.category));
    return rank === undefined ? [] : [{ product, rank, reason: reasons[rank] }];
  }).sort((a, b) => a.rank - b.rank || a.product.name.localeCompare(b.product.name, 'pl'));
}

export function suggestPairs(first: readonly SupplyData[], second: readonly SupplyData[]) {
  const exact = (a: SupplyData, b: SupplyData) => a.id === b.id || normalizeName(a.name) === normalizeName(b.name);
  // Reserve exact matches before proposing one-to-one pairs across the two sources.
  const available = first.filter(a => !second.some(b => exact(a, b)));
  return second.filter(b => !first.some(a => exact(a, b))).flatMap(item => {
    const candidates = findCandidates(item, available);
    return candidates.length ? [{ item, candidates }] : [];
  });
}
