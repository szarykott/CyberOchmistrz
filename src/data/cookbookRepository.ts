import { z } from 'zod';
import { Cookbook } from '../model/cookbook';

const legacyKey = 'cyber-ochmistrz-cookbook';
const singleKey = legacyKey + '-v2';
const libraryKey = legacyKey + '-library-v1';

const storedEntry = z.object({
  book: z.unknown().transform(value => new Cookbook(value)),
  cookbookHash: z.string(),
  source: z.enum(['sample', 'local', 'migrated']),
  filename: z.string().optional(),
  updateMode: z.literal('manual')
}).refine(entry => entry.cookbookHash === entry.book.cookbookHash, 'Niezgodna treść książki');

export type LibraryEntry = z.infer<typeof storedEntry>;

export function libraryEntry(book: Cookbook, source: LibraryEntry['source'], filename?: string): LibraryEntry {
  return { book, source, filename, cookbookHash: book.cookbookHash, updateMode: 'manual' };
}

type LibraryStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function save(entries: LibraryEntry[], storage: LibraryStorage = window.localStorage) {
  storage.setItem(libraryKey, JSON.stringify(entries));
}

export const cookbookRepository = {
  load(storage: LibraryStorage = window.localStorage): LibraryEntry[] | null {
    const raw = storage.getItem(libraryKey);
    if (raw !== null) return storedEntry.array().parse(JSON.parse(raw));

    const previous = storage.getItem(singleKey);
    if (previous === null) return null;
    const entries = [libraryEntry(new Cookbook(JSON.parse(previous)), 'migrated')];
    save(entries, storage);
    if (storage.getItem(libraryKey) !== JSON.stringify(entries)) {
      throw new Error('Nie udało się potwierdzić zapisu biblioteki.');
    }
    storage.removeItem(singleKey);
    return entries;
  },

  legacy(storage: Pick<Storage, 'getItem'> = window.localStorage) {
    return storage.getItem(legacyKey);
  },

  save
};
