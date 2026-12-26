import { Cookbook, normalizeName } from '../src/model/cookbook';
import { generateMarkdown } from '../src/utils/markdownExport';
import { Diet, CrewMember } from '../src/model/cruise/crew';
import { makeCrewMembers } from './cruiseTestHarness';
import { CruiseDayRecipe, CruiseDay, Cruise } from '../src/model/cruise';
import { Recipie, RecipieData, MealType } from '../src/model/cookbook/recipe';

const supplies = [
  { name: 'Jajko', unit: 'szt.', dimension: 'count', isVegan: false, isVegetarian: true },
  { name: 'Wołowina', unit: 'g', dimension: 'mass', isVegan: false, isVegetarian: false },
  { name: 'Chleb', unit: 'szt.', dimension: 'count', isVegan: true, isVegetarian: true },
].map(item => ({ ...item, id: normalizeName(item.name), category: 'Jedzenie', isIngredient: true }));

const makeRecipe = (id: string, name: string, ingredientIds: string[], instructions: string[]): RecipieData => ({
  id,
  name,
  ingredients: ingredientIds.map(iid => ({ id: iid, amount: 1 })),
  description: '',
  mealType: [MealType.DINNER],
  difficulty: 1,
  instructions,
});

const makeDayRecipe = (recipe: RecipieData, crewCount: number, mealSlot: MealType = MealType.DINNER): CruiseDayRecipe => ({
  originalRecipeId: recipe.id,
  recipe: Recipie.fromData(recipe),
  crewCount,
  mealSlot,
});

function makeCruise(crewMembers: CrewMember[], days: CruiseDay[], startDate?: string) {
  const sources = new Map(days.flatMap(day => day.recipes.map(({ recipe }) => [recipe.name, recipe])));
  const book = new Cookbook({
    version: 2, cookbookId: 'aa076256-1993-4953-8eee-4327b37ce279', name: 'Test', author: '', supplies,
    recipies: [...sources.values()].map(recipe => ({
      ...recipe.toJSON(), id: normalizeName(recipe.name),
      ingredients: recipe.ingredients.map(item => ({ ...item, unit: supplies.find(s => s.id === item.id)!.unit })),
    })),
  });
  const plan = days.map(day => ({ ...day, recipes: day.recipes.map(entry => {
    const recipe = book.recipies.find(item => item.name === entry.recipe.name)!;
    return { ...entry, originalRecipeId: recipe.id, recipe };
  }) }));
  return Cruise.createNew('Test', days.length, crewMembers, plan, undefined, startDate, book);
}

const EMPTY_DAY_1 = [
  '# Dzień 1',
  '## Śniadanie\nBrak przepisów',
  '## Obiad\nBrak przepisów',
  '## Kolacja\nBrak przepisów',
  '## Przekąska\nBrak przepisów',
].join('\n\n') + '\n\n---';

