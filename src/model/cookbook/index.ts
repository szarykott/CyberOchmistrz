import { newId as newCookbookId } from '../../utils/uuid';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex } from '@noble/hashes/utils';
import { z } from 'zod';
import { normalizeName } from './names';
import { MealType, Recipie } from './recipe';
import { SupplyCatalog } from './supply';
import { compatibleUnits, dimensionOf } from './units';

export * from './names';
export * from './recipe';
export * from './supply';
export * from './units';
export { findCandidates } from './productMatching';

const uuid = z.uuid();
export const isCookbookId = (value: string) => uuid.safeParse(value).success;

export { newCookbookId };

const required = z.string().trim().min(1);
const name = required.transform(text => text.replace(/\s+/g, ' '));
const id = required.transform(normalizeName);
const entry = { id, name };
const quantity = z.object({ amount: z.number().positive(), unit: required });

export const supplySchema = z.object({
  ...entry,
  unit: required,
  dimension: z.enum(['mass', 'volume', 'count']),
  purchaseUnit: required.optional(),
  purchase: quantity.extend({ culinaryAmount: z.number().positive(), culinaryUnit: required }).optional(),
  category: required, description: z.string().optional(),
  defaultAmount: z.number().positive().optional(),
  isIngredient: z.boolean(), isVegan: z.boolean().optional(), isVegetarian: z.boolean().optional()
}).superRefine((item, ctx) => {
  if (dimensionOf(item.unit) !== item.dimension) {
    ctx.addIssue({ code: 'custom', path: ['unit'], message: 'Jednostka nie pasuje do wielkości produktu.' });
  }
  if (item.purchaseUnit && !compatibleUnits(item.unit, item.purchaseUnit)) {
    ctx.addIssue({ code: 'custom', path: ['purchaseUnit'], message: 'Podaj proporcję zakupu.' });
  }
  if (item.purchase) {
    if (compatibleUnits(item.unit, item.purchase.unit)) {
      ctx.addIssue({ code: 'custom', path: ['purchase'], message: 'Dla zgodnych jednostek zastosuj dokładne przeliczenie bez proporcji.' });
    }
    if (item.purchaseUnit) {
      ctx.addIssue({ code: 'custom', path: ['purchaseUnit'], message: 'Podaj jednostkę zakupu tylko w proporcji.' });
    }
    if (!compatibleUnits(item.unit, item.purchase.culinaryUnit)) {
      ctx.addIssue({ code: 'custom', path: ['purchase', 'culinaryUnit'], message: 'Niezgodna jednostka kulinarna.' });
    }
  }
  if (item.isIngredient && (item.isVegan === undefined || item.isVegetarian === undefined)) {
    ctx.addIssue({ code: 'custom', path: ['isVegetarian'], message: 'Podaj obie flagi dietetyczne.' });
  }
  if (item.isVegan && !item.isVegetarian) {
    ctx.addIssue({ code: 'custom', path: ['isVegan'], message: 'Składnik wegański musi być wegetariański.' });
  }
});

const ingredient = quantity.extend({ id });
const change = z.object({ originalId: id.optional(), ingredient: ingredient.optional() })
  .refine(value => value.originalId || value.ingredient, 'Wybierz przynajmniej jeden składnik.');

export const recipieSchema = z.object({
  ...entry, description: z.string(), developedBy: z.string().optional(),
  modifiedBy: z.array(required).optional(), difficulty: z.number().int().min(1).max(5),
  instructions: z.array(required).min(1), mealType: z.array(z.enum(MealType)).min(1),
  ingredients: z.array(ingredient).min(1),
  variants: z.array(z.object({ name, changes: z.array(change).min(1) })).default([])
});

const schema = z.object({
  version: z.literal(2), cookbookId: uuid, name, author: z.string().trim(),
  supplies: z.array(supplySchema), recipies: z.array(recipieSchema)
});

