jest.mock('./fixtures/recipies.json', () => [
  {
    id: 'omelet-zombie',
    name: 'Omelet z mózgu zombie',
    ingredients: [
      { id: 'czosnek', amount: 100 },
      { id: 'ser', amount: 200 }
    ],
    description: 'Straszne śniadanie, które obudzi umarłych',
    mealType: ['śniadanie'],
    difficulty: 3,
    instructions: ['Krok 1', 'Krok 2'],
    developedBy: 'Szalony Kucharz'
  },
  {
    id: 'zupa-niewidzialna',
    name: 'Niewidzialna zupa',
    ingredients: [
      { id: 'kiełbasa-podstępna', amount: 150 }
    ],
    description: 'Nie widać jej, ale jest pyszna',
    mealType: ['obiad'],
    difficulty: 2,
    instructions: ['Krok A', 'Krok B'],
    developedBy: 'Duch Kucharz'
  }
]);

jest.mock('./fixtures/supplies.json', () => [
  {
    id: 'czosnek',
    name: 'czosnek',
    unit: 'g',
    isIngredient: true,
    category: 'warzywa',
    isVegetarian: true,
    isVegan: true
  },
  {
    id: 'ser',
    name: 'ser',
    unit: 'ml',
    isIngredient: true,
    category: 'nabiał',
    isVegetarian: true,
    isVegan: false
  },
  {
    id: 'kiełbasa-podstępna',
    name: 'Podstępna kiełbasa',
    unit: 'kg',
    isIngredient: true,
    category: 'mięso',
    isVegetarian: false,
    isVegan: false
  },
  {
    id: 'supply1',
    name: 'Supply 1',
    unit: 'pcs',
    isIngredient: false,
    category: 'inne'
  }
]);

import { recipieRepository } from './fixtures/recipieRepository';
import { supplyCatalog } from './fixtures/supplyRepository';
import suppliesData from './fixtures/supplies.json';
import { Recipie, RecipieData, MealType, IngredientAmount } from '../src/model/cookbook/recipe';

const { getAll: getRecipies, getById: getRecipeById } = recipieRepository;

const matchesVegetarian = (data: RecipieData) => Recipie.fromData(data).matchesDiet('vegetarian', supplyCatalog.getIngredientById);
const matchesVegan = (data: RecipieData) => Recipie.fromData(data).matchesDiet('vegan', supplyCatalog.getIngredientById);

