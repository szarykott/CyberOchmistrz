import { Cookbook } from '../src/model/cookbook';
import { mergeCookbooks } from '../src/model/cookbookMerge';
import { findCandidates, suggestPairs } from '../src/model/cookbook/productMatching';
import { MealType } from '../src/model/cookbook/recipe';

describe('cookbook merge', () => {
  const egg = { id: 'egg', name: 'Jajko', unit: 'sztuki', category: 'nabiał',
    isIngredient: true, isVegan: false, isVegetarian: true };
  const make = (item = egg, id = 'dish') => new Cookbook({
    version: 1, name: 'Book', author: '', supplies: [item],
    recipies: [{ id, name: id, description: '', instructions: ['Gotuj'], mealType: [MealType.DINNER],
      difficulty: 1, ingredients: [{ id: item.id, amount: 1 }] }]
  });
  const first = make();
  const changed = make({ ...egg, unit: 'g' });

  describe('products before recipes', () => {
    it('should deduplicate renamed keys and equivalent recipes after remapping', async () => {
      const resolve = jest.fn();
      const { book, stats } = await mergeCookbooks(first, make({ ...egg, name: ' JAJKO ', id: 'other' }), resolve);
      expect(resolve).not.toHaveBeenCalled();
      expect(stats.identical).toBe(2); // One product and its recipe.
      expect(book.toJSON()).toEqual(first.toJSON());
    });

    it.each(['first', 'second'] as const)('should explicitly select the %s unit without conversion', async use => {
      const { book } = await mergeCookbooks(first, changed, async conflict => {
        expect(conflict.unitConflict).toBe(true);
        return { use };
      });
      expect(book.catalog.all[0].unit).toBe(use === 'first' ? egg.unit : 'g');
      expect(book.recipies[0].ingredients[0].amount).toBe(1);
    });

    it('should split both identifiers and keep each recipe linked to its own product', async () => {
      const { book } = await mergeCookbooks(first, changed, async ({ first, second }) =>
        ({ use: 'both', firstName: first.name, secondName: second.name + ' II' }));
      expect(book.recipies.map(recipe => book.catalog.getById(recipe.ingredients[0].id)?.unit)).toEqual(['sztuki', 'g']);
      expect(new Set(book.recipies.map(recipe => recipe.id)).size).toBe(2);
    });

    it('should reject duplicate names when keeping both', async () => {
      await expect(mergeCookbooks(first, changed, async () =>
        ({ use: 'both', firstName: ' A', secondName: 'a ' }))).rejects.toThrow(/Nazwa/);
    });

    it('should append unrelated entries', async () => {
      const { book } = await mergeCookbooks(first, make({ ...egg, id: 'salt', name: 'Sól' }, 'soup'), jest.fn());
      expect(book.recipies.map(recipe => recipe.ingredients[0].id)).toEqual(['egg', 'salt']);
    });
  });

  describe('suggestions', () => {
    it.each([
      ['Jabłka', 'jablka'], ['Banany', 'bananny'], ['Groszek', 'groszek w puszce'],
      ['Mąka pszenna', 'pszenna maka'], ['mleko', 'melko'], ['kartofle', 'ziemniaki']
    ])('should explain why %s resembles %s', (a, b) => {
      expect(findCandidates({ ...egg, name: a }, [{ ...egg, name: b }])[0].reason).toBeTruthy();
    });

    it('should distinguish sizes and show ambiguous candidates', () => {
      const names = (name: string) => ({ ...egg, name });
      expect(findCandidates(names('Worki na śmieci 30L'), [names('Worki na śmieci 120L')])).toEqual([]);
      expect(findCandidates(names('jabka'), [names('Jabłka'), names('Jajka')])).toHaveLength(2);
    });

    it('should preserve separate products until the pair and choice are confirmed', async () => {
      const other = make({ ...egg, id: 'egg2', name: 'Jajko duże' }, 'dish2');
      const [group] = suggestPairs(first.toJSON().supplies, other.toJSON().supplies);
      const skipped = await mergeCookbooks(first, other, jest.fn());
      expect(skipped.book.catalog.all).toHaveLength(2);
      const pairs = new Map([[group.item.id, group.candidates[0].product.id]]);
      const { book } = await mergeCookbooks(first, other, async () => ({ use: 'first' }), pairs);
      expect(book.recipies.map(recipe => recipe.ingredients[0].id)).toEqual(['egg', 'egg']);
    });
  });
});
