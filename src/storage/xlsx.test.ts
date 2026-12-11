import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { erstelleXlsx, spalte } from './xlsx';

describe('XLSX', () => {
  it('XLS-01 Spaltenbuchstaben', () => {
    expect([0, 25, 26, 27, 701, 702].map(spalte)).toEqual(['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA']);
  });
  it('XLS-02 Pakete, Blattnamen eindeutig/gekürzt, Werte exakt, XML escaped', () => {
    const x = erstelleXlsx([
      { name: 'Belege', spalten: ['Text', 'CHF'], zeilen: [[{ t: 's', v: 'A & <B>' }, { t: 'chf', rp: 19_745_000 }]] },
      { name: 'Belege', spalten: ['X'], zeilen: [] },
      { name: 'Ein sehr langer Name mit / Zeichen über 31', spalten: ['X'], zeilen: [] },
    ]);
    const z = unzipSync(x);
    expect(Object.keys(z).sort()).toEqual(['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml', 'xl/worksheets/sheet3.xml']);
    const wb = strFromU8(z['xl/workbook.xml']!);
    expect(wb).toContain('name="Belege"');
    expect(wb).toContain('name="Belege_2"');
    expect(wb).toContain('name="Ein sehr langer Name mit - Zeic"');
    const s1 = strFromU8(z['xl/worksheets/sheet1.xml']!);
    expect(s1).toContain('<v>197450.00</v>');
    expect(s1).toContain('A &amp; &lt;B&gt;');
  });
});
