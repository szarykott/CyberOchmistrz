import type { Cell, Worksheet } from 'exceljs';
import { newId } from '../model/cruise/internals';
import { SupplyData } from '../model/cookbook/supply';
import { Cookbook, normalizeName } from '../model/cookbook';
import { MealType, Recipie } from '../model/cookbook/recipe';

const contentsTitle = 'Spis treści';
const productsTitle = 'Produkty';
const templateTitle = 'Szablon przepisu';
const headings = ['Nazwa', 'Jednostka', 'Kategoria', 'Składnik', 'Wegetariański', 'Wegański', 'Ilość domyślna', 'Opis'];
const fields = ['Autor', 'Modyfikacje', 'Trudność', 'Śniadanie', 'Obiad', 'Kolacja', 'Przekąska', 'Opis'];
const meals = Object.values(MealType);
const yesNo = (value?: boolean) => value === undefined ? undefined : value ? 'Tak' : 'Nie';
const choice = (formula = '"Tak,Nie"'): Cell['dataValidation'] => ({
  type: 'list', allowBlank: true, formulae: [formula], showErrorMessage: true, error: 'Wybierz wartość z listy.'
});

function style(cell: Cell, kind: 'heading' | 'input' | 'computed') {
  const colors = { heading: 'FF134E4A', input: 'FFFFF6D6', computed: 'FFE0F2FE' };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colors[kind] } };
  cell.font = { bold: kind === 'heading', color: { argb: kind === 'heading' ? 'FFFFFFFF' : 'FF123047' } };
  cell.alignment = { vertical: 'middle', wrapText: true };
}

function heading(sheet: Worksheet, row: number, labels: string[]) {
  sheet.getRow(row).values = labels;
  sheet.getRow(row).height = 23;
  labels.forEach((_, index) => style(sheet.getCell(row, index + 1), 'heading'));
}

function link(cell: Cell, target: string, text = target) {
  cell.value = { text, hyperlink: `#'${target.replaceAll("'", "''")}'!A1` };
  cell.font = { underline: true, color: { argb: 'FF0369A1' } };
}

function mark(sheet: Worksheet, type: string) {
  sheet.getColumn('Z').hidden = true;
  sheet.getCell('Z1').value = type;
  sheet.getColumn('AA').hidden = true;
  sheet.getCell('AA1').value = 1;
}

function writeProducts(sheet: Worksheet, book: Cookbook) {
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  [36, 18, 24, 14, 20, 15, 21, 54].forEach((width, i) => sheet.getColumn(i + 1).width = width);
  heading(sheet, 1, headings);
  mark(sheet, 'products');
  // Reserve editable rows for new products and compact the ingredient list for Excel without FILTER.
  const end = book.catalog.all.length + 101;
  sheet.autoFilter = `A1:K${end}`;
  for (const column of ['I', 'J', 'K', 'L']) sheet.getColumn(column).hidden = true;
  sheet.workbook.definedNames.add(`Produkty!$L$2:$L$${end}`, 'Skladniki');
  for (let row = 2; row <= end; row++) {
    const item = book.catalog.all[row - 2];
    const line = sheet.getRow(row);
    if (item) line.values = [item.name, item.unit, item.category, yesNo(item.isIngredient),
      yesNo(item.isVegetarian), yesNo(item.isVegan), item.defaultAmount, item.description, item.id,
      item.description === '' ? 'empty' : undefined];
    for (let col = 1; col <= headings.length; col++) style(line.getCell(col), 'input');
    for (const col of ['D', 'E', 'F']) line.getCell(col).dataValidation = choice();
    line.getCell('G').dataValidation = { type: 'decimal', operator: 'greaterThan', formulae: [0], allowBlank: true, showErrorMessage: true };
    line.getCell('K').value = { formula: `IF(D${row}="Tak",COUNTIF(D$2:D${row},"Tak"),"")` };
    line.getCell('L').value = { formula: `IFERROR(INDEX(A$2:A$${end},MATCH(ROW()-1,K$2:K$${end},0)),"")`,
      result: book.catalog.ingredients[row - 2]?.name ?? '' };
  }
}

