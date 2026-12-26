import { Cookbook, normalizeName } from './cookbook';
import { newId } from './cruise/internals';
import type { SupplyData } from './cookbook/supply';
import type { RecipieData } from './cookbook/recipe';

type Entry = SupplyData | RecipieData;
export type Conflict = {
  first: Entry;
  second: Entry;
  unitConflict: boolean;
  canUse: (choice: Decision) => boolean;
  products: readonly SupplyData[];
};
export type Decision = { use: 'first' | 'second' } | { use: 'both'; firstName: string; secondName: string };
export type Resolve = (conflict: Conflict) => Promise<Decision>;

function comparable(item: Entry) {
  const values = { ...item, id: undefined, name: normalizeName(item.name) };
  return JSON.stringify(values);
}

export async function mergeCookbooks(first: Cookbook, second: Cookbook, resolve: Resolve, pairs: ReadonlyMap<string, string> = new Map()) {
  const left = first.toJSON();
  const right = second.toJSON();
  const stats = { added: 0, identical: 0, conflicts: 0 };
  const required = new Set(left.recipies.flatMap(recipe => recipe.ingredients.map(item => item.id)));

  async function mergeEntries<T extends Entry>(initial: readonly T[], incoming: readonly T[], products: SupplyData[]) {
    const entries = [...initial];
    const ids = new Map<string, string>();
    for (const item of incoming) {
      const match = entries.find(entry => entry.id === item.id)
        ?? entries.find(entry => normalizeName(entry.name) === normalizeName(item.name))
        ?? ('unit' in item && pairs.has(item.id) ? entries.find(entry => entry.id === pairs.get(item.id)) : undefined);
      if (!match) {
        entries.push(item);
        ids.set(item.id, item.id);
        stats.added++;
        continue;
      }
      ids.set(item.id, match.id);
      if (comparable(match) === comparable(item)) {
        stats.identical++;
        continue;
      }

      const needed = required.has(match.id) || right.recipies.some(recipe => recipe.ingredients.some(i => i.id === item.id));
      function canUse(choice: Decision) {
        if (!match) return false;
        const free = (name: string) => !!name.trim() && !entries.some(other =>
          other !== match && normalizeName(other.name) === normalizeName(name));
        if (choice.use === 'both') {
          return free(choice.firstName) && free(choice.secondName)
            && normalizeName(choice.firstName) !== normalizeName(choice.secondName);
        }
        const selected = choice.use === 'first' ? match : item;
        return free(selected.name) && (!needed || !('isIngredient' in selected) || selected.isIngredient);
      }

      stats.conflicts++;
      const decision = await resolve({
        first: match, second: item, products, canUse,
        unitConflict: 'unit' in match && 'unit' in item && match.unit !== item.unit
      });
      if (!canUse(decision)) throw new Error('Nazwa zajęta lub produkt nie może być składnikiem');
      const index = entries.indexOf(match);
      if (decision.use === 'second') {
        // Keep the first key so references in both books converge on the selected definition.
        entries[index] = { ...item, id: match.id };
      } else if (decision.use === 'both') {
        const id = match.id === item.id ? newId() : item.id;
        entries[index] = { ...match, name: decision.firstName.trim() };
        entries.push({ ...item, id, name: decision.secondName.trim() });
        ids.set(item.id, id);
        stats.added++;
      }
      if ('unit' in item && needed && decision.use !== 'both') required.add(match.id);
    }
    return { entries, ids };
  }

  const products = await mergeEntries(left.supplies, right.supplies, []);
  const remapped = right.recipies.map(recipe => ({
    ...recipe, ingredients: recipe.ingredients.map(item => ({ ...item, id: products.ids.get(item.id)! }))
  }));
  const recipes = await mergeEntries(left.recipies, remapped, products.entries);
  return {
    book: new Cookbook({ ...left, supplies: products.entries, recipies: recipes.entries }),
    stats
  };
}
