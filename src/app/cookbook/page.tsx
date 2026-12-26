'use client';

import { useState } from 'react';
import Link from 'next/link';
import { findCandidates } from '@/model/cookbook/productMatching';
import MergePanel from './MergePanel';
import { Cookbook } from '@/model/cookbook';
import type { SupplyData } from '@/model/cookbook/supply';
import { exportCookbook, importCookbook } from '@/data/cookbookExcel';
import { loadSample, useCookbook } from './CookbookProvider';

async function download(book: Cookbook) {
  const blob = new Blob([await exportCookbook(book)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = book.name + '.xlsx';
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
  </div>;
}

interface Missing {
  location: string;
  name: string;
  ingredients: readonly SupplyData[];
  resolve: (id: string) => void;
  reject: () => void;
}

export default function CookbookPage() {
  const { book, save } = useCookbook();
  const [preview, setPreview] = useState<Cookbook>();
  const [missing, setMissing] = useState<Missing>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [merging, setMerging] = useState(false);

  function resolveMissing(name: string, ingredients: readonly SupplyData[], location: string) {
    return new Promise<string>((resolve, reject) => {
      setMissing({ location, name, ingredients, resolve, reject });
    }).finally(() => setMissing(undefined));
  }

  async function run(operation: () => Promise<void>) {
    setError('');
    setBusy(true);
    try {
      await operation();
    } catch (reason) {
      if (reason !== undefined) setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  return <main className="mx-auto max-w-2xl p-4 space-y-5">
    <h1 className="text-2xl font-bold">Książka kucharska</h1>
    <section className="container-white p-4 space-y-4">
      <Summary book={book} />
      <div className="flex flex-wrap gap-4">
        <Link href="/recipes" className="text-link">Przepisy</Link>
        <Link href="/supplies" className="text-link">Produkty</Link>
      </div>
      <p>Edytuj książkę w Excelu. Aby dodać przepis, skopiuj arkusz „Szablon przepisu”. Po zapisaniu pliku zaimportuj go tutaj.</p>
      <button className="btn-primary" disabled={busy} onClick={() => run(() => download(book))}>Eksportuj XLSX</button>
    </section>
    {!preview && !merging && <fieldset disabled={busy} className="space-y-4 min-w-0">
      <label className="block font-semibold">Importuj XLSX
        <input type="file" accept=".xlsx" className="input-field mt-2 max-w-full" onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void run(async () => setPreview(await importCookbook(await file.arrayBuffer(), resolveMissing)));
        }}/>
      </label>
      <button className="btn-secondary" onClick={() => run(async () => setPreview(await loadSample()))}>
        Przywróć przykładową książkę
      </button>
    </fieldset>}
    {!preview && <MergePanel run={run} download={download} busy={busy} onLock={setMerging}
      read={async file => importCookbook(await file.arrayBuffer(), resolveMissing)} />}
    {missing && <section className="space-y-3">
      <p>{missing.location}</p>
      <label>Nieznany składnik „{missing.name}”. Wybierz zamiennik we wszystkich przepisach.
        <select className="input-field" defaultValue="" onChange={event => missing.resolve(event.target.value)}>
          <option value="" disabled>Wybierz składnik</option>
          <optgroup label="Podobne nazwy">
            {findCandidates({ name: missing.name, category: '' }, missing.ingredients).map(({ product, reason }) =>
              <option key={product.id} value={product.id}>{product.name} ({product.unit}) — {reason}</option>)}
          </optgroup>
          <optgroup label="Wszystkie składniki">
          {missing.ingredients.map(item => <option key={item.id} value={item.id}>{item.name} ({item.unit})</option>)}
          </optgroup>
        </select>
      </label>
      <button className="btn-secondary" onClick={() => missing.reject()}>Anuluj</button>
    </section>}
    {busy && !missing && <p role="status">Przetwarzanie pliku…</p>}
    {preview && <fieldset disabled={busy} className="container-white p-4 space-y-3 min-w-0">
      <h2 className="font-bold">Podsumowanie importu</h2>
      <Summary book={preview} />
      <p>Import zastąpi aktywną książkę. Możesz najpierw pobrać jej kopię przez „Eksportuj XLSX”. Rejsy pozostaną bez zmian.</p>
      <div className="flex flex-wrap gap-3">
        <button className="btn-primary" onClick={() => run(async () => { save(preview); setPreview(undefined); })}>
          Zastąp aktywną książkę
        </button>
        <button className="btn-secondary" onClick={() => { setPreview(undefined); setError(''); }}>Anuluj</button>
      </div>
    </fieldset>}
    {error && <p role="alert" className="error-text break-words">{error}</p>}
  </main>;
}
