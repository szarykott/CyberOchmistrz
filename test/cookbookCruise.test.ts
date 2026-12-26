import { Cookbook, MealType } from '../src/model/cookbook';
import { Cruise } from '../src/model/cruise';
import { restoreCruise } from '../src/data/cruiseRepository';
import { createTemplate } from '../src/data/cookbookTemplate';
import { importCookbook, independentCopy } from '../src/data/cookbookExcel';
import { generateMarkdown } from '../src/utils/markdownExport';
import { makeCrewMembers } from './cruiseTestHarness';

describe('Excel cookbook and cruise', () => {
  it('should preserve variant counts, shopping estimates and book identity across file and storage boundaries', async () => {
    const source = new Cookbook({
      version: 2, cookbookId: 'aa076256-1993-4953-8eee-4327b37ce279', name: 'Kambuz', author: 'Kasia',
      supplies: [
        { id: 'czosnek', name: 'Czosnek', isIngredient: true, isVegan: true, isVegetarian: true,
          unit: 'ząbek', dimension: 'count', category: 'Warzywa',
          purchase: { amount: 1, unit: 'główka', culinaryAmount: 10, culinaryUnit: 'ząbek' } },
        { id: 'sól', name: 'Sól', isIngredient: true, isVegan: true, isVegetarian: true,
          unit: 'g', dimension: 'mass', category: 'Przyprawy' },
      ],
      recipies: [{
        id: 'zupa', name: 'Zupa', description: '', instructions: ['Gotuj'], mealType: [MealType.DINNER], difficulty: 1,
        ingredients: [{ id: 'czosnek', amount: 0.5, unit: 'ząbek' }, { id: 'sól', amount: 1, unit: 'g' }],
        variants: [{ name: 'Bez soli', changes: [{ originalId: 'sól' }] }],
      }],
    });
    const data = await createTemplate(source);
    const book = await importCookbook(data);
    const copy = await importCookbook(await independentCopy(data));
    expect(copy.cookbookId).not.toBe(book.cookbookId);
    expect(copy.cookbookHash).toBe(book.cookbookHash);
    const crew = makeCrewMembers(2);
    const cruise = Cruise.createNew('Rejs', 1, crew).updateMealPlan(plan => plan.addRecipe({
      recipe: book.recipies[0], day: 1, slot: MealType.DINNER, portions: 1, variantPortions: { 'Bez soli': 1 },
    }), book);
    const restored = restoreCruise(JSON.parse(JSON.stringify(cruise)));
    expect(restored.catalogError(copy)).toBeTruthy();
    expect(restored.catalogError(book)).toBeUndefined();
    // Two half-cloves across variants use one clove, purchased as one whole head.
    expect(restored.shoppingList.aggregate(restored.catalog).Warzywa[0]).toMatchObject({
      amount: 1, purchase: { amount: 1, approximate: true, unit: 'główka' },
    });
    expect(generateMarkdown(restored)).toContain('Bez soli × 1');
    const changed = await importCookbook(await createTemplate(new Cookbook({
      ...book.toJSON(), supplies: [...book.toJSON().supplies,
        { id: 'lód', name: 'Lód', category: 'Inne', isIngredient: false, dimension: 'mass', unit: 'kg' }],
    })));
    expect(restored.catalogError(changed)).toBeTruthy();
    const update = restored.prepareUpdate(changed);
    expect(update.errors).toEqual([]);
    expect(update.cruise?.cookbookHash).toBe(changed.cookbookHash);
    expect(generateMarkdown(update.cruise!)).toEqual(generateMarkdown(restored));
  });
});
