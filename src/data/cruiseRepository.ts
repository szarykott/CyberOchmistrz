import { z } from 'zod';
import { MealType, normalizeName, recipieSchema, supplySchema, validateRecipie } from '../model/cookbook';
import { Cruise } from '../model/cruise';

const STORAGE_KEY = 'cyber-ochmistrz-cruises-v2';
const date = z.string().refine(value => Number.isFinite(Date.parse(value)));
const count = z.number().int().nonnegative();
const assignmentSchema = z.object({
  assignmentId: z.string().min(1), originalRecipeId: z.string().min(1),
  crewCount: count, mealSlot: z.enum(MealType), recipeData: recipieSchema,
  // Variant names can include object property names such as "__proto__".
  variantPortions: z.custom<Record<string, number>>(value =>
    !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.values(value).every(item => count.safeParse(item).success)),
});

const cruiseSchema = z.object({
  version: z.literal(2), id: z.string().min(1), name: z.string(), dateCreated: date, dateModified: date,
  startDate: z.iso.date().optional(),
  cookbookId: z.uuid().optional(), cookbookName: z.string().trim().min(1).optional(),
  cookbookHash: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  crewMembers: z.array(z.object({
    id: z.string(), name: z.string(), diet: z.enum(['omnivore', 'vegetarian', 'vegan']),
    excludedSupplies: z.array(z.string()).optional(),
  })),
  days: z.array(z.object({ dayNumber: z.number(), recipes: z.array(assignmentSchema) })),
  additionalSupplies: z.array(z.object({
    id: z.string(), amount: z.number().nonnegative(), isPerPerson: z.boolean(), isPerDay: z.boolean(),
  })),
  products: z.array(supplySchema).optional(),
}).refine(data => {
  const identity = [data.cookbookId, data.cookbookName, data.cookbookHash].filter(Boolean);
  if (identity.length !== 0 && identity.length !== 3) return false;
  const products = data.products ?? [];
  if (new Set(products.map(product => product.id)).size !== products.length ||
    products.some(product => product.id !== normalizeName(product.name))) return false;
  const ids = new Set<string>();
  return data.days.every((day, index) => day.dayNumber === index + 1 && day.recipes.every(entry => {
    if (ids.has(entry.assignmentId)) return false;
    ids.add(entry.assignmentId);
    return entry.originalRecipeId === entry.recipeData.id && entry.recipeData.id === normalizeName(entry.recipeData.name);
  }));
});

export function restoreCruise(input: unknown): Cruise {
  const result = cruiseSchema.safeParse(input);
  if (!result.success) throw new Error('Nieprawidłowe dane rejsu');
  try {
    const cruise = Cruise.fromData(result.data);
    for (const day of cruise.mealPlan.days) for (const { recipe } of day.recipes) validateRecipie(recipe, cruise.catalog);
    return cruise;
  } catch (error) {
    throw new Error('Nieprawidłowe dane rejsu', { cause: error });
  }
}

function readCruises(): Cruise[] {
  if (typeof window === 'undefined') return [];

  const storedCruises = localStorage.getItem(STORAGE_KEY);
  if (!storedCruises) return [];

  const data: unknown = JSON.parse(storedCruises);
  if (!Array.isArray(data)) throw new Error('Nieprawidłowa lista rejsów');
  return data.map(restoreCruise);
}

export const cruiseRepository = {
  exportToFile(cruise: Cruise): void {
    const json = JSON.stringify(cruise, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `rejs-${cruise.name}.json`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },

  async importFromFile(file: File): Promise<Cruise> {
    const text = await file.text();
    const parsed: unknown = JSON.parse(text);
    return restoreCruise(parsed);
  },

  async getAll(): Promise<Cruise[]> {
    return readCruises();
  },

  async getById(id: string): Promise<Cruise | undefined> {
    return readCruises().find(cruise => cruise.id === id);
  },

  async save(cruise: Cruise): Promise<void> {
    if (typeof window === 'undefined') return;

    const restored = restoreCruise(cruise.toJSON());
    const cruises = readCruises();
    const existingIndex = cruises.findIndex(c => c.id === restored.id);

    if (existingIndex < 0) {
      cruises.push(restored);
    } else {
      cruises[existingIndex] = restored;
    }

    localStorage.setItem(STORAGE_KEY, JSON.stringify(cruises));
  },

  async delete(id: string): Promise<void> {
    if (typeof window === 'undefined') return;

    const cruises = readCruises().filter(cruise => cruise.id !== id);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cruises));
  },
};
