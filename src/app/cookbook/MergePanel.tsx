import { useState } from 'react';
import { Cookbook } from '@/model/cookbook';
import { suggestPairs } from '@/model/cookbook/productMatching';
import { Conflict, Decision, mergeCookbooks } from '@/model/cookbookMerge';
import { useCookbook } from './CookbookProvider';

type Pending = { conflict: Conflict; choose: (value: Decision) => void; cancel: () => void };
type Result = Awaited<ReturnType<typeof mergeCookbooks>>;

function describe(entry: Conflict['first'], products: Conflict['products']): Record<string, string> {
  const flag = (value?: boolean) => value === undefined ? '—' : value ? 'Tak' : 'Nie';
  const common = { Nazwa: entry.name, Opis: entry.description || '—' };
  if ('unit' in entry) return {
    ...common, Jednostka: entry.unit, Kategoria: entry.category, Składnik: flag(entry.isIngredient),
    Wegetariański: flag(entry.isVegetarian), Wegański: flag(entry.isVegan),
    'Ilość domyślna': String(entry.defaultAmount ?? '—')
  };
  return {
    ...common, Autor: entry.developedBy || '—', Modyfikacje: entry.modifiedBy?.join(', ') || '—',
    Trudność: String(entry.difficulty), Posiłki: entry.mealType.join(', '),
    Składniki: entry.ingredients.map(item => {
      const product = products.find(p => p.id === item.id);
      return `${product?.name}: ${item.amount} ${product?.unit}`;
    }).join('\n'),
    Przygotowanie: entry.instructions.join('\n')
  };
}

function Comparison({ conflict, choose, cancel }: Pending) {
  const { first, second, canUse, products, unitConflict } = conflict;
  const [firstName, setFirst] = useState(first.name);
  const [secondName, setSecond] = useState(second.name);
  const both = { use: 'both', firstName, secondName } as const;
  const left = describe(first, products);
  const right = describe(second, products);
  return <section className="space-y-3">
    <h3 className="font-bold">{'unit' in first ? 'Konflikt produktów' : 'Konflikt przepisów'}</h3>
    <div className="grid grid-cols-2 gap-3 break-words">
      <strong>Pierwsza książka</strong><strong>Druga książka</strong>
      {Object.keys(left).map(key => <div key={key} className="col-span-2">
        <p className="text-sm font-bold">{key}</p>
        <div className={`grid grid-cols-2 gap-3 whitespace-pre-line ${left[key] !== right[key] ? 'font-semibold border-l-4 border-amber-500 pl-2' : ''}`}>
          <p>{left[key]}</p><p>{right[key]}</p>
        </div>
      </div>)}
    </div>
    {unitConflict && <p role="alert">Różne jednostki. Wybór jednej wersji zastosuje jej jednostkę do obu książek bez przeliczania ilości.</p>}
    <div className="grid grid-cols-2 gap-3">
      <button className="btn-secondary" disabled={!canUse({ use: 'first' })} onClick={() => choose({ use: 'first' })}>Wybierz pierwszą</button>
      <button className="btn-secondary" disabled={!canUse({ use: 'second' })} onClick={() => choose({ use: 'second' })}>Wybierz drugą</button>
    </div>
    <details>
      <summary className="cursor-pointer py-3">Zachowaj obie wersje</summary>
      <label>Pierwsza nazwa<input className="input-field" value={firstName} onChange={e => setFirst(e.target.value)}/></label>
      <label>Druga nazwa<input className="input-field" value={secondName} onChange={e => setSecond(e.target.value)}/></label>
      {!canUse(both) && <p>Wpisz dwie różne, wolne nazwy.</p>}
      <button className="btn-primary" disabled={!canUse(both)} onClick={() => choose(both)}>Zachowaj obie</button>
    </details>
    <button className="btn-secondary" onClick={cancel}>Anuluj scalanie</button>
  </section>;
}

type Suggestions = {
  groups: ReturnType<typeof suggestPairs>;
  submit: (pairs: Map<string, string>) => void;
  cancel: () => void;
};

function SuggestionsPanel({ groups, submit, cancel }: Suggestions) {
  const [pairs, setPairs] = useState(new Map<string, string>());
  const used = new Set(pairs.values());
  return <section className="space-y-4">
    <h3 className="font-bold">Podobne produkty</h3>
    <p>Wskaż pary do porównania. Pozostałe produkty zachowają osobne wpisy.</p>
    <button className="btn-secondary" onClick={() => submit(new Map())}>Pomiń sugestie</button>
    {groups.map(({ item, candidates }) => <fieldset key={item.id} className="border-t py-2 min-w-0">
      <legend className="font-semibold">{item.name} · {item.category} · {item.unit}</legend>
      {candidates.map(({ product, reason }) => <label key={product.id} className="flex items-center gap-3 py-2">
        <input type="checkbox" checked={pairs.get(item.id) === product.id}
          disabled={used.has(product.id) && pairs.get(item.id) !== product.id}
          onChange={event => {
            const next = new Map(pairs);
            if (event.target.checked) next.set(item.id, product.id);
            else next.delete(item.id);
            setPairs(next);
          }}/>
        <span>{product.name} · {product.category} · {product.unit}
          <small className="block">{reason}{item.unit !== product.unit && ' · różne jednostki'}</small>
        </span>
      </label>)}
    </fieldset>)}
    <button className="btn-primary" onClick={() => submit(pairs)}>Dalej · wybrane pary: {pairs.size}</button>
    <button className="btn-secondary" onClick={cancel}>Anuluj</button>
  </section>;
}

