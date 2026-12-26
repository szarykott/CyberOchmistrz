import { convertAmount, Exact, Recipie, type MealType, type RecipieData, type Supply, type SupplyCatalog } from '../../cookbook';
import { produce, castDraft } from 'immer';
import { newId } from '../internals';

export interface CruiseDayData {
  readonly dayNumber: number;
  readonly recipes: readonly (Omit<CruiseDayRecipe, 'recipe'> & { readonly recipeData: RecipieData })[];
}

export interface CruiseDay {
  readonly dayNumber: number;
  readonly recipes: readonly CruiseDayRecipe[];
}

export interface CruiseDayRecipe {
  readonly assignmentId?: string;
  readonly originalRecipeId: string;
  readonly recipe: Recipie; // required: snapshot taken at add-time
  readonly crewCount: number; // Base portions
  readonly variantPortions?: Readonly<Record<string, number>>;
  readonly mealSlot: MealType;
}

export interface RecipeAssignment {
  readonly key: string;
  readonly recipe: Recipie;
  readonly portions: number; // Base portions
  readonly variantPortions: Readonly<Record<string, number>>;
}

class AssignmentHandle implements RecipeAssignment {
  constructor(
    readonly cruiseId: string,
    readonly key: string,
    readonly recipe: Recipie,
    readonly portions: number,
    readonly variantPortions: Readonly<Record<string, number>>,
  ) { Object.freeze(this); }
}

type Preparation = CruiseDayRecipe | RecipeAssignment;

function validatePortions(count: number) {
  if (!Number.isSafeInteger(count) || count < 0) throw new Error('Nieprawidłowa liczba porcji.');
}

function variantCounts(recipe: Recipie, counts: Preparation['variantPortions']) {
  const values = Object.entries(counts ?? {});
  for (const [name, count] of values) {
    if (!recipe.variants.some(variant => variant.name === name)) throw new Error('Brak wariantu: ' + name);
    validatePortions(count);
  }
  const result: Record<string, number> = Object.create(null);
  for (const [name, count] of values) if (count) result[name] = count;
  return Object.freeze(result);
}

export function portionGroups(entry: Preparation) {
  const base = 'crewCount' in entry ? entry.crewCount : entry.portions;
  const groups = base ? [{ crewCount: base, ingredients: entry.recipe.ingredients }] : [];
  for (const [name, crewCount] of Object.entries(entry.variantPortions ?? {})) {
    if (crewCount) groups.push({ crewCount, ingredients: entry.recipe.ingredientsForVariant(name) });
  }
  return groups;
}

export function totalPortions(entry: Preparation) {
  const base = 'crewCount' in entry ? entry.crewCount : entry.portions;
  return Object.values(entry.variantPortions ?? {}).reduce((sum, count) => sum + count, base);
}

export function cookingIngredients(entry: Preparation, catalog: SupplyCatalog) {
  const totals = new Map<string, { supply: Supply; quantity: Exact }>();
  for (const { ingredients, crewCount } of portionGroups(entry)) {
    for (const item of ingredients) {
      const supply = catalog.getById(item.id);
      if (!supply) throw new Error('Brak składnika: ' + item.id);
      const scaled = convertAmount(item.amount, item.unit ?? supply.unit, supply.unit).multiply(crewCount);
      const previous = totals.get(item.id);
      totals.set(item.id, { supply, quantity: previous ? previous.quantity.add(scaled) : scaled });
    }
  }
  return Array.from(totals.values(), ({ supply, quantity }) => {
    const exact = supply.dimension === 'count' ? quantity.ceil() : quantity;
    return { supply, amount: exact.toNumber(), exact, unrounded: quantity };
  });
}

function locate(days: readonly CruiseDay[], cruiseId: string, assignment: RecipeAssignment): { day: number; index: number } | undefined {
  if (!(assignment instanceof AssignmentHandle) || assignment.cruiseId !== cruiseId) return undefined;
  for (let day = 0; day < days.length; day++) {
    const index = days[day].recipes.findIndex(entry => entry.assignmentId === assignment.key);
    if (index >= 0) return { day, index };
  }
  return undefined;
}

export class MealPlan {
  readonly #days: readonly CruiseDay[];
  readonly #cruiseId: string;

  private constructor(cruiseId: string, days: readonly CruiseDay[]) {
    this.#cruiseId = cruiseId;
    this.#days = days;
    Object.freeze(this);
  }

  static create(cruiseId: string, length: number, predefinedDays?: readonly CruiseDay[]): MealPlan {
    if (predefinedDays && length !== predefinedDays.length) {
      throw new Error('Liczba dni musi odpowiadać długości rejsu.');
    }

    const days = predefinedDays ?? Array.from({ length }, (_, i) => ({ dayNumber: i + 1, recipes: [] }));
    const ids = new Set<string>();
    const snapshot = (entry: CruiseDayRecipe) => {
      const assignmentId = entry.assignmentId ?? newId();
      if (ids.has(assignmentId)) throw new Error('Powtórzony identyfikator przypisania.');
      ids.add(assignmentId);
      validatePortions(entry.crewCount);
      return Object.freeze({
        assignmentId,
        originalRecipeId: entry.originalRecipeId,
        recipe: entry.recipe,
        crewCount: entry.crewCount,
        variantPortions: variantCounts(entry.recipe, entry.variantPortions),
        mealSlot: entry.mealSlot,
      });
    };
    return new MealPlan(cruiseId, Object.freeze(days.map(day => Object.freeze({
      dayNumber: day.dayNumber,
      recipes: Object.freeze(day.recipes.map(snapshot)),
    }))));
  }

