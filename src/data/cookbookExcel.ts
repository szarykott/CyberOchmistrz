import type { Cell, Row, Workbook, Worksheet } from 'exceljs';
import {
  Cookbook, compatibleUnits, dimensionOf, isCookbookId, MealType, newCookbookId, normalizeName, unitsFor,
  type Dimension, type IngredientAmount, type RecipieData, type SupplyData, type VariantChange
} from '../model/cookbook';
import {
  contentsTitle, createTemplate, dimensions, fields, headings, ingredientsHeader, listsTitle, productsTitle, variantsHeader
} from './cookbookTemplate';

const location = (cell: Cell) => `${cell.worksheet.name}!${cell.address}`;
const filled = (cell: Cell) => cell.value != null && cell.value !== '';
const any = (row: Row, columns: string) => [...columns].some(column => filled(row.getCell(column)));
const legacyUnits = new Map(Object.entries({
  gramy: 'g', kilogramy: 'kg', mililitry: 'ml', litry: 'l', sztuki: 'szt.', szt: 'szt.',
  ząbki: 'ząbek', rolki: 'rolka', saszetki: 'saszetka'
}));
const migrateUnit = (unit: string) => legacyUnits.get(normalizeName(unit)) ?? unit.trim();

class Validation {
  readonly errors: string[] = [];

  issue(cell: Cell, message: string) {
    this.errors.push(`${location(cell)} — ${message}`);
  }

  finish() {
    if (this.errors.length) throw new Error(this.errors.join('\n'));
  }

  text(cell: Cell, required = false): string {
    const value = cell.value;
    if (value != null && typeof value !== 'string' && !(typeof value === 'object' && 'richText' in value)) {
      this.issue(cell, 'Wpisz tekst lub wklej jego wartość bez formuły.');
      return '';
    }
    const text = cell.text.trim();
    if (required && !text) this.issue(cell, 'Brak wartości. Uzupełnij pole.');
    return text;
  }

  header(row: Row, labels: string[]) {
    labels.forEach((value, i) => {
      const cell = row.getCell(i + 1);
      if (cell.value !== value) this.issue(cell, `Przywróć nagłówek „${value}”.`);
    });
  }

  flag(cell: Cell, required = true) {
    if (!required && !filled(cell)) return undefined;
    const value = normalizeName(this.text(cell));
    if (value === 'tak' || value === 'nie') return value === 'tak';
    this.issue(cell, 'Wpisz Tak lub Nie.');
  }

  amount(cell: Cell) {
    const value = cell.value;
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
    this.issue(cell, 'Wpisz dodatnią liczbę bez formuły.');
    return 0;
  }

  unique(cell: Cell, names: Map<string, Cell>) {
    const name = this.text(cell, true).replace(/\s+/g, ' ');
    const id = normalizeName(name);
    const previous = names.get(id);
    if (id && previous) this.issue(cell, `Powtórzona nazwa z ${location(previous)}. Zmień nazwę lub usuń duplikat.`);
    else names.set(id, cell);
    return { name, id };
  }

  dimension(cell: Cell): Dimension | undefined {
    const text = normalizeName(this.text(cell));
    const key = (Object.keys(dimensions) as Dimension[]).find(key => normalizeName(dimensions[key]) === text);
    if (!key) this.issue(cell, 'Wybierz wielkość z listy (Masa, Objętość lub Sztuki).');
    return key;
  }

  unit(cell: Cell, dimension?: Dimension, defaultCount = false) {
    const unit = dimension === 'count' && defaultCount && !filled(cell) ? 'szt.' : this.text(cell, true);
    if (unit && dimension && dimensionOf(unit) !== dimension) {
      this.issue(cell, `Niezgodna jednostka. Wybierz ${unitsFor(dimension).join(', ')}` +
        (dimension === 'count' ? ' lub wpisz nazwę sztuki.' : '.'));
    }
    return unit;
  }

