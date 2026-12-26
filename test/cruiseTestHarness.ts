// Mock localStorage with storage
let storage: { [key: string]: string } = {};
export const localStorageMock = {
  getItem: jest.fn((key: string) => storage[key] || null),
  setItem: jest.fn((key: string, value: string) => {
    storage[key] = value;
  }),
  removeItem: jest.fn((key: string) => {
    delete storage[key];
  }),
  clear: jest.fn(() => {
    storage = {};
  }),
  length: 0,
  key: jest.fn(),
};

// Mock window object for tests
Object.defineProperty(global, 'window', {
  value: {
    localStorage: localStorageMock
  },
  writable: true
});

// Also assign to global for direct access
Object.defineProperty(global, 'localStorage', {
  value: localStorageMock,
  writable: true
});

// Test utilities for cleaner API
export const setupCruises = (cruises: Cruise[]) => {
  storage['cyber-ochmistrz-cruises-v2'] = JSON.stringify(cruises);
};

export const clearCruises = () => {
  delete storage['cyber-ochmistrz-cruises-v2'];
};

export const getStoredCruises = (): Cruise[] => {
  const calls = localStorageMock.setItem.mock.calls.filter(call => call[0] === 'cyber-ochmistrz-cruises-v2');
  const lastCall = calls[calls.length - 1];
  return lastCall ? JSON.parse(lastCall[1]) : [];
};

import { Cruise } from '../src/model/cruise';
import { Cookbook, IngredientAmount, RecipieData, MealType, newCookbookId, normalizeName } from '../src/model/cookbook';
import { Diet, CrewMember } from '../src/model/cruise/crew';

export const makeCrewMembers = (count: number, diet: Diet = 'omnivore'): CrewMember[] =>
  Array.from({ length: count }, (_, i) => ({ id: `crew-${i}`, diet, name: `Zaloga ${i + 1}` }));

export const createTestRecipe = (id: string, name: string, ingredients?: IngredientAmount[]): RecipieData =>
  ({
    id,
    name,
    ingredients: (ingredients ?? [{ id: 'test-ingredient', amount: 100 }]).map(item => ({ unit: 'g', ...item })),
    variants: [],
    description: 'Test recipe description',
    mealType: [MealType.DINNER],
    difficulty: 2,
    instructions: ['Step 1', 'Step 2'],
    developedBy: 'Test Chef'
  });

export function makeTestBook(recipies: readonly RecipieData[] = [], extraIds: string[] = []) {
  const ids = new Set([...extraIds, ...recipies.flatMap(recipe => recipe.ingredients.map(item => item.id))]);
  return new Cookbook({
    version: 2, cookbookId: newCookbookId(), name: 'Test book', author: '',
    supplies: [...ids].map(id => ({
      id, name: id, unit: 'g', dimension: 'mass', category: 'inne',
      isIngredient: true, isVegan: true, isVegetarian: true,
    })),
    recipies: recipies.map(recipe => ({
      ...recipe, id: normalizeName(recipe.name),
      ingredients: recipe.ingredients.map(item => ({ unit: 'g', ...item })),
    })),
  });
}

export const createCruiseWithRecipes = (
  id: string,
  name: string,
  length: number,
  recipesByDay: { [dayNumber: number]: { recipeId: string; recipeData?: RecipieData; crewCount?: number; mealSlot?: MealType }[] },
  crewMembers: CrewMember[] = makeCrewMembers(2)
): Cruise => {
  const book = makeTestBook(Object.values(recipesByDay).flat().map(r => r.recipeData ?? createTestRecipe(r.recipeId, r.recipeId)));
  let cruise = Cruise.createNew(name, length, crewMembers);

  Object.entries(recipesByDay).forEach(([dayNum, recipes]) => {

    for (const r of recipes) {
      cruise = cruise.updateMealPlan(plan => plan.addRecipe({
        day: parseInt(dayNum),
        recipe: book.recipies.find(item => item.id === normalizeName(r.recipeData?.name ?? r.recipeId))!,
        portions: r.crewCount ?? crewMembers.length,
        slot: r.mealSlot ?? MealType.DINNER,
      }), book);
    }
  });

  return cruise;
};
