import { Workbook, Worksheet } from 'exceljs';
import { readFileSync } from 'node:fs';
import { Cookbook, isCookbookId } from '../src/model/cookbook';
import { independentCopy, importCookbook, migrateCookbook, migrateStoredCookbook } from '../src/data/cookbookExcel';
import { createTemplate } from '../src/data/cookbookTemplate';
import supplies from './fixtures/supplies.json';
import recipies from './fixtures/recipies.json';

describe('cookbook Excel', () => {
  const sample = Uint8Array.from(readFileSync('public/cookbook.xlsx')).buffer;
  let template: ArrayBuffer;
  beforeAll(async () => { template = await createTemplate(); });

  const open = async (data = template) => new Workbook().xlsx.load(data);
  const read = async (file: Workbook) => importCookbook(await file.xlsx.writeBuffer());
  function product(sheet: Worksheet, row: number, name: string, unit = 'g', dimension = 'Masa') {
    sheet.getRow(row).values = [name, unit, 'inne', ' Tak ', 'Tak', 'Tak', null, null, dimension];
  }

  async function example() {
    const file = await open();
    const products = file.getWorksheet('Produkty')!;
    product(products, 2, 'Mąka pszenna');
    product(products, 3, 'Czosnek', 'ząbek', 'Sztuki');
    product(products, 4, 'Jabłka', 'kg');
    product(products, 5, 'Mleko', 'l', 'Objętość');
    const sheet = file.getWorksheet('Szablon przepisu')!;
    sheet.name = 'Placek';
    sheet.getCell('A1').value = 'Placek';
    sheet.getCell('B4').value = 1;
    // The four meal flags start in B5.
    for (const row of [5, 6, 7, 8]) sheet.getCell(row, 2).value = row === 5 ? 'Tak' : 'Nie';
    sheet.getRow(11).values = [' MĄKA   pszenna ', 25, 'dag'];
    sheet.getRow(12).values = ['Czosnek', 0.5, 'ząbek'];
    // Standard template has 12 ingredient rows and 8 steps, followed by variants from row 33.
    sheet.getCell('B24').value = 'Piecz.';
    return { file, products, sheet };
  }

  describe('templates', () => {
    it('should give each template a stable independent ID, ignore blank templates and support literal product names', async () => {
      const file = await open();
      const book = await read(file);
      expect(isCookbookId(book.cookbookId)).toBe(true);
      expect(book.cookbookId).not.toBe((await importCookbook(await createTemplate())).cookbookId);
      expect(book.recipies).toHaveLength(0);
      const sheet = file.getWorksheet('Szablon przepisu')!;
      sheet.name = 'Wzór';
      const products = file.getWorksheet('Produkty')!;
      const lists = file.getWorksheet('Listy')!;
      expect(lists.state).toBe('veryHidden');
      expect(lists.getCell('D2').formula).toContain('TRIM');
      expect(sheet.getCell('A11').dataValidation.formulae).toEqual(['Skladniki']);
      expect(sheet.getCell('B33').dataValidation.formulae).toEqual(['$A$11:$A$22']);
      expect(sheet.getCell('C33').dataValidation.formulae).toEqual(['Skladniki']);
      for (const cell of ['C11', 'E33']) {
        const formula = sheet.getCell(cell).dataValidation.formulae[0];
        expect(formula).toContain('TRIM');
        expect(formula).toContain('ListyJednostek');
        expect(formula).toContain('~*');
        expect(formula).toContain('~?');
      }
      // Row 255 used to fall outside the named list and filter.
      product(products, 255, 'A*');
      product(products, 256, 'A??');
      expect(file.definedNames.getRanges('Skladniki').ranges[0]).toContain('$A$501');
      expect(products.autoFilter).toContain('N501');
      const result = await read(file);
      expect(result.cookbookId).toBe(book.cookbookId);
      expect(result.catalog.ingredients.map(item => item.name)).toEqual(['A*', 'A??']);
      // Row 502 is the first row beyond the generated list of 500 products.
      product(products, 502, 'Poza listą');
      await expect(read(file)).rejects.toThrow(/Produkty!A502.*501/);
    });

    it('should ship the original catalog with ratios, formulas and an example variant', async () => {
      const book = await importCookbook(sample);
      expect(book.catalog.all).toHaveLength(supplies.length);
      expect(book.recipies).toHaveLength(recipies.length);
      expect(book.catalog.getById('czosnek')?.purchase).toMatchObject({ amount: 1, unit: 'główka', culinaryAmount: 10 });
      expect(book.recipies.find(item => item.id === 'kurczak curry')?.variants[0].name).toBe('Z tofu');
      const file = await open(sample);
      expect(file.getWorksheet('Spis treści')!.getCell('B4').hyperlink).toContain('Jajecznica');
      expect(file.worksheets.every(sheet => sheet.getCell('AA1').value === 2)).toBe(true);
    });

    it('should change only the UUID for a copy, preserving formulas, variants and unrelated shared strings', async () => {
      const { file, sheet } = await example();
      const id = file.getWorksheet('Spis treści')!.getCell('AB1').text;
      sheet.getCell('B9').value = id;
      sheet.getRow(33).values = ['Bez czosnku', 'Czosnek'];
      sheet.getCell('H4').value = { formula: '1+1', result: 2 };
      const data = await file.xlsx.writeBuffer();
      const original = await importCookbook(data);
      const copied = await independentCopy(data);
      const result = await importCookbook(copied);
      expect(result.cookbookId).not.toBe(id);
      expect(result.cookbookHash).toBe(original.cookbookHash);
      expect(result.recipies[0].description).toBe(id);
      expect(result.recipies[0].variants[0].name).toBe('Bez czosnku');
      const copy = (await open(copied)).getWorksheet('Placek')!;
      expect(copy.getCell('H4').formula).toBe('1+1');
      expect(copy.getCell('C11').dataValidation).toEqual(sheet.getCell('C11').dataValidation);
      expect((await importCookbook(data)).cookbookId).toBe(id);
    });
  });

  describe('import', () => {
    it('should accept literal header words and preserve recipe names across the worksheet length boundary', async () => {
      const { file, products, sheet } = await example();
      // The emoji crosses ExcelJS's 31-code-unit tab name boundary.
      const digits = '1'.repeat(30);
      sheet.getCell('A1').value = digits + '🍎';
      products.getCell('A2').value = 'Krok';
      sheet.getCell('A11').value = 'Krok';
      sheet.getCell('B24').value = 'Jednostka';
      const book = await read(file);
      expect(book.recipies[0].ingredients[0].id).toBe('krok');
      expect(book.recipies[0].instructions).toEqual(['Jednostka']);
      const generated = await open(await createTemplate(book));
      expect(generated.getWorksheet(digits)?.getCell('A1').text).toBe(digits + '🍎');
    });

    it('should resolve names exactly after normalization and apply grouped changes to the base', async () => {
      const { file, sheet, products } = await example();
      products.getCell('J2').value = 'Masa';
      products.getCell('K2').value = 'kg';
      sheet.getRow(33).values = ['Słodki', 'Czosnek', 'Jabłka', 120, 'g'];
      sheet.getRow(34).values = [' słodki ', null, 'Mleko', 10, 'cl'];
      sheet.getRow(35).values = ['Bez czosnku', 'Czosnek'];
      const result = await read(file);
      const dish = result.recipies[0];
      expect(result.catalog.getById('mąka pszenna')?.purchaseUnit).toBe('kg');
      expect(dish.ingredients[0]).toMatchObject({ id: 'mąka pszenna', unit: 'dag' });
      expect(dish.variants.map(item => item.name)).toEqual(['Słodki', 'Bez czosnku']);
      expect(dish.ingredientsForVariant('Słodki').map(item => item.id).sort()).toEqual(['jabłka', 'mleko', 'mąka pszenna']);
      expect(dish.ingredientsForVariant('Bez czosnku')).toHaveLength(1);
      sheet.getCell('A1').font = { bold: true };
      expect((await read(file)).cookbookHash).toBe(result.cookbookHash);
      products.getCell('F4').value = 'Nie';
      expect((await read(file)).cookbookHash).not.toBe(result.cookbookHash);
    });

    it('should diagnose independent failures in one pass, including false and zero formula results', async () => {
      const { file, products, sheet } = await example();
      file.getWorksheet('Spis treści')!.getCell('AB1').value = { formula: '"uuid"' };
      products.getCell('E2').value = 'Nie';
      products.getCell('G2').value = { formula: '1-1', result: 0 };
      product(products, 6, '  MĄKA   PSZENNA ');
      sheet.getCell('C10').value = 'Sos';
      sheet.getCell('A11').value = 'jablka';
      sheet.getCell('B11').value = -1;
      sheet.getCell('A23').value = 'Etap';
      sheet.getCell('B24').value = { formula: '1=2', result: false };
      sheet.getCell('B25').value = { formula: '1+1' };
      const message = await read(file).then(() => '', (error: Error) => error.message);
      for (const cell of ['Spis treści!AB1', 'Produkty!A2', 'Produkty!A6', 'Produkty!F2', 'Produkty!G2',
        'Placek!C10', 'Placek!A11', 'Placek!B11', 'Placek!A23', 'Placek!B24', 'Placek!B25']) {
        expect(message).toContain(cell);
      }
      expect(message).toContain('Nieznany składnik „jablka”');
    });

    it('should reject incompatible units, incomplete estimates and invalid variant rows', async () => {
      const { file, sheet, products } = await example();
      products.getCell('J3').value = 'Sztuki';
      products.getCell('K3').value = 'główka';
      products.getCell('L3').value = 0;
      products.getCell('M3').value = -1;
      products.getCell('N3').value = 'szt.';
      products.getCell('B5').value = 'kg';
      sheet.getCell('C12').value = 'główka';
      sheet.getRow(33).values = ['Pusty'];
      sheet.getRow(34).values = ['Błędny', 'Jabłka', 'Mleko', 1, 'l'];
      sheet.getRow(35).values = ['Błędny', 'Czosnek', null, 2, 'g'];
      sheet.getRow(36).values = ['Błędny', 'Czosnek', 'Jabłka'];
      const message = await read(file).then(() => '', (error: Error) => error.message);
      for (const cell of ['L3', 'M3', 'N3', 'B5', 'C12', 'B33', 'B34', 'E34', 'D35', 'E35', 'B36', 'D36', 'E36']) {
        expect(message).toContain('!' + cell + ' ');
      }
    });

    it('should reject unreadable files and unsupported metadata', async () => {
      await expect(importCookbook(new ArrayBuffer(0))).rejects.toThrow(/XLSX/);
      const file = await open();
      file.worksheets[0].getCell('AA1').value = 0;
      await expect(read(file)).rejects.toThrow(/AA1/);
    });

    it('should reject a recipe mislabeled as the list sheet and diagnose a missing list sheet', async () => {
      const { file, sheet } = await example();
      sheet.getCell('Z1').value = 'lists';
      await expect(read(file)).rejects.toThrow(/Placek!Z1.*Listy/);
      sheet.getCell('Z1').value = 'recipie';
      file.removeWorksheet('Listy');
      await expect(read(file)).rejects.toThrow(/Listy!Z1/);
    });
  });

  describe('explicit migration', () => {
    it('should require conversion of v1 and carry the catalog unit into the recipe', async () => {
      const { file, products, sheet } = await example();
      file.removeWorksheet('Listy');
      for (const tab of file.worksheets) tab.getCell('AA1').value = 1;
      products.getCell('B1').value = 'Jednostka';
      products.getCell('B2').value = 'gramy';
      sheet.getCell('C11').value = { formula: 'VLOOKUP(A11,Produkty!A:B,2,FALSE)' };
      sheet.getRow(32).values = [];
      const data = await file.xlsx.writeBuffer();
      await expect(importCookbook(data)).rejects.toThrow(/Konwertuj/);
      const result = await importCookbook(await migrateCookbook(data));
      expect(result.recipies[0].ingredients[0]).toMatchObject({ id: 'mąka pszenna', unit: 'g' });
      expect(isCookbookId(result.cookbookId)).toBe(true);
    });

    it('should resolve stored legacy IDs to names before creating the converted template', async () => {
      const old = JSON.stringify({ version: 1, name: 'Stara', author: '', supplies, recipies });
      const book: Cookbook = await importCookbook(await migrateStoredCookbook(old));
      expect(book.name).toBe('Stara');
      expect(book.catalog.getById('czosnek')?.unit).toBe('ząbek');
      expect(book.recipies[0].ingredients[1].id).toBe('sól');
    });
  });
});
