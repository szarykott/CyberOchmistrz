'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Cookbook, findCandidates } from '@/model/cookbook';
import { importCookbook, independentCopy, migrateCookbook, migrateStoredCookbook } from '@/data/cookbookExcel';
import { createTemplate } from '@/data/cookbookTemplate';
import { cookbookRepository, libraryEntry, LibraryEntry } from '@/data/cookbookRepository';
import { sampleFile, useCookbook } from './CookbookProvider';

function download(data: ArrayBuffer, filename: string) {
  const blob = new Blob([data], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Give mobile browsers time to start reading the download.
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

function Summary({ book }: { book: Cookbook }) {
  return <div className="space-y-1 break-words">
    <h2 className="text-xl font-semibold">{book.name}</h2>
    <p>Autor: {book.author || '—'}</p>
    <p>Produkty: {book.catalog.all.length} · Przepisy: {book.recipies.length}</p>
    <p className="text-sm break-all">ID książki: {book.cookbookId}</p>
  </div>;
}

function Warnings({ book }: { book: Cookbook }) {
  const pairs = useMemo(() => book.catalog.all.flatMap((item, index, all) =>
    findCandidates(item, all.slice(index + 1)).map(candidate => ({ item, ...candidate }))), [book]);
  if (!pairs.length) return null;
  return <details>
    <summary className="py-2 cursor-pointer">Podobne nazwy produktów ({pairs.length})</summary>
    <p>Obie pozycje zostaną zachowane. Ewentualne poprawki wprowadź w Excelu.</p>
    <ul className="space-y-3 mt-2 break-words">
      {pairs.map(({ item, product, reason }) => <li key={JSON.stringify([item.id, product.id])}>
        <strong>{reason}</strong>
        <div>{item.name} ({item.category}, {item.unit})</div>
        <div>{product.name} ({product.category}, {product.unit})</div>
      </li>)}
    </ul>
  </details>;
}

function WorkbookInput({ label, select }: { label: string; select: (file: File) => void }) {
  return <label className="block font-semibold">{label}
    <input type="file" accept=".xlsx" className="input-field mt-2 max-w-full" onChange={event => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (file) select(file);
    }}/>
  </label>;
}

function sourceName(entry: LibraryEntry) {
  if (entry.source === 'sample') return 'Wbudowany przykład';
  if (entry.source === 'migrated') return 'Książka przeniesiona z tego urządzenia';
  return 'Lokalny XLSX — ' + entry.filename;
}

export default function CookbookPage() {
  const { entries, save } = useCookbook();
  const [preview, setPreview] = useState<LibraryEntry>();
  const existing = entries.find(entry => entry.book.cookbookId === preview?.book.cookbookId);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [legacy, setLegacy] = useState<string | null>(null);
  useEffect(() => {
    try { setLegacy(cookbookRepository.legacy()); }
    catch (reason) { setError(String(reason)); }
  }, []);

  function persist(next: LibraryEntry[]) {
    try {
      save(next);
      setPreview(undefined);
      setError('');
    } catch (reason) {
      setError(String(reason));
    }
  }

  async function run(operation: () => Promise<void>) {
    setError('');
    setBusy(true);
    try {
      await operation();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  return <main className="mx-auto max-w-2xl p-4 space-y-5">
    <h1 className="text-2xl font-bold">Książki kucharskie</h1>
    {!preview && <fieldset disabled={busy} className="space-y-4 min-w-0">
      <WorkbookInput label="Importuj XLSX" select={file => run(async () =>
        setPreview(libraryEntry(await importCookbook(await file.arrayBuffer()), 'local', file.name)))} />
      {!entries.length && <p>Biblioteka jest pusta.</p>}
      {entries.map(entry => <section key={entry.book.cookbookId} className="container-white p-4 space-y-3 break-words">
        <Summary book={entry.book} />
        <p>{sourceName(entry)} · Kopia lokalna · Aktualizacja ręczna</p>
        <div className="flex flex-wrap gap-4 items-center">
          {entry === entries[0] ? <>
            <strong>Wybrana do przeglądania</strong>
            <Link href="/recipes" className="text-link">Przepisy</Link>
            <Link href="/supplies" className="text-link">Produkty</Link>
          </> : <button className="btn-secondary" onClick={() =>
            persist([entry, ...entries.filter(item => item !== entry)])}>Wybierz do przeglądania</button>}
          <button className="text-link py-2" onClick={() => {
            if (window.confirm('Usunąć „' + entry.book.name + '” z biblioteki? Rejsy i pliki pozostaną bez zmian.')) {
              persist(entries.filter(item => item !== entry));
            }
          }}>Usuń z biblioteki</button>
        </div>
        <WorkbookInput label="Wczytaj kolejną wersję XLSX" select={file => run(async () => {
          const next = await importCookbook(await file.arrayBuffer());
          if (next.cookbookId !== entry.book.cookbookId) {
            throw new Error('Plik ma inne ID książki. Użyj opcji „Importuj XLSX”, aby dodać osobną książkę.');
          }
          setPreview(libraryEntry(next, 'local', file.name));
        })} />
      </section>)}
      <button className="btn-secondary" onClick={() => run(async () => setPreview(libraryEntry(await importCookbook(await sampleFile()), 'sample')))}>
        Przywróć przykładową książkę
      </button>
      <p>Rejs korzysta z wbudowanej książki?{' '}
        <a className="text-link" download="CyberOchmistrz.xlsx"
          href={(process.env.__NEXT_ROUTER_BASEPATH ?? '') + '/cookbook.xlsx'}>
          Pobierz oryginalny przykład z zachowanym ID
        </a>, aby przygotować aktualizację w Excelu.
      </p>
      <section className="container-white p-4 space-y-4">
        <h2 className="font-bold">Utwórz nową</h2>
        <p>Uzupełnij plik w Excelu, a następnie wybierz „Importuj XLSX”. Każdy pobrany szablon i każda niezależna kopia ma nowy identyfikator.
          Aby zaktualizować książkę używaną w rejsie, edytuj jej oryginalny plik.
          Nowy przepis dodasz, kopiując arkusz „Szablon przepisu”.</p>
        <div className="flex flex-wrap gap-3">
          <button className="btn-secondary" onClick={() => run(async () =>
            download(await createTemplate(), 'Szablon.xlsx'))}>Pobierz pusty szablon</button>
          <button className="btn-secondary" onClick={() => run(async () =>
            download(await independentCopy(await sampleFile()), 'Przykład.xlsx'))}>Pobierz przykładowy szablon</button>
        </div>
        <WorkbookInput label="Utwórz niezależną kopię" select={file => run(async () =>
          download(await independentCopy(await file.arrayBuffer()), 'Kopia-' + file.name))} />
        <p>Konwersja starszej książki nada jej nowe ID i odtworzy standardowe formatowanie.
          Sprawdź jednostki w pobranym pliku przed importem. Nietypowe jednostki są liczone jako sztuki.</p>
        <WorkbookInput label="Konwertuj starszy XLSX" select={file => run(async () =>
          download(await migrateCookbook(await file.arrayBuffer()), 'Konwersja-' + file.name))} />
        {legacy && <button className="btn-secondary" onClick={() => run(async () =>
          download(await migrateStoredCookbook(legacy), 'Starsza-książka.xlsx'))}>Konwertuj starszą książkę z tego urządzenia</button>}
      </section>
    </fieldset>}
    {busy && <p role="status">Przetwarzanie pliku…</p>}
    {preview && <fieldset disabled={busy} className="container-white p-4 space-y-3 min-w-0">
      <h2 className="font-bold">Podsumowanie importu</h2>
      <Summary book={preview.book} />
      <Warnings book={preview.book} />
      <p className="break-words">Źródło: {sourceName(preview)}</p>
      {existing && <p className="break-words">To samo ID ma książka „{existing.book.name}” ({sourceName(existing)}).
        {' '}{existing.cookbookHash === preview.cookbookHash ? 'Treść jest identyczna.' : 'Treść jest inna.'}
        {' '}Zastąpisz jej kopię i źródło w bibliotece.</p>}
      <p>Zachowaj oryginalny plik XLSX do dalszej edycji. Rejsy pozostaną bez zmian.</p>
      <div className="flex flex-wrap gap-3">
        <button className="btn-primary" onClick={() => persist([preview, ...entries.filter(item => item !== existing)])}>
          {existing ? 'Zastąp książkę w bibliotece' : 'Dodaj do biblioteki'}
        </button>
        <button className="btn-secondary" onClick={() => { setPreview(undefined); setError(''); }}>Anuluj</button>
      </div>
    </fieldset>}
    {error && <p role="alert" className="error-text whitespace-pre-wrap break-words">{error}</p>}
  </main>;
}
