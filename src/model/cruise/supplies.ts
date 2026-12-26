import { produce } from 'immer';
import { Exact, type Supply, type SupplyCatalog } from '../cookbook';
import { owned } from './internals';

export interface CategoryGroup {
  readonly category: string;
  readonly supplies: Supply[];
}

export interface AdditionalSupplyItem {
  readonly supply: Supply;
  readonly amount: number;
  readonly isPerPerson: boolean;
  readonly isPerDay: boolean;
}

export interface AdditionalSupplyCategoryGroup {
  readonly category: string;
  readonly supplies: AdditionalSupplyItem[];
}

export function groupSuppliesByCategory(supplies: readonly Supply[]): CategoryGroup[] {
  const grouped: {[key: string]: Supply[]} = Object.create(null);

  supplies.forEach(supply => {
    const category = supply.category || 'inne';
    if (!grouped[category]) {
      grouped[category] = [];
    }
    grouped[category].push(supply);
  });

  // Convert to array and sort by category name for consistent display order
  return Object.keys(grouped)
    .sort((a, b) => a.localeCompare(b, 'pl'))
    .map(category => ({
      category,
      supplies: grouped[category]
    }));
}

export interface CruiseSupply {
  readonly id: string;
  readonly amount: number;
  readonly isPerPerson: boolean;
  readonly isPerDay: boolean;
}

type CruiseSupplyKey = Pick<CruiseSupply, "id" | "isPerDay" | "isPerPerson">;

function idsEqual(a: CruiseSupplyKey, b: CruiseSupplyKey): boolean {
  return a.id === b.id && a.isPerDay === b.isPerDay && a.isPerPerson === b.isPerPerson;
}

function validateAmount(amount: number) {
  if (!Number.isFinite(amount) || amount < 0) throw new Error('Nieprawidłowa ilość zapasu.');
}

export class CruiseSupplies {
  readonly #entries: readonly CruiseSupply[];

  // Local edits preserve this token. An addition can merge into an existing row,
  // so comparing product IDs alone cannot distinguish it from an amount edit.
  readonly #source: symbol;

  private constructor(entries: readonly CruiseSupply[], source = Symbol()) {
    this.#entries = entries;
    this.#source = source;
    Object.freeze(this);
  }

  static fromEntries(entries: readonly CruiseSupply[]): CruiseSupplies {
    const keys = new Set<string>();
    for (const entry of entries) {
      validateAmount(entry.amount);
      const key = JSON.stringify([entry.id, entry.isPerPerson, entry.isPerDay]);
      if (keys.has(key)) throw new Error('Powtórzony wpis zapasu.');
      keys.add(key);
    }
    return new CruiseSupplies(owned(entries));
  }

  hasAdditionsSince(previous: CruiseSupplies): boolean {
    return this.#entries.length > 0 && this.#source !== previous.#source;
  }

  #with(entries: readonly CruiseSupply[], added = false): CruiseSupplies {
    return entries === this.#entries ? this : new CruiseSupplies(entries, added ? undefined : this.#source);
  }

  get entries(): readonly CruiseSupply[] {
    return this.#entries;
  }

  changeScaling({ supply, perPerson, perDay }: {
    supply: CruiseSupply; perPerson: boolean; perDay: boolean;
  }): CruiseSupplies {
    const source = this.find(supply.id, supply.isPerPerson, supply.isPerDay);
    if (!source || (source.isPerPerson === perPerson && source.isPerDay === perDay)) return this;
    return this.#with(produce(this.#entries, entries => {
      const index = entries.findIndex(item => idsEqual(item, source));
      const [item] = entries.splice(index, 1);
      const target = entries.find(entry => idsEqual(entry, {
        id: item.id, isPerPerson: perPerson, isPerDay: perDay,
      }));
      if (target) target.amount = Exact.of(target.amount).add(item.amount).toNumber();
      else entries.splice(index, 0, { ...item, isPerPerson: perPerson, isPerDay: perDay });
    }));
  }

  upsert(supply: CruiseSupply): CruiseSupplies {
    validateAmount(supply.amount);
    return this.#with(produce(this.#entries, entries => {
      const existingSupplyIndex = entries.findIndex((s) => idsEqual(s, supply));
      if (existingSupplyIndex >= 0) {
        entries[existingSupplyIndex].amount = supply.amount;
      } else {
        entries.push(owned(supply));
      }
    }), !this.has(supply.id, supply.isPerPerson, supply.isPerDay));
  }

  add(supply: CruiseSupply): CruiseSupplies {
    validateAmount(supply.amount);
    return this.#with(produce(this.#entries, entries => {
      const existingSupplyIndex = entries.findIndex((s) => idsEqual(s, supply));
      if (existingSupplyIndex >= 0) {
        const target = entries[existingSupplyIndex];
        target.amount = Exact.of(target.amount).add(supply.amount).toNumber();
      } else {
        entries.push(owned(supply));
      }
    }), true);
  }

  remove(
    supplyId: string,
    isPerPerson: boolean,
    isPerDay: boolean,
  ): CruiseSupplies {
    return this.#with(produce(this.#entries, entries => {
      const existingSupplyIndex = entries.findIndex((s) => idsEqual(s, { id: supplyId, isPerDay, isPerPerson }));
      if (existingSupplyIndex >= 0) {
        entries.splice(existingSupplyIndex, 1);
      }
    }));
  }

  find(
    supplyId: string,
    isPerPerson: boolean,
    isPerDay: boolean,
  ): CruiseSupply | undefined {
    return this.#entries.find((s) => idsEqual(s, { id: supplyId, isPerDay, isPerPerson }));
  }

  has(supplyId: string, isPerPerson: boolean, isPerDay: boolean): boolean {
    return this.find(supplyId, isPerPerson, isPerDay) !== undefined;
  }

  amountFor(
    supplyId: string,
    isPerPerson: boolean,
    isPerDay: boolean,
  ): number | null {
    const item = this.find(supplyId, isPerPerson, isPerDay);

    return item ? item.amount : null;
  }

  groupByCategory(supplyCatalog: SupplyCatalog): AdditionalSupplyCategoryGroup[] {
    const grouped: { [key: string]: AdditionalSupplyItem[] } = Object.create(null);

    this.#entries.forEach((item) => {
      const supplyDetails = supplyCatalog.getById(item.id);
      if (supplyDetails) {
        const category =
          supplyDetails.category ||
          (supplyDetails.isIngredient ? "inne" : "Pozostałe produkty");

        if (!grouped[category]) {
          grouped[category] = [];
        }

        grouped[category].push({
          supply: supplyDetails,
          amount: item.amount,
          isPerPerson: item.isPerPerson,
          isPerDay: item.isPerDay,
        });
      }
    });

    // Convert to array and sort by category name for consistent display order
    return Object.keys(grouped)
      .sort((a, b) => a.localeCompare(b, 'pl'))
      .map((category) => ({
        category,
        supplies: grouped[category].sort((a, b) => {
          // First sort by supply name
          const nameComparison = a.supply.name.localeCompare(b.supply.name, "pl");
          if (nameComparison !== 0) {
            return nameComparison;
          }

          // If names are equal, sort by flag combination priority: fixed -> per person -> per day -> per person per day
          const getPriority = (item: AdditionalSupplyItem) => {
            if (!item.isPerPerson && !item.isPerDay) return 0; // fixed
            if (item.isPerPerson && !item.isPerDay) return 1; // per person
            if (!item.isPerPerson && item.isPerDay) return 2; // per day
            return 3; // per person per day
          };

          return getPriority(a) - getPriority(b);
        }),
      }));
  }
}
