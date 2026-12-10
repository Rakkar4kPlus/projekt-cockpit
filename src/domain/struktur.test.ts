import { describe, expect, it } from 'vitest';
import {
  StrukturFehler,
  baueIndex,
  budgetAktuell,
  elementAendern,
  elementHinzufuegen,
  elementLoeschen,
  elementVerschieben,
  nachtragEntfernen,
  nachtragHinzufuegen,
  validiereStruktur,
} from './struktur';
import { berechneKennzahlen } from './kennzahlen';
import { CFG_NETTO, beleg, id, rechnung, strukturG, zaehler } from './__fixtures__/i12578';
import type { Element } from './types';

const keine = () => 0;
const kz = (el: Element[], belege = [] as ReturnType<typeof rechnung>[]) => {
  const k = berechneKennzahlen(el, belege, CFG_NETTO);
  return (kurz: string) => k.get(id(kurz))!;
};
const nt = (betragRp: number, begruendung = 'Test') => ({ datum: '2026-12-01', betragRp, begruendung });

describe('Struktur G (Fixture)', () => {
  it('STR-00 Grundzustand G ist gültig; 7 Blätter, 6 obere Elemente', () => {
    const g = strukturG();
    expect(validiereStruktur(g)).toEqual([]);
    const idx = baueIndex(g);
    expect(g.filter((e) => idx.istBlatt(e.id))).toHaveLength(7);
    expect(idx.ebene(id('789.11'))).toBe(3);
    expect(idx.blaetterUnter(id('789')).map((e) => e.id)).toEqual(
      ['789.10', '789.11', '789.12', '789.13'].map(id),
    );
  });

  it('STR-00b validiereStruktur erkennt Budget auf oberer Ebene, Vorgabe auf Blatt, doppelte Nummer', () => {
    const g = strukturG().map((e) =>
      e.id === id('789') ? { ...e, budgetOriginalRp: 1 } : e.id === id('789.10') ? { ...e, budgetVorgabeRp: 1 } : e,
    );
    g.push({ ...g[1]!, id: 'x' });
    const f = validiereStruktur(g);
    expect(f.some((x) => x.includes('nur auf Blattebene'))).toBe(true);
    expect(f.some((x) => x.includes('keine Budget-Vorgabe'))).toBe(true);
    expect(f.some((x) => x.includes('kommt 2× vor'))).toBe(true);
  });
});

describe('BUD – Budget, Nachträge, Vorgabe-Abweichung', () => {
  it('BUD-01 Nachtrag 699.01 +5000.00 → 15000000; Wurzel 20245000; Abweichung +500000', () => {
    const el = nachtragHinzufuegen(strukturG(), id('699.01'), nt(500000, 'Zusatzpumpe'), 'n1');
    const k = kz(el);
    expect(k('699.01').budget).toBe(15000000);
    expect(k('').budget).toBe(20245000);
    expect(k('').vorgabe).toBe(19745000);
    expect(k('').abweichung).toBe(500000);
  });
  it.todo('BUD-01b Protokolleintrag «budget-nachtrag» (Protokoll, Phase 3)');

  it('BUD-02 Nachtrag 789.13 −1500.00 → 789.13 0; 789 1500000; Wurzel 19595000; Abweichung −150000', () => {
    const el = nachtragHinzufuegen(strukturG(), id('789.13'), nt(-150000), 'n1');
    const k = kz(el);
    expect(k('789.13').budget).toBe(0);
    expect(k('789').budget).toBe(1500000);
    expect(k('').budget).toBe(19595000);
    expect(k('').abweichung).toBe(-150000);
  });

  it('BUD-03 Nachträge 788.10 +2000.00 / −500.00 → 1950000; Wurzel 19895000; Abweichung +150000; Reihenfolge egal', () => {
    let a = nachtragHinzufuegen(strukturG(), id('788.10'), nt(200000), 'n1');
    a = nachtragHinzufuegen(a, id('788.10'), nt(-50000), 'n2');
    let b = nachtragHinzufuegen(strukturG(), id('788.10'), nt(-50000), 'n2');
    b = nachtragHinzufuegen(b, id('788.10'), nt(200000), 'n1');
    for (const el of [a, b]) {
      const k = kz(el);
      expect(k('788.10').budget).toBe(1950000);
      expect(k('').budget).toBe(19895000);
      expect(k('').abweichung).toBe(150000);
    }
    expect(budgetAktuell(nachtragEntfernen(a, id('788.10'), 'n1').find((e) => e.id === id('788.10'))!)).toBe(1750000);
  });

  it('BUD-04 Nachtrag 789.13 −2000.00 → Fehler (Budget aktuell −500.00), nichts geändert', () => {
    const g = strukturG();
    const vorher = structuredClone(g);
    expect(() => nachtragHinzufuegen(g, id('789.13'), nt(-200000))).toThrow(StrukturFehler);
    expect(g).toEqual(vorher);
  });

  it('BUD-04b Nachtrag entfernen, der Budget negativ machen würde → Fehler', () => {
    let el = nachtragHinzufuegen(strukturG(), id('789.13'), nt(100000), 'plus');
    el = nachtragHinzufuegen(el, id('789.13'), nt(-200000), 'minus');
    expect(() => nachtragEntfernen(el, id('789.13'), 'plus')).toThrow(StrukturFehler);
  });

  it('BUD-05 Vorgabe 789 = 16000.00 → Budget 789 = Summe 1650000, Abweichung +50000', () => {
    const el = elementAendern(strukturG(), id('789'), { budgetVorgabeRp: 1600000 });
    const k = kz(el, [rechnung('R1', '789.11', 165000)]);
    expect(k('789').budget).toBe(1650000);
    expect(k('789').abweichung).toBe(50000);
    expect(k('789').rest).toBe(1650000 - 165000);
    expect(k('789').ausschoepfungBp).toBe(1000); // 165000/1650000 = 10.00 %
  });

  it('BUD-06 Vorgabe Wurzel 200000.00 → Budget 19745000, Abweichung −255000, Vorgabe fliesst nicht in Summen', () => {
    const el = elementAendern(strukturG(), id(''), { budgetVorgabeRp: 20000000 });
    const k = kz(el);
    expect(k('').budget).toBe(19745000);
    expect(k('').abweichung).toBe(-255000);
    expect(k('').rest).toBe(19745000);
  });

  it('BUD-07 Nachtrag auf oberes Element 789 → Fehler', () => {
    expect(() => nachtragHinzufuegen(strukturG(), id('789'), nt(100000))).toThrow(/Blattebene/);
  });

  it('BUD-08 Budget/Vorgabe nur auf passender Ebene; Nachtrag 0 und ohne Begründung → Fehler', () => {
    expect(() => elementAendern(strukturG(), id('789'), { budgetOriginalRp: 1 })).toThrow(StrukturFehler);
    expect(() => elementAendern(strukturG(), id('789.10'), { budgetVorgabeRp: 1 })).toThrow(StrukturFehler);
    expect(() => elementAendern(strukturG(), id('789.10'), { budgetOriginalRp: -1 })).toThrow(StrukturFehler);
    expect(() => nachtragHinzufuegen(strukturG(), id('789.10'), nt(0))).toThrow(StrukturFehler);
    expect(() => nachtragHinzufuegen(strukturG(), id('789.10'), nt(100, '  '))).toThrow(StrukturFehler);
  });
});