  purchase(row: Row, unit: string) {
    if (!any(row, 'JKLMN')) return;
    const purchaseUnit = this.unit(row.getCell('K'), this.dimension(row.getCell('J')));
    if (!any(row, 'LMN')) {
      if (unit && purchaseUnit && !compatibleUnits(unit, purchaseUnit)) {
        this.issue(row.getCell('L'), 'Różne jednostki wymagają oszacowania. Uzupełnij proporcję w L–N.');
      }
      return { purchaseUnit };
    }
    if (compatibleUnits(unit, purchaseUnit)) {
      this.issue(row.getCell('L'), 'Jednostki są zgodne. Pozostaw pola L–N puste do dokładnego przeliczenia.');
    }
    const amount = this.amount(row.getCell('L'));
    const culinaryAmount = this.amount(row.getCell('M'));
    const culinaryUnit = this.text(row.getCell('N'), true);
    if (unit && culinaryUnit && !compatibleUnits(unit, culinaryUnit)) {
      this.issue(row.getCell('N'), `Niezgodna jednostka. Podaj ilość kulinarną w jednostce zgodnej z „${unit}”.`);
    }
    return { purchase: { amount, unit: purchaseUnit, culinaryAmount, culinaryUnit } };
  }

  products(sheet: Worksheet, legacy: boolean, lastRow?: number) {
    const labels = legacy ? headings.slice(0, 8) : headings;
    if (legacy) labels[1] = 'Jednostka';
    this.header(sheet.getRow(1), labels);
    const products = new Map<string, SupplyData>();
    const names = new Map<string, Cell>();
    sheet.eachRow((row, i) => {
      if (i === 1 || !any(row, legacy ? 'ABCDEFGH' : 'ABCDEFGHIJKLMN')) return;
      if (lastRow !== undefined && i > lastRow) {
        this.issue(row.getCell('A'), `Produkt poza zakresem list. Przenieś go do wolnego wiersza od 2 do ${lastRow} lub usuń zbędny produkt.`);
      }
      const { name, id } = this.unique(row.getCell('A'), names);
      const isIngredient = this.flag(row.getCell('D')) ?? false;
      const isVegetarian = this.flag(row.getCell('E'), isIngredient);
      const isVegan = this.flag(row.getCell('F'), isIngredient);
      if (isVegan && !isVegetarian) this.issue(row.getCell('F'), 'Produkt wegański musi być też wegetariański. Popraw E lub F.');
      const dimension = legacy ? undefined : this.dimension(row.getCell('I'));
      const unit = legacy ? migrateUnit(this.text(row.getCell('B'), true)) : this.unit(row.getCell('B'), dimension, true);
      products.set(id, {
        name, id, unit, dimension: dimension ?? dimensionOf(unit), isIngredient, isVegetarian, isVegan,
        category: this.text(row.getCell('C'), true),
        defaultAmount: filled(row.getCell('G')) ? this.amount(row.getCell('G')) : undefined,
        description: this.text(row.getCell('H')) || undefined,
        ...(!legacy && this.purchase(row, unit))
      });
    });
    return products;
  }

  ingredient(label: Cell, quantity: Cell, symbol: Cell, products: Map<string, SupplyData>, legacy: boolean) {
    const name = this.text(label, true);
    const id = normalizeName(name);
    const product = products.get(id);
    if (name && !product?.isIngredient) this.issue(label, `Nieznany składnik „${name}”. Popraw nazwę lub oznacz produkt jako składnik.`);
    const amount = this.amount(quantity);
    // The old third column contained a generated lookup. Only the catalog stored an authoritative unit.
    const unit = legacy ? product?.unit ?? '' : this.text(symbol, true);
    if (product && unit && !compatibleUnits(product.unit, unit)) {
      this.issue(symbol, `Niezgodna jednostka dla „${name}”. Wybierz jednostkę zgodną z „${product.unit}”.`);
    }
    return { id, amount, unit };
  }

