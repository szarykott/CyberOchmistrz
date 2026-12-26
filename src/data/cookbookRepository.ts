import { Cookbook } from '../model/cookbook';

const legacyKey = 'cyber-ochmistrz-cookbook';
const key = legacyKey + '-v2';

export const cookbookRepository = {
  load(storage: Pick<Storage, 'getItem'> = window.localStorage): Cookbook | null {
    const raw = storage.getItem(key);
    return raw === null ? null : new Cookbook(JSON.parse(raw));
  },

  legacy(storage: Pick<Storage, 'getItem'> = window.localStorage) {
    return storage.getItem(legacyKey);
  },

  save(book: Cookbook, storage: Pick<Storage, 'setItem'> = window.localStorage) {
    storage.setItem(key, JSON.stringify(book));
  }
};
