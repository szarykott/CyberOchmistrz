import { Cookbook } from '../src/model/cookbook';
import { cookbookRepository } from '../src/data/cookbookRepository';
import supplies from '../src/data/supplies.json';
import recipies from '../src/data/recipies.json';

describe('Cookbook', () => {
  const book = new Cookbook({ version: 1, name: 'Rejs', author: '', supplies, recipies });

  describe('editing', () => {
    it('should require a replacement and preserve the original', () => {
      expect(() => book.withoutSupply('jajka')).toThrow(/Brak składnika/);
      const edited = book.withoutSupply('jajka', 'sol');
      expect(edited.recipies[0].ingredients[0].id).toBe('sol');
      expect(book.recipies[0].ingredients[0].id).toBe('jajka');
    });

    it('should reject duplicate names and invalid amounts', () => {
      expect(() => book.withSupply({ ...supplies[0], name: ' JAJKA  ' })).toThrow(/Powtórzona/);
      expect(() => book.withSupply({ ...supplies[0], defaultAmount: -1 })).toThrow(/defaultAmount/);
    });
  });

  describe('storage', () => {
    it('should distinguish missing, empty and populated books', () => {
      let raw: string | null = null;
      const storage = { getItem: () => raw, setItem: (_: string, value: string) => { raw = value; } };
      expect(cookbookRepository.load(storage)).toBeNull();
      for (const value of [book, Cookbook.empty('Nowa')]) {
        cookbookRepository.save(value, storage);
        expect(cookbookRepository.load(storage)?.toJSON()).toEqual(value.toJSON());
      }
      raw = '{"version":0}';
      expect(() => cookbookRepository.load(storage)).toThrow(/version/);
    });
  });
});
