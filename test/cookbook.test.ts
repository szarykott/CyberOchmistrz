import { Cookbook, findCandidates, MealType, newCookbookId, normalizeName } from '../src/model/cookbook';
import { cookbookRepository, libraryEntry } from '../src/data/cookbookRepository';

describe('Cookbook', () => {
  const product = (name: string) => ({
    id: normalizeName(name), name, unit: 'g', dimension: 'mass' as const, category: 'inne',
    isIngredient: true, isVegan: true, isVegetarian: true
  });
  const flour = product('Mąka pszenna');
  const milk = { ...product('Mleko'), isVegan: false, dimension: 'volume', unit: 'ml' };
  const water = { ...milk, id: 'woda', name: 'Woda', isVegan: true };
  const garlic = { ...product('Czosnek'), dimension: 'count', unit: 'ząbek',
    purchase: { amount: 1, unit: 'główka', culinaryAmount: 10, culinaryUnit: 'ząbek' } };
  const replacement = { originalId: 'mleko', ingredient: { id: 'woda', amount: 0.1, unit: 'l' } };
  const recipe = {
    id: 'placki', name: 'Placki', description: '', mealType: [MealType.SUPPER], difficulty: 1,
    instructions: ['Wymieszaj', 'Usmaż'],
    ingredients: [{ id: '  MĄKA   pszenna ', amount: 10, unit: 'dag' }, { id: 'mleko', amount: 100, unit: 'ml' }],
    variants: [
      { name: 'Wegański', changes: [replacement] },
      { name: 'Z czosnkiem', changes: [{ ingredient: { id: 'czosnek', amount: 0.5, unit: 'ząbek' } }] },
      { name: 'Bez mleka', changes: [{ originalId: 'mleko' }] }
    ]
  };
  const source = { version: 2, cookbookId: newCookbookId(), name: 'Rejs', author: '',
    supplies: [flour, milk, water, garlic], recipies: [recipe] };
  const make = (changes: object = {}) => new Cookbook({ ...source, ...changes });
  const book = make();

  describe('identity', () => {
    it('should normalize names for references and uniqueness while preserving Polish letters', () => {
      expect(book.recipies[0].ingredients[0].id).toBe('mąka pszenna');
      expect(book.catalog.getById('  MĄKA   pszenna ')?.name).toBe(flour.name);
      expect(book.catalog.getById('maka pszenna')).toBeUndefined();
      expect(() => make({ supplies: [...source.supplies, product('  MĄKA   pszenna ')] })).toThrow(/Powtórzona/);
      expect(() => make({ recipies: [recipe, { ...recipe, name: 'PLACKI' }] })).toThrow(/Powtórzona/);
      expect(() => make({ supplies: [product('Maka pszenna'), milk, water, garlic] })).toThrow(/Brak składnika/);
    });

    it('should require a stable UUID and normalized entry identities', () => {
      expect(() => make({ cookbookId: undefined })).toThrow(/cookbookId/);
      expect(() => make({ cookbookId: 'abc' })).toThrow(/cookbookId/);
      expect(() => make({ recipies: [{ ...recipe, id: 'random' }] })).toThrow(/Identyfikator/);
    });

    it('should hash normalized content independently of UUID, object field order and catalog order', () => {
      const reordered = Object.fromEntries(Object.entries(product(' MĄKA   pszenna ')).reverse());
      const copy = make({ cookbookId: newCookbookId(), supplies: [garlic, milk, water, reordered] });
      expect(copy.cookbookId).not.toBe(book.cookbookId);
      expect(copy.cookbookHash).toBe(book.cookbookHash);
      expect(copy.cookbookHash).toMatch(/^[a-f0-9]{64}$/);
    });

    it('should include unused entries, diet flags, ratios, step order and variants in the hash', () => {
      const unused = { ...recipe, id: 'placek', name: 'Placek' };
      const changed = [
        { recipies: [recipe, unused] },
        { supplies: [flour, milk, { ...water, isVegan: false }, garlic] },
        { supplies: [flour, milk, water, { ...garlic, purchase: { ...garlic.purchase, culinaryAmount: 8 } }] },
        { recipies: [{ ...recipe, instructions: [...recipe.instructions].reverse() }] },
        { recipies: [{ ...recipe, variants: recipe.variants.slice(1) }] }
      ];
      for (const changes of changed) expect(make(changes).cookbookHash).not.toBe(book.cookbookHash);
    });
  });

  describe('variants', () => {
    const dish = book.recipies[0];

    it('should apply each change against the base while preserving authored quantities and units', () => {
      expect(dish.ingredientsForVariant(' WEGAŃSKI ')).toEqual([dish.ingredients[0], replacement.ingredient]);
      expect(dish.ingredientsForVariant('Bez mleka')).toEqual([dish.ingredients[0]]);
      expect(dish.ingredientsForVariant('Z czosnkiem')).toEqual([...dish.ingredients, { id: 'czosnek', amount: 0.5, unit: 'ząbek' }]);
      expect(dish.ingredientsForVariant()).toHaveLength(2);
      expect(dish.matchesDiet('vegan', book.catalog.getIngredientById)).toBe(false);
      expect(dish.matchesDiet('vegan', book.catalog.getIngredientById, 'Wegański')).toBe(true);
      expect(() => dish.ingredientsForVariant('Wegański z czosnkiem')).toThrow(/Brak wariantu/);
      expect(Object.isFrozen(dish.variants[0].changes[0].ingredient)).toBe(true);
      expect(Object.isFrozen(replacement)).toBe(false);
      expect(Object.isFrozen(book.catalog.getById('czosnek')?.purchase)).toBe(true);
      expect(Object.isFrozen(garlic.purchase)).toBe(false);
    });

    it('should reject incomplete, ambiguous or invalid changes', () => {
      for (const changes of [
        [{}], [replacement, replacement], [{ originalId: 'woda' }],
        [{ originalId: 'mleko' }, { originalId: flour.id }],
        [{ ingredient: { ...replacement.ingredient, unit: 'kg' } }],
        [{ ingredient: { ...replacement.ingredient, id: 'sok' } }]
      ]) {
        const variants = [{ name: 'Inny', changes }];
        expect(() => make({ recipies: [{ ...recipe, variants }] })).toThrow();
      }
    });
  });

  describe('similarity warnings', () => {
    it.each([
      ['Jabłka', 'jablka'], ['Banany', 'bananny'], ['Groszek', 'groszek w puszce'],
      ['Mąka pszenna', 'pszenna maka'], ['mleko', 'melko'], ['kartofle', 'ziemniaki']
    ])('should explain why %s resembles %s', (a, b) => {
      expect(findCandidates(product(a), [product(b)])[0].reason).toBeTruthy();
    });

    it('should distinguish sizes and show ambiguous candidates', () => {
      expect(findCandidates(product('Worki na śmieci 30L'), [product('Worki na śmieci 120L')])).toEqual([]);
      expect(findCandidates(product('jabka'), [product('Jabłka'), product('Jajka')])).toHaveLength(2);
    });
  });

  describe('storage', () => {
    it('should distinguish missing, empty and populated books', () => {
      let raw: string | null = null;
      const storage = { removeItem: jest.fn(), getItem: () => raw, setItem: (_: string, value: string) => { raw = value; } };
      expect(cookbookRepository.load(storage)).toBeNull();
      for (const value of [book, Cookbook.empty('Nowa')]) {
        cookbookRepository.save([libraryEntry(value, 'migrated')], storage);
        const loaded = cookbookRepository.load(storage)?.[0].book;
        expect(loaded?.toJSON()).toEqual(value.toJSON());
        expect(loaded?.cookbookHash).toBe(value.cookbookHash);
      }
      raw = '[{"book":{"version":0}}]';
      expect(() => cookbookRepository.load(storage)).toThrow(/version/);
    });
  });
});