  variants(rows: Row[], products: Map<string, SupplyData>, base: Map<string, Cell>) {
    const groups = new Map<string, { name: string; cell: Cell; changes: VariantChange[] }>();
    for (const row of rows) {
      const cell = row.getCell('A');
      const name = this.text(cell, true).replace(/\s+/g, ' ');
      const key = normalizeName(name);
      const group = groups.get(key) ?? { name, cell, changes: [] };
      groups.set(key, group);
      const originalId = normalizeName(this.text(row.getCell('B'))) || undefined;
      const replacement = filled(row.getCell('C'));
      if (!originalId && !replacement) this.issue(row.getCell('B'), 'Wybierz przynajmniej jeden składnik w B lub C.');
      if (originalId && !base.has(originalId)) this.issue(row.getCell('B'), 'Wybierz oryginalny składnik z przepisu bazowego.');
      if (originalId && group.changes.some(change => change.originalId === originalId)) {
        this.issue(row.getCell('B'), 'Zmień każdy składnik tylko raz w jednym wariancie.');
      }
      if (!replacement) {
        for (const column of ['D', 'E']) {
          if (filled(row.getCell(column))) this.issue(row.getCell(column), 'Przy usunięciu pozostaw to pole puste lub podaj nowy składnik.');
        }
      }
      const ingredient = replacement
        ? this.ingredient(row.getCell('C'), row.getCell('D'), row.getCell('E'), products, false)
        : undefined;
      group.changes.push({ originalId, ingredient });
    }
    return [...groups.values()].map(({ name, cell, changes }) => {
      if (changes.every(change => !change.ingredient) && [...base.keys()].every(id => changes.some(change => change.originalId === id))) {
        this.issue(cell, 'Pusty wariant. Pozostaw przynajmniej jeden składnik.');
      }
      return { name, changes };
    });
  }

  recipie(sheet: Worksheet, products: Map<string, SupplyData>, names: Map<string, Cell>, legacy: boolean): RecipieData | undefined {
    fields.forEach((label, i) => this.header(sheet.getRow(i + 2), [label]));
    this.header(sheet.getRow(10), ingredientsHeader);
    const ingredients: IngredientAmount[] = [];
    const base = new Map<string, Cell>();
    const instructions: string[] = [];
    const changes: Row[] = [];
    let steps = 0;
    let variants = 0;
    sheet.eachRow((row, i) => {
      if (i <= 10) return;
      const first = row.getCell('A');
      const second = row.getCell('B');
      if (!steps && ((first.value === 'Krok' && typeof second.value !== 'number') || second.value === 'Przygotowanie')) {
        this.header(row, ['Krok', 'Przygotowanie']);
        steps = i;
      } else if (!legacy && !variants && steps && !second.isMerged && typeof first.value !== 'number' &&
        variantsHeader.some((label, index) => row.getCell(index + 1).value === label)) {
        this.header(row, variantsHeader);
        variants = i;
      } else if (variants) {
        if (any(row, 'ABCDE')) changes.push(row);
      } else if (steps) {
        if (filled(first) && typeof first.value !== 'number') {
          this.issue(first, 'Sprawdź numer kroku lub przywróć nagłówek sekcji wariantów.');
        }
        if (filled(second)) instructions.push(this.text(second, true));
      } else if (any(row, legacy ? 'AB' : 'ABC')) {
        const item = this.ingredient(first, second, row.getCell('C'), products, legacy);
        const previous = base.get(item.id);
        if (item.id && previous) this.issue(first, `Składnik powtórzony w ${location(previous)}. Podaj łączną ilość w jednym wierszu.`);
        base.set(item.id, first);
        ingredients.push(item);
      }
    });
    if (!steps) this.issue(sheet.getCell('A11'), 'Brak sekcji przygotowania. Przywróć wiersz „Krok / Przygotowanie”.');
    const template = sheet.getCell('Z1').value === 'template';
    const empty = !filled(sheet.getCell('A1')) && !fields.some((_, i) => filled(sheet.getCell(i + 2, 2)));
    if (template && empty && !ingredients.length && !instructions.length && !changes.length) return;
    const identity = this.unique(sheet.getCell('A1'), names);
    const difficulty = sheet.getCell('B4').value;
    if (typeof difficulty !== 'number' || !Number.isInteger(difficulty) || difficulty < 1 || difficulty > 5) {
      this.issue(sheet.getCell('B4'), 'Podaj trudność jako liczbę całkowitą od 1 do 5.');
    }
    const mealType = Object.values(MealType).filter((_, i) => this.flag(sheet.getCell(i + 5, 2)));
    if (!mealType.length) this.issue(sheet.getCell('B5'), 'Wybierz przynajmniej jeden posiłek.');
    if (!ingredients.length) this.issue(sheet.getCell('A11'), 'Dodaj składnik i jego ilość na osobę.');
    if (steps && !instructions.length) this.issue(sheet.getCell(steps + 1, 2), 'Dodaj instrukcję przygotowania.');
    const modified = this.text(sheet.getCell('B3'));
    return {
      ...identity, difficulty: typeof difficulty === 'number' ? difficulty : 0, mealType, ingredients, instructions,
      description: this.text(sheet.getCell('B9')), developedBy: this.text(sheet.getCell('B2')) || undefined,
      modifiedBy: modified ? modified.split(/\r?\n/).filter(person => person.trim()) : undefined,
      variants: this.variants(changes, products, base)
    };
  }
}

