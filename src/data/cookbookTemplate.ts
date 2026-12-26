import type { Cell, Worksheet } from 'exceljs';
import { Cookbook, MealType, Recipie, dimensionOf, unitsFor } from '../model/cookbook';

export const contentsTitle = 'Spis treści';
export const productsTitle = 'Produkty';
const templateTitle = 'Szablon przepisu';
export const listsTitle = 'Listy';
export const headings = [
  'Nazwa', 'Jednostka lub nazwa sztuki', 'Kategoria', 'Składnik', 'Wegetariański', 'Wegański', 'Ilość domyślna', 'Opis',
  'Wielkość', 'Wielkość zakupowa', 'Jednostka zakupowa', 'Ilość zakupowa ≈', 'Ilość kulinarna', 'Jednostka kulinarna'
];
export const fields = ['Autor', 'Modyfikacje', 'Trudność', 'Śniadanie', 'Obiad', 'Kolacja', 'Przekąska', 'Opis'];
export const ingredientsHeader = ['Składniki na jedną porcję', 'Ilość', 'Jednostka'];
export const variantsHeader = ['Wariant', 'Składnik oryginalny', 'Nowy składnik', 'Ilość na osobę', 'Jednostka'];
export const dimensions = { mass: 'Masa', volume: 'Objętość', count: 'Sztuki' };
const meals = Object.values(MealType);
const yesNo = (value?: boolean) => value === undefined ? undefined : value ? 'Tak' : 'Nie';
const choice = (formula = '"Tak,Nie"'): Cell['dataValidation'] => ({
  type: 'list', allowBlank: true, formulae: [formula], showErrorMessage: true, error: 'Wybierz wartość z listy.'
});
const positive: Cell['dataValidation'] = {
  type: 'decimal', operator: 'greaterThan', formulae: [0], allowBlank: true, showErrorMessage: true
};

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
  sheet.getCell('AA1').value = 2;
}

// Lookup arrays live outside the sortable catalog. INDEX follows row positions even after inserting a row.
function writeLists(sheet: Worksheet, end: number) {
  mark(sheet, 'lists');
  sheet.state = 'veryHidden';
  const names = sheet.workbook.definedNames;
  function range(name: string, column: string, last = end) {
    names.add(`Listy!$${column}$2:$${column}$${last}`, name);
  }
  range('Skladniki', 'A');
  range('NazwyProduktow', 'B');
  range('ListyJednostek', 'C');
  for (const [dimension, column, name] of [
    ['mass', 'G', 'Masa'], ['volume', 'H', 'Objetosc'], ['count', 'I', 'Sztuki']
  ] as const) {
    const units = dimension === 'count' ? ['szt.'] : unitsFor(dimension);
    range(name, column, units.length + 1);
    units.forEach((unit, i) => sheet.getCell(column + (i + 2)).value = unit);
  }
  for (let row = 2; row <= end; row++) {
    const lookup = (column: string) => `TRIM(INDEX(Produkty!$${column}:$${column},ROW())&"")`;
    const formula = (column: string, expression: string) => sheet.getCell(column + row).value = { formula: expression };
    formula('A', `IFERROR(INDEX(B$2:B$${end},MATCH(ROW()-1,D$2:D$${end},0)),"")`);
    formula('B', lookup('A'));
    formula('C', unitRange(lookup('I'), `"Listy!$E$"&ROW()`));
    formula('D', `IF(AND(B${row}<>"",${lookup('D')}="Tak"),COUNT(D$1:D${row - 1})+1,"")`);
    formula('E', `IF(${lookup('B')}="","szt.",${lookup('B')})`);
  }
}

function unitRange(dimension: string, count = '"Sztuki"') {
  return `IF(${dimension}="Masa","Masa",IF(${dimension}="Objętość","Objetosc",${count}))`;
}

function ingredientUnit(cell: string) {
  // MATCH treats ~, * and ? as wildcards unless escaped. Keep literal names and collapse spaces on both sides.
  const key = `SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(TRIM(${cell}),"~","~~"),"*","~*"),"?","~?")`;
  return choice(`INDIRECT(IFERROR(INDEX(ListyJednostek,MATCH(${key},NazwyProduktow,0)),"Sztuki"))`);
}