function writeRecipie(sheet: Worksheet, book: Cookbook, recipie?: Recipie) {
  mark(sheet, recipie ? 'recipie' : 'template');
  sheet.getCell('Z3').value = recipie?.id;
  sheet.getCell('Z4').value = recipie?.mealType.join(',');
  sheet.pageSetup = { paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 }; // A4
  sheet.getColumn(1).width = 32;
  sheet.getColumn(2).width = 58;
  sheet.getColumn(3).width = 18;
  sheet.mergeCells('A1:B1');
  sheet.getCell('A1').value = recipie?.name;
  style(sheet.getCell('A1'), 'input');
  sheet.getRow(1).height = 35;
  link(sheet.getCell('C1'), contentsTitle);
  const values = [recipie?.developedBy, recipie?.modifiedBy?.join('\n'), recipie?.difficulty,
    ...meals.map(meal => yesNo(recipie?.mealType.includes(meal))), recipie?.description];
  fields.forEach((field, i) => {
    const row = i + 2;
    sheet.getCell(row, 1).value = field;
    sheet.mergeCells(row, 2, row, 3);
    const cell = sheet.getCell(row, 2);
    cell.value = values[i];
    style(cell, 'input');
    sheet.getRow(row).height = Math.max(22, 16 * (cell.text.split('\n').length + Math.floor(cell.text.length / 60)));
    if (row >= 5 && row <= 8) cell.dataValidation = choice();
  });
  sheet.getCell('B4').dataValidation = { type: 'whole', operator: 'between', formulae: [1, 5], showErrorMessage: true };
  heading(sheet, 10, ['Składniki na jedną porcję', 'Ilość', 'Jednostka']);
  const last = 10 + Math.max(12, (recipie?.ingredients.length ?? 0) + 3);
  for (let row = 11; row <= last; row++) {
    const amount = recipie?.ingredients[row - 11];
    const product = amount && book.catalog.getById(amount.id);
    const line = sheet.getRow(row);
    line.values = [product?.name, amount?.amount];
    line.getCell(1).dataValidation = choice('Skladniki');
    line.getCell(2).dataValidation = { type: 'decimal', operator: 'greaterThan', formulae: [0], allowBlank: true, showErrorMessage: true };
    line.getCell(3).value = { formula: `IFERROR(VLOOKUP(A${row},Produkty!A:B,2,FALSE),"")`, result: product?.unit ?? '' };
    for (const col of [1, 2, 3]) style(line.getCell(col), col === 3 ? 'computed' : 'input');
  }
  heading(sheet, last + 1, ['Krok', 'Przygotowanie']);
  for (let i = 0; i < Math.max(8, (recipie?.instructions.length ?? 0) + 2); i++) {
    const row = last + 2 + i;
    const step = recipie?.instructions[i];
    sheet.getCell(row, 1).value = i + 1;
    sheet.mergeCells(row, 2, row, 3);
    sheet.getCell(row, 2).value = step;
    style(sheet.getCell(row, 2), 'input');
    sheet.getRow(row).height = 20 * (1 + Math.floor((step?.length ?? 0) / 58));
    sheet.pageSetup.printArea = 'A1:C' + row;
  }
}