describe('recipieData', () => {
  /** Builds raw Recipie data for tests that need to bypass creation validation (e.g. diet function defense-in-depth). */
  const makeRawRecipe = (overrides?: Partial<RecipieData>): RecipieData => ({
    id: 'test-recipe',
    name: 'Test Recipe',
    ingredients: [{ id: 'czosnek', amount: 1 }],
    description: '',
    mealType: [MealType.DINNER],
    difficulty: 1,
    instructions: [],
    ...overrides,
  });

  describe('getRecipies', () => {
    it('should return all recipes', () => {
      const recipes = getRecipies();
      expect(recipes).toHaveLength(2);
      expect(recipes[0].id).toBe('omelet-zombie');
      expect(recipes[1].id).toBe('zupa-niewidzialna');
    });
  });

  describe('getRecipeById', () => {
    it('should return the recipe with the given id', () => {
      const recipe = getRecipeById('omelet-zombie');
      expect(recipe).toEqual(expect.objectContaining({ id: 'omelet-zombie', name: 'Omelet z mózgu zombie' }));
    });

    it('should return undefined if recipe not found', () => {
      expect(getRecipeById('nonexistent')).toBeUndefined();
    });
  });

  it('should share owned immutable ingredients across catalog lookups', () => {
    const ingredient = supplyCatalog.getIngredientById('czosnek');
    expect(ingredient).toBe(supplyCatalog.ingredients.find(item => item.id === 'czosnek'));
    expect(ingredient).not.toBe(suppliesData[0]);
    expect(Object.isFrozen(ingredient)).toBe(true);
    expect(Object.isFrozen(suppliesData[0])).toBe(false);
    expect(Object.isFrozen(supplyCatalog.ingredients)).toBe(true);
  });

  describe('getIngredients', () => {
    it('should return all ingredients', () => {
      const ingredients = supplyCatalog.ingredients;
      expect(ingredients).toHaveLength(3);
      expect(ingredients.every(ing => ing.isIngredient)).toBe(true);
    });
  });

  describe('supplyCatalog.getIngredientById', () => {
    it('should return the ingredient with the given id', () => {
      const ingredient = supplyCatalog.getIngredientById('czosnek');
      expect(ingredient).toEqual(expect.objectContaining({ id: 'czosnek', name: 'czosnek' }));
    });

    it('should return undefined if ingredient not found', () => {
      expect(supplyCatalog.getIngredientById('nonexistent')).toBeUndefined();
    });

    it('should return undefined for a non-ingredient supply', () => {
      expect(supplyCatalog.getIngredientById('supply1')).toBeUndefined();
    });
  });

  describe('getRecipieIngredients', () => {
    it('should return ingredients with amounts and details', () => {
      const ingredientAmounts: IngredientAmount[] = [
        { id: 'czosnek', amount: 100 },
        { id: 'ser', amount: 200 }
      ];
      const result = Recipie.fromData(makeRawRecipe({ ingredients: ingredientAmounts })).ingredientDetails(supplyCatalog.getIngredientById);

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual(expect.objectContaining({ id: 'czosnek', amount: 100, name: 'czosnek' }));
      expect(result[1]).toEqual(expect.objectContaining({ id: 'ser', amount: 200, name: 'ser' }));
    });

    it('should handle unknown ingredients gracefully', () => {
      const result = Recipie.fromData(makeRawRecipe({ ingredients: [{ id: 'unknown', amount: 50 }] })).ingredientDetails(supplyCatalog.getIngredientById);

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual(expect.objectContaining({
        id: 'unknown', amount: 50, name: 'Unknown (unknown)', unit: '',
        category: 'inne', isVegetarian: false, isVegan: false,
      }));
    });
  });

  it('should not confirm diets when a known ingredient is mixed with an unknown ingredient', () => {
    const dish = makeRawRecipe({ ingredients: [{ id: 'czosnek', amount: 1 }, { id: 'missing', amount: 2 }] });
    expect(matchesVegetarian(dish)).toBe(false);
    expect(matchesVegan(dish)).toBe(false);
    expect(dish.ingredients).toHaveLength(2);
  });

  describe('matchesVegetarian', () => {
    it('should return true if all ingredients are vegetarian', () => {
      expect(matchesVegetarian(makeRawRecipe({ ingredients: [{ id: 'czosnek', amount: 100 }] }))).toBe(true);
    });

    it('should return false if any ingredient is not vegetarian', () => {
      expect(matchesVegetarian(makeRawRecipe({
        ingredients: [{ id: 'czosnek', amount: 100 }, { id: 'kiełbasa-podstępna', amount: 200 }],
      }))).toBe(false);
    });

    it('should return false if all ingredients are unknown (no resolved ingredients)', () => {
      expect(matchesVegetarian(makeRawRecipe({ ingredients: [{ id: 'unknown', amount: 100 }] }))).toBe(false);
    });
  });

  describe('matchesVegan', () => {
    it('should return true if all ingredients are vegan', () => {
      expect(matchesVegan(makeRawRecipe({ ingredients: [{ id: 'czosnek', amount: 100 }] }))).toBe(true);
    });

    it('should return false if any ingredient is not vegan', () => {
      expect(matchesVegan(makeRawRecipe({
        ingredients: [{ id: 'czosnek', amount: 100 }, { id: 'ser', amount: 200 }],
      }))).toBe(false);
    });

    it('should return false if all ingredients are unknown (no resolved ingredients)', () => {
      expect(matchesVegan(makeRawRecipe({ ingredients: [{ id: 'unknown', amount: 100 }] }))).toBe(false);
    });
  });

  describe('recipe hydration', () => {
    it('should throw when ingredients array is empty', () => {
      expect(() => Recipie.hydrateCatalog(makeRawRecipe({ ingredients: [] }))).toThrow('Recipe must have at least one ingredient');
    });

    it('should return the recipe when ingredients are present', () => {
      const data = makeRawRecipe({ ingredients: [{ id: 'czosnek', amount: 1 }] });
      const recipe = Recipie.fromData(data);
      expect(recipe.toJSON()).toEqual(data);
      expect(recipe.ingredients).not.toBe(data.ingredients);
      expect(Object.isFrozen(recipe.ingredients[0])).toBe(true);
      expect(Object.isFrozen(data.ingredients[0])).toBe(false);
      expect(Recipie.fromData(recipe)).toBe(recipe);
    });
  });

  describe('empty-ingredients defense-in-depth', () => {
    it('should classify empty-ingredients recipe as not vegetarian', () => {
      expect(matchesVegetarian(makeRawRecipe({ ingredients: [] }))).toBe(false);
    });

    it('should classify empty-ingredients recipe as not vegan', () => {
      expect(matchesVegan(makeRawRecipe({ ingredients: [] }))).toBe(false);
    });
  });
});
