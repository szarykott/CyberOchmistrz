import { CookbookScope, useCookbook } from '@/app/cookbook/CookbookProvider';

import { createContext, ReactNode, useContext, useEffect, useState, useRef } from 'react';
import { Cruise } from '@/model/cruise';
import { cruiseRepository } from '@/data/cruiseRepository';

type CruiseContextValue = {
  cruise: Cruise,
  selectBook: (id: string) => void,
  setCruise: (update: (cruise: Cruise) => Cruise) => Promise<void>
}

type CruiseProviderProps = {
  cruiseId: string,
  children: ReactNode
}

const CruiseContext = createContext<CruiseContextValue>(null!);

export function CruiseProvider({ cruiseId, children }: CruiseProviderProps) {

  const { entries } = useCookbook();
  const [selectedId, selectBook] = useState('');
  const [cruise, setCruiseState] = useState<Cruise>();
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const currentCruise = useRef<Cruise>(undefined);
  const saveQueue = useRef(Promise.resolve());

  useEffect(() => {
    let active = true;
    cruiseRepository.getById(cruiseId).then(found => {
      if (!active) return;
      if (!found) {
        setLoadError('Nie znaleziono rejsu');
        return;
      }

      currentCruise.current = found;
      setCruiseState(found);
    }).catch(() => {
      if (active) setLoadError('Nie udało się wczytać rejsu');
    });
    return () => { active = false; };
  }, [cruiseId]);

  const setCruise: CruiseContextValue['setCruise'] = (update) => {
    const saved = saveQueue.current.then(async () => {
      const current = currentCruise.current!;
      const next = update(current);
      if (next === current) return;
      await cruiseRepository.save(next);
      currentCruise.current = next;
      setCruiseState(next);
      setSaveError('');
    });
    saveQueue.current = saved.catch(() => setSaveError('Nie udało się zapisać zmian w rejsie'));
    return saved;
  };

  if (loadError) return <p role="alert" className="error-text">{loadError}</p>;
  if (!cruise) return <p role="status">Wczytywanie rejsu…</p>;

  const id = cruise.cookbookId ?? selectedId;
  const entry = !id && entries.length === 1 ? entries[0] : entries.find(item => item.book.cookbookId === id);

  return (
    <CruiseContext.Provider value={{ cruise, setCruise, selectBook }}>
      <CookbookScope book={entry?.book}>
        {saveError && <p role="alert" className="error-text">{saveError}</p>}
        {children}
      </CookbookScope>
    </CruiseContext.Provider>
  );
}

export function useCruise(): CruiseContextValue {
  const context = useContext(CruiseContext);
  if (context === null) {
    throw new Error('useCruise must be used within CruiseProvider');
  }
  return context;
}

export function useAvailableSupplies() {
  const { book, available } = useCookbook();
  const cruise = useCruise().cruise;
  const blocked = cruise.catalogError(available ? book : undefined);
  return { supplyCatalog: blocked ? cruise.catalog : book.catalog, blocked };
}