interface Props {
  read: (file: File) => Promise<Cookbook>;
  download: (book: Cookbook) => Promise<void>;
  run: (operation: () => Promise<void>) => Promise<void>;
  busy: boolean;
  onLock: (locked: boolean) => void;
}

export default function MergePanel({ read, download, run, busy, onLock }: Props) {
  const { book, save } = useCookbook();
  const [external, setExternal] = useState(false);
  const [first, setFirst] = useState<File>();
  const [second, setSecond] = useState<File>();
  const [suggestions, setSuggestions] = useState<Suggestions>();
  const [pending, setPending] = useState<Pending>();
  const [result, setResult] = useState<Result>();
  const [name, setName] = useState('');
  const [author, setAuthor] = useState('');

  function resolve(conflict: Conflict) {
    return new Promise<Decision>((choose, cancel) => {
      setPending({ conflict, choose, cancel });
    }).finally(() => setPending(undefined));
  }

  async function merge() {
    if (!second || (external && !first)) return;
    const left = external && first ? await read(first) : book;
    const right = await read(second);
    const groups = suggestPairs(left.toJSON().supplies, right.toJSON().supplies);
    const pairs = groups.length ? await new Promise<Map<string, string>>((submit, cancel) => {
      setSuggestions({ groups, submit, cancel });
    }).finally(() => setSuggestions(undefined)) : undefined;
    const merged = await mergeCookbooks(left, right, resolve, pairs);
    setResult(merged);
    setName(left.name);
    setAuthor(left.author);
    onLock(true);
  }

  function reset() {
    setFirst(undefined);
    setSecond(undefined);
    setResult(undefined);
    onLock(false);
  }

  async function finish() {
    if (!result) return;
    const merged = result.book.withMetadata(name.trim(), author.trim());
    if (external) await download(merged);
    else save(merged);
    reset();
  }

  return <section className="container-white p-4 space-y-3">
    <h2 className="text-xl font-semibold">Scalanie książek</h2>
    {!result && !pending && !suggestions && <fieldset className="space-y-3 min-w-0" disabled={busy}>
      <select aria-label="Tryb scalania" className="input-field" value={external ? 'files' : 'active'}
        onChange={e => { setExternal(e.target.value === 'files'); setFirst(undefined); }}>
        <option value="active">Dołącz książkę do aktywnej</option>
        <option value="files">Scal dwa pliki</option>
      </select>
      {external && <label className="block">Pierwszy plik<input className="input-field" type="file" accept=".xlsx" onChange={e => setFirst(e.target.files?.[0])}/></label>}
      <label className="block">Dołączany plik<input className="input-field" type="file" accept=".xlsx" onChange={e => setSecond(e.target.files?.[0])}/></label>
      <button disabled={!second || (external && !first)} className="btn-primary" onClick={() => run(merge)}>Porównaj książki</button>
    </fieldset>}
    {suggestions && <SuggestionsPanel {...suggestions}/>}
    {pending && <Comparison key={JSON.stringify(pending.conflict.second)} {...pending}/>}
    {result && <fieldset disabled={busy} className="space-y-3 min-w-0">
      <p>Dodane wpisy: {result.stats.added} · Identyczne: {result.stats.identical} · Rozstrzygnięte konflikty: {result.stats.conflicts}</p>
      <p>Produkty: {result.book.catalog.all.length} · Przepisy: {result.book.recipies.length}</p>
      <label className="block">Nazwa wyniku<input className="input-field" value={name} onChange={e => setName(e.target.value)}/></label>
      <label className="block">Autor<input className="input-field" value={author} onChange={e => setAuthor(e.target.value)}/></label>
      <p>{external ? 'Aktywna książka pozostanie bez zmian.' : 'Wynik zastąpi aktywną książkę. Przed zapisem możesz pobrać jej kopię przez „Eksportuj XLSX”.'}</p>
      <button className="btn-primary" disabled={!name.trim()} onClick={() => run(finish)}>
        {external ? 'Pobierz wynik XLSX' : 'Zastąp aktywną książkę wynikiem'}
      </button>
      <button className="btn-secondary" onClick={reset}>Anuluj</button>
    </fieldset>}
  </section>;
}