function writeProducts(sheet: Worksheet, book: Cookbook, end: number) {
  sheet.views = [{ state: 'frozen', ySplit: 1, xSplit: 1 }];
  [36, 20, 24, 14, 20, 15, 16, 44, 16, 16, 16, 16, 16, 16].forEach((width, i) => sheet.getColumn(i + 1).width = width);
  heading(sheet, 1, headings);
  sheet.getRow(1).height = 40;
  mark(sheet, 'products');
  sheet.autoFilter = `A1:N${end}`;
  for (let row = 2; row <= end; row++) {
    const item = book.catalog.all[row - 2];
    const line = sheet.getRow(row);
    if (item) {
      const purchase = item.purchase;
      const unit = purchase?.unit ?? item.toData().purchaseUnit;
      line.values = [item.name, item.unit, item.category, yesNo(item.isIngredient),
        yesNo(item.isVegetarian), yesNo(item.isVegan), item.defaultAmount, item.description,
        dimensions[item.dimension], unit && dimensions[dimensionOf(unit)], unit,
        purchase?.amount, purchase?.culinaryAmount, purchase?.culinaryUnit];
    }
    for (let col = 1; col <= headings.length; col++) style(line.getCell(col), 'input');
    for (const col of ['D', 'E', 'F']) line.getCell(col).dataValidation = choice();
    for (const col of ['I', 'J']) line.getCell(col).dataValidation = choice('"Masa,Objętość,Sztuki"');
    for (const col of ['G', 'L', 'M']) line.getCell(col).dataValidation = positive;
    for (const [col, dimension] of [['B', 'I'], ['K', 'J'], ['N', 'I']]) {
      // A custom count name such as "rolka" is entered directly.
      line.getCell(col).dataValidation = { ...choice(`INDIRECT(${unitRange(`TRIM($${dimension}${row})`)})`), showErrorMessage: false };
    }
  }
}

function writeRecipie(sheet: Worksheet, book: Cookbook, recipie?: Recipie) {
  mark(sheet, recipie ? 'recipie' : 'template');
  sheet.pageSetup = { paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 }; // A4
  [33, 32, 32, 19, 16].forEach((width, i) => sheet.getColumn(i + 1).width = width);
  sheet.mergeCells('A1:D1');
  sheet.getCell('A1').value = recipie?.name;
  style(sheet.getCell('A1'), 'input');
  sheet.getRow(1).height = 35;
  link(sheet.getCell('E1'), contentsTitle);
  const values = [recipie?.developedBy, recipie?.modifiedBy?.join('\n'), recipie?.difficulty,
    ...meals.map(meal => yesNo(recipie?.mealType.includes(meal))), recipie?.description];
  fields.forEach((field, i) => {
    const row = i + 2;
    sheet.getCell(row, 1).value = field;
    sheet.mergeCells(row, 2, row, 5);
    const cell = sheet.getCell(row, 2);
    cell.value = values[i];
    style(cell, 'input');
    sheet.getRow(row).height = Math.max(22, 16 * (cell.text.split('\n').length + Math.floor(cell.text.length / 60)));
    if (row >= 5 && row <= 8) cell.dataValidation = choice();
  });
  sheet.getCell('B4').dataValidation = { type: 'whole', operator: 'between', formulae: [1, 5], showErrorMessage: true };
  heading(sheet, 10, ingredientsHeader);
  const last = 10 + Math.max(12, (recipie?.ingredients.length ?? 0) + 3);
  const ingredientName = (id?: string) => id && book.catalog.getById(id)?.name;
  for (let row = 11; row <= last; row++) {
    const amount = recipie?.ingredients[row - 11];
    const line = sheet.getRow(row);
    line.values = [ingredientName(amount?.id), amount?.amount, amount?.unit];
    line.getCell(1).dataValidation = choice('Skladniki');
    line.getCell(2).dataValidation = positive;
    line.getCell(3).dataValidation = ingredientUnit('A' + row);
    for (const col of [1, 2, 3]) style(line.getCell(col), 'input');
  }
  heading(sheet, last + 1, ['Krok', 'Przygotowanie']);
  const steps = Math.max(8, (recipie?.instructions.length ?? 0) + 2);
  for (let i = 0; i < steps; i++) {
    const row = last + 2 + i;
    const step = recipie?.instructions[i];
    sheet.getCell(row, 1).value = i + 1;
    sheet.mergeCells(row, 2, row, 5);
    sheet.getCell(row, 2).value = step;
    style(sheet.getCell(row, 2), 'input');
    sheet.getRow(row).height = 20 * (1 + Math.floor((step?.length ?? 0) / 58));
  }
  const header = last + 2 + steps;
  heading(sheet, header, variantsHeader);
  const changes = recipie?.variants.flatMap(variant => variant.changes.map(change => ({ ...change, name: variant.name }))) ?? [];
  const count = Math.max(12, changes.length + 3);
  for (let i = 0; i < count; i++) {
    const row = header + 1 + i;
    const change = changes[i];
    const line = sheet.getRow(row);
    const item = change?.ingredient;
    line.values = [change?.name, ingredientName(change?.originalId), ingredientName(item?.id), item?.amount, item?.unit];
    line.getCell(2).dataValidation = choice(`$A$11:$A$${last}`);
    line.getCell(3).dataValidation = choice('Skladniki');
    line.getCell(4).dataValidation = positive;
    line.getCell(5).dataValidation = ingredientUnit('C' + row);
    for (let col = 1; col <= variantsHeader.length; col++) style(line.getCell(col), 'input');
  }
  sheet.pageSetup.printArea = 'A1:E' + (header + count);
}

