import { z } from 'zod';
import { MealType, Recipie, RecipieData } from './recipe';
import { SupplyCatalog, SupplyData } from './supply';

export const normalizeName = (name: string) => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pl');

const required = z.string().regex(/\S/);
const entry = { id: required, name: required };
export const supplySchema = z.object({
  ...entry, unit: required, category: required, description: z.string().optional(),
  defaultAmount: z.number().positive().optional(),
  isIngredient: z.boolean(), isVegan: z.boolean().optional(), isVegetarian: z.boolean().optional()
}).refine(item => !item.isIngredient || (item.isVegan !== undefined && item.isVegetarian !== undefined),
  { path: ['isVegetarian'] });

const recipieSchema = z.object({
  ...entry, description: z.string(), developedBy: z.string().optional(),
  modifiedBy: z.array(required).optional(), difficulty: z.number().int().min(1).max(5),
  instructions: z.array(required).min(1), mealType: z.array(z.enum(MealType)).min(1),
  ingredients: z.array(z.object({ id: required, amount: z.number().positive() })).min(1)
});

const schema = z.object({
  version: z.literal(1), name: required, author: z.string(),
  supplies: z.array(supplySchema), recipies: z.array(recipieSchema)
});

function checkUnique(items: readonly { id: string; name: string }[]) {
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const { id, name } of items) {
    if (ids.has(id) || names.has(normalizeName(name))) throw new Error('Powtórzona nazwa lub identyfikator: ' + name);
    ids.add(id);
    names.add(normalizeName(name));
  }
}

function upsert<T extends { id: string }>(items: readonly T[], item: T) {
  return items.some(x => x.id === item.id) ? items.map(x => x.id === item.id ? item : x) : [...items, item];
}

export class Cookbook {
  readonly name: string;
  readonly author: string;
  readonly catalog: SupplyCatalog;
  readonly recipies: readonly Recipie[];

  constructor(input: unknown) {
    const result = schema.safeParse(input);
    if (!result.success) throw new Error('Nieprawidłowe dane książki: ' + result.error.issues[0].path.join('.'));
    const { name, author, supplies, recipies } = result.data;
    checkUnique(supplies);
    checkUnique(recipies);
    this.name = name;
    this.author = author;
    this.catalog = new SupplyCatalog(supplies);
    for (const recipie of recipies) {
      for (const { id } of recipie.ingredients) {
        if (!this.catalog.getIngredientById(id)) throw new Error(`Brak składnika ${id} w przepisie „${recipie.name}”.`);
      }
    }
    this.recipies = Object.freeze(recipies.map(Recipie.fromData));
    Object.freeze(this);
  }

  static empty(name: string, author = '') {
    return new Cookbook({ version: 1, name, author, supplies: [], recipies: [] });
  }

  toJSON() {
    return { version: 1, name: this.name, author: this.author,
      supplies: this.catalog.all.map(item => item.toData()), recipies: this.recipies.map(item => item.toJSON()) };
  }

  withMetadata(name: string, author: string) {
    return new Cookbook({ ...this.toJSON(), name, author });
  }

  withSupply(item: SupplyData) {
    const data = this.toJSON();
    return new Cookbook({ ...data, supplies: upsert(data.supplies, item) });
  }

  withRecipie(item: RecipieData) {
    const data = this.toJSON();
    return new Cookbook({ ...data, recipies: upsert(data.recipies, item) });
  }

  withoutRecipie(id: string) {
    const data = this.toJSON();
    return new Cookbook({ ...data, recipies: data.recipies.filter(item => item.id !== id) });
  }

  withoutSupply(id: string, replacement?: string) {
    const data = this.toJSON();
    return new Cookbook({ ...data, supplies: data.supplies.filter(item => item.id !== id),
      recipies: data.recipies.map(item => ({ ...item, ingredients: item.ingredients.map(amount =>
        amount.id === id && replacement ? { ...amount, id: replacement } : amount) })) });
  }
}
