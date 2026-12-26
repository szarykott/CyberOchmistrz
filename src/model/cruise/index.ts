import { SupplyCatalog, type SupplyData } from '../cookbook/supply';
import { Crew, type CrewMember } from "./crew";
import { newId } from "./internals";
import { MealPlan, type CruiseDayData, type CruiseDay } from "./mealPlan";
import { ShoppingList } from "./shoppingList";
import { CruiseSupplies, type CruiseSupply } from "./supplies";

export type { CruiseDay, CruiseDayRecipe, RecipeAssignment } from "./mealPlan";
export type { CruiseDayData } from "./mealPlan";
export type { CruiseSupply } from "./supplies";

export interface CruiseData {
  readonly id: string;
  readonly name: string;
  readonly dateCreated: string;
  readonly dateModified: string;
  readonly crewMembers: readonly CrewMember[];
  readonly days: readonly CruiseDayData[];
  readonly additionalSupplies?: readonly CruiseSupply[];
  readonly products?: readonly SupplyData[];
  readonly startDate?: string;
}

type CruiseChanges = Partial<Pick<Cruise, 'name' | 'startDate' | 'crew' | 'mealPlan' | 'supplies'>>;

const emptyCatalog = new SupplyCatalog([]);

export class Cruise {
  public readonly shoppingList: ShoppingList;

  private constructor(
    public readonly id: string,
    public readonly name: string,
    public readonly dateCreated: string,
    public readonly dateModified: string,
    public readonly crew: Crew,
    public readonly mealPlan: MealPlan,
    public readonly supplies: CruiseSupplies,
    public readonly startDate?: string, // YYYY-MM-DD format
    public readonly catalog = emptyCatalog,
  ) {
    this.shoppingList = new ShoppingList(mealPlan, crew, supplies);
    Object.freeze(this);
  }

  public static createNew(
    name: string,
    length: number,
    crew: Crew | readonly CrewMember[],
    predefinedDays?: readonly CruiseDay[],
    predefinedAdditionalSupplies?: readonly CruiseSupply[],
    startDate?: string,
  ): Cruise {
    const id = newId();
    const now = new Date().toISOString();

    return new Cruise(
      id,
      name,
      now,
      now,
      crew instanceof Crew ? crew : Crew.fromMembers(crew),
      MealPlan.create(id, length, predefinedDays),
      CruiseSupplies.fromEntries(predefinedAdditionalSupplies ?? []),
      startDate,
    );
  }

  public static fromData(data: CruiseData): Cruise {
    return new Cruise(
      data.id,
      data.name,
      data.dateCreated,
      data.dateModified,
      Crew.fromMembers(data.crewMembers),
      MealPlan.fromData(data.id, data.days),
      CruiseSupplies.fromEntries(data.additionalSupplies ?? []),
      data.startDate,
      data.products ? new SupplyCatalog(data.products) : emptyCatalog,
    );
  }

  public toJSON(): CruiseData {
    return {
      id: this.id,
      name: this.name,
      dateCreated: this.dateCreated,
      dateModified: this.dateModified,
      crewMembers: this.crew.members,
      days: this.mealPlan.toJSON(),
      ...(this.catalog.all.length ? { products: this.catalog.all.map(item => item.toData()) } : {}),
      additionalSupplies: this.supplies.entries,
      ...(this.startDate === undefined ? {} : { startDate: this.startDate }),
    };
  }

  #with(modifiedValues: CruiseChanges): Cruise {
    const name = modifiedValues.name ?? this.name;
    const crew = modifiedValues.crew ?? this.crew;
    const mealPlan = modifiedValues.mealPlan ?? this.mealPlan;
    const supplies = modifiedValues.supplies ?? this.supplies;
    const startDate = 'startDate' in modifiedValues ? modifiedValues.startDate : this.startDate;

    // No-op: nothing changed, so keep the same instance and dateModified.
    if (
      name === this.name &&
      crew === this.crew &&
      mealPlan === this.mealPlan &&
      supplies === this.supplies &&
      startDate === this.startDate
    ) {
      return this;
    }

    return new Cruise(
      this.id,
      name,
      this.dateCreated,
      new Date().toISOString(),
      crew,
      mealPlan,
      supplies,
      startDate,
      this.catalog,
    );
  }

  productUsage() {
    const usage = new Map<string, number>();
    const add = (id: string) => usage.set(id, (usage.get(id) ?? 0) + 1);
    for (const entry of this.supplies.entries) add(entry.id);
    for (const member of this.crew.members) member.excludedSupplies?.forEach(add);
    for (const day of this.mealPlan.days) {
      for (const entry of day.recipes) entry.recipe.ingredients.forEach(item => add(item.id));
    }
    return usage;
  }

  captureSupplies(source: SupplyCatalog, resolveMissing?: (id: string) => string): Cruise {
    const products = this.catalog.all.map(item => item.toData());
    const replacements = new Map<string, string>();
    for (const id of this.productUsage().keys()) {
      if (this.catalog.getById(id)) continue;
      const target = source.getById(id) ? id : resolveMissing?.(id);
      const item = target && (this.catalog.getById(target) ?? source.getById(target));
      if (!item) throw new Error('Brak produktu: ' + id);
      if (item.id !== id) replacements.set(id, item.id);
      if (!products.some(product => product.id === item.id)) products.push(item.toData());
    }
    if (!replacements.size) {
      return products.length === this.catalog.all.length ? this : new Cruise(
        this.id, this.name, this.dateCreated, this.dateModified, this.crew, this.mealPlan,
        this.supplies, this.startDate, new SupplyCatalog(products));
    }
    const data = this.toJSON();
    const replace = (id: string) => replacements.get(id) ?? id;
    const remap = <T extends { id: string }>(item: T) => ({ ...item, id: replace(item.id) });
    return Cruise.fromData({
      ...data, products, additionalSupplies: data.additionalSupplies?.map(remap),
      crewMembers: data.crewMembers.map(member => ({
        ...member, excludedSupplies: member.excludedSupplies?.map(replace)
      })),
      days: data.days.map(day => ({ ...day, recipes: day.recipes.map(entry => ({
        ...entry, recipeData: { ...entry.recipeData, ingredients: entry.recipeData.ingredients.map(remap) }
      })) }))
    });
  }

  public rename(name: string): Cruise {
    return this.#with({ name });
  }

  public get duration(): number {
    return this.mealPlan.duration;
  }

  public changeDuration(length: number): Cruise {
    return this.updateMealPlan(plan => plan.changeDuration(length));
  }

  public willLengthReductionRemoveRecipes(newLength: number): boolean {
    return this.mealPlan.willLengthReductionRemoveRecipes(newLength);
  }

  public replaceCrew(crew: Crew): Cruise {
    return this.crew.equals(crew) ? this : this.#with({ crew });
  }

  public changeStartDate(startDate: string): Cruise {
    return this.#with({ startDate });
  }

  public clearStartDate(): Cruise {
    return this.#with({ startDate: undefined });
  }

  public updateMealPlan(transform: (current: MealPlan) => MealPlan): Cruise {
    const mealPlan = transform(this.mealPlan);
    if (!mealPlan.belongsTo(this.id)) throw new Error('Plan posiłków należy do innego rejsu');
    return this.#with({ mealPlan });
  }

  public updateSupplies(transform: (current: CruiseSupplies) => CruiseSupplies): Cruise {
    return this.#with({ supplies: transform(this.supplies) });
  }
}
