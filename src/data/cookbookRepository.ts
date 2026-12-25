import { Cookbook } from '../model/cookbook';

const key = 'cyber-ochmistrz-cookbook';

export const cookbookRepository = {
  load(storage: Pick<Storage, 'getItem'> = window.localStorage): Cookbook | null {
    const raw = storage.getItem(key);
    return raw === null ? null : new Cookbook(JSON.parse(raw));
  },

  save(book: Cookbook, storage: Pick<Storage, 'setItem'> = window.localStorage) {
    storage.setItem(key, JSON.stringify(book));
  }
};
