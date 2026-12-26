import { useCookbook } from '@/app/cookbook/CookbookProvider';
import { SupplyCatalog } from '@/model/cookbook/supply';
import { createContext, ReactNode, useContext, useEffect, useState, useRef } from 'react';
import { Cruise } from '@/model/cruise';
import { cruiseRepository } from '@/data/cruiseRepository';

type CruiseContextValue = {
  cruise: Cruise,
  setCruise: (update: (cruise: Cruise) => Cruise) => Promise<void>
}

type CruiseProviderProps = {
  cruiseId: string,
  children: ReactNode
}

const CruiseContext = createContext<CruiseContextValue>(null!);

export function CruiseProvider({ cruiseId, children }: CruiseProviderProps) {
  const { book: { catalog: supplyCatalog } } = useCookbook();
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
      found = found.captureSupplies(supplyCatalog);
      currentCruise.current = found;
      setCruiseState(found);
    }).catch(() => {
      if (active) setLoadError('Nie udało się wczytać rejsu');
    });
    return () => { active = false; };
  }, [cruiseId, supplyCatalog]);

  const setCruise: CruiseContextValue['setCruise'] = (update) => {
    const saved = saveQueue.current.then(async () => {
      const current = currentCruise.current!;
      let next = update(current);
      if (next === current) return;
      const usage = current.productUsage();
      for (const [id, count] of next.productUsage()) {
        if (count <= (usage.get(id) ?? 0)) continue;
        const old = current.catalog.getById(id);
        const incoming = supplyCatalog.getById(id);
        if (!old || !incoming || JSON.stringify(old.toData()) === JSON.stringify(incoming.toData())) continue;
        const message = `Produkt „${incoming.name}” różni się od kopii w rejsie „${old.name}”.`;
        if (old.unit !== incoming.unit) {
          if (!window.confirm(`${message} Użyć jednostki „${old.unit}” zamiast „${incoming.unit}” bez przeliczania ilości?`)) {
            throw new Error('Anulowano zmianę jednostki');
          }
        } else window.alert(message + ' Zachowano dane rejsu.');
      }
      next = next.captureSupplies(supplyCatalog);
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

  const value: CruiseContextValue = {cruise, setCruise};

  return (
  <CruiseContext.Provider value={value}>
    {saveError && <p role="alert" className="error-text">{saveError}</p>}
    {children}
  </CruiseContext.Provider>)
}

export function useCruise(): CruiseContextValue {
  const context = useContext(CruiseContext);
  if (context === null) {
    throw new Error('useCruise must be used within CruiseProvider');
  }
  return context;
}

export function useAvailableSupplies() {
  const { book: { catalog: supplyCatalog } } = useCookbook();
  const local = useContext(CruiseContext)?.cruise.catalog;
  if (!local) return supplyCatalog;
  return new SupplyCatalog([
    ...local.all.map(item => item.toData()),
    ...supplyCatalog.all.filter(item => !local.getById(item.id)).map(item => item.toData())
  ]);
}