// Only template creation and explicit legacy migration generate a workbook from scratch.
export async function createTemplate(book = Cookbook.empty('Moja książka')) {
  const { Workbook } = await import('exceljs');
  const workbook = new Workbook();
  workbook.calcProperties.fullCalcOnLoad = true;
  const contents = workbook.addWorksheet(contentsTitle);
  contents.getColumn(1).width = 22;
  contents.getColumn(2).width = 60;
  contents.getColumn(3).width = 85;
  contents.getRow(1).values = ['Nazwa książki', book.name];
  contents.getRow(2).values = ['Autor', book.author];
  mark(contents, 'contents');
  contents.getColumn('AB').hidden = true;
  contents.getCell('AB1').value = book.cookbookId;
  style(contents.getCell('B1'), 'input');
  style(contents.getCell('B2'), 'input');
  link(contents.getCell('A3'), productsTitle);
  link(contents.getCell('B3'), templateTitle);
  // Reserve at least 500 product rows with matching dropdowns and filter.
  const end = Math.max(500, book.catalog.all.length + 100) + 1;
  [
    'Edytuj żółte pola. W produktach najpierw wybierz wielkość (I), potem jednostkę (B).',
    `Wypełniaj wiersze 2–${end} arkusza Produkty. Dla sztuk możesz wpisać własną nazwę w B, np. ząbek.`,
    'Inna jednostka zakupowa? Podaj wielkość i jednostkę w J–K. Przy szacowaniu dopisz proporcję w L–N.',
    'Przykład czosnku w J–N: Sztuki, główka, 1, 10, ząbek. Bez oszacowania pozostaw L–N puste.',
    'Skopiuj szablon i nazwij przepis w A1. Wypełnij cztery flagi posiłków. Po zmianie składnika ponownie wybierz jednostkę.',
    'Warianty są opcjonalne. Powtarzaj nazwę dla kolejnych zmian. Podaj oba składniki przy zamianie, tylko oryginalny przy usuwaniu, tylko nowy przy dodawaniu.',
    'Przy dodawaniu i zamianie podaj ilość na osobę i jednostkę. Wklejaj tylko wartości. Nie zmieniaj nagłówków.'
  ].forEach((hint, i) => {
    const cell = contents.getCell(i + 1, 3);
    cell.value = hint;
    style(cell, 'computed');
    contents.getRow(i + 1).height = 44;
  });
  writeProducts(workbook.addWorksheet(productsTitle), book, end);
  writeLists(workbook.addWorksheet(listsTitle), end);
  const used = new Set([contentsTitle, productsTitle, listsTitle, templateTitle, 'History'].map(name => name.toLowerCase()));
  book.recipies.forEach((recipie, i) => {
    const base = recipie.name.replace(/[\\/?*:\[\]']/g, ' ').trim() || 'Przepis';
    // ExcelJS enforces Excel's 31-character limit in UTF-16 code units.
    // Remove an incomplete surrogate pair only from the tab, never from A1.
    const tabName = (suffix = '') => base.slice(0, 31 - suffix.length).replace(/[\uD800-\uDBFF]$/u, '') + suffix;
    let title = tabName();
    for (let count = 2; used.has(title.toLowerCase()); count++) {
      title = tabName(' ' + count);
    }
    used.add(title.toLowerCase());
    link(contents.getCell(i + 4, 2), title, recipie.name);
    writeRecipie(workbook.addWorksheet(title), book, recipie);
  });
  writeRecipie(workbook.addWorksheet(templateTitle), book);
  return workbook.xlsx.writeBuffer();
}
