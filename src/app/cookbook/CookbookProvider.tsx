'use client';

import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { Cookbook } from '@/model/cookbook';
import { cookbookRepository, LibraryEntry, libraryEntry } from '@/data/cookbookRepository';
import { importCookbook } from '@/data/cookbookExcel';

export async function sampleFile() {
  const response = await fetch((process.env.__NEXT_ROUTER_BASEPATH ?? '') + '/cookbook.xlsx');
  if (!response.ok) throw new Error('Nie można pobrać przykładowej książki');
  return response.arrayBuffer();
}

async function initialize() {
  const stored = cookbookRepository.load();
  if (stored) return stored;
  const sample = await importCookbook(await sampleFile());
  const current = cookbookRepository.load();
  if (current) return current;
  const entries = [libraryEntry(sample, 'sample')];
  cookbookRepository.save(entries);
  return entries;
}

const Context = createContext<{ book: Cookbook; available: boolean; entries: LibraryEntry[]; save: (entries: LibraryEntry[]) => void } | null>(null);

export function useCookbook() {
  const value = useContext(Context);
  if (!value) throw new Error('Brak aktywnej książki');
  return value;
}

export function CookbookScope({ book, children }: { book?: Cookbook; children: ReactNode }) {
  const library = useCookbook();
  const [empty] = useState(() => Cookbook.empty('Brak książki'));
  return <Context.Provider value={{ ...library, book: book ?? empty, available: !!book }}>
    {children}
  </Context.Provider>;
}

export function CookbookProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<LibraryEntry[]>();
  const [empty] = useState(() => Cookbook.empty('Brak książki'));
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    initialize().then(value => { if (active) setEntries(value); })
      .catch(reason => {
        if (active) {
          // Cruise snapshots and the import page remain accessible during recovery.
          setEntries([]);
          setError(String(reason));
        }
      });
    return () => { active = false; };
  }, []);

  function save(next: LibraryEntry[]) {
    const current = cookbookRepository.load() ?? [];
    if (!entries || current.length !== entries.length || current.some((entry, index) => {
      const expected = entries[index];
      return entry.book.cookbookId !== expected.book.cookbookId ||
        entry.cookbookHash !== expected.cookbookHash ||
        entry.source !== expected.source || entry.filename !== expected.filename;
    })) {
      throw new Error('Biblioteka się zmieniła. Odśwież stronę przed zapisem.');
    }
    cookbookRepository.save(next);
    setEntries(next);
    setError('');
  }
  if (!entries) return <p role="status" className="p-5">Wczytywanie biblioteki…</p>;
  const book = entries[0]?.book ?? empty;
  return <Context.Provider value={{ book, available: entries.length > 0, entries, save }}>
    {error && <p role="alert" className="p-4 break-words">Nie udało się otworzyć biblioteki. {error} Spróbuj ponownie po odświeżeniu strony.</p>}
    {children}
  </Context.Provider>;
}