describe('generateMarkdown', () => {
  // 1
  it('one day, no crew, no recipes — all 4 slots show Brak przepisów', () => {
    const cruise = makeCruise([], [{ dayNumber: 1, recipes: [] }]);
    const result = generateMarkdown(cruise).replace(/\r\n/g, '\n');
    expect(result).toBe(EMPTY_DAY_1);
  });

  // 2
  it('one day, no crew, one recipe', () => {
    const recipe = makeRecipe('r1', 'Jajecznica', ['jajko'], ['Krok 1', 'Krok 2']);
    const cruise = makeCruise([], [{ dayNumber: 1, recipes: [makeDayRecipe(recipe, 3)] }]);
    const result = generateMarkdown(cruise).replace(/\r\n/g, '\n');
    expect(result).toContain('Jajecznica.');
    expect(result).toContain('- 3 szt. Jajko');
  });

  // 3
  it('one day, one omnivore crew member, matching recipe', () => {
    const recipe = makeRecipe('r1', 'Obiadek', ['chleb'], ['Krok 1']);
    const crew = makeCrewMembers(1); // omnivore by default
    const cruise = makeCruise(crew, [{ dayNumber: 1, recipes: [makeDayRecipe(recipe, 1)] }]);
    const result = generateMarkdown(cruise).replace(/\r\n/g, '\n');
    expect(result).toContain('Obiadek.');
    expect(result).toContain('Składniki:');
    expect(result).toContain('- 1 szt. Chleb');
  });

  // 4
  it('two days, one recipe each — both days present with correct headers', () => {
    const recipe1 = makeRecipe('r1', 'Zupa', ['chleb'], ['Krok 1']);
    const recipe2 = makeRecipe('r2', 'Sałatka', ['jajko'], ['Krok 2']);
    const days: CruiseDay[] = [
      { dayNumber: 1, recipes: [makeDayRecipe(recipe1, 0)] },
      { dayNumber: 2, recipes: [makeDayRecipe(recipe2, 0)] },
    ];
    const cruise = makeCruise([], days);
    const result = generateMarkdown(cruise).replace(/\r\n/g, '\n');
    expect(result).toContain('# Dzień 1');
    expect(result).toContain('# Dzień 2');
    expect(result).toContain('Zupa.');
    expect(result).toContain('Sałatka.');
    // Day 1 appears before Day 2
    expect(result.indexOf('# Dzień 1')).toBeLessThan(result.indexOf('# Dzień 2'));
  });

  // 5
  it('one day, unfed vegetarian crew member', () => {
    const recipe = makeRecipe('r1', 'Kotlet', ['wołowina'], ['Krok 1']);
    const crew: CrewMember[] = [{ id: 'c1', name: 'Kasia', diet: 'vegetarian' as Diet }];
    const cruise = makeCruise(crew, [{ dayNumber: 1, recipes: [makeDayRecipe(recipe, 1)] }]);
    const result = generateMarkdown(cruise).replace(/\r\n/g, '\n');
    expect(result).toContain('Kotlet.');
  });

  // 6
  it('cruise with startDate — day header shows Polish date', () => {
    // 2026-04-25 is a Saturday → Sobota
    const cruise = makeCruise([], [{ dayNumber: 1, recipes: [] }], '2026-04-25');
    const result = generateMarkdown(cruise).replace(/\r\n/g, '\n');
    expect(result).toContain('# Sobota, 25 kwietnia 2026');
  });

  // 7
  it('cruise without startDate — day header shows Dzień N', () => {
    const cruise = makeCruise([], [{ dayNumber: 1, recipes: [] }]);
    const result = generateMarkdown(cruise).replace(/\r\n/g, '\n');
    expect(result).toContain('# Dzień 1');
  });

  // 8
  it('meal slot with no recipes — outputs Brak przepisów for that slot', () => {
    const recipe = makeRecipe('r1', 'Jajecznica', ['jajko'], ['Krok 1']);
    const cruise = makeCruise([], [{ dayNumber: 1, recipes: [makeDayRecipe(recipe, 1, MealType.DINNER)] }]);
    const result = generateMarkdown(cruise).replace(/\r\n/g, '\n');
    expect(result).toContain('## Kolacja\nBrak przepisów');
  });

  // 9
  it('multiple recipes in same slot — all listed sequentially', () => {
    const r1 = makeRecipe('r1', 'Zupa', ['chleb'], ['Krok 1']);
    const r2 = makeRecipe('r2', 'Sałatka', ['jajko'], ['Krok 2']);
    const cruise = makeCruise([], [{
      dayNumber: 1,
      recipes: [makeDayRecipe(r1, 2, MealType.DINNER), makeDayRecipe(r2, 2, MealType.DINNER)],
    }]);
    const result = generateMarkdown(cruise).replace(/\r\n/g, '\n');
    // Both recipes present
    expect(result).toContain('Zupa.');
    expect(result).toContain('Sałatka.');
    // Zupa before Sałatka
    expect(result.indexOf('Zupa.')).toBeLessThan(result.indexOf('Sałatka.'));
  });

  // 10
  it('recipe present in output regardless of surplus', () => {
    const recipe = makeRecipe('r1', 'Kotlet', ['chleb'], ['Krok 1']);
    const crew = makeCrewMembers(2); // 2 omnivore
    const cruise = makeCruise(crew, [{ dayNumber: 1, recipes: [makeDayRecipe(recipe, 5)] }]);
    const result = generateMarkdown(cruise).replace(/\r\n/g, '\n');
    expect(result).not.toContain('UWAGA!');
    expect(result).toContain('Kotlet.');
  });

  // 11
  it('unfed members of multiple diet types', () => {
    const recipe = makeRecipe('r1', 'Kotlet', ['wołowina'], ['Krok 1']);
    const crew: CrewMember[] = [
      { id: 'c1', name: 'Ela', diet: 'vegetarian' as Diet },
      { id: 'c2', name: 'Ola', diet: 'vegan' as Diet },
    ];
    const cruise = makeCruise(crew, [{ dayNumber: 1, recipes: [makeDayRecipe(recipe, 2)] }]);
    const result = generateMarkdown(cruise).replace(/\r\n/g, '\n');
    expect(result).toContain('Kotlet.');
  });

  // 12
  it('ingredient amounts — multiplied by crewCount, unit declined correctly', () => {
    const recipe: RecipieData = {
      id: 'r1',
      name: 'Kotlet',
      // 5 eggs + 100g meat per person, crewCount=2 → 10 eggs, 200g meat
      ingredients: [{ id: 'jajko', amount: 5 }, { id: 'wołowina', amount: 100 }],
      description: '',
      mealType: [MealType.DINNER],
      difficulty: 1,
      instructions: ['Krok 1'],
    };
    const cruise = makeCruise([], [{ dayNumber: 1, recipes: [makeDayRecipe(recipe, 2)] }]);
    const result = generateMarkdown(cruise).replace(/\r\n/g, '\n');
    expect(result).toContain('- 10 szt. Jajko');
    expect(result).toContain('- 200 g Wołowina');
  });

  it('rounds across variants once per preparation and exports the selected changes', () => {
    const recipe = {
      ...makeRecipe('zupa', 'Zupa', [], ['Gotuj']),
      ingredients: [{ id: 'jajko', amount: 0.5 }, { id: 'wołowina', amount: 100 }],
      variants: [{ name: 'Bez mięsa', changes: [{ originalId: 'wołowina' }] }],
    };
    // Two half-eggs make one egg per preparation, including both variants.
    const entry = { ...makeDayRecipe(recipe, 1), variantPortions: { 'Bez mięsa': 1 } };
    const cruise = makeCruise([], [{ dayNumber: 1, recipes: [entry, entry] }]);
    const result = generateMarkdown(cruise);
    expect(result.split('Bez mięsa × 1 — Pomiń: Wołowina')).toHaveLength(3);
    expect(result.split('1 szt. Jajko')).toHaveLength(3);
  });
});