async function load(data: ArrayBuffer) {
  const { Workbook } = await import('exceljs');
  const workbook = new Workbook();
  try {
    await workbook.xlsx.load(data);
  } catch {
    throw new Error('Nie można odczytać pliku XLSX. Wybierz poprawny plik Excel.');
  }
  return workbook;
}

function read(workbook: Workbook, legacy: boolean) {
  const check = new Validation();
  const sheets = workbook.worksheets;
  const kind = (sheet: Worksheet) => sheet.getCell('Z1').value;
  for (const sheet of sheets) {
    if (!['products', 'contents', 'recipie', 'template', 'lists'].some(type => type === kind(sheet))) {
      check.issue(sheet.getCell('Z1'), 'Nieznany rodzaj arkusza. Przywróć oznaczenie z szablonu lub usuń zbędny arkusz.');
    }
    const version = sheet.getCell('AA1');
    if (version.value !== (legacy ? 1 : 2)) {
      check.issue(version, version.value === 1 ? 'Starszy format. Wybierz „Konwertuj starszy XLSX”.' : 'Nieobsługiwana wersja. Sprawdź szablon.');
    }
  }
  function single(type: string, title: string) {
    const matches = sheets.filter(sheet => kind(sheet) === type);
    if (!matches.length) check.errors.push(title + '!Z1 — Brak arkusza. Przywróć go z szablonu.');
    for (const duplicate of matches.slice(1)) check.issue(duplicate.getCell('Z1'), `Usuń duplikat arkusza „${title}”.`);
    return matches[0];
  }
  const contents = single('contents', contentsTitle);
  const catalog = single('products', productsTitle);
  const legacyFile = contents?.getCell('AA1').value === 1;
  if (legacyFile !== legacy) check.finish();
  const lists = legacy ? undefined : single('lists', listsTitle);
  let name = '', author = '', cookbookId = '';
  if (contents) {
    check.header(contents.getRow(1), ['Nazwa książki']);
    check.header(contents.getRow(2), ['Autor']);
    name = check.text(contents.getCell('B1'), true);
    author = check.text(contents.getCell('B2'));
    const id = contents.getCell('AB1');
    cookbookId = legacy ? newCookbookId() : check.text(id, true);
    if (!isCookbookId(cookbookId)) check.issue(id, 'Nieprawidłowy UUID książki. Przywróć identyfikator z oryginalnego pliku.');
  }
  const products = catalog ? check.products(catalog, legacy, lists?.rowCount) : new Map<string, SupplyData>();
  const names = new Map<string, Cell>();
  const recipies: RecipieData[] = [];
  for (const sheet of sheets) {
    if (kind(sheet) !== 'recipie' && kind(sheet) !== 'template') continue;
    const item = check.recipie(sheet, products, names, legacy);
    if (item) recipies.push(item);
  }
  check.finish();
  return new Cookbook({ version: 2, cookbookId, name, author, supplies: [...products.values()], recipies });
}

