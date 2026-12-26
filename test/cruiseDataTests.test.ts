import { Cruise } from '../src/model/cruise';
import { cruiseRepository, restoreCruise } from '../src/data/cruiseRepository';
import { setupCruises, clearCruises, getStoredCruises, localStorageMock, makeCrewMembers } from './cruiseTestHarness';

describe('cruiseRepository', () => {
  // createNew auto-generates id/dates; spread overrides pin a deterministic ID.
  const makeCruise = (overrides?: Partial<Omit<ReturnType<Cruise['toJSON']>, 'days'>> & { days?: Cruise['mealPlan']['days'] }): Cruise => {
    const base = Cruise.createNew(
      overrides?.name ?? 'Test Cruise',
      overrides?.days?.length ?? 3,
      overrides?.crewMembers?.slice() ?? makeCrewMembers(2),
      overrides?.days?.slice(),
      overrides?.additionalSupplies?.slice(),
      '2030-06-01');
    return restoreCruise({ ...base.toJSON(), id: overrides?.id ?? 'test-cruise-1',
      dateCreated: overrides?.dateCreated ?? base.dateCreated, dateModified: overrides?.dateModified ?? base.dateModified });
  };

  const expectCruisesStored = (expectedCruises: Cruise[]) => {
    expect(localStorageMock.setItem).toHaveBeenCalledWith(
      'cyber-ochmistrz-cruises-v2',
      JSON.stringify(expectedCruises)
    );
  };

  beforeEach(() => {
    jest.clearAllMocks();
    clearCruises();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('createNewCruise', () => {
    it('should create a new cruise with correct properties', () => {
      const crew = makeCrewMembers(4);
      const cruise = Cruise.createNew('Test Cruise', 5, crew);

      expect(cruise.toJSON()).toEqual(expect.objectContaining({
        name: 'Test Cruise',
        crewMembers: crew,
      }));
      expect(cruise.id).toBeDefined();
      expect(cruise.dateCreated).toBeDefined();
      expect(cruise.dateModified).toBeDefined();
      expect(cruise.mealPlan.days).toHaveLength(5);
      expect(cruise.mealPlan.days[0]).toEqual(expect.objectContaining({ dayNumber: 1, recipes: [] }));
      expect(cruise.mealPlan.days[4].dayNumber).toBe(5);
    });

    it('should reject predefined days when their count differs from the duration', () => {
      expect(() => Cruise.createNew('Invalid', 2, [], [{ dayNumber: 1, recipes: [] }])).toThrow();
    });
  });

  describe('saveCruise', () => {
    it('should save a new cruise to localStorage', async () => {
      const cruise = makeCruise({
        days: [
          { dayNumber: 1, recipes: [] },
          { dayNumber: 2, recipes: [] },
          { dayNumber: 3, recipes: [] },
        ],
      });

      await cruiseRepository.save(cruise);

      expectCruisesStored([cruise]);
    });

    it('should update an existing cruise and modify dateModified', async () => {
      // Fake timers so dateModified provably advances between create and update
      // (both calls would otherwise land in the same millisecond).
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2030-06-01T00:00:00.000Z'));

      const initialCruise = Cruise.createNew('Original Name', 3, makeCrewMembers(2), undefined, undefined, '2030-06-01');
      setupCruises([initialCruise]);

      jest.setSystemTime(new Date('2030-06-01T00:00:01.000Z')); // +1s
      const updatedCruise = initialCruise.rename('Updated Name');
      await cruiseRepository.save(updatedCruise);

      const stored = getStoredCruises();

      expect(stored).toHaveLength(1);
      expect(stored[0].name).toBe('Updated Name');
      expect(stored[0].dateModified).not.toBe(initialCruise.dateModified);
      expect(new Date(stored[0].dateModified).getTime()).toBeGreaterThan(new Date(initialCruise.dateModified).getTime());
    });
  });

  describe('deleteCruise', () => {
    it('should delete a cruise from localStorage', async () => {
      const cruise1 = makeCruise();
      const cruise2 = makeCruise({ id: 'test-cruise-2', name: 'Cruise 2', dateCreated: '2023-01-02T00:00:00.000Z', dateModified: '2023-01-02T00:00:00.000Z', crewMembers: makeCrewMembers(3) });
      setupCruises([cruise1, cruise2]);

      await cruiseRepository.delete('test-cruise-1');

      expectCruisesStored([cruise2]);
    });

    it('should do nothing if cruise to delete does not exist', async () => {
      const cruise = makeCruise();
      setupCruises([cruise]);

      await cruiseRepository.delete('nonexistent-id');

      expectCruisesStored([cruise]);
    });
  });

  describe('getCruises', () => {
    it('should return empty array when no cruises in localStorage', async () => {
      localStorageMock.getItem.mockReturnValue(null);

      expect(await cruiseRepository.getAll()).toEqual([]);
    });

    it('should return cruises from localStorage', async () => {
      const cruise = makeCruise();
      localStorageMock.getItem.mockReturnValue(JSON.stringify([cruise]));

      expect(await cruiseRepository.getAll()).toEqual([cruise]);
    });
  });

  describe('getCruiseById', () => {
    it('should return the cruise with the given id', async () => {
      const cruise1 = makeCruise();
      const cruise2 = makeCruise({ id: 'test-cruise-2', name: 'Cruise 2', dateCreated: '2023-01-02T00:00:00.000Z', dateModified: '2023-01-02T00:00:00.000Z', crewMembers: makeCrewMembers(3) });
      localStorageMock.getItem.mockReturnValue(JSON.stringify([cruise1, cruise2]));

      const restored = await cruiseRepository.getById('test-cruise-2');
      expect(restored).toBeInstanceOf(Cruise);
      expect(restored).toEqual(cruise2);
    });

    it('should return undefined if cruise not found', async () => {
      const cruise = makeCruise();
      localStorageMock.getItem.mockReturnValue(JSON.stringify([cruise]));

      expect(await cruiseRepository.getById('nonexistent')).toBeUndefined();
    });
  });

  it('should avoid storage access when window is unavailable', async () => {
    const cruise = makeCruise();
    const originalWindow = global.window;
    try {
      Object.defineProperty(global, 'window', { value: undefined });
      expect(await cruiseRepository.getAll()).toEqual([]);
      expect(await cruiseRepository.getById(cruise.id)).toBeUndefined();
      await cruiseRepository.save(cruise);
      await cruiseRepository.delete(cruise.id);
      expect(localStorageMock.getItem).not.toHaveBeenCalled();
      expect(localStorageMock.setItem).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(global, 'window', { value: originalWindow });
    }
  });
});