  static fromData(cruiseId: string, days: readonly CruiseDayData[]): MealPlan {
    return MealPlan.create(cruiseId, days.length, days.map(day => ({
      dayNumber: day.dayNumber,
      recipes: day.recipes.map(({ recipeData, ...entry }) => ({ ...entry, recipe: Recipie.fromData(recipeData) })),
    })));
  }

  belongsTo(cruiseId: string): boolean {
    return this.#cruiseId === cruiseId;
  }

  #with(days: readonly CruiseDay[]): MealPlan {
    return days === this.#days ? this : new MealPlan(this.#cruiseId, days);
  }

  get duration(): number {
    return this.#days.length;
  }

  toJSON(): CruiseDayData[] {
    return this.#days.map(day => ({
      dayNumber: day.dayNumber,
      recipes: day.recipes.map(({ recipe, ...entry }) => ({ ...entry, recipeData: recipe.toJSON() })),
    }));
  }

  get days(): readonly CruiseDay[] {
    return this.#days;
  }

  changeDuration(length: number): MealPlan {
    const days = this.#days;
    if (length === days.length) return this;
    const resized = length > days.length
      ? Object.freeze([
        ...days,
        ...Array.from({ length: length - days.length }, (_, i) => Object.freeze({
          dayNumber: i + days.length + 1,
          recipes: Object.freeze([]),
        })),
      ])
      : Object.freeze(days.filter(day => day.dayNumber <= length));
    return this.#with(resized);
  }

  getRecipeAssignments({ day, slot }: { day: number; slot: MealType }): readonly RecipeAssignment[] {
    return Object.freeze((this.#days.find(d => d.dayNumber === day)?.recipes ?? [])
      .filter(entry => entry.mealSlot === slot)
      .map(entry => new AssignmentHandle(this.#cruiseId, entry.assignmentId!, entry.recipe, entry.crewCount, entry.variantPortions!)));
  }

  addRecipe({ day, slot, recipe, portions, variantPortions }: {
    day: number; slot: MealType; recipe: Recipie; portions: number; variantPortions?: RecipeAssignment['variantPortions'];
  }): MealPlan {
    validatePortions(portions);
    return this.#with(produce(this.#days, draft => {
      const target = draft.find(entry => entry.dayNumber === day);
      if (target) target.recipes.push(castDraft({
        assignmentId: newId(),
        originalRecipeId: recipe.id,
        recipe,
        crewCount: portions,
        variantPortions: variantCounts(recipe, variantPortions),
        mealSlot: slot,
      }));
    }));
  }

  changePortions({ assignment, portions, variant }: { assignment: RecipeAssignment; portions: number; variant?: string }): MealPlan {
    const location = locate(this.#days, this.#cruiseId, assignment);
    if (!location) return this;
    validatePortions(portions);
    const current = this.#days[location.day].recipes[location.index];
    if (variant !== undefined && (current.variantPortions?.[variant] ?? 0) === portions) return this;
    return this.#with(produce(this.#days, draft => {
      const entry = draft[location.day].recipes[location.index];
      if (variant === undefined) entry.crewCount = portions;
      else entry.variantPortions = variantCounts(current.recipe, { ...current.variantPortions, [variant]: portions });
    }));
  }

  moveRecipe({ assignment, to, before }: {
    assignment: RecipeAssignment; to: { day: number; slot: MealType }; before?: RecipeAssignment;
  }): MealPlan {
    const source = locate(this.#days, this.#cruiseId, assignment);
    const targetDay = this.#days.findIndex(day => day.dayNumber === to.day);
    const target = before ? locate(this.#days, this.#cruiseId, before) : undefined;
    if (
      !source || targetDay < 0 ||
      (before && (!target || target.day !== targetDay ||
        this.#days[target.day].recipes[target.index].mealSlot !== to.slot))
    ) return this;
    if (before && assignment.key === before.key) return this;
    const original = this.#days[source.day].recipes[source.index];
    const targetRecipes = this.#days[targetDay].recipes;
    const resulting = targetRecipes.filter(entry => entry.assignmentId !== assignment.key);
    const insert = before ? resulting.findIndex(entry => entry.assignmentId === before.key) : resulting.length;
    resulting.splice(insert, 0, original);
    if (source.day === targetDay && original.mealSlot === to.slot) {
      const originalSlot = targetRecipes.filter(entry => entry.mealSlot === to.slot);
      const resultingSlot = resulting.filter(entry => entry.mealSlot === to.slot);
      if (resultingSlot.every((entry, i) => entry === originalSlot[i])) return this;
    }
    return this.#with(produce(this.#days, draft => {
      const [entry] = draft[source.day].recipes.splice(source.index, 1);
      entry.mealSlot = to.slot;
      const entries = draft[targetDay].recipes;
      const index = before ? entries.findIndex(item => item.assignmentId === before.key) : entries.length;
      entries.splice(index, 0, entry);
    }));
  }

  removeRecipe({ assignment }: { assignment: RecipeAssignment }): MealPlan {
    const location = locate(this.#days, this.#cruiseId, assignment);
    if (!location) return this;
    return this.#with(produce(this.#days, draft => {
      draft[location.day].recipes.splice(location.index, 1);
    }));
  }

  willLengthReductionRemoveRecipes(newLength: number): boolean {
    if (newLength >= this.#days.length) return false;

    return this.#days.some(day => day.dayNumber > newLength && day.recipes.length > 0);
  }
}
