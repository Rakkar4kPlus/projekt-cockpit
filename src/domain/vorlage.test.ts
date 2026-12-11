import { describe, expect, it } from 'vitest';
import { STANDARD_VORLAGE, leeresProjekt, ordnerName, projektAusVorlage, vorlageAusProjekt } from './vorlage';
import { StrukturFehler, baueIndex, validiereStruktur } from './struktur';
import { berechneKennzahlen } from './kennzahlen';
import { CFG_NETTO, PNR, strukturG } from './__fixtures__/i12578';
import type { Element, Projekt } from './types';

const idGen = () => {
  let n = 0;
  return () => `id-${++n}`;
};

describe('VOR – Vorlage (eigene IDs, nicht in 03-testfaelle)', () => {
  it('VOR-01 Standardvorlage ist gültig: 13 Elemente, 7 Blätter mit Budget 0', () => {
    expect(validiereStruktur(STANDARD_VORLAGE.elemente)).toEqual([]);
    expect(STANDARD_VORLAGE.elemente).toHaveLength(13);
    const idx = baueIndex(STANDARD_VORLAGE.elemente);
    const blaetter = STANDARD_VORLAGE.elemente.filter((e) => idx.istBlatt(e.id));
    expect(blaetter.map((e) => e.nummer)).toEqual([
      '.01.699.01', '.01.788.10', '.01.789.10', '.01.789.11', '.01.789.12', '.01.789.13', '.01.999.99',
    ]);
    expect(blaetter.every((e) => e.budgetOriginalRp === 0)).toBe(true);
  });

  it('VOR-02 projektAusVorlage I.12578 → volle Nummern, neue IDs, Parent-Bezüge umgemappt, Budget 0', () => {
    const p = projektAusVorlage(STANDARD_VORLAGE, { projektNr: ` ${PNR} `, bezeichnung: 'Testprojekt', testdaten: true }, idGen());
    expect(p.projektNr).toBe(PNR);
    expect(p.testdaten).toBe(true);
    expect(p.vorlage).toBe('kostenstruktur-standard');
    expect(p.elemente.map((e) => e.nummer)).toEqual(
      ['', '.01', '.01.699', '.01.699.01', '.01.788', '.01.788.10', '.01.789', '.01.789.10', '.01.789.11', '.01.789.12', '.01.789.13', '.01.999', '.01.999.99'].map((s) => PNR + s),
    );
    expect(p.elemente[0]!.bezeichnung).toBe('Testprojekt');
    expect(p.elemente.every((e) => e.id.startsWith('id-'))).toBe(true);
    expect(validiereStruktur(p.elemente)).toEqual([]);
    const k = berechneKennzahlen(p.elemente, [], CFG_NETTO);
    expect(k.get(p.elemente[0]!.id)!.budget).toBe(0);
    expect(k.get(p.elemente[0]!.id)!.ampel).toBe('neutral');
    expect(p.erstellt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
  });

  it('VOR-03 Vorlage wird nicht verändert (Kopie)', () => {
    const vorher = structuredClone(STANDARD_VORLAGE);
    const p = projektAusVorlage(STANDARD_VORLAGE, { projektNr: 'P1', bezeichnung: 'x' }, idGen());
    p.elemente[3]!.budgetOriginalRp = 999;
    expect(STANDARD_VORLAGE).toEqual(vorher);
  });

  it('VOR-05 Vorlage als Proxy (wie Svelte-$state) → Projekt wird angelegt (Hotfix 1.0.1)', () => {
    const proxy = new Proxy(STANDARD_VORLAGE, {
      get: (t, k) => {
        const v = Reflect.get(t, k);
        return k === 'elemente' ? (v as Element[]).map((e) => new Proxy(e, {})) : v;
      },
    });
    const p = projektAusVorlage(proxy, { projektNr: 'X.1', bezeichnung: 'Proxy' });
    expect(p.elemente).toHaveLength(13);
    expect(p.elemente[0]!.nummer).toBe('X.1');
  });
  it('VOR-04 Projektnummer/Bezeichnung leer → Fehler', () => {
    expect(() => projektAusVorlage(STANDARD_VORLAGE, { projektNr: ' ', bezeichnung: 'x' })).toThrow(StrukturFehler);
    expect(() => projektAusVorlage(STANDARD_VORLAGE, { projektNr: 'P', bezeichnung: '' })).toThrow(StrukturFehler);
  });

  it('VOR-05 vorlageAusProjekt(G) → relative Nummern, Budgets 0, keine Nachträge/Vorgaben; Rundreise ergibt gleiche Struktur', () => {
    const g: Projekt = { schemaVersion: 1, projektNr: PNR, bezeichnung: 'T', status: 'freigegeben', elemente: strukturG() };
    const v = vorlageAusProjekt(g, 'meine');
    expect(v.elemente[0]!.nummer).toBe('');
    expect(v.elemente.find((e) => e.id === 'e-789.11')!.nummer).toBe('.01.789.11');
    expect(v.elemente.filter((e) => e.budgetOriginalRp !== undefined).every((e) => e.budgetOriginalRp === 0)).toBe(true);
    expect(v.elemente.some((e) => e.budgetVorgabeRp !== undefined)).toBe(false);
    const p2 = projektAusVorlage(v, { projektNr: 'I.99999', bezeichnung: 'Neu' }, idGen());
    expect(p2.elemente.map((e) => e.nummer)).toEqual(g.elemente.map((e) => e.nummer.replace(PNR, 'I.99999')));
    expect(validiereStruktur(p2.elemente)).toEqual([]);
  });

  it('VOR-06 leeresProjekt → nur Wurzel als Blatt mit Budget 0', () => {
    const p = leeresProjekt({ projektNr: 'P2', bezeichnung: 'Leer' }, idGen());
    expect(p.elemente).toHaveLength(1);
    expect(p.elemente[0]!.nummer).toBe('P2');
    expect(p.elemente[0]!.budgetOriginalRp).toBe(0);
  });

  it('VOR-07 ordnerName ersetzt unzulässige Zeichen', () => {
    expect(ordnerName('I.12578')).toBe('I.12578');
    expect(ordnerName(' A/B:C ')).toBe('A-B-C');
    expect(ordnerName('a b')).toBe('a_b');
    expect(ordnerName('  ')).toBe('projekt');
  });
});