describe('STR – Strukturänderungen, Löschschutz', () => {
  it('STR-01 789.13 löschen (ohne Belege) → 789 1500000; Wurzel 19595000; Abweichung −150000', () => {
    const { elemente, geloescht } = elementLoeschen(strukturG(), id('789.13'), keine);
    expect(geloescht.map((e) => e.id)).toEqual([id('789.13')]);
    const k = kz(elemente);
    expect(k('789').budget).toBe(1500000);
    expect(k('').budget).toBe(19595000);
    expect(k('').abweichung).toBe(-150000);
  });
  it.todo('STR-01b Protokolleintrag «element-geloescht» (Protokoll, Phase 3)');

  it('STR-02 789.12 mit Rechnung 500.00 löschen → gesperrt', () => {
    const belege = [rechnung('R1', '789.12', 50000)];
    expect(() => elementLoeschen(strukturG(), id('789.12'), zaehler(belege))).toThrow(/Buchungen auf .*789\.12/);
  });

  it('STR-03 Teilbaum 789 löschen, Offerte auf 789.12 → gesperrt (Offerte zählt als Beleg)', () => {
    const belege = [beleg({ id: 'O1', typ: 'offerte', pos: [{ el: '789.12', nettoBwRp: 100000 }] })];
    expect(() => elementLoeschen(strukturG(), id('789'), zaehler(belege))).toThrow(StrukturFehler);
  });

  it('STR-03b Wurzel löschen → gesperrt; Teilbaum ohne Belege löschen → alle Nachfahren weg', () => {
    expect(() => elementLoeschen(strukturG(), id(''), keine)).toThrow(StrukturFehler);
    const { elemente, geloescht } = elementLoeschen(strukturG(), id('789'), keine);
    expect(geloescht).toHaveLength(5);
    expect(kz(elemente)('').budget).toBe(19745000 - 1650000);
  });

  it('STR-04 Kind unter 789.11 → Budget 6000.00 + Nachträge auf Kind übertragen; Wurzel unverändert', () => {
    let el = nachtragHinzufuegen(strukturG(), id('789.11'), nt(10000), 'n1');
    const r = elementHinzufuegen(el, id('789.11'), { nummer: 'I.12578.01.789.11.01', bezeichnung: 'Kind' }, keine, id('789.11.01'));
    el = r.elemente;
    expect(r.budgetUebertragen).toBe(true);
    expect(validiereStruktur(el)).toEqual([]);
    const k = kz(el);
    expect(k('789.11.01').budget).toBe(610000);
    expect(k('789.11').budget).toBe(610000);
    expect(k('').budget).toBe(19755000);
    const eltern = el.find((e) => e.id === id('789.11'))!;
    expect(eltern.budgetOriginalRp).toBeUndefined();
    expect(eltern.nachtraege).toBeUndefined();
  });

  it('STR-05 Kind unter 789.12 mit Rechnung → gesperrt', () => {
    const belege = [rechnung('R1', '789.12', 50000)];
    expect(() =>
      elementHinzufuegen(strukturG(), id('789.12'), { nummer: 'X', bezeichnung: 'Kind' }, zaehler(belege)),
    ).toThrow(/Blatt bleiben/);
  });

  it('STR-05b Kind mit bestehender Nummer / leerer Bezeichnung → Fehler', () => {
    expect(() =>
      elementHinzufuegen(strukturG(), id('789'), { nummer: 'i.12578.01.789.10', bezeichnung: 'x' }, keine),
    ).toThrow(/existiert bereits/);
    expect(() => elementHinzufuegen(strukturG(), id('789'), { nummer: 'neu', bezeichnung: ' ' }, keine)).toThrow();
  });

  it('STR-06 789.13 (Rechnung 500.00) unter 788 verschieben → 788 1950000 / Ist 50000; 789 1500000 / Ist 0; Wurzel unverändert', () => {
    const belege = [rechnung('R1', '789.13', 50000)];
    const el = elementVerschieben(strukturG(), id('789.13'), id('788'), zaehler(belege));
    const k = kz(el, belege);
    expect(k('788').budget).toBe(1950000);
    expect(k('788').ist).toBe(50000);
    expect(k('789').budget).toBe(1500000);
    expect(k('789').ist).toBe(0);
    expect(k('').budget).toBe(19745000);
    expect(k('').ist).toBe(50000);
    expect(belege[0]!.positionen[0]!.elementId).toBe(id('789.13'));
  });

  it('STR-07 789.13 unter 789.10 (hat Rechnung) verschieben → gesperrt', () => {
    const belege = [rechnung('R1', '789.10', 50000)];
    expect(() => elementVerschieben(strukturG(), id('789.13'), id('789.10'), zaehler(belege))).toThrow(StrukturFehler);
  });

  it('STR-07b Verschieben unter Blatt mit eigenem Budget → gesperrt (Budget zuerst auf 0)', () => {
    expect(() => elementVerschieben(strukturG(), id('789.13'), id('789.10'), keine)).toThrow(/eigenes Budget/);
  });

  it('STR-08 789 unter 789.11 verschieben → gesperrt (Zyklus)', () => {
    expect(() => elementVerschieben(strukturG(), id('789'), id('789.11'), keine)).toThrow(StrukturFehler);
    expect(() => elementVerschieben(strukturG(), id('789'), id('789'), keine)).toThrow(StrukturFehler);
  });

  it('STR-09 PSP-Nummer 789.11 → 789.21 ändern → Beleg bleibt auf id, Kennzahlen unverändert', () => {
    const belege = [rechnung('R1', '789.11', 100000)];
    const vorher = kz(strukturG(), belege);
    const el = elementAendern(strukturG(), id('789.11'), { nummer: 'I.12578.01.789.21' });
    const nachher = kz(el, belege);
    expect(el.find((e) => e.id === id('789.11'))!.nummer).toBe('I.12578.01.789.21');
    for (const x of ['789.11', '789', '']) expect(nachher(x)).toEqual(vorher(x));
  });

  it('STR-10 AGG-05 ohne Rechnung: 789.11.01 und .02 löschen → 789.11 Blatt mit 0; 789 1050000; Wurzel 19145000; Abweichung −600000', () => {
    let el = elementHinzufuegen(strukturG(), id('789.11'), { nummer: 'I.12578.01.789.11.01', bezeichnung: 'a' }, keine, id('789.11.01')).elemente;
    el = elementHinzufuegen(el, id('789.11'), { nummer: 'I.12578.01.789.11.02', bezeichnung: 'b' }, keine, id('789.11.02')).elemente;
    el = elementLoeschen(el, id('789.11.01'), keine).elemente;
    el = elementLoeschen(el, id('789.11.02'), keine).elemente;
    expect(validiereStruktur(el)).toEqual([]);
    const e = el.find((x) => x.id === id('789.11'))!;
    expect(e.budgetOriginalRp).toBe(0);
    const k = kz(el);
    expect(k('789.11').budget).toBe(0);
    expect(k('789').budget).toBe(1050000);
    expect(k('').budget).toBe(19145000);
    expect(k('').abweichung).toBe(-600000);
  });
  it.todo('STR-10b Hinweis «Budget neu erfassen» nach Rückfall zum Blatt (UI, Phase 2/3)');
});
