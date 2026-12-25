import { Workbook } from 'exceljs';
import { Cookbook } from '../src/model/cookbook';
import { exportCookbook, importCookbook } from '../src/data/cookbookExcel';
import supplies from '../src/data/supplies.json';
import recipies from '../src/data/recipies.json';

describe('cookbook Excel', () => {
  const book = new Cookbook({ version: 1, name: 'CyberOchmistrz', author: '', supplies, recipies });

  describe('export', () => {
    it('should include a linked, editable template and ingredient formulas', async () => {
      const file = new Workbook();
      await file.xlsx.load(await exportCookbook(book));
      // Contents, products and template supplement the individual recipe sheets.
      expect(file.worksheets).toHaveLength(recipies.length + 3);
      expect(file.worksheets.every(sheet => sheet.getCell('Z1').text && sheet.getCell('AA1').value === 1)).toBe(true);
      expect(file.worksheets[0].getCell('B4').hyperlink).toContain('Jajecznica');
      const template = file.getWorksheet('Szablon przepisu')!;
      expect(template.getCell('A11').dataValidation.formulae).toEqual(['Skladniki']);
      expect(template.getCell('C11').formula).toContain('VLOOKUP');
      expect(file.getWorksheet('Produkty')!.getColumn('I').hidden).toBe(true);
      expect(file.worksheets.every(sheet => sheet.name.length <= 31)).toBe(true);
    });
  });

  describe('import', () => {
    async function sample() {
      const file = new Workbook();
      await file.xlsx.readFile('public/cookbook.xlsx');
      return file;
    }

    it('should restore all original properties from the shipped file and a fresh export', async () => {
      const original = { ...book.toJSON(), supplies, recipies };
      const restored = await importCookbook(await (await sample()).xlsx.writeBuffer());
      expect(restored.toJSON()).toEqual(original);
      expect((await importCookbook(await exportCookbook(restored))).toJSON()).toEqual(original);
    });

    it('should resolve a renamed ingredient once and discover a filled template copy', async () => {
      const file = await sample();
      const products = file.getWorksheet('Produkty')!;
      products.getCell(supplies.findIndex(item => item.id === 'jajka') + 2, 1).value = 'Jaja';
      const copy = file.addWorksheet('Kopia');
      copy.model = { ...file.getWorksheet('Szablon przepisu')!.model, name: 'Kopia', id: copy.id };
      copy.getCell('A1').value = 'Nowy przepis';
      copy.getCell('B4').value = 1;
      for (const row of [5, 6, 7, 8]) copy.getCell(row, 2).value = row === 5 ? 'Tak' : 'Nie';
      copy.getCell('A11').value = 'Jajka';
      copy.getCell('B11').value = 1;
      copy.getCell('B24').value = 'Ugotuj';
      const resolve = jest.fn(async () => 'jajka');
      const result = await importCookbook(await file.xlsx.writeBuffer(), resolve);
      expect(resolve).toHaveBeenCalledTimes(1);
      expect(result.recipies.at(-1)?.name).toBe('Nowy przepis');
      expect(result.recipies.at(-1)?.ingredients[0].id).toBe('jajka');
    });

    it('should identify invalid files, versions and quantities', async () => {
      await expect(importCookbook(new ArrayBuffer(0))).rejects.toThrow(/XLSX/);
      const file = await sample();
      file.worksheets[2].getCell('B11').value = -1;
      await expect(importCookbook(await file.xlsx.writeBuffer())).rejects.toThrow(/Jajecznica.*B11/);
      file.worksheets[0].getCell('AA1').value = 0;
      await expect(importCookbook(await file.xlsx.writeBuffer())).rejects.toThrow(/AA1/);
    });
  });
});
