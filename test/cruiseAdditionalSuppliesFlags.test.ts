import { Cruise, CruiseSupply } from '../src/model/cruise';
import { makeCrewMembers, makeTestBook } from './cruiseTestHarness';

describe('cruiseAdditionalSuppliesFlags', () => {
  const book = makeTestBook([], ['woda_butelkowana', 'papier_toaletowy', 'mydło', 'water',
    'worki_na_śmieci_120l', 'worki_na_śmieci_30l', 'płyn_do_naczyń', 'ręcznik_papierowy',
    'herbata', 'kawa', 'zapalniczka', 'unknown-supply']);
  const supply = (id: string, amount: number, perPerson: boolean, perDay: boolean) =>
    expect.objectContaining({ id, amount, isPerPerson: perPerson, isPerDay: perDay });

  const findSupply = (supplies: readonly CruiseSupply[], id: string, perPerson: boolean, perDay: boolean) =>
    supplies.find(s => s.id === id && s.isPerPerson === perPerson && s.isPerDay === perDay);

  const setupTestCruise = (opts?: { id?: string; supplies?: CruiseSupply[]; length?: number; crew?: number }): Cruise => {
    const cruise = Cruise.createNew(
      opts?.id ?? 'test-cruise',
      opts?.length ?? 7,
      makeCrewMembers(opts?.crew ?? 4),
      undefined,
      opts?.supplies, undefined, book
    );

    return cruise;
  };

  describe('multiple entries for same supply with different flags', () => {
    it('should allow multiple entries for same supply with different flag combinations', () => {
      let cruise = setupTestCruise();

      cruise = cruise.updateSupplies(supplies => supplies.upsert({ id: 'woda_butelkowana', amount: 10, isPerPerson: false, isPerDay: false }), book)
        .updateSupplies(supplies => supplies.upsert({ id: 'woda_butelkowana', amount: 2, isPerPerson: true, isPerDay: false }), book)
        .updateSupplies(supplies => supplies.upsert({ id: 'woda_butelkowana', amount: 1, isPerPerson: false, isPerDay: true }), book)
        .updateSupplies(supplies => supplies.upsert({ id: 'woda_butelkowana', amount: 3, isPerPerson: true, isPerDay: true }), book);

      expect(cruise.supplies.entries).toHaveLength(4);
      expect(cruise.supplies.entries).toEqual(expect.arrayContaining([
        supply('woda_butelkowana', 10, false, false),
        supply('woda_butelkowana', 2,  true,  false),
        supply('woda_butelkowana', 1,  false, true),
        supply('woda_butelkowana', 3,  true,  true),
      ]));
    });

    it('should update only the correct entry when adding with same flags', () => {
      let cruise = setupTestCruise({
        supplies: [
          { id: 'woda_butelkowana', amount: 10, isPerPerson: false, isPerDay: false },
          { id: 'woda_butelkowana', amount: 2, isPerPerson: true, isPerDay: false },
        ],
      });

      cruise = cruise.updateSupplies(supplies => supplies.upsert({ id: 'woda_butelkowana', amount: 5, isPerPerson: true, isPerDay: false }), book);

      expect(cruise.supplies.entries).toHaveLength(2);
      expect(findSupply(cruise.supplies.entries, 'woda_butelkowana', false, false)?.amount).toBe(10);
      // overwrite semantics: per-person entry (2) replaced by upsert of 5
      expect(findSupply(cruise.supplies.entries, 'woda_butelkowana', true, false)?.amount).toBe(5);
    });
  });

  describe('updateAdditionalSupplyAmount with flags', () => {
    it('should update only the specific entry identified by id and flags', () => {
      let cruise = setupTestCruise({
        supplies: [
          { id: 'papier_toaletowy', amount: 5, isPerPerson: false, isPerDay: false },
          { id: 'papier_toaletowy', amount: 2, isPerPerson: true, isPerDay: false },
          { id: 'papier_toaletowy', amount: 1, isPerPerson: false, isPerDay: true },
        ],
      });

      cruise = cruise.updateSupplies(supplies => supplies.upsert({ id: 'papier_toaletowy', amount: 1, isPerPerson: false, isPerDay: true }), book);

      expect(cruise.supplies.entries).toHaveLength(3);
      expect(findSupply(cruise.supplies.entries, 'papier_toaletowy', false, false)?.amount).toBe(5);
      expect(findSupply(cruise.supplies.entries, 'papier_toaletowy', true, false)?.amount).toBe(2);
      // overwrite semantics: per-day entry (1) replaced by upsert of 1
      expect(findSupply(cruise.supplies.entries, 'papier_toaletowy', false, true)?.amount).toBe(1);
    });

    it('should add new entry if no entry matches the id and flags combination', () => {
      let cruise = setupTestCruise({
        supplies: [{ id: 'papier_toaletowy', amount: 5, isPerPerson: false, isPerDay: false }],
      });

      cruise = cruise.updateSupplies(supplies => supplies.upsert({ id: 'papier_toaletowy', amount: 10, isPerPerson: true, isPerDay: false }), book);

      expect(cruise.supplies.entries).toHaveLength(2);
      expect(cruise.supplies.entries).toEqual(expect.arrayContaining([
        supply('papier_toaletowy', 5,  false, false),
        supply('papier_toaletowy', 10, true,  false),
      ]));
    });
  });

  describe('removeAdditionalSupplyFromCruise with flags', () => {
    it('should remove only the specific entry identified by id and flags', () => {
      let cruise = setupTestCruise({
        supplies: [
          { id: 'mydło', amount: 4, isPerPerson: false, isPerDay: false },
          { id: 'mydło', amount: 1, isPerPerson: true, isPerDay: false },
          { id: 'mydło', amount: 2, isPerPerson: false, isPerDay: true },
          { id: 'woda_butelkowana', amount: 10, isPerPerson: false, isPerDay: false },
        ],
      });

      cruise = cruise.updateSupplies(supplies => supplies.remove('mydło', false, true));

      expect(cruise.supplies.entries).toHaveLength(3);
      expect(findSupply(cruise.supplies.entries, 'mydło', false, false)).toBeDefined();
      expect(findSupply(cruise.supplies.entries, 'mydło', true, false)).toBeDefined();
      expect(findSupply(cruise.supplies.entries, 'mydło', false, true)).toBeUndefined();
      expect(findSupply(cruise.supplies.entries, 'woda_butelkowana', false, false)).toBeDefined();
    });

    it('should do nothing if no entry matches the id and flags combination', () => {
      let cruise = setupTestCruise({
        supplies: [{ id: 'mydło', amount: 4, isPerPerson: false, isPerDay: false }],
      });

      cruise = cruise.updateSupplies(supplies => supplies.remove('mydło', true, false));

      expect(cruise.supplies.entries).toHaveLength(1);
      expect(cruise.supplies.entries[0]).toEqual(supply('mydło', 4, false, false));
    });
  });

  describe('edge cases', () => {
    it('should handle adding the same supply with same flags multiple times (should update)', () => {
      let cruise = setupTestCruise();

      cruise = cruise
        .updateSupplies(supplies => supplies.upsert({ id: 'woda_butelkowana', amount: 10, isPerPerson: false, isPerDay: false }), book)
        .updateSupplies(supplies => supplies.upsert({ id: 'woda_butelkowana', amount: 15, isPerPerson: false, isPerDay: false }), book);

      expect(cruise.supplies.entries).toHaveLength(1);
      // overwrite semantics: second upsert (15) replaces the first (10)
      expect(cruise.supplies.entries[0]).toEqual(supply('woda_butelkowana', 15, false, false));
    });

    it('should correctly manage complex scenarios with multiple supplies and flag combinations', () => {
      let cruise = setupTestCruise({ id: 'complex-test-cruise', length: 10, crew: 5 });

      cruise = cruise
        .updateSupplies(supplies => supplies.upsert({ id: 'woda_butelkowana', amount: 20, isPerPerson: false, isPerDay: false }), book)
        .updateSupplies(supplies => supplies.upsert({ id: 'woda_butelkowana', amount: 2, isPerPerson: true, isPerDay: false }), book)
        .updateSupplies(supplies => supplies.upsert({ id: 'papier_toaletowy', amount: 5, isPerPerson: false, isPerDay: true }), book)
        .updateSupplies(supplies => supplies.upsert({ id: 'mydło', amount: 3, isPerPerson: false, isPerDay: false }), book)
        .updateSupplies(supplies => supplies.upsert({ id: 'mydło', amount: 1, isPerPerson: true, isPerDay: true }), book)
        .updateSupplies(supplies => supplies.upsert({ id: 'woda_butelkowana', amount: 25, isPerPerson: false, isPerDay: false }), book)
        .updateSupplies(supplies => supplies.upsert({ id: 'papier_toaletowy', amount: 7, isPerPerson: false, isPerDay: true }), book)
        .updateSupplies(supplies => supplies.remove('woda_butelkowana', true, false))
        .updateSupplies(supplies => supplies.remove('mydło', true, true));

      expect(cruise.supplies.entries).toHaveLength(3);
      expect(findSupply(cruise.supplies.entries, 'woda_butelkowana', false, false)?.amount).toBe(25);
      expect(findSupply(cruise.supplies.entries, 'papier_toaletowy', false, true)?.amount).toBe(7);
      expect(findSupply(cruise.supplies.entries, 'mydło', false, false)?.amount).toBe(3);
      expect(findSupply(cruise.supplies.entries, 'woda_butelkowana', true, false)).toBeUndefined();
      expect(findSupply(cruise.supplies.entries, 'mydło', true, true)).toBeUndefined();
    });
  });
});