function checkUnique(items: readonly { name: string }[]) {
  const names = new Set<string>();
  for (const { name } of items) {
    const key = normalizeName(name);
    if (names.has(key)) throw new Error('Powtórzona nazwa: ' + name);
    names.add(key);
  }
}

export function validateRecipie(recipie: Recipie, catalog: SupplyCatalog): void {
  const validateIngredients = (ingredients: Recipie['ingredients']) => {
    if (!ingredients.length) throw new Error(`Brak składników w przepisie „${recipie.name}”.`);
    for (const { id, unit } of ingredients) {
      const item = catalog.getIngredientById(id);
      if (!item) throw new Error(`Brak składnika ${id} w przepisie „${recipie.name}”.`);
      if (!unit || !compatibleUnits(item.unit, unit)) {
        throw new Error(`Niezgodna jednostka składnika „${item.name}” w przepisie „${recipie.name}”.`);
      }
    }
  };
  validateIngredients(recipie.ingredients);
  const base = new Set(recipie.ingredients.map(item => item.id));
  if (base.size !== recipie.ingredients.length) throw new Error(`Powtórzony składnik w przepisie „${recipie.name}”.`);
  checkUnique(recipie.variants);
  for (const variant of recipie.variants) {
    const available = new Set(base);
    for (const { originalId } of variant.changes) {
      if (originalId && !available.delete(originalId)) {
        throw new Error(`Brak składnika bazowego lub powtórzona zmiana: ${originalId} w wariancie „${variant.name}”.`);
      }
    }
    validateIngredients(recipie.ingredientsForVariant(variant.name));
  }
}

// Zod constructs each object in schema field order. Ignore workbook identity,
// formatting and row order of named entries. Preserve the order of instructions.
function contentHash({ name, author, supplies, recipies }: z.infer<typeof schema>): string {
  function byName<T extends { name: string }>(items: T[]) {
    return items.map(item => ({ ...item, name: normalizeName(item.name) }))
      .sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  }
  return bytesToHex(sha256(JSON.stringify({
    name, author,
    supplies: byName(supplies),
    recipies: byName(recipies).map(item => ({
      ...item, mealType: [...item.mealType].sort(), variants: byName(item.variants)
    }))
  })));
}

export class Cookbook {
  readonly cookbookId: string;
  readonly cookbookHash: string;
  readonly name: string;
  readonly author: string;
  readonly catalog: SupplyCatalog;
  readonly recipies: readonly Recipie[];

  constructor(input: unknown) {
    const result = schema.safeParse(input);
    if (!result.success) {
      const issue = result.error.issues[0];
      throw new Error(`Nieprawidłowe dane książki: ${issue.path.join('.')}.` +
        (issue.code === 'custom' ? ' ' + issue.message : ''));
    }
    const { cookbookId, name, author, supplies, recipies } = result.data;
    checkUnique(supplies);
    checkUnique(recipies);
    for (const item of [...supplies, ...recipies]) {
      if (item.id !== normalizeName(item.name)) throw new Error('Identyfikator nie odpowiada nazwie: ' + item.name);
    }
    this.cookbookId = cookbookId.toLowerCase();
    this.name = name;
    this.author = author;
    this.catalog = new SupplyCatalog(supplies);
    this.recipies = Object.freeze(recipies.map(Recipie.fromData));
    for (const recipie of this.recipies) validateRecipie(recipie, this.catalog);
    this.cookbookHash = contentHash(result.data);
    Object.freeze(this);
  }

  static empty(name: string, author = '', cookbookId = newCookbookId()) {
    return new Cookbook({ version: 2, cookbookId, name, author, supplies: [], recipies: [] });
  }

  toJSON() {
    return { version: 2, cookbookId: this.cookbookId, name: this.name, author: this.author,
      supplies: this.catalog.all.map(item => item.toData()), recipies: this.recipies.map(item => item.toJSON()) };
  }
}
