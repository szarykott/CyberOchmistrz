/** @jest-environment jsdom */
import { TextEncoder } from 'node:util';
Object.assign(globalThis, { TextEncoder });
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CookbookProvider } from '../src/app/cookbook/CookbookProvider';
import CookbookPage from '../src/app/cookbook/page';
import { Cookbook } from '../src/model/cookbook';
import { cookbookRepository, libraryEntry } from '../src/data/cookbookRepository';
import { importCookbook, independentCopy } from '../src/data/cookbookExcel';

jest.mock('../src/data/cookbookExcel', () => ({ importCookbook: jest.fn(), independentCopy: jest.fn() }));

describe('cookbook UI', () => {
  const seed = (book: Cookbook) => cookbookRepository.save([libraryEntry(book, 'migrated')]);
  const page = <CookbookProvider><CookbookPage /></CookbookProvider>;
  const fetchBefore = global.fetch;

  beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) });
    jest.mocked(importCookbook).mockResolvedValue(Cookbook.empty('Przykład'));
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    global.fetch = fetchBefore;
    jest.restoreAllMocks();
  });

  describe('initialization', () => {
    it('should retry migration after quota failure and preserve identity across restarts', async () => {
      const key = 'cyber-ochmistrz-cookbook-v2';
      const original = Cookbook.empty('Moja');
      localStorage.setItem(key, JSON.stringify(original));
      jest.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error('quota'); });
      const first = render(page);
      expect((await screen.findByRole('alert')).textContent).toContain('quota');
      expect(localStorage.getItem(key)).toBe(JSON.stringify(original));
      first.unmount();
      render(page);
      await screen.findByText('Moja');
      expect(localStorage.getItem(key)).toBeNull();
      const restored = cookbookRepository.load()!;
      expect(restored).toHaveLength(1);
      expect(restored[0].book.cookbookId).toBe(original.cookbookId);
      expect(restored[0].cookbookHash).toBe(original.cookbookHash);
      expect(fetch).not.toHaveBeenCalled();
    });

    it('should keep an intentionally empty library after removal', async () => {
      seed(Cookbook.empty('Moja'));
      jest.spyOn(window, 'confirm').mockReturnValue(true);
      const first = render(page);
      fireEvent.click(await screen.findByText('Usuń z biblioteki'));
      await screen.findByText('Biblioteka jest pusta.');
      first.unmount();
      render(page);
      await screen.findByText('Biblioteka jest pusta.');
      expect(fetch).not.toHaveBeenCalled();
    });

    it('should install the sample once and preserve an empty user book', async () => {
      const first = render(page);
      await screen.findByText('Przykład');
      expect(cookbookRepository.load()?.[0].book.name).toBe('Przykład');
      first.unmount();
      seed(Cookbook.empty('Pusta'));
      render(page);
      await screen.findByText('Pusta');
      expect(fetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('replacement', () => {
    it('should keep the current book on cancel and quota failure', async () => {
      seed(Cookbook.empty('Pierwsza'));
      render(page);
      const restore = await screen.findByText('Przywróć przykładową książkę');
      fireEvent.click(restore);
      fireEvent.click(await screen.findByText('Anuluj'));
      expect(cookbookRepository.load()?.[0].book.name).toBe('Pierwsza');
      fireEvent.click(screen.getByText('Przywróć przykładową książkę'));
      jest.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error('quota'); });
      fireEvent.click(await screen.findByText('Dodaj do biblioteki'));
      expect((await screen.findByRole('alert')).textContent).toContain('quota');
      expect(cookbookRepository.load()?.[0].book.name).toBe('Pierwsza');
    });
  });

  describe('read-only workbook workflow', () => {
    const file = { name: 'Moja.xlsx', arrayBuffer: async () => new ArrayBuffer(0) };

    it('should keep separate books and reject an unrelated file during a targeted update', async () => {
      const first = Cookbook.empty('Pierwsza');
      seed(first);
      render(page);
      fireEvent.change(await screen.findByLabelText('Wczytaj kolejną wersję XLSX'), { target: { files: [file] } });
      expect((await screen.findByRole('alert')).textContent).toContain('inne ID');
      fireEvent.change(screen.getByLabelText('Importuj XLSX'), { target: { files: [file] } });
      fireEvent.click(await screen.findByText('Dodaj do biblioteki'));
      fireEvent.click(await screen.findByText('Wybierz do przeglądania'));
      await screen.findByText('Pierwsza');
      expect(cookbookRepository.load()?.map(entry => entry.book.name)).toEqual(['Pierwsza', 'Przykład']);
    });

    it('should offer the original sample and download independent copies without replacing the active book', async () => {
      seed(Cookbook.empty('Aktywna'));
      render(page);
      URL.createObjectURL = jest.fn(() => 'blob:test');
      URL.revokeObjectURL = jest.fn();
      const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      jest.mocked(independentCopy).mockResolvedValue(new ArrayBuffer(0));
      const input = await screen.findByLabelText('Utwórz niezależną kopię');
      const original = screen.getByRole('link', { name: /z zachowanym ID/ });
      expect(original.getAttribute('href')).toContain('/cookbook.xlsx');
      expect(screen.queryByText('Eksportuj XLSX')).toBeNull();
      expect(screen.queryByLabelText('Tryb scalania')).toBeNull();
      fireEvent.change(input, { target: { files: [file] } });
      await screen.findByText('Aktywna');
      expect(click).toHaveBeenCalled();
      expect(independentCopy).toHaveBeenCalled();
      expect(cookbookRepository.load()?.[0].book.name).toBe('Aktywna');
    });

    it('should surface all invalid locations without prompting for substitutes or saving', async () => {
      seed(Cookbook.empty('Aktywna'));
      render(page);
      const input = await screen.findByLabelText('Importuj XLSX');
      jest.mocked(importCookbook).mockRejectedValueOnce(new Error('Produkty!G2\nPlacek!A11'));
      fireEvent.change(input, { target: { files: [file] } });
      expect((await screen.findByRole('alert')).textContent).toBe('Produkty!G2\nPlacek!A11');
      expect(screen.queryByRole('combobox')).toBeNull();
      expect(cookbookRepository.load()?.[0].book.name).toBe('Aktywna');
    });

    it('should let the user confirm similar names while keeping both entries', async () => {
      const current = Cookbook.empty('Aktywna');
      seed(current);
      render(page);
      const supplies = ['Jabłka', 'jablka'].map(name => ({
        name, id: name.toLowerCase(), isIngredient: false, category: 'owoce', unit: 'kg', dimension: 'mass'
      }));
      const incoming = new Cookbook({ ...current.toJSON(), name: 'Nowa', supplies });
      jest.mocked(importCookbook).mockResolvedValueOnce(incoming);
      fireEvent.change(await screen.findByLabelText('Importuj XLSX'), { target: { files: [file] } });
      expect(await screen.findByText(/Podobne nazwy produktów/)).toBeTruthy();
      expect(screen.getByText('Wariant pisowni')).toBeTruthy();
      fireEvent.click(screen.getByText('Zastąp książkę w bibliotece'));
      expect(cookbookRepository.load()?.[0].book.catalog.all.map(item => item.name)).toEqual(['Jabłka', 'jablka']);
      await screen.findByLabelText('Importuj XLSX');
    });

    it('should keep recovery and the rest of the app available after a failed sample fetch', async () => {
      jest.mocked(fetch).mockRejectedValueOnce(new Error('offline'));
      render(<CookbookProvider><p>Plan rejsu</p><CookbookPage /></CookbookProvider>);
      expect((await screen.findByRole('alert')).textContent).toContain('offline');
      expect(screen.getByText('Plan rejsu')).toBeTruthy();
      fireEvent.change(screen.getByLabelText('Importuj XLSX'), { target: { files: [file] } });
      fireEvent.click(await screen.findByText('Dodaj do biblioteki'));
      await screen.findByLabelText('Importuj XLSX');
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });
});
