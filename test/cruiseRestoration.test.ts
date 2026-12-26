import { Cruise } from '../src/model/cruise';
import { MealType } from '../src/model/cookbook/recipe';
import { cruiseRepository, restoreCruise } from '../src/data/cruiseRepository';
import { createTestRecipe, makeTestBook, clearCruises, localStorageMock, makeCrewMembers } from './cruiseTestHarness';

describe('cruise restoration', () => {
  const book = makeTestBook([createTestRecipe('local snapshot', 'Local snapshot', [{ id: 'milk', amount: 2 }])]);
  const data = () => JSON.parse(JSON.stringify(Cruise.createNew('Trip', 1, makeCrewMembers(1))
    .updateMealPlan(plan => plan.addRecipe({ day: 1, slot: MealType.DINNER, recipe: book.recipies[0], portions: 0 }), book)));
  const file = (value: unknown) => ({ text: async () => JSON.stringify(value) }) as File;

  beforeEach(() => { clearCruises(); jest.clearAllMocks(); });

  it('should import a usable immutable model preserving snapshots and identities', async () => {
    const input = data();
    input.id = '1700000000000';
    const restored = await cruiseRepository.importFromFile(file(input));
    expect(restored).toBeInstanceOf(Cruise);
    expect(restored.rename('Changed').id).toBe(input.id);
    expect(restored.dateCreated).toBe(input.dateCreated);
    expect(restored.toJSON().days[0].recipes[0].recipeData).toEqual(input.days[0].recipes[0].recipeData);
    expect(Object.isFrozen(restored.mealPlan.days[0].recipes[0].recipe.ingredients)).toBe(true);
  });

  it('should keep assignment identities stable without writing storage', async () => {
    const input = data();
    localStorageMock.setItem('cyber-ochmistrz-cruises-v2', JSON.stringify([input]));
    jest.clearAllMocks();
    const first = (await cruiseRepository.getAll())[0];
    const second = (await cruiseRepository.getAll())[0];
    const assignment = first.mealPlan.getRecipeAssignments({ day: 1, slot: MealType.DINNER })[0];
    expect(second.updateMealPlan(plan => plan.changePortions({ assignment, portions: 3 })).mealPlan.days[0].recipes[0].crewCount).toBe(3);
    expect(first.supplies.entries).toEqual([]);
    expect(localStorageMock.setItem).not.toHaveBeenCalled();
  });

  it('should own restored data without freezing the input', () => {
    const input = data();
    const restored = restoreCruise(input);
    input.days[0].recipes[0].recipeData.ingredients[0].amount = 9;
    expect(restored.mealPlan.days[0].recipes[0].recipe.ingredients[0].amount).toBe(2);
    expect(Object.isFrozen(input.days)).toBe(false);
  });

  it('should ignore legacy storage, reject legacy files and reopen an unbound cruise', async () => {
    const legacy = data();
    delete legacy.version;
    const oldKey = 'cyber-ochmistrz-cruises';
    localStorageMock.setItem(oldKey, JSON.stringify([legacy]));
    expect(await cruiseRepository.getAll()).toEqual([]);
    await expect(cruiseRepository.importFromFile(file(legacy))).rejects.toThrow();
    const unbound = Cruise.createNew('Trip', 1, makeCrewMembers(1));
    await cruiseRepository.save(unbound);
    expect((await cruiseRepository.getAll())[0].toJSON()).toEqual(unbound.toJSON());
    expect(localStorageMock.getItem(oldKey)).toEqual(JSON.stringify([legacy]));
  });

  it.each([
    ['missing assignment ID', (value: ReturnType<typeof data>) => { delete value.days[0].recipes[0].assignmentId; }],
    ['missing cookbook hash', (value: ReturnType<typeof data>) => { delete value.cookbookHash; }],
    ['invalid cookbook ID', (value: ReturnType<typeof data>) => { value.cookbookId = 'bad'; }],
    ['missing product', (value: ReturnType<typeof data>) => { delete value.products; }],
    ['invalid product dimension', (value: ReturnType<typeof data>) => { value.products[0].dimension = 'volume'; }],
    ['unknown variant', (value: ReturnType<typeof data>) => { value.days[0].recipes[0].variantPortions = { missing: 1 }; }],
    ['fractional portions', (value: ReturnType<typeof data>) => { value.days[0].recipes[0].crewCount = 1.5; }],
    ['missing days', (value: ReturnType<typeof data>) => { delete value.days; }],
    ['invalid diet', (value: ReturnType<typeof data>) => { value.crewMembers[0].diet = 'unknown'; }],
    ['invalid day number', (value: ReturnType<typeof data>) => { value.days[0].dayNumber = 2; }],
    ['invalid meal slot', (value: ReturnType<typeof data>) => { value.days[0].recipes[0].mealSlot = 'unknown'; }],
    ['missing snapshot field', (value: ReturnType<typeof data>) => { delete value.days[0].recipes[0].recipeData.instructions; }],
    ['invalid ingredient amount', (value: ReturnType<typeof data>) => { value.days[0].recipes[0].recipeData.ingredients[0].amount = '2'; }],
    ['invalid recipe name', (value: ReturnType<typeof data>) => { value.days[0].recipes[0].recipeData.name = 1; }],
    ['invalid recipe description', (value: ReturnType<typeof data>) => { value.days[0].recipes[0].recipeData.description = null; }],
    ['invalid recipe difficulty', (value: ReturnType<typeof data>) => { value.days[0].recipes[0].recipeData.difficulty = '1'; }],
    ['invalid assignment recipe ID', (value: ReturnType<typeof data>) => { value.days[0].recipes[0].originalRecipeId = 1; }],
    ['invalid crew name', (value: ReturnType<typeof data>) => { value.crewMembers[0].name = 1; }],
    ['invalid crew exclusions', (value: ReturnType<typeof data>) => { value.crewMembers[0].excludedSupplies = [1]; }],
    ['invalid additional supply flags', (value: ReturnType<typeof data>) => { value.additionalSupplies = [{ id: 'water', amount: 1, isPerPerson: false, isPerDay: 'yes' }]; }],
    ['prefixed start date', (value: ReturnType<typeof data>) => { value.startDate = 'x2030-01-01'; }],
    ['suffixed start date', (value: ReturnType<typeof data>) => { value.startDate = '2030-01-01x'; }],
    ['invalid date', (value: ReturnType<typeof data>) => { value.dateModified = 'invalid'; }],
    ['incomplete start date', (value: ReturnType<typeof data>) => { value.startDate = '2030'; }],
    ['impossible start date', (value: ReturnType<typeof data>) => { value.startDate = '2030-02-30'; }],
    ['duplicate assignment IDs', (value: ReturnType<typeof data>) => { value.days[0].recipes.push(value.days[0].recipes[0]); }],
  ])('should reject %s before import or storage writes', async (_, invalidate) => {
    const input = data();
    invalidate(input);
    await expect(cruiseRepository.importFromFile(file(input))).rejects.toThrow();
    localStorageMock.setItem('cyber-ochmistrz-cruises-v2', JSON.stringify([input]));
    jest.clearAllMocks();
    await expect(cruiseRepository.getAll()).rejects.toThrow();
    await expect(cruiseRepository.save(Cruise.createNew('Other', 1, []))).rejects.toThrow();
    expect(localStorageMock.setItem).not.toHaveBeenCalled();
  });

  it('should reject non-finite nested numeric values', () => {
    for (const amount of [Infinity, -Infinity, NaN]) {
      const input = data();
      input.days[0].recipes[0].recipeData.ingredients[0].amount = amount;
      expect(() => restoreCruise(input)).toThrow();
    }
  });

  it('should reject non-array stored data without deleting it', async () => {
    localStorageMock.setItem('cyber-ochmistrz-cruises-v2', JSON.stringify(data()));
    jest.clearAllMocks();
    await expect(cruiseRepository.getAll()).rejects.toThrow();
    expect(localStorageMock.setItem).not.toHaveBeenCalled();
    expect(localStorageMock.removeItem).not.toHaveBeenCalled();
  });
});
