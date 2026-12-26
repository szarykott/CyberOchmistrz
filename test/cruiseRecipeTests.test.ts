import { Cruise } from '@/model/cruise';
import { MealType } from '../src/model/cookbook/recipe';
import { makeTestBook, createTestRecipe, createCruiseWithRecipes, makeCrewMembers } from './cruiseTestHarness';

describe('cruiseRecipeData', () => {

  const setupEmptyCruise = (length = 3) : Cruise => {
    return Cruise.createNew('Test Cruise', length, makeCrewMembers(2));
  };

  describe('addRecipeToCruiseDay', () => {
    it('should add a recipe to a valid cruise day', () => {
      const cruise = setupEmptyCruise();
      const recipeData = createTestRecipe('recipe-1', 'Test Recipe');

      const book = makeTestBook([recipeData]);
      const updated = cruise.updateMealPlan(plan => plan.addRecipe({ day: 2, recipe: book.recipies[0], portions: 2, slot: MealType.DINNER }), book);

      expect(updated.mealPlan.days[1].recipes).toHaveLength(1);
      expect(updated.mealPlan.days[1].recipes[0]).toEqual(expect.objectContaining({
        originalRecipeId: 'test recipe',
        recipe: expect.objectContaining({ name: recipeData.name }),
        crewCount: 2,
        mealSlot: MealType.DINNER,
      }));
    });

    it('should do nothing if day number is invalid', () => {
      const cruise = setupEmptyCruise();
      const recipeData = createTestRecipe('recipe-1', 'Test Recipe');

      const book = makeTestBook([recipeData]);
      const updated = cruise.updateMealPlan(plan => plan.addRecipe({ day: 2000, recipe: book.recipies[0], portions: 2, slot: MealType.DINNER }), book);

      expect(cruise).toBe(updated);
    });

    it('should snapshot recipe data when adding to cruise', () => {
      const cruise = setupEmptyCruise();
      const originalRecipeData = createTestRecipe('original recipe', 'Original Recipe');

      const book = makeTestBook([originalRecipeData]);
      const updated = cruise.updateMealPlan(plan => plan.addRecipe({ day: 2, recipe: book.recipies[0], portions: 2, slot: MealType.DINNER }), book);

      // The cruise owns a detached snapshot.
      const recipeInCruise = updated.mealPlan.days[1].recipes[0].recipe;
      expect(recipeInCruise).toBeDefined();
      expect(recipeInCruise.toJSON()).toEqual(originalRecipeData);
      expect(recipeInCruise).not.toBe(originalRecipeData);
    });
  });

  describe('removeRecipeFromCruiseDay', () => {
    it('should remove a recipe from a valid position', () => {
      const recipeData = createTestRecipe('recipe-1', 'Test Recipe');
      const cruise = createCruiseWithRecipes('test-cruise-1', 'Test Cruise', 3, {
        2: [{ recipeId: 'recipe-1', recipeData }, { recipeId: 'recipe-2' }]
      });


      const updated = cruise.updateMealPlan(plan => plan.removeRecipe({ assignment: cruise.mealPlan.getRecipeAssignments({ day: 2, slot: MealType.DINNER })[0] }));

      expect(updated.mealPlan.days[1].recipes).toHaveLength(1);
      expect(updated.mealPlan.days[1].recipes[0]).toEqual(expect.objectContaining({ originalRecipeId: 'recipe-2' }));
    });

    it('should remove a recipe added without explicit recipeData', () => {
      const cruise = createCruiseWithRecipes('test-cruise-1', 'Test Cruise', 3, {
        1: [{ recipeId: 'unknown-recipe' }]
      });

      const updated = cruise.updateMealPlan(plan => plan.removeRecipe({ assignment: cruise.mealPlan.getRecipeAssignments({ day: 1, slot: MealType.DINNER })[0] }));

      expect(updated.mealPlan.days[0].recipes).toHaveLength(0);
    });
  });
});
