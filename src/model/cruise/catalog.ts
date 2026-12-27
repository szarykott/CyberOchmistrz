import { compatibleUnits, convertAmount, normalizeName, SupplyCatalog, type Cookbook, type SupplyData } from '../cookbook';
import type { Cruise } from '.';
import type { Crew } from './crew';
import { MealPlan } from './mealPlan';
import { CruiseSupplies } from './supplies';

export interface CookbookBinding {
  readonly cookbookId: string;
  readonly cookbookName: string;
  readonly cookbookHash: string;
}

export function bindingFor(book: Cookbook): CookbookBinding {
  return Object.freeze({ cookbookId: book.cookbookId, cookbookName: book.name, cookbookHash: book.cookbookHash });
}

export function catalogError(binding?: CookbookBinding, book?: Cookbook | null): string | undefined {
  if (!book || (binding && binding.cookbookId !== book.cookbookId)) {
    return binding ? `Wczytaj książkę „${binding.cookbookName}”, aby dodawać pozycje do rejsu.`
      : 'Wczytaj książkę kucharską, aby dodawać pozycje do rejsu.';
  }
  if (binding && binding.cookbookHash !== book.cookbookHash) {
    return 'W bibliotece jest inna wersja książki. Rejs nadal korzysta z zapisanych danych, w tym informacji o dietach. Zaktualizuj cały rejs lub wczytaj poprzednio używaną wersję książki.';
  }
}

// Include unused variants so their portions can be changed even without the source book.
export function localCatalog(crew: Crew, plan: MealPlan, supplies: CruiseSupplies, previous: SupplyCatalog, source?: SupplyCatalog) {
  const products = new Map<string, SupplyData>();
  const include = (id: string, ingredient = true) => {
    const supply = previous.getById(id) ?? source?.getById(id);
    if (!supply || supply.id !== id || (ingredient && !supply.isIngredient)) throw new Error('Brak produktu lub składnika: ' + id);
    products.set(id, supply.toData());
  };
  for (const day of plan.days) for (const { recipe } of day.recipes) {
    for (const item of recipe.ingredients) include(item.id);
    for (const variant of recipe.variants) for (const { ingredient } of variant.changes) {
      if (ingredient) include(ingredient.id);
    }
  }
  for (const supply of supplies.entries) include(supply.id, false);
  for (const member of crew.members) for (const id of member.excludedSupplies ?? []) include(id);
  if (products.size === previous.all.length && previous.all.every(item => products.has(item.id))) return previous;
  return new SupplyCatalog([...products.values()]);
}

export function prepareReplacement(current: Cruise, book: Cookbook) {
  const errors: string[] = [];
  if (current.cookbookId !== book.cookbookId) return { errors: ['Rejs nie jest powiązany z tą książką.'] };
  const requireProduct = (id: string, location: string, ingredient = true) => {
    const product = book.catalog.getById(id);
    const name = current.catalog.getById(id)?.name ?? id;
    if (!product) errors.push(`${location} — brak produktu „${name}”.`);
    else if (ingredient && !product.isIngredient) errors.push(`${location} — „${name}” nie jest już składnikiem.`);
    return product;
  };

  for (const member of current.crew.members) {
    for (const id of member.excludedSupplies ?? []) requireProduct(id, `Wykluczenie — ${member.name || member.id}`);
  }
  const replacements = current.supplies.entries.map(entry => {
    const old = current.catalog.getById(entry.id)!;
    const location = `Zapas „${old.name}” (${entry.amount} ${old.unit}${entry.isPerPerson ? '/os.' : ''}${entry.isPerDay ? '/dzień' : ''})`;
    const next = requireProduct(entry.id, location, false);
    if (!next) return entry;
    if (!compatibleUnits(old.unit, next.unit)) {
      const dimension = { mass: 'masa', volume: 'objętość', count: 'liczba sztuk' }[next.dimension];
      errors.push(`${location} — nowa wielkość to ${dimension} (${next.unit}). Nie można przeliczyć ilości.`);
      return entry;
    }
    return { ...entry, amount: convertAmount(entry.amount, old.unit, next.unit).toNumber() };
  });

  const days = current.mealPlan.days.map(day => ({
    dayNumber: day.dayNumber,
    recipes: day.recipes.map(entry => {
      const label = `Dzień ${day.dayNumber}, ${entry.mealSlot}, „${entry.recipe.name}”`;
      const recipe = book.recipies.find(item => item.id === entry.originalRecipeId);
      if (!recipe) errors.push(`${label} — brak przepisu.`);
      for (const item of entry.recipe.ingredients) requireProduct(item.id, label);

      const portions = new Map<string, number>();
      for (const [name, count] of Object.entries(entry.variantPortions ?? {})) {
        const variant = recipe?.variants.find(item => normalizeName(item.name) === normalizeName(name));
        const location = `${label}, wariant „${name}”`;
        if (!variant) errors.push(`${location} — brak wariantu.`);
        else portions.set(variant.name, count);
        for (const item of entry.recipe.ingredientsForVariant(name)) requireProduct(item.id, location);
      }
      return { ...entry, recipe: recipe ?? entry.recipe, variantPortions: Object.fromEntries(portions) };
    }),
  }));
  if (errors.length) return { errors };
  const mealPlan = MealPlan.create(current.id, days.length, days);
  const supplies = CruiseSupplies.fromEntries(replacements);
  const catalog = localCatalog(current.crew, mealPlan, supplies, new SupplyCatalog([]), book.catalog);
  return { errors, changes: { mealPlan, supplies, catalog, binding: bindingFor(book) } };
}
