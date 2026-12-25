/** @jest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CookbookProvider } from '../src/app/cookbook/CookbookProvider';
import CookbookPage from '../src/app/cookbook/page';
import { Cookbook } from '../src/model/cookbook';
import { cookbookRepository } from '../src/data/cookbookRepository';
import { importCookbook } from '../src/data/cookbookExcel';

jest.mock('../src/data/cookbookExcel', () => ({ importCookbook: jest.fn() }));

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
});
