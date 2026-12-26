/** @jest-environment jsdom */
import { TextEncoder } from 'node:util';
Object.assign(globalThis, { TextEncoder });
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CookbookProvider } from '../src/app/cookbook/CookbookProvider';
import CookbookPage from '../src/app/cookbook/page';
import { Cookbook } from '../src/model/cookbook';
import { cookbookRepository } from '../src/data/cookbookRepository';
import { importCookbook, independentCopy } from '../src/data/cookbookExcel';

jest.mock('../src/data/cookbookExcel', () => ({ importCookbook: jest.fn(), independentCopy: jest.fn() }));

describe('cookbook UI', () => {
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
    it('should install the sample once and preserve an empty user book', async () => {
      const first = render(page);
      await screen.findByText('Przykład');
      expect(cookbookRepository.load()?.name).toBe('Przykład');
      first.unmount();
      cookbookRepository.save(Cookbook.empty('Pusta'));
      render(page);
      await screen.findByText('Pusta');
      expect(fetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('replacement', () => {
    it('should keep the current book on cancel and quota failure', async () => {
      cookbookRepository.save(Cookbook.empty('Pierwsza'));
      render(page);
      const restore = await screen.findByText('Przywróć przykładową książkę');
      fireEvent.click(restore);
      fireEvent.click(await screen.findByText('Anuluj'));
      expect(cookbookRepository.load()?.name).toBe('Pierwsza');
      fireEvent.click(screen.getByText('Przywróć przykładową książkę'));
      jest.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error('quota'); });
      fireEvent.click(await screen.findByText('Zastąp aktywną książkę'));
      expect((await screen.findByRole('alert')).textContent).toContain('quota');
      expect(cookbookRepository.load()?.name).toBe('Pierwsza');
    });
  });

  describe('read-only workbook workflow', () => {
    const file = { name: 'Moja.xlsx', arrayBuffer: async () => new ArrayBuffer(0) };

    it('should offer the original sample and download independent copies without replacing the active book', async () => {
      cookbookRepository.save(Cookbook.empty('Aktywna'));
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
      expect(cookbookRepository.load()?.name).toBe('Aktywna');
    });

    it('should surface all invalid locations without prompting for substitutes or saving', async () => {
      cookbookRepository.save(Cookbook.empty('Aktywna'));
      render(page);
      const input = await screen.findByLabelText('Importuj XLSX');
      jest.mocked(importCookbook).mockRejectedValueOnce(new Error('Produkty!G2\nPlacek!A11'));
      fireEvent.change(input, { target: { files: [file] } });
      expect((await screen.findByRole('alert')).textContent).toBe('Produkty!G2\nPlacek!A11');
      expect(screen.queryByRole('combobox')).toBeNull();
      expect(cookbookRepository.load()?.name).toBe('Aktywna');
    });

    it('should let the user confirm similar names while keeping both entries', async () => {
      const current = Cookbook.empty('Aktywna');
      cookbookRepository.save(current);
      render(page);
      const supplies = ['Jabłka', 'jablka'].map(name => ({
        name, id: name.toLowerCase(), isIngredient: false, category: 'owoce', unit: 'kg', dimension: 'mass'
      }));
      const incoming = new Cookbook({ ...current.toJSON(), name: 'Nowa', supplies });
      jest.mocked(importCookbook).mockResolvedValueOnce(incoming);
      fireEvent.change(await screen.findByLabelText('Importuj XLSX'), { target: { files: [file] } });
      expect(await screen.findByText(/Podobne nazwy produktów/)).toBeTruthy();
      expect(screen.getByText('Wariant pisowni')).toBeTruthy();
      fireEvent.click(screen.getByText('Zastąp aktywną książkę'));
      expect(cookbookRepository.load()?.catalog.all.map(item => item.name)).toEqual(['Jabłka', 'jablka']);
      await screen.findByLabelText('Importuj XLSX');
    });

    it('should keep recovery and the rest of the app available after a failed sample fetch', async () => {
      jest.mocked(fetch).mockRejectedValueOnce(new Error('offline'));
      render(<CookbookProvider><p>Plan rejsu</p><CookbookPage /></CookbookProvider>);
      expect((await screen.findByRole('alert')).textContent).toContain('offline');
      expect(screen.getByText('Plan rejsu')).toBeTruthy();
      fireEvent.change(screen.getByLabelText('Importuj XLSX'), { target: { files: [file] } });
      fireEvent.click(await screen.findByText('Zastąp aktywną książkę'));
      await screen.findByLabelText('Importuj XLSX');
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });
});
