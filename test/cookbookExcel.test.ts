import { Workbook } from 'exceljs';
import { Cookbook } from '../src/model/cookbook';
import { exportCookbook } from '../src/data/cookbookExcel';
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
});
