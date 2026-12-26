'use client';

import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { Cookbook } from '@/model/cookbook';
import { cookbookRepository } from '@/data/cookbookRepository';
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
  cookbookRepository.save(sample);
  return sample;
}

const Context = createContext<{ book: Cookbook; available: boolean; save: (book: Cookbook) => void } | null>(null);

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
      .catch(reason => {
        if (active) {
          // Cruise snapshots and the import page remain accessible during recovery.
          setBook(Cookbook.empty('Brak aktywnej książki'));
          setError(String(reason));
        }
      });
    return () => { active = false; };
  }, []);

  function save(next: Cookbook) {
    cookbookRepository.save(next);
    setBook(next);
    setError('');
  }
  if (!book) return <p role="status" className="p-5">Wczytywanie książki…</p>;
  return <Context.Provider value={{ book, available: !error, save }}>
    {error && <p role="alert" className="p-4 break-words">Nie udało się otworzyć książki. {error} Wczytaj plik w zakładce „Książka kucharska”.</p>}
    {children}
  </Context.Provider>;
}
