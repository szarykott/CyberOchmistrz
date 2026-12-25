/** @jest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CookbookProvider } from '../src/app/cookbook/CookbookProvider';
import CookbookPage from '../src/app/cookbook/page';
import { Cookbook } from '../src/model/cookbook';
import { cookbookRepository } from '../src/data/cookbookRepository';
import { importCookbook, exportCookbook } from '../src/data/cookbookExcel';

jest.mock('../src/data/cookbookExcel', () => ({ importCookbook: jest.fn(), exportCookbook: jest.fn() }));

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

  describe('merge', () => {
    it('should download the merged files without replacing the active book', async () => {
      cookbookRepository.save(Cookbook.empty('Aktywna'));
      render(page);
      fireEvent.change(await screen.findByLabelText('Tryb scalania'), { target: { value: 'files' } });
      const file = { arrayBuffer: async () => new ArrayBuffer(0) };
      for (const label of ['Pierwszy plik', 'Dołączany plik']) {
        fireEvent.change(screen.getByLabelText(label), { target: { files: [file] } });
      }
      fireEvent.click(screen.getByText('Porównaj książki'));
      fireEvent.change(await screen.findByLabelText('Nazwa wyniku'), { target: { value: 'Wynik' } });
      URL.createObjectURL = jest.fn(() => 'blob:test');
      URL.revokeObjectURL = jest.fn();
      const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      fireEvent.click(screen.getByText('Pobierz wynik XLSX'));
      await screen.findByText('Porównaj książki');
      expect(click).toHaveBeenCalled();
      expect(jest.mocked(exportCookbook).mock.calls[0][0].name).toBe('Wynik');
      expect(cookbookRepository.load()?.name).toBe('Aktywna');
    });
  });
});