export async function importCookbook(data: ArrayBuffer) {
  return read(await load(data), false);
}

export async function migrateCookbook(data: ArrayBuffer) {
  return createTemplate(read(await load(data), true));
}

// ExcelJS would rewrite unrelated Excel features. Patch only the single UUID
// cell in the original ZIP and leave the shared string table untouched.
export async function independentCopy(data: ArrayBuffer) {
  const workbook = await load(data);
  const contents = workbook.worksheets.filter(sheet => sheet.getCell('Z1').value === 'contents');
  const sheet = contents[0];
  if (contents.length !== 1 || sheet.getCell('AA1').value !== 2 || !isCookbookId(String(sheet.getCell('AB1').value))) {
    throw new Error('Spis treści!AB1 — Sprawdź UUID książki. Dla starszego pliku najpierw użyj konwersji.');
  }
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(data);
  const failure = new Error('Nie można znaleźć komórki z UUID. Sprawdź format pliku XLSX.');
  async function xml(path: string) {
    const file = zip.file(path);
    if (!file) throw failure;
    return file.async('string');
  }
  // Excel can reorder tabs without keeping the sheetId and part number in sync.
  const sheetTag = (await xml('xl/workbook.xml')).match(/<(?:\w+:)?sheet\s[^>]*>/g)
    ?.find(tag => tag.match(/\bsheetId=["'](\d+)["']/)?.[1] === String(sheet.id));
  const relId = sheetTag?.match(/\w+:id=["']([^"']+)["']/)?.[1];
  const rel = (await xml('xl/_rels/workbook.xml.rels')).match(/<(?:\w+:)?Relationship\s[^>]*>/g)
    ?.find(tag => tag.match(/\bId=["']([^"']+)["']/)?.[1] === relId);
  const target = rel?.match(/\bTarget=["']([^"']+)["']/)?.[1];
  if (!relId || !target) throw failure;
  const path = target.startsWith('/') ? target.slice(1) : 'xl/' + target;
  const source = await xml(path);
  const id = newCookbookId();
  const updated = source.replace(/<((?:\w+:)?)c\b([^>]*\br=["']AB1["'][^>]*)>[\s\S]*?<\/\1c>/,
    (_, prefix: string, attrs: string) => {
      const props = attrs.replace(/\s+t=["'][^"']*["']/, '');
      return `<${prefix}c${props} t="inlineStr"><${prefix}is><${prefix}t>${id}</${prefix}t></${prefix}is></${prefix}c>`;
    });
  if (source === updated) throw failure;
  zip.file(path, updated);
  return zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
}

export async function migrateStoredCookbook(raw: string) {
  // The retired storage format used arbitrary product IDs. Resolve them before
  // switching to normalized names and give the downloaded book its own UUID.
  const old = JSON.parse(raw) as {
    version: number; supplies: SupplyData[]; recipies: RecipieData[];
  };
  if (old.version !== 1) throw new Error('Nieobsługiwana wersja zapisanej książki.');
  const supplies = old.supplies.map(item => {
    const unit = migrateUnit(item.unit);
    return { ...item, id: normalizeName(item.name), unit, dimension: dimensionOf(unit) };
  });
  const catalog = new Map(old.supplies.map((item, index) => [item.id, supplies[index]]));
  if (catalog.size !== supplies.length) throw new Error('Powtórzony identyfikator produktu w starszej książce.');
  const recipies = old.recipies.map(item => ({
    ...item, id: normalizeName(item.name), ingredients: item.ingredients.map(({ id, amount }) => {
      const product = catalog.get(id);
      if (!product) throw new Error(`Brak składnika „${id}” w przepisie „${item.name}”.`);
      return { id: product.id, unit: product.unit, amount };
    })
  }));
  return createTemplate(new Cookbook({ ...old, version: 2, cookbookId: newCookbookId(), supplies, recipies }));
}
