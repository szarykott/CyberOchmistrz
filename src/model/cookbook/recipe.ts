import { freeze } from 'immer';
import { normalizeName } from './names';
import type { Ingredient } from './supply';

export interface VariantChange {
  readonly originalId?: string;
  readonly ingredient?: IngredientAmount;
}

export interface RecipieVariant {
  readonly name: string;
  readonly changes: readonly VariantChange[];
}

export interface RecipieData {
  readonly id: string;
  readonly name: string;
  readonly ingredients: readonly IngredientAmount[];
  readonly variants?: readonly RecipieVariant[];
  readonly description: string;
  readonly mealType: readonly MealType[];
  readonly difficulty: number; // 1-5 stars
  readonly instructions: readonly string[]; // array of preparation steps
  readonly developedBy?: string; // Author of the recipe
  readonly modifiedBy?: readonly string[]; // Array of people who modified the recipe
}

export class Recipie {
  readonly #data: RecipieData;

  private constructor(data: RecipieData) {
    this.#data = freeze(JSON.parse(JSON.stringify(data)) as RecipieData, true);
    Object.freeze(this);
  }

  static fromData(data: RecipieData): Recipie {
    return data instanceof Recipie ? data : new Recipie(data);
  }

  static hydrateCatalog(data: Omit<RecipieData, 'mealType'> & { readonly mealType: readonly string[] }): Recipie {
    const mealType = data.mealType.map(value => {
      const type = Object.values(MealType).find(slot => slot === value);
      if (!type) throw new Error(`Nieprawidłowy rodzaj posiłku: ${value}`);
      return type;
    });
    Recipie.requireIngredients(data.ingredients);
    return Recipie.fromData({ ...data, mealType });
  }

  static requireIngredients(ingredients: readonly IngredientAmount[]): void {
    if (ingredients.length === 0) throw new Error('Przepis musi mieć co najmniej jeden składnik.');
  }

  get id() { return this.#data.id; }
  get name() { return this.#data.name; }
  get ingredients() { return this.#data.ingredients; }
  get variants(): readonly RecipieVariant[] { return this.#data.variants ?? Object.freeze([]); }

  ingredientsForVariant(name?: string): readonly IngredientAmount[] {
    if (name === undefined) return this.ingredients;
    const variant = this.variants.find(item => normalizeName(item.name) === normalizeName(name));
    if (!variant) throw new Error(`Brak wariantu „${name}” w przepisie „${this.name}”.`);
    const removed = new Set(variant.changes.map(change => change.originalId));
    return Object.freeze([
      ...this.ingredients.filter(item => !removed.has(item.id)),
      ...variant.changes.flatMap(change => change.ingredient ? [change.ingredient] : [])
    ]);
  }
  get description() { return this.#data.description; }
  get mealType() { return this.#data.mealType; }
  get difficulty() { return this.#data.difficulty; }
  get instructions() { return this.#data.instructions; }
  get developedBy() { return this.#data.developedBy; }
  get modifiedBy() { return this.#data.modifiedBy; }

  toJSON(): RecipieData {
    return this.#data;
  }

  ingredientDetails(findIngredient: (id: string) => Ingredient | undefined) {
    return this.ingredients.map(amount => {
      const ingredient = findIngredient(amount.id);
      if (ingredient) return { ...ingredient.toData(), ...amount, unit: amount.unit ?? ingredient.unit,
        isVegan: ingredient.isVegan, isVegetarian: ingredient.isVegetarian };
      console.warn(`Ingredient with id "${amount.id}" not found`);
      // Return a default ingredient to prevent errors
      return {
        ...amount,
        name: `Unknown (${amount.id})`,
        unit: '',
        category: 'inne',
        isVegetarian: false,
        isVegan: false,
      };
    });
  }

  matchesDiet(diet: 'omnivore' | 'vegetarian' | 'vegan', findIngredient: (id: string) => Ingredient | undefined,
    variant?: string): boolean {
    if (diet === 'omnivore') return true;
    const ingredients = this.ingredientsForVariant(variant);
    // Defense-in-depth: legacy snapshots from localStorage may contain no ingredients
    if (ingredients.length === 0) return false;
    const flag = diet === 'vegan' ? 'isVegan' : 'isVegetarian';
    return ingredients.every(ingredient => findIngredient(ingredient.id)?.[flag] === true);
  }
}

export enum MealType {
  BREAKFAST = 'śniadanie',
  DINNER = 'obiad',
  SUPPER = 'kolacja',
  SNACK = 'przekąska'
}

export interface IngredientAmount {
  readonly id: string;
  readonly amount: number;
  readonly unit?: string;
}
