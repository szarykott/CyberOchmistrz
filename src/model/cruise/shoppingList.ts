import type { Crew } from "./crew";
import { convertAmount, dimensionOf, Exact, formatAmount, readableAmount, type Supply, type SupplyCatalog } from '../cookbook';
import { cookingIngredients, totalPortions, type MealPlan } from "./mealPlan";
import type { CruiseSupplies } from "./supplies";

export interface AggregatedShoppingList {
  readonly [category: string]: readonly AggregatedItem[];
}

export interface AggregatedItem {
  readonly supply: Supply;
  readonly amount: number; // total amount needed
  readonly purchase: { readonly amount: number; readonly unit: string; readonly approximate: boolean };
  readonly sources: readonly AmountSource[];
}

export type AmountSource = RecipeAmountSource | AdditionalSupplyAmountSource;

export class RecipeAmountSource {
  readonly type = 'recipe' as const;
  readonly amount: number; // average per portion before rounding for the preparation
  readonly recipeName?: string;
  readonly dayNumber?: number;
  readonly crewCount: number;

  constructor(amount: number, recipeName: string, dayNumber: number, crewCount: number, readonly totalAmount: number) {
    this.amount = amount;
    this.recipeName = recipeName;
    this.dayNumber = dayNumber;
    this.crewCount = crewCount;
    Object.freeze(this);
  }
}

export class AdditionalSupplyAmountSource {
  readonly type = 'additional' as const;
  readonly amount: number; // base amount before scaling by flags
  readonly isPerPerson: boolean;
  readonly isPerDay: boolean;

  constructor(amount: number, isPerPerson: boolean, isPerDay: boolean, readonly totalAmount: number) {
    this.amount = amount;
    this.isPerPerson = isPerPerson;
    this.isPerDay = isPerDay;
    Object.freeze(this);
  }
}

function purchaseFor(supply: Supply, quantity: Exact) {
  const ratio = supply.purchase;
  const unit = supply.purchaseUnit;
  const amount = ratio
    ? convertAmount(quantity, supply.unit, ratio.culinaryUnit).multiply(ratio.amount).divide(ratio.culinaryAmount)
    : convertAmount(quantity, supply.unit, unit);
  const rounded = dimensionOf(unit) === 'count' ? amount.ceil() : amount;
  return Object.freeze({ ...readableAmount(rounded, unit), approximate: !!ratio });
}

function aggregateShoppingList(mealPlan: MealPlan, crew: Crew, supplies: CruiseSupplies, supplyCatalog: SupplyCatalog): AggregatedShoppingList {
  // Map to hold all items with their total amounts and sources
  const itemsMap = new Map<string, { supply: Supply, quantity: Exact, sources: AmountSource[] }>();

  // Helper function to add items to the itemsMap
  const addToItemsMap = (supply: Supply, quantity: Exact, source: AmountSource) => {
    const existing = itemsMap.get(supply.id);
    if (existing) {
      // Add to existing item
      existing.quantity = existing.quantity.add(quantity);
      existing.sources.push(source);
    } else {
      // Add new item
      itemsMap.set(supply.id, { supply, quantity, sources: [source] });
    }
  };

  // 1. Round pieces once per preparation after combining all variants.
  for (const day of mealPlan.days) for (const entry of day.recipes) {
    const portions = totalPortions(entry);
    for (const { supply, amount, exact, unrounded } of cookingIngredients(entry, supplyCatalog)) {
      const source = new RecipeAmountSource(unrounded.divide(portions).toNumber(), entry.recipe.name, day.dayNumber, portions, amount);
      addToItemsMap(supply, exact, source);
    }
  }

  // 2. Add items from additional supplies
  supplies.entries.forEach(item => {
    const supply = supplyCatalog.getById(item.id);
    if (!supply) throw new Error('Brak produktu: ' + item.id);
    // Calculate scaled amount based on flags
    const crewMultiplier = item.isPerPerson ? crew.members.length : 1;
    const dayMultiplier = item.isPerDay ? mealPlan.duration : 1;
    const scaled = Exact.of(item.amount).multiply(crewMultiplier).multiply(dayMultiplier);
    const quantity = supply.dimension === 'count' ? scaled.ceil() : scaled;
    const source = new AdditionalSupplyAmountSource(item.amount, item.isPerPerson, item.isPerDay, quantity.toNumber());
    addToItemsMap(supply, quantity, source);
  });

  // Group items by category
  const groupedItems: Record<string, AggregatedItem[]> = Object.create(null);
  itemsMap.forEach(({ supply, quantity, sources }) => {
    const category = supply.category || (supply.isIngredient ? 'inne' : 'Pozostałe produkty');
    groupedItems[category] ??= [];
    groupedItems[category].push(Object.freeze({
      supply, amount: quantity.toNumber(), purchase: purchaseFor(supply, quantity), sources: Object.freeze(sources),
    }));
  });

  // Sort items in each category alphabetically
  Object.keys(groupedItems).forEach(category => {
    groupedItems[category].sort((a, b) => a.supply.name.localeCompare(b.supply.name, 'pl'));
    Object.freeze(groupedItems[category]);
  });

  return Object.freeze(groupedItems);
}

export class ShoppingList {
  constructor(
    private readonly mealPlan: MealPlan,
    private readonly crew: Crew,
    private readonly supplies: CruiseSupplies,
  ) {
    Object.freeze(this);
  }

  aggregate(supplyCatalog: SupplyCatalog): AggregatedShoppingList {
    return aggregateShoppingList(this.mealPlan, this.crew, this.supplies, supplyCatalog);
  }
}

export function generateShoppingListCSV(aggregatedList: AggregatedShoppingList): string {
  const headers = ['Kategoria', 'Nazwa produktu', 'Ilość', 'Jednostka', 'Opis'];
  const rows: string[] = [];

  rows.push(headers.join(','));

  const sortedCategories = Object.keys(aggregatedList).sort((a, b) => a.localeCompare(b, 'pl'));

  sortedCategories.forEach(category => {
    const items = aggregatedList[category];

    items.forEach(item => {
      const note = item.purchase.approximate ? `Oszacowanie (potrzeba ${formatAmount(item.amount, item.supply.unit)})` : '';
      const row = [
        escapeCSVValue(category),
        escapeCSVValue(item.supply.name),
        item.purchase.amount.toString(),
        escapeCSVValue(item.purchase.unit),
        escapeCSVValue([note, item.supply.description].filter(Boolean).join(' — '))
      ];
      rows.push(row.join(','));
    });
  });

  return rows.join('\n');
}

function escapeCSVValue(value: string): string {
  // If value contains comma, quote, or newline, wrap in quotes and escape internal quotes
  if (value.includes(',') || value.includes('"') || value.includes('\n') || value.includes('\r')) {
    return '"' + value.replace(/"/g, '""') + '"';
  }
  return value;
}
