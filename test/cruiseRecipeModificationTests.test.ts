import { Cookbook, MealType, newCookbookId, type SupplyData } from '../src/model/cookbook';
import { Cruise } from '../src/model/cruise';
import { cookingIngredients, totalPortions } from '../src/model/cruise/mealPlan';
import { getCruiseCoverage } from '../src/model/cruise/mealPlan/cruiseDietCoverage';
import { generateShoppingListCSV } from '../src/model/cruise/shoppingList';
import { groupSuppliesByCategory } from '../src/model/cruise/supplies';
import { cruiseRepository, restoreCruise } from '../src/data/cruiseRepository';
import { clearCruises, createTestRecipe, localStorageMock, makeCrewMembers } from './cruiseTestHarness';

describe('Cruise cookbook snapshots', () => {
  const product = (id: string, extra?: Partial<SupplyData>): SupplyData => ({
    id, name: id, dimension: 'mass', unit: 'g', category: 'food',
    isIngredient: true, isVegan: true, isVegetarian: true, ...extra,
  });
  const piece = (id: string, unit = 'szt.') => product(id, { dimension: 'count', unit });
  const garlic = (cloves: number) => ({
    ...piece('garlic', 'ząbek'),
    purchase: { amount: 1, unit: 'główka', culinaryAmount: cloves, culinaryUnit: 'ząbek' },
  });
  const soup = {
    ...createTestRecipe('soup', 'Soup', [
      { id: 'onion', amount: 0.5, unit: 'szt.' }, { id: 'meat', amount: 100 },
      { id: 'garlic', amount: 1.25, unit: 'ząbek' },
    ]),
    variants: [
      { name: 'Veg', changes: [{ originalId: 'meat', ingredient: { id: 'cheese', amount: 50, unit: 'g' } }] },
      { name: 'Vegan', changes: [{ originalId: 'meat' }] },
    ],
  };
  const draft = {
    version: 2, cookbookId: newCookbookId(), name: 'Test', author: '',
    supplies: [
      piece('onion'), garlic(10), product('meat', { isVegetarian: false, isVegan: false }),
      product('cheese', { isVegan: false }), product('peanuts'),
      product('water', { dimension: 'volume', unit: 'l', isIngredient: false }),
    ],
    recipies: [soup],
  };
  const book = new Cookbook(draft);
  const position = { day: 1, slot: MealType.DINNER };
  const unbound = () => Cruise.createNew('Trip', 7, [
    ...makeCrewMembers(6),
    { id: 'a', name: 'Anna', diet: 'vegetarian' },
    { id: 'b', name: 'Bob', diet: 'vegetarian' },
  ]);
  const plan = (portions = 6, variantPortions: Record<string, number> = { Veg: 1, Vegan: 1 }) =>
    unbound().updateMealPlan(menu => menu.addRecipe({ ...position, recipe: book.recipies[0], portions, variantPortions }), book);
  const shopping = (trip: Cruise) => trip.shoppingList.aggregate(trip.catalog);
  const item = (trip: Cruise, id: string) => Object.values(shopping(trip)).flat().find(row => row.supply.id === id)!;
  const fixed = (id: string, amount: number) => ({ id, amount, isPerPerson: false, isPerDay: false });
  const meal = (trip: Cruise) => getCruiseCoverage(trip, trip.catalog)[0].meals[0];
  const assignment = (trip: Cruise) => trip.mealPlan.getRecipeAssignments(position)[0];

  beforeEach(() => {
    jest.clearAllMocks();
    clearCruises();
  });

  describe('binding', () => {
    it('should reject noncanonical references before they can bypass diet checks', () => {
      const current = plan();
      expect(() => current.replaceCrew(current.crew.changeExclusions('a', ['Onion']), book)).toThrow('Onion');
      expect(() => current.updateSupplies(items => items.add(fixed('Onion', 1)), book)).toThrow('Onion');
    });

    it('should bind only after a successful addition and stay bound after removal', () => {
      const empty = unbound();
      expect(empty.catalogError(book)).toBeUndefined();
      expect(() => empty.replaceCrew(empty.crew.changeExclusions('a', ['peanuts']), book)).toThrow('Najpierw');
      expect(() => empty.updateSupplies(items => items.add(fixed('absent', 1)), book)).toThrow('absent');
      const invalid = empty.updateMealPlan(menu => menu.addRecipe({ ...position, day: 0, recipe: book.recipies[0], portions: 1 }), book);
      expect(invalid.cookbookId).toBeUndefined();
      const bound = empty.updateSupplies(items => items.add(fixed('water', 1)), book);
      const removed = bound.updateSupplies(items => items.remove('water', false, false));
      expect(restoreCruise(removed.toJSON())).toMatchObject({
        cookbookId: book.cookbookId, cookbookHash: book.cookbookHash, cookbookName: book.name,
      });
    });

    it('should require both identity and version for additions, including a duplicate supply', () => {
      const trip = plan().updateSupplies(items => items.add(fixed('water', 1)), book);
      const fork = new Cookbook({ ...draft, cookbookId: newCookbookId() });
      const extended = new Cookbook({ ...draft, recipies: [...draft.recipies, createTestRecipe('new', 'New', [{ id: 'peanuts', amount: 1 }])] });
      expect(fork.cookbookHash).toBe(book.cookbookHash);
      expect(trip.prepareUpdate(fork).cruise).toBeUndefined();
      for (const active of [undefined, fork, extended]) {
        expect(trip.catalogError(active)).toBeTruthy();
        expect(() => trip.updateSupplies(items => items.add(fixed('water', 1)), active)).toThrow();
        expect(() => trip.updateMealPlan(menu => menu.addRecipe({ ...position, recipe: book.recipies[0], portions: 1 }), active)).toThrow();
        expect(() => trip.replaceCrew(trip.crew.changeExclusions('a', ['peanuts']), active)).toThrow();
      }
      expect(trip.catalogError(new Cookbook(draft))).toBeUndefined();
      expect(trip.prepareUpdate(extended).cruise?.cookbookHash).toBe(extended.cookbookHash);
    });
  });

  describe('variants', () => {
    it('should round once for the preparation and allocate only diet-compatible portions offline', () => {
      const trip = restoreCruise(JSON.parse(JSON.stringify(plan(7, { Veg: 1 }))));
      expect(meal(trip).unfed).toHaveLength(1);
      const selected = assignment(trip);
      const split = trip.updateMealPlan(menu => menu.changePortions({ assignment: selected, portions: 6 })
        .changePortions({ assignment: selected, variant: 'Vegan', portions: 1 }));
      expect(meal(split).unfed).toHaveLength(0);
      expect(totalPortions(assignment(split))).toBe(8);
      // (6 + 1 + 1) × half an onion, with no rounding between variants.
      expect(item(split, 'onion').amount).toBe(4);
      expect(cookingIngredients(assignment(split), split.catalog).find(row => row.supply.id === 'onion')?.amount).toBe(4);
      expect(item(split, 'meat').amount).toBe(600); // Six base portions at 100 g.
      expect(item(split, 'cheese').amount).toBe(50); // One vegetarian portion.
      expect(item(split, 'garlic').purchase.amount).toBe(1); // Exactly ten cloves.
      expect(() => trip.updateMealPlan(menu => menu.changePortions({ assignment: selected, variant: 'Veg + Vegan', portions: 1 }))).toThrow();
      expect(shopping(plan(0, {}))).toEqual({});
    });

    it('should round cloves per preparation and convert the combined total once for purchase and CSV', () => {
      const recipies = [3.5, 2.3, 3.8].map((amount, index) => createTestRecipe(
        `dish ${index}`, `Dish ${index}`, [{ id: 'garlic', amount, unit: 'ząbek' }]));
      const active = new Cookbook({ ...draft, recipies });
      const trip = active.recipies.reduce((cruise, recipe) =>
        cruise.updateMealPlan(menu => menu.addRecipe({ ...position, recipe, portions: 1 }), active), unbound());
      const row = item(trip, 'garlic');
      expect(row.sources.map(source => source.totalAmount)).toEqual([4, 3, 4]);
      expect(row.amount).toBe(11);
      expect(row.purchase).toEqual({ amount: 2, unit: 'główka', approximate: true });
      expect(generateShoppingListCSV(shopping(trip))).toContain('garlic,2,główka,Oszacowanie (potrzeba 11 ząbków)');
    });

    it('should scale before rounding and safely group arbitrary category names', () => {
      const active = new Cookbook({ ...draft, supplies: draft.supplies.map(item => ({ ...item, category: '__proto__' })) });
      const trip = unbound().updateSupplies(items => items
        .add({ ...fixed('water', 2), isPerPerson: true, isPerDay: true })
        .add({ ...fixed('onion', 0.3), isPerPerson: true }), active);
      expect(item(trip, 'water').amount).toBe(112); // 2 l × 8 people × 7 days.
      expect(item(trip, 'onion').amount).toBe(3); // 0.3 × 8 = 2.4.
      expect(groupSuppliesByCategory(trip.catalog.all)[0].category).toBe('__proto__');
      expect(trip.supplies.groupByCategory(trip.catalog)[0].supplies).toHaveLength(2);
    });
  });

  describe('whole cruise update', () => {
    it.each(['removed', 'non-ingredient'])('should keep an active exclusion for a %s product', reason => {
      const trip = plan().replaceCrew(unbound().crew.changeExclusions('a', ['peanuts']), book);
      const before = JSON.stringify(trip);
      const supplies = draft.supplies.filter(item => item.id !== 'peanuts');
      if (reason === 'non-ingredient') supplies.push(product('peanuts', { isIngredient: false }));
      const result = trip.prepareUpdate(new Cookbook({ ...draft, supplies }));
      expect(result.cruise).toBeUndefined();
      expect(result.errors.join()).toMatch(/Anna.*peanuts/);
      expect(JSON.stringify(trip)).toBe(before);
      expect(trip.prepareUpdate(book).cruise?.crew.members.at(-2)?.excludedSupplies).toEqual(['peanuts']);
    });

    it('should report all missing references and ambiguous quantities without replacing any data', () => {
      const trip = plan().updateSupplies(items => items.add(fixed('onion', 10)), book);
      const before = JSON.stringify(trip);
      const supplies = [product('onion'), garlic(8)];
      const result = trip.prepareUpdate(new Cookbook({ ...draft, supplies, recipies: [] }));
      expect(result.cruise).toBeUndefined();
      const errors = result.errors.join('\n');
      expect(errors).toMatch(/onion.*10 szt.*masa/);
      expect(errors).toMatch(/Dzień 1.*Soup.*Veg.*brak wariantu/);
      expect(errors).toMatch(/Dzień 1.*Soup.*brak przepisu/);
      expect(errors).toMatch(/Dzień 1.*Soup.*meat/);
      expect(JSON.stringify(trip)).toBe(before);
      const updated = new Cookbook({
        ...draft, supplies: draft.supplies.map(item => item.id === 'onion' ? product('onion') : item),
        recipies: [{ ...soup, ingredients: soup.ingredients.map(item => item.id === 'onion' ? { ...item, unit: 'g' } : item) }],
      });
      const retry = trip.updateSupplies(items => items.remove('onion', false, false)).prepareUpdate(updated);
      expect(retry.cruise?.cookbookHash).toBe(updated.cookbookHash);
    });

    it('should update recipes and ratios together and preserve previous storage on a failed write', async () => {
      const trip = plan().updateSupplies(items => items.add(fixed('peanuts', 500)), book);
      await cruiseRepository.save(trip);
      const supplies = draft.supplies.map(item => {
        if (item.id === 'garlic') return garlic(8);
        if (item.id === 'peanuts') return product('peanuts', { unit: 'kg' });
        return item;
      });
      const revised = new Cookbook({
        ...draft, supplies, recipies: [{
          ...soup, ingredients: soup.ingredients.map(item => item.id === 'meat' ? { ...item, amount: 120 } : item),
        }],
      });
      const candidate = trip.prepareUpdate(revised).cruise!;
      expect(candidate.cookbookHash).toBe(revised.cookbookHash);
      expect(assignment(candidate).variantPortions).toEqual(assignment(trip).variantPortions);
      expect(candidate.supplies.entries[0].amount).toBe(0.5); // 500 g in kg.
      expect(item(candidate, 'garlic').purchase.amount).toBe(2); // Ten cloves, eight per head.
      expect(item(candidate, 'meat').amount).toBe(720); // Six portions at 120 g.
      localStorageMock.setItem.mockImplementationOnce(() => { throw new Error('quota'); });
      await expect(cruiseRepository.save(candidate)).rejects.toThrow('quota');
      const stored = (await cruiseRepository.getAll())[0];
      expect(stored.toJSON()).toEqual(trip.toJSON());
      await cruiseRepository.save(candidate);
      expect((await cruiseRepository.getAll())[0].toJSON()).toEqual(candidate.toJSON());
    });
  });
});
