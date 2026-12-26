'use client';

import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { Cookbook, normalizeName } from '@/model/cookbook';
import { SupplyCatalog } from '@/model/cookbook/supply';
import { Cruise } from '@/model/cruise';
import { cookbookRepository } from '@/data/cookbookRepository';
import { cruiseRepository } from '@/data/cruiseRepository';
import { importCookbook } from '@/data/cookbookExcel';

export async function loadSample() {
  const response = await fetch((process.env.__NEXT_ROUTER_BASEPATH ?? '') + '/cookbook.xlsx');
  if (!response.ok) throw new Error('Nie można pobrać przykładowej książki');
  return importCookbook(await response.arrayBuffer());
}

function missingProduct(catalog: SupplyCatalog, id: string) {
  const name = window.prompt('Brakuje produktu ' + id + '. Podaj nazwę zamiennika z przykładowej książki:');
  const match = name && catalog.all.find(item => normalizeName(item.name) === normalizeName(name));
  if (!match) throw new Error('Nie przypisano produktu: ' + id);
  return match.id;
}

function incomplete(cruise: Cruise) {
  return [...cruise.productUsage().keys()].some(id => !cruise.catalog.getById(id));
}

export async function migrateImportedCruise(cruise: Cruise) {
  if (!incomplete(cruise)) return cruise;
  const { catalog } = await loadSample();
  return cruise.captureSupplies(catalog, id => missingProduct(catalog, id));
}

async function initialize() {
  const stored = cookbookRepository.load();
  const migrate = (await cruiseRepository.getAll()).some(incomplete);
  const sample = !stored || migrate ? await loadSample() : undefined;
  if (migrate && sample) cruiseRepository.migrate(sample.catalog, id => missingProduct(sample.catalog, id));
  if (stored) return stored;
  const current = cookbookRepository.load();
  if (current) return current;
  cookbookRepository.save(sample!);
  return sample!;
}

const Context = createContext<{ book: Cookbook; save: (book: Cookbook) => void } | null>(null);

export function useCookbook() {
  const value = useContext(Context);
  if (!value) throw new Error('Brak aktywnej książki');
  return value;
}

export function CookbookProvider({ children }: { children: ReactNode }) {
  const [book, setBook] = useState<Cookbook>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    initialize().then(value => { if (active) setBook(value); })
      .catch(reason => { if (active) setError(String(reason)); });
    return () => { active = false; };
  }, []);

  function save(next: Cookbook) {
    cookbookRepository.save(next);
    setBook(next);
  }
  if (error) return <main className="p-5">
    <p role="alert">Nie udało się otworzyć książki lub rejsów. {error}</p>
    <button className="btn-secondary" onClick={() => location.reload()}>Spróbuj ponownie</button>
  </main>;
  if (!book) return <p role="status" className="p-5">Wczytywanie książki…</p>;
  return <Context.Provider value={{ book, save }}>{children}</Context.Provider>;
}
