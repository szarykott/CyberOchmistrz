import { SupplyCatalog, type SupplyData, type Cookbook } from '../cookbook';
import { bindingFor, catalogError, localCatalog, prepareReplacement, type CookbookBinding } from './catalog';
import { Crew, type CrewMember } from "./crew";
import { newId } from "./internals";
import { MealPlan, type CruiseDayData, type CruiseDay } from "./mealPlan";
import { ShoppingList } from "./shoppingList";
import { CruiseSupplies, type CruiseSupply } from "./supplies";

export type { CruiseDay, CruiseDayRecipe, RecipeAssignment } from "./mealPlan";
export type { CruiseDayData } from "./mealPlan";
export type { CruiseSupply } from "./supplies";

export interface CruiseData extends Partial<CookbookBinding> {
  readonly version: 2;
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

type CruiseChanges = Partial<Pick<Cruise, 'name' | 'startDate' | 'crew' | 'mealPlan' | 'supplies' | 'catalog'>> & { binding?: CookbookBinding };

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
    private readonly binding?: CookbookBinding,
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
    book?: Cookbook,
  ): Cruise {
    const id = newId();
    const now = new Date().toISOString();

    const initial = new Cruise(id, name, now, now, Crew.fromMembers([]),
      MealPlan.create(id, length), CruiseSupplies.fromEntries([]), startDate);
    const plan = predefinedDays ? MealPlan.create(id, length, predefinedDays) : initial.mealPlan;
    return initial.updateMealPlan(() => plan, book)
      .updateSupplies(items => predefinedAdditionalSupplies ? CruiseSupplies.fromEntries(predefinedAdditionalSupplies) : items, book)
      .replaceCrew(crew instanceof Crew ? crew : Crew.fromMembers(crew), book);
  }

  public get cookbookId() { return this.binding?.cookbookId; }
  public get cookbookName() { return this.binding?.cookbookName; }
  public get cookbookHash() { return this.binding?.cookbookHash; }

  public catalogError(book?: Cookbook | null) {
    return catalogError(this.binding, book);
  }

  public prepareUpdate(book: Cookbook): { errors: string[]; cruise?: Cruise } {
    const { errors, changes } = prepareReplacement(this, book);
    return changes ? { errors, cruise: this.#with(changes) } : { errors };
  }

  public static fromData(data: CruiseData): Cruise {
    const { cookbookId, cookbookName, cookbookHash } = data;
    const binding = cookbookId && cookbookName && cookbookHash
      ? Object.freeze({ cookbookId, cookbookName, cookbookHash }) : undefined;
    const catalog = data.products ? new SupplyCatalog(data.products) : emptyCatalog;
    const crew = Crew.fromMembers(data.crewMembers);
    const plan = MealPlan.fromData(data.id, data.days);
    const supplies = CruiseSupplies.fromEntries(data.additionalSupplies ?? []);
    if (!binding && (catalog.all.length || plan.days.some(day => day.recipes.length) || supplies.entries.length)) {
      throw new Error('Brak powiązania z książką.');
    }
    const used = localCatalog(crew, plan, supplies, catalog);
    if (used !== catalog) throw new Error('Nieprawidłowy katalog rejsu.');
    return new Cruise(
      data.id,
      data.name,
      data.dateCreated,
      data.dateModified,
      crew, plan, supplies, data.startDate, catalog, binding,
    );
  }

  public toJSON(): CruiseData {
    return {
      version: 2,
      ...this.binding,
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
      startDate === this.startDate && !modifiedValues.binding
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
      modifiedValues.catalog ?? this.catalog,
      modifiedValues.binding ?? this.binding,
    );
  }

  #requireBook(book?: Cookbook | null): Cookbook {
    const error = this.catalogError(book);
    if (!book || error) throw new Error(error);
    return book;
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

  public replaceCrew(crew: Crew, book?: Cookbook | null): Cruise {
    if (this.crew.equals(crew)) return this;
    const addsExclusion = crew.members.some(member => {
      const current = this.crew.members.find(item => item.id === member.id);
      return member.excludedSupplies?.some(id => !current?.excludedSupplies?.includes(id));
    });
    if (addsExclusion && !this.binding) throw new Error('Najpierw dodaj przepis lub zapas.');
    const source = addsExclusion ? this.#requireBook(book).catalog : undefined;
    const catalog = localCatalog(crew, this.mealPlan, this.supplies, this.catalog, source);
    return this.#with({ crew, catalog });
  }

  public changeStartDate(startDate: string): Cruise {
    return this.#with({ startDate });
  }

  public clearStartDate(): Cruise {
    return this.#with({ startDate: undefined });
  }

  public updateMealPlan(transform: (current: MealPlan) => MealPlan, book?: Cookbook | null): Cruise {
    const mealPlan = transform(this.mealPlan);
    if (mealPlan === this.mealPlan) return this;
    if (!mealPlan.belongsTo(this.id)) throw new Error('Plan posiłków należy do innego rejsu');
    const originals = new Map(this.mealPlan.days.flatMap(day => day.recipes.map(entry => [entry.assignmentId, entry.recipe] as const)));
    let source: Cookbook | undefined;
    for (const day of mealPlan.days) for (const entry of day.recipes) {
      const previous = originals.get(entry.assignmentId);
      if (previous === entry.recipe) continue;
      source = this.#requireBook(book);
      if (previous || !source.recipies.includes(entry.recipe) || entry.originalRecipeId !== entry.recipe.id) {
        throw new Error('Przepis nie pochodzi z aktywnej książki.');
      }
    }
    const catalog = localCatalog(this.crew, mealPlan, this.supplies, this.catalog, source?.catalog);
    return this.#with({ mealPlan, catalog, binding: source && bindingFor(source) });
  }

  public updateSupplies(transform: (current: CruiseSupplies) => CruiseSupplies, book?: Cookbook | null): Cruise {
    const supplies = transform(this.supplies);
    if (supplies === this.supplies) return this;
    const source = supplies.hasAdditionsSince(this.supplies) ? this.#requireBook(book) : undefined;
    const catalog = localCatalog(this.crew, this.mealPlan, supplies, this.catalog, source?.catalog);
    return this.#with({ supplies, catalog, binding: source && bindingFor(source) });
  }
}
