import { compatibleUnits, convertAmount, Exact, formatAmount, readableAmount, supplySchema } from '../src/model/cookbook';

describe('Units', () => {
  describe('physical quantities', () => {
    it('should combine grams, kilograms and decagrams before formatting', () => {
      const total = Exact.of(500).add(convertAmount(1, 'kg', 'g')).add(convertAmount(25, 'dag', 'g'));
      // 500 g + 1000 g + 250 g = 1750 g
      expect(readableAmount(total, 'g')).toEqual({ amount: 1.75, unit: 'kg' });
      expect(formatAmount(total, 'g')).toBe('1,75 kg');
      expect(total.toNumber()).toBe(1750);
    });

    it.each([
      [0.001, 'kg', 'g', 1], [1, 'mg', 'g', 0.001], [1, 'cl', 'ml', 10],
      [10, 'dl', 'l', 1], [1, 'l', 'ml', 1000]
    ] as const)('should convert %s %s to %s', (value, unit, next, expected) => {
      expect(convertAmount(value, unit, next).toNumber()).toBe(expected);
    });

    it('should preserve local names for pieces and reject incompatible units', () => {
      expect(compatibleUnits('ząbek', 'główka')).toBe(false);
      expect(compatibleUnits('rolka', 'szt.')).toBe(false);
      expect(() => convertAmount(1, 'kg', 'ml')).toThrow(/Niezgodne/);
      expect(() => convertAmount(1, 'rolka', 'g')).toThrow(/Niezgodne/);
      expect(formatAmount(2, 'główka')).toBe('2 główki');
      expect(formatAmount(13, 'ząbek')).toBe('13 ząbków');
      expect(formatAmount(1, 'constructor')).toBe('1 constructor');
    });
  });

  describe('decimal arithmetic', () => {
    it('should distinguish exact integer boundaries from a genuine excess', () => {
      // Binary floating point gives (0.1 + 0.2) / 0.3 > 1.
      expect(Exact.of(0.1).add(0.2).divide(0.3).ceil().toNumber()).toBe(1);
      expect(Exact.of(0.1).add(0.20000000000000004).divide(0.3).ceil().toNumber()).toBe(2);
      expect(Exact.of(1).divide(3).multiply(3).ceil().toNumber()).toBe(1);
      expect(Exact.of(0).ceil().toNumber()).toBe(0);
    });

    it('should accept scientific notation and reject invalid operations', () => {
      expect(Exact.of(1e-21).multiply(1e21).toNumber()).toBe(1);
      expect(Exact.of(Number.MIN_VALUE).toNumber()).toBe(Number.MIN_VALUE);
      expect(Exact.of(Number.MAX_VALUE).toNumber()).toBe(Number.MAX_VALUE);
      for (const value of [-1, NaN, Infinity]) expect(() => Exact.of(value)).toThrow();
      expect(() => Exact.of(1).divide(0)).toThrow();
    });
  });

  describe('purchase ratios', () => {
    const paper = { id: 'papier', name: 'Papier', category: 'inne', dimension: 'count', unit: 'rolka', isIngredient: false };
    const ratio = { amount: 1, unit: 'opakowanie', culinaryAmount: 8, culinaryUnit: 'rolka' };

    it('should require a complete local ratio to change between kinds of pieces', () => {
      expect(supplySchema.safeParse({ ...paper, purchaseUnit: 'opakowanie' }).success).toBe(false);
      expect(supplySchema.safeParse({ ...paper, purchase: ratio }).success).toBe(true);
      for (const change of [{ amount: 0 }, { amount: Infinity }, { unit: '' }, { unit: 'rolka' }, { culinaryAmount: -1 },
        { culinaryAmount: NaN }, { culinaryUnit: '' }, { culinaryUnit: 'szt.' }]) {
        expect(supplySchema.safeParse({ ...paper, purchase: { ...ratio, ...change } }).success).toBe(false);
      }
    });

    it('should preserve exact physical conversions even if an estimate would override them', () => {
      const sugar = { ...paper, name: 'Cukier', id: 'cukier', dimension: 'mass', unit: 'g' };
      expect(supplySchema.safeParse({ ...sugar, purchaseUnit: 'kg' }).success).toBe(true);
      const purchase = { amount: 1, unit: 'kg', culinaryAmount: 10, culinaryUnit: 'g' };
      expect(supplySchema.safeParse({ ...sugar, purchase }).success).toBe(false);
    });
  });
});
