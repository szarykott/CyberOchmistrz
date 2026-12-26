'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Cookbook, findCandidates } from '@/model/cookbook';
import { importCookbook, independentCopy, migrateCookbook, migrateStoredCookbook } from '@/data/cookbookExcel';
import { createTemplate } from '@/data/cookbookTemplate';
import { cookbookRepository } from '@/data/cookbookRepository';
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

export default function CookbookPage() {
  const { book, available, save } = useCookbook();
  const [preview, setPreview] = useState<Cookbook>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [legacy, setLegacy] = useState<string | null>(null);
  useEffect(() => {
    try { setLegacy(cookbookRepository.legacy()); }
    catch (reason) { setError(String(reason)); }
  }, []);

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
    <h1 className="text-2xl font-bold">Książka kucharska</h1>
    {available && <section className="container-white p-4 space-y-4">
      <Summary book={book} />
      <div className="flex flex-wrap gap-4">
        <Link href="/recipes" className="text-link">Przepisy</Link>
        <Link href="/supplies" className="text-link">Produkty</Link>
      </div>
    </section>}
    {!preview && <fieldset disabled={busy} className="space-y-4 min-w-0">
      <WorkbookInput label="Importuj XLSX" select={file => run(async () =>
        setPreview(await importCookbook(await file.arrayBuffer())))} />
      <button className="btn-secondary" onClick={() => run(async () => setPreview(await importCookbook(await sampleFile())))}>
        Przywróć przykładową książkę
      </button>
      <p>Rejs korzysta z wbudowanej książki?{' '}
        <a className="text-link" download="CyberOchmistrz.xlsx"
          href={(process.env.__NEXT_ROUTER_BASEPATH ?? '') + '/cookbook.xlsx'}>
          Pobierz oryginalny przykład z zachowanym ID
        </a>, aby przygotować aktualizację w Excelu.
      </p>
      <section className="container-white p-4 space-y-4">
        <h2 className="font-bold">Przygotuj książkę w Excelu</h2>
        <p>Każdy pobrany szablon i każda niezależna kopia ma nowy identyfikator.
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
      <Summary book={preview} />
      <Warnings book={preview} />
      <p>Import zastąpi aktywną książkę. Zachowaj oryginalny plik XLSX do dalszej edycji. Rejsy pozostaną bez zmian.</p>
      <div className="flex flex-wrap gap-3">
        <button className="btn-primary" onClick={() => run(async () => { save(preview); setPreview(undefined); })}>
          Zastąp aktywną książkę
        </button>
        <button className="btn-secondary" onClick={() => { setPreview(undefined); setError(''); }}>Anuluj</button>
      </div>
    </fieldset>}
    {error && <p role="alert" className="error-text whitespace-pre-wrap break-words">{error}</p>}
  </main>;
}