export async function exportCookbook(book: Cookbook) {
  const { Workbook } = await import('exceljs');
  const workbook = new Workbook();
  workbook.calcProperties.fullCalcOnLoad = true;
  const contents = workbook.addWorksheet(contentsTitle);
  contents.getColumn(1).width = 22;
  contents.getColumn(2).width = 72;
  contents.getRow(1).values = ['Nazwa książki', book.name];
  contents.getRow(2).values = ['Autor', book.author];
  mark(contents, 'contents');
  style(contents.getCell('B1'), 'input');
  style(contents.getCell('B2'), 'input');
  link(contents.getCell('A3'), productsTitle);
  writeProducts(workbook.addWorksheet(productsTitle), book);
  const used = new Set([contentsTitle, productsTitle, templateTitle, 'History'].map(name => name.toLowerCase()));
  book.recipies.forEach((recipie, i) => {
    const base = recipie.name.replace(/[\\/?*:\[\]']/g, ' ').trim() || 'Przepis';
    let title = base.slice(0, 31);
    for (let count = 2; used.has(title.toLowerCase()); count++) {
      const suffix = ' ' + count;
      title = base.slice(0, 31 - suffix.length) + suffix;
    }
    used.add(title.toLowerCase());
    link(contents.getCell(i + 4, 2), title, recipie.name);
    writeRecipie(workbook.addWorksheet(title), book, recipie);
  });
  writeRecipie(workbook.addWorksheet(templateTitle), book);
  return workbook.xlsx.writeBuffer();
}

function fail(cell: Cell, message: string): never {
  throw new Error(`${cell.worksheet.name}! ${cell.address} — ${message}`);
}

function read(cell: Cell, required = false): string {
  const value = cell.value;
  if (value != null && typeof value !== 'string' && !(typeof value === 'object' && 'richText' in value)) {
    fail(cell, 'Oczekiwano tekstu');
  }
  if (required && !cell.text.trim()) fail(cell, 'Brak wartości');
  return cell.text;
}

function check(cell: Cell, expected: string) {
  if (cell.text !== expected) fail(cell, 'Oczekiwano: ' + expected);
}

function flag(cell: Cell, required = true) {
  const value = normalizeName(read(cell));
  if (!required && !value) return undefined;
  if (value === 'tak' || value === 'nie') return value === 'tak';
  return fail(cell, 'Wpisz Tak lub Nie');
}

function amount(cell: Cell) {
  const value = cell.value;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) fail(cell, 'Wpisz dodatnią liczbę');
  return value;
}

function identity() {
  const names = new Set<string>();
  const ids = new Set<string>();
  return (label: Cell, identifier: Cell) => {
    const name = read(label, true);
    const id = read(identifier) || newId();
    if (names.has(normalizeName(name))) fail(label, 'Powtórzona nazwa');
    if (!id.trim() || ids.has(id)) fail(identifier, 'Nieprawidłowy lub powtórzony identyfikator');
    names.add(normalizeName(name));
    ids.add(id);
    return { name, id };
  };
}

function readProducts(sheet: Worksheet) {
  headings.forEach((value, i) => check(sheet.getCell(1, i + 1), value));
  const result: SupplyData[] = [];
  const identify = identity();
  sheet.eachRow((row, i) => {
    if (i === 1 || !headings.some((_, j) => row.getCell(j + 1).text)) return;
    const isIngredient = flag(row.getCell('D'))!;
    result.push({
      ...identify(row.getCell('A'), row.getCell('I')),
      unit: read(row.getCell('B'), true), category: read(row.getCell('C'), true),
      isIngredient, isVegetarian: flag(row.getCell('E'), isIngredient), isVegan: flag(row.getCell('F'), isIngredient),
      defaultAmount: row.getCell('G').text ? amount(row.getCell('G')) : undefined,
      description: read(row.getCell('H')) || (row.getCell('J').text === 'empty' ? '' : undefined)
    });
  });
  return result;
}

type Resolver = (name: string, ingredients: readonly SupplyData[], location: string) => Promise<string>;

export async function importCookbook(data: ArrayBuffer, resolveMissing?: Resolver) {
  const { Workbook } = await import('exceljs');
  const workbook = new Workbook();
  try {
    await workbook.xlsx.load(data);
  } catch {
    throw new Error('Nie można odczytać pliku XLSX');
  }
  const sheets = workbook.worksheets;
  for (const sheet of sheets) {
    if (!['products', 'contents', 'recipie', 'template'].includes(sheet.getCell('Z1').text)) {
      fail(sheet.getCell('Z1'), 'Nieznany rodzaj arkusza');
    }
    if (sheet.getCell('AA1').value !== 1) fail(sheet.getCell('AA1'), 'Nieobsługiwana wersja książki');
  }
  function single(kind: string, title: string) {
    const matches = sheets.filter(sheet => sheet.getCell('Z1').text === kind);
    if (matches.length !== 1) throw new Error(title + '!Z1 — brak lub powtórzenie arkusza');
    return matches[0];
  }
  const contents = single('contents', contentsTitle);
  const name = read(contents.getCell('B1'), true);
  const author = read(contents.getCell('B2'));
  const supplies = readProducts(single('products', productsTitle));
  const ingredients = supplies.filter(item => item.isIngredient);
  const byName = new Map(ingredients.map(item => [normalizeName(item.name), item.id]));
  const identify = identity();
  const recipies = [];
  for (const sheet of sheets) {
    const kind = sheet.getCell('Z1').text;
    if (kind === 'template' && sheet.name === templateTitle) continue;
    if (kind !== 'recipie' && kind !== 'template') continue;
    const entry = identify(sheet.getCell('A1'), sheet.getCell('Z3'));
    fields.forEach((label, i) => check(sheet.getCell(i + 2, 1), label));
    const difficulty = amount(sheet.getCell('B4'));
    if (!Number.isInteger(difficulty) || difficulty > 5) fail(sheet.getCell('B4'), 'Trudność od 1 do 5');
    const order = sheet.getCell('Z4').text.split(',');
    const mealType = meals.filter((_, i) => flag(sheet.getCell(i + 5, 2)))
      .sort((a, b) => order.indexOf(a) - order.indexOf(b));
    if (!mealType.length) fail(sheet.getCell('B5'), 'Wybierz przynajmniej jeden posiłek');
    check(sheet.getCell('A10'), 'Składniki na jedną porcję');
    check(sheet.getCell('B10'), 'Ilość');
    const amounts = [];
    const instructions = [];
    let steps = 0;
    for (let row = 11; row <= sheet.rowCount; row++) {
      const first = sheet.getCell(row, 1);
      const second = sheet.getCell(row, 2);
      if (steps) {
        if (second.text) instructions.push(read(second, true));
      } else if (first.text === 'Krok' && second.text === 'Przygotowanie') {
        steps = row;
      } else if (first.text || second.text) {
        const label = read(first, true);
        const key = normalizeName(label);
        let id = byName.get(key);
        if (!id && resolveMissing) {
          id = await resolveMissing(label, ingredients, sheet.name + "!" + first.address);
          if (!ingredients.some(item => item.id === id)) fail(first, 'Nieprawidłowy zamiennik');
          byName.set(key, id);
        }
        if (!id) fail(first, 'Nieznany składnik: ' + label);
        amounts.push({ id, amount: amount(second) });
      }
    }
    if (!amounts.length) fail(sheet.getCell('A11'), 'Brak składników');
    if (!steps || !instructions.length) fail(sheet.getCell(steps + 1, 2), 'Brak przygotowania');
    const modified = read(sheet.getCell('B3'));
    recipies.push({ ...entry, difficulty, mealType, ingredients: amounts, instructions,
      description: read(sheet.getCell('B9')), developedBy: read(sheet.getCell('B2')) || undefined,
      modifiedBy: modified ? modified.split(/\r?\n/).filter(person => person.trim()) : undefined });
  }
  return new Cookbook({ version: 1, name, author, supplies, recipies });
}
