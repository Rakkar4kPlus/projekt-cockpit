/** Export CSV/XLSX-Tabellen (Phase 4). */
import { describe, expect, it } from 'vitest';
import { bpDezimal, exportName, rpDezimal, tabelleBelege, tabellePersonal, tabelleStruktur, zuCsv, type Tabelle } from './export';
import { erstelleTestdaten } from '../seed/testprojekt';
import { berechneKennzahlen } from './kennzahlen';
import { STANDARD_CONFIG } from './types';

const t = erstelleTestdaten(new Date('2026-12-10T09:00:00+01:00'));

describe('EXP – Zahlen', () => {
  it('EXP-01 Rappen → Dezimal exakt, ohne Float', () => {
    expect(rpDezimal(19_745_000)).toBe('197450.00');
    expect(rpDezimal(5)).toBe('0.05');
    expect(rpDezimal(-10_810)).toBe('-108.10');
    expect(rpDezimal(0)).toBe('0.00');
    expect(() => rpDezimal(1.5)).toThrow();
    expect(bpDezimal(8750)).toBe('87.50');
  });
});

describe('EXP – CSV', () => {
  const tab: Tabelle = { name: 'x', spalten: ['A', 'B'], zeilen: [[{ t: 's', v: 'a;b' }, { t: 'chf', rp: 123_456 }], [{ t: 's', v: '=SUMME(1)' }, null], [{ t: 's', v: 'Zitat "x"\nZeile' }, { t: 'int', v: 3 }]] };
  const csv = zuCsv(tab);
  it('EXP-10 BOM, Semikolon, CRLF, Quoting, CSV-Injection entschärft', () => {
    expect(csv.startsWith('﻿A;B\r\n')).toBe(true);
    expect(csv).toContain('"a;b";1234.56\r\n');
    expect(csv).toContain("'=SUMME(1);\r\n");
    expect(csv).toContain('"Zitat ""x""\nZeile";3\r\n');
  });
  it('EXP-11 Dateiname nur sichere Zeichen', () => {
    expect(exportName('I.12578', 'Belege', '2026-12-11', 'csv')).toBe('I.12578_Belege_2026-12-11.csv');
    expect(exportName('A/B C', 'Struktur baum', '2026-12-11', 'xlsx')).toBe('A-B-C_Struktur-baum_2026-12-11.xlsx');
  });
});

describe('EXP – Tabellen aus Testdaten', () => {
  it('EXP-20 Strukturbaum: 1 Zeile je Element, Wurzel-Budget 197450.00', () => {
    const k = berechneKennzahlen(t.projekt.elemente, t.belege.belege, STANDARD_CONFIG, t.personal.buchungen);
    const tab = tabelleStruktur(t.projekt.elemente, k);
    expect(tab.zeilen).toHaveLength(t.projekt.elemente.length);
    expect(tab.zeilen[0]![5]).toEqual({ t: 'chf', rp: 19_745_000 });
  });
  it('EXP-21 Belege: 1 Zeile je Position, Summe Netto CHF = Σ Positionen', () => {
    const tab = tabelleBelege(t.belege.belege, t.projekt.elemente, t.lieferanten.lieferanten);
    const n = t.belege.belege.reduce((s, b) => s + b.positionen.length, 0);
    expect(tab.zeilen).toHaveLength(n);
    const i = tab.spalten.indexOf('Netto CHF');
    const sum = tab.zeilen.reduce((s, r) => s + (r[i]?.t === 'chf' ? r[i].rp : 0), 0);
    expect(sum).toBe(t.belege.belege.flatMap((b) => b.positionen).reduce((s, p) => s + p.nettoChfRp, 0));
    const kurs = tab.zeilen.find((r) => r[1]?.t === 's' && r[1].v === 'DE-2026-0042')![7];
    expect(kurs).toEqual({ t: 'kurs', mikro: 952_300 });
  });
  it('EXP-22 Personalkosten: Monat ISO (QA 4 B1), Betrag 1137.50', () => {
    const tab = tabellePersonal(t.personal.buchungen, t.projekt.elemente, t.personen.personen);
    expect(tab.zeilen).toHaveLength(4);
    expect(tab.zeilen[0]![0]).toEqual({ t: 's', v: '2026-10' });
    expect(tab.zeilen.some((r) => r[9]?.t === 'chf' && r[9].rp === 113_750)).toBe(true);
  });
});
