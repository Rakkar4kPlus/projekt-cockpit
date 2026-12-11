/**
 * Belegvalidierung, Split-Positionen, Duplikate, Löschregeln (beleg.ts).
 * Fälle gemäss docs/konzept/03-testfaelle-buchungslogik.md; Erwartungswerte exakt nachgerechnet (Rappen).
 */
import { describe, expect, it } from 'vitest';
import {
  belegChf,
  dokumentName,
  findeDuplikate,
  normalisiere,
  normalisiereNr,
  positionenNachAnteilen,
  positionenNachNetto,
  pruefeBeleg,
  pruefeLoeschen,
  type BelegKontext,
} from './beleg';
import { berechneKennzahlen } from './kennzahlen';
import { CFG_BRUTTO, CFG_NETTO, PNR, beleg, id, rechnung, strukturG, type BelegSpec } from './__fixtures__/i12578';
import type { Beleg, Element, Lieferant } from './types';

const L: Lieferant[] = [
  { id: 'l-muster', name: 'Muster AG' },
  // fiktive Dubletten im Lieferantenstamm (gleicher Name, andere Schreibweise)
  { id: 'l-muster-klein', name: 'muster ag' },
  { id: 'l-muster-trim', name: '  Muster AG  ' },
  { id: 'l-muster-2ls', name: 'Muster  AG' },
  { id: 'l-beispiel', name: 'Beispiel GmbH' },
];

const ctx = (belege: Beleg[], extra: Partial<BelegKontext> = {}): BelegKontext => ({
  elemente: strukturG(),
  belege,
  alleBelege: belege.map((b) => ({ projektNr: PNR, beleg: b })),
  lieferanten: L,
  ...extra,
});
/** prüft b im Kontext (b selbst gehört noch nicht zu den gespeicherten Belegen, ausser explizit) */
const pruefe = (b: Beleg, gespeichert: Beleg[] = [], extra: Partial<BelegKontext> = {}) => pruefeBeleg(b, ctx(gespeichert, extra));
const ok = { fehler: [], warnungen: [], hinweise: [] };

const bestellung = (bid: string, pos: BelegSpec['pos'], extra: Partial<BelegSpec> = {}) => beleg({ id: bid, typ: 'bestellung', pos, ...extra });
const B1 = (extra: Partial<BelegSpec> = {}) => bestellung('B1', [{ el: '789.12', nettoBwRp: 400000 }], extra);
const O1 = () => beleg({ id: 'O1', typ: 'offerte', pos: [{ el: '789.10', nettoBwRp: 350000 }] });

describe('Validierung Beträge (brutto = netto + MWST, MWST-Toleranz, Kurs)', () => {
  it('Grundfall: Rechnung 789.11 netto 1000.00 / MWST 81.00 / brutto 1081.00 → keine Meldungen', () => {
    const r = rechnung('R1', '789.11', 100000);
    expect([r.nettoRp, r.mwstRp, r.bruttoRp]).toEqual([100000, 8100, 108100]);
    expect(pruefe(r)).toEqual(ok);
  });

  it('MWST 2.6 %: netto 1002.50 → MWST 26.07, brutto 1028.57 → keine Meldungen', () => {
    const r = rechnung('R1', '789.11', 100250, { mwstSatzBp: 260 });
    expect([r.mwstRp, r.bruttoRp]).toEqual([2607, 102857]);
    expect(pruefe(r)).toEqual(ok);
  });

  it('MWST 0 %: netto 980.00 → MWST 0.00, brutto 980.00 → keine Meldungen', () => {
    const r = rechnung('R1', '789.11', 98000, { mwstSatzBp: 0 });
    expect([r.mwstRp, r.bruttoRp]).toEqual([0, 98000]);
    expect(pruefe(r)).toEqual(ok);
  });

  it('RND-06 netto 1235.00, MWST-Belegwert 100.03 (gerechnet 100.04), brutto 1335.03 → speicherbar, nur Hinweis; Belegwerte gelten (Ist brutto 133503)', () => {
    const r = rechnung('R1', '789.11', 123500, { bruttoRp: 133503 });
    expect(r.mwstRp).toBe(10003);
    const e = pruefe(r);
    expect(e.fehler).toEqual([]);
    expect(e.warnungen).toEqual([]);
    expect(e.hinweise).toEqual(['MWST weicht 0.01 vom Rechenwert ab (gerechnet 100.04)']);
    const k = berechneKennzahlen(strukturG(), [r], CFG_BRUTTO).get(id('789.11'))!;
    expect(k.ist).toBe(133503);
  });

  it('RND-07 MWST 100.02 (Diff 0.02), brutto 1335.02 → Warnung (Pflichtbestätigung in UI), kein Fehler', () => {
    const e = pruefe(rechnung('R1', '789.11', 123500, { bruttoRp: 133502 }));
    expect(e.fehler).toEqual([]);
    expect(e.hinweise).toEqual([]);
    expect(e.warnungen).toEqual(['MWST weicht 0.02 vom Rechenwert ab (gerechnet 100.04)']);
  });

  it('RND-08 netto 1000.00, MWST 81.00, brutto 1081.01 → Fehler «Brutto ≠ Netto + MWST (Differenz 0.01)»', () => {
    const r: Beleg = { ...rechnung('R1', '789.11', 100000, { bruttoRp: 108101 }), mwstRp: 8100 };
    const e = pruefe(r);
    expect(e.fehler).toEqual(['Brutto ≠ Netto + MWST (Differenz 0.01)']);
    expect(e.warnungen).toEqual([]);
  });

  it('RND-09 EUR netto 10000.00 / MWST 810.00 / brutto 10810.00 @0.9523 → CHF netto 9523.00, brutto 10294.36; gültig', () => {
    const r = rechnung('R1', '699.01', 1000000, { waehrung: 'EUR', kursMikro: 952300 });
    expect(belegChf(r)).toEqual({ nettoChfRp: 952300, bruttoChfRp: 1029436 });
    expect(pruefe(r)).toEqual(ok);
  });

  it('RND-12b CHF mit Kurs → Fehler; EUR ohne Kurs / Kurs 0 / Kurs nicht ganzzahlig → Fehler (ohne Absturz)', () => {
    const chf: Beleg = { ...rechnung('R1', '789.11', 100000), kursMikro: 1000000 };
    expect(pruefe(chf).fehler).toEqual(['Kurs nur bei EUR zulässig']);
    const eur = rechnung('R2', '699.01', 1000000, { waehrung: 'EUR', kursMikro: 952300 });
    const { kursMikro: _weg, ...ohneKurs } = eur;
    const pflicht = ['Bei EUR ist ein Kurs EUR→CHF Pflicht'];
    expect(pruefe(ohneKurs).fehler).toEqual(pflicht);
    expect(pruefe({ ...eur, kursMikro: 0 }).fehler).toEqual(pflicht);
    expect(() => pruefe({ ...eur, kursMikro: 0.9523 })).not.toThrow();
    expect(pruefe({ ...eur, kursMikro: 0.9523 }).fehler).toEqual(pflicht);
  });

  it('Gutschrift = Rechnung negativ: netto −1000.00 → MWST −81.00, brutto −1081.00, gültig; negative Bestellung → Fehler', () => {
    const g = rechnung('G1', '789.11', -100000);
    expect([g.mwstRp, g.bruttoRp]).toEqual([-8100, -108100]);
    expect(pruefe(g)).toEqual(ok);
    expect(pruefe(bestellung('B9', [{ el: '789.11', nettoBwRp: -100000 }])).fehler).toEqual([
      'Negative Beträge nur bei Rechnungen (Gutschrift)',
    ]);
  });

  it('Pflichtfelder: Lieferant unbekannt, Beleg-Nr. leer, Datum ungültig, keine Position → Fehler; Fälligkeit vor Datum → Warnung', () => {
    const r = rechnung('R1', '789.11', 100000);
    expect(pruefe({ ...r, lieferantId: 'l-gibtsnicht' }).fehler).toEqual(['Lieferant fehlt']);
    expect(pruefe({ ...r, belegNr: '   ' }).fehler).toEqual(['Beleg-Nr. fehlt']);
    expect(pruefe({ ...r, datum: '01.12.2026' }).fehler).toEqual(['Belegdatum fehlt oder ungültig']);
    expect(pruefe({ ...r, positionen: [] }).fehler).toEqual(['Mindestens eine Kontierung (Element) nötig']);
    const f = pruefe({ ...r, faelligAm: '2026-11-30' });
    expect(f.fehler).toEqual([]);
    expect(f.warnungen).toEqual(['Fälligkeit liegt vor dem Belegdatum']);
  });
});

describe('SPL – Split-Positionen (positionenNachAnteilen / positionenNachNetto) und Validierung', () => {
  const chfTotal = (nettoRp: number, bruttoRp: number) => ({ nettoRp, bruttoRp, waehrung: 'CHF' as const });
  const proz = (bp: number[], els = ['789.10', '789.11', '789.12']) => bp.map((anteilBp, i) => ({ elementId: id(els[i]!), anteilBp }));

  it('SPL-01 netto 1000.01 / brutto 1081.01, 50/50 auf 789.11/789.12 → netto 500.00/500.01, brutto 540.50/540.51', () => {
    const p = positionenNachAnteilen(chfTotal(100001, 108101), proz([5000, 5000], ['789.11', '789.12']));
    expect(p.map((x) => [x.nettoBwRp, x.nettoChfRp, x.bruttoChfRp])).toEqual([
      [50000, 50000, 54050],
      [50001, 50001, 54051],
    ]);
  });

  it('SPL-02 netto 1000.00 / brutto 1081.00, 33.33/33.33/33.34 → netto 333.30/333.30/333.40, brutto 360.30/360.30/360.40', () => {
    const p = positionenNachAnteilen(chfTotal(100000, 108100), proz([3333, 3333, 3334]));
    expect(p.map((x) => x.nettoChfRp)).toEqual([33330, 33330, 33340]);
    expect(p.map((x) => x.bruttoChfRp)).toEqual([36030, 36030, 36040]);
  });

  it('SPL-03 netto 100.01 / brutto 108.11, 33.33/33.33/33.34 → netto 33.33/33.33/33.35, brutto 36.03/36.03/36.05 (Rest +1 → grösster Anteil)', () => {
    // brutto = 10001 + round(810.081) = 10811; 10811 × 0.3333 = 3603.31 → 3603 (2×), × 0.3334 = 3604.39 → 3604; Σ 10810, Rest +1
    const p = positionenNachAnteilen(chfTotal(10001, 10811), proz([3333, 3333, 3334]));
    expect(p.map((x) => x.nettoChfRp)).toEqual([3333, 3333, 3335]);
    expect(p.map((x) => x.bruttoChfRp)).toEqual([3603, 3603, 3605]);
  });

  it('SPL-04 Anteile Σ 99.99 % → Fehler (RangeError)', () => {
    expect(() => positionenNachAnteilen(chfTotal(100000, 108100), proz([3333, 3333, 3333]))).toThrow(RangeError);
  });

  it('SPL-05 netto 1000.00, Netto-Eingabe 400.00 + 599.99 → Fehler (positionenNachNetto wirft; pruefeBeleg meldet Fehler, nicht Warnung)', () => {
    const z = [
      { elementId: id('789.11'), nettoBwRp: 40000 },
      { elementId: id('789.12'), nettoBwRp: 59999 },
    ];
    expect(() => positionenNachNetto(chfTotal(100000, 108100), z)).toThrow(RangeError);
    const r = beleg({ id: 'R1', typ: 'rechnung', pos: [{ el: '789.11', nettoBwRp: 40000 }, { el: '789.12', nettoBwRp: 60000 }] });
    const falsch: Beleg = { ...r, positionen: r.positionen.map((p, i) => (i === 1 ? { ...p, nettoBwRp: 59999, nettoChfRp: 59999 } : p)) };
    const e = pruefe(falsch);
    expect(e.fehler).toContain("Summe Positionen netto 999.99 ≠ Beleg 1'000.00 (Differenz 0.01)");
    expect(e.fehler).toContain("Summe Positionen netto CHF 999.99 ≠ Beleg 1'000.00 (Differenz 0.01)");
    expect(e.warnungen).toEqual([]);
  });

  it('SPL-06 netto 300.03 / brutto 324.33, Netto-Eingabe 100.05/100.05/99.93 → brutto 108.16/108.15/108.02', () => {
    const p = positionenNachNetto(chfTotal(30003, 32433), [
      { elementId: id('789.10'), nettoBwRp: 10005 },
      { elementId: id('789.11'), nettoBwRp: 10005 },
      { elementId: id('789.12'), nettoBwRp: 9993 },
    ]);
    expect(p.map((x) => x.nettoChfRp)).toEqual([10005, 10005, 9993]);
    expect(p.map((x) => x.bruttoChfRp)).toEqual([10816, 10815, 10802]);
  });

  it('SPL-08 EUR 10000.00/10810.00 @0.9523, 33.33/33.33/33.34 → netto EUR 3333.00/3333.00/3334.00; CHF netto 3174.02/3174.02/3174.96, brutto 3431.11/3431.11/3432.14', () => {
    const p = positionenNachAnteilen({ nettoRp: 1000000, bruttoRp: 1081000, waehrung: 'EUR', kursMikro: 952300 }, proz([3333, 3333, 3334]));
    expect(p.map((x) => x.nettoBwRp)).toEqual([333300, 333300, 333400]);
    expect(p.map((x) => x.nettoChfRp)).toEqual([317402, 317402, 317496]);
    expect(p.map((x) => x.bruttoChfRp)).toEqual([343111, 343111, 343214]);
  });

  it('SPL-08c EUR Netto-Eingabe 4000.00/6000.00 @0.9523 → CHF netto 3809.20/5713.80, brutto 4117.74/6176.62 (Σ 9523.00 / 10294.36)', () => {
    const p = positionenNachNetto({ nettoRp: 1000000, bruttoRp: 1081000, waehrung: 'EUR', kursMikro: 952300 }, [
      { elementId: id('699.01'), nettoBwRp: 400000 },
      { elementId: id('999.99'), nettoBwRp: 600000 },
    ]);
    expect(p.map((x) => x.nettoChfRp)).toEqual([380920, 571380]);
    expect(p.map((x) => x.bruttoChfRp)).toEqual([411774, 617662]);
  });

  it('SPL-08d Gutschrift netto −1000.01 50/50 → −500.00/−500.01 (Rest an 1. Position, Σ exakt)', () => {
    const p = positionenNachAnteilen(chfTotal(-100001, -108101), proz([5000, 5000], ['789.11', '789.12']));
    expect(p.map((x) => x.nettoChfRp)).toEqual([-50000, -50001]);
    expect(p.map((x) => x.bruttoChfRp)).toEqual([-54050, -54051]);
  });

  it('SPL-09 Split-Position auf oberes Element 789 → Fehler «kein Blattelement»', () => {
    const r = beleg({ id: 'R1', typ: 'rechnung', pos: [{ el: '789.11', nettoBwRp: 50000 }, { el: '789', nettoBwRp: 50000 }] });
    expect(pruefe(r).fehler).toEqual(['«I.12578.01.789» ist kein Blattelement – Buchung nicht möglich']);
    const unbekannt: Beleg = { ...r, positionen: r.positionen.map((p, i) => (i === 1 ? { ...p, elementId: 'e-gibtsnicht' } : p)) };
    expect(pruefe(unbekannt).fehler).toEqual(['Kontierung auf unbekanntes Element']);
  });

  it('SPL-10 Beleg aus SPL-02 gespeichert, 789.12 nachträglich 333.40 → 333.39 → Fehler (Σ 999.99 ≠ 1000.00); Original unverändert gültig', () => {
    const pos = positionenNachAnteilen(chfTotal(100000, 108100), proz([3333, 3333, 3334]));
    const r: Beleg = { ...rechnung('R1', '789.10', 100000), positionen: pos };
    expect(pruefe(r, [r])).toEqual(ok);
    const geaendert: Beleg = { ...r, positionen: pos.map((p, i) => (i === 2 ? { ...p, nettoBwRp: 33339, nettoChfRp: 33339 } : p)) };
    expect(pruefe(geaendert, [r]).fehler).toContain("Summe Positionen netto 999.99 ≠ Beleg 1'000.00 (Differenz 0.01)");
    expect(r.positionen[2]!.nettoBwRp).toBe(33340);
  });

  it('Split-Hinweise: Element doppelt → Warnung; abgeschlossen (K5): neu → Fehler, bestehend → Warnung', () => {
    const r = beleg({ id: 'R1', typ: 'rechnung', pos: [{ el: '789.11', nettoBwRp: 50000 }, { el: '789.11', nettoBwRp: 50000 }] });
    expect(pruefe(r).warnungen).toEqual(['Element «I.12578.01.789.11» kommt mehrfach vor']);
    const el: Element[] = strukturG().map((e) => (e.id === id('789.13') ? { ...e, status: 'abgeschlossen' } : e));
    const e = pruefeBeleg(rechnung('R2', '789.13', 10000), ctx([], { elemente: el }));
    expect(e.fehler).toEqual(['Element «I.12578.01.789.13» ist abgeschlossen – keine neuen Buchungen']);
    const bestehend = rechnung('R2', '789.12', 10000);
    const w = pruefeBeleg(rechnung('R2', '789.13', 10000), ctx([bestehend], { elemente: el }));
    expect(w.fehler).toEqual([]);
    expect(w.warnungen).toEqual(['Element «I.12578.01.789.13» ist abgeschlossen – keine neuen Buchungen']);
  });
});

describe('OBL – Bestellbezug (E1), Warnungen, Löschsperre', () => {
  it('OBL-08b [E1] Rechnung 1500.00 mit bestellungId B1 auf 789.13 (B1 nur 789.12) → Fehler, Speichern gesperrt', () => {
    const e = pruefe(rechnung('R1', '789.13', 150000, { bestellungId: 'B1' }), [B1()]);
    expect(e.fehler).toEqual([
      '«I.12578.01.789.13» ist nicht in Bestellung B1 kontiert. Bestellung anpassen oder ohne Bestellbezug buchen.',
    ]);
  });

  it('OBL-08c [E1] Split 789.12 + 789.13 auf B1 → genau 1 Fehler (789.13); nur 789.12 → gültig', () => {
    const r = beleg({ id: 'R1', typ: 'rechnung', bestellungId: 'B1', pos: [{ el: '789.12', nettoBwRp: 100000 }, { el: '789.13', nettoBwRp: 50000 }] });
    expect(pruefe(r, [B1()]).fehler).toEqual([
      '«I.12578.01.789.13» ist nicht in Bestellung B1 kontiert. Bestellung anpassen oder ohne Bestellbezug buchen.',
    ]);
    expect(pruefe(rechnung('R2', '789.12', 150000, { bestellungId: 'B1' }), [B1()])).toEqual(ok);
  });

  it('OBL-08d Bestellbezug: Bestellung fehlt / anderer Lieferant / Bezug auf Offerte / Bezug bei Nicht-Rechnung → Fehler', () => {
    expect(pruefe(rechnung('R1', '789.12', 150000, { bestellungId: 'B9' }), [B1()]).fehler).toEqual(['Verknüpfte Bestellung nicht gefunden']);
    expect(pruefe(rechnung('R1', '789.12', 150000, { bestellungId: 'B1' }), [B1({ lieferantId: 'l-beispiel' })]).fehler).toEqual([
      'Bestellung gehört zu einem anderen Lieferanten',
    ]);
    expect(pruefe(rechnung('R1', '789.10', 150000, { bestellungId: 'O1' }), [O1()]).fehler).toEqual(['Verknüpfte Bestellung nicht gefunden']);
    expect(pruefe(bestellung('B2', [{ el: '789.12', nettoBwRp: 1000 }], { bestellungId: 'B1' }), [B1()]).fehler).toContain(
      'Nur Rechnungen können mit einer Bestellung verknüpft werden',
    );
    expect(pruefe(rechnung('R1', '789.12', 1000, { bestellungErledigt: true })).fehler).toEqual(['«erledigt» nur bei Bestellungen']);
  });

  it('OBL-04b Rechnung 4300.00 auf B1 (4000.00) → Warnung «Rechnungen übersteigen Bestellung B1 um 300.00 CHF», kein Fehler', () => {
    const e = pruefe(rechnung('R1', '789.12', 430000, { bestellungId: 'B1' }), [B1()]);
    expect(e.fehler).toEqual([]);
    expect(e.warnungen).toEqual(['Rechnungen übersteigen Bestellung B1 um 300.00 CHF']);
  });

  it('OBL-04c R1 1500.00 gespeichert + R2 2800.00 → 300.00; R1 auf 4300.00 bearbeiten → 300.00 (kein Selbstvergleich); genau 4000.00 → keine Warnung', () => {
    const r1 = rechnung('R1', '789.12', 150000, { bestellungId: 'B1' });
    expect(pruefe(rechnung('R2', '789.12', 280000, { bestellungId: 'B1' }), [B1(), r1]).warnungen).toEqual([
      'Rechnungen übersteigen Bestellung B1 um 300.00 CHF',
    ]);
    expect(pruefe(rechnung('R1', '789.12', 430000, { bestellungId: 'B1' }), [B1(), r1]).warnungen).toEqual([
      'Rechnungen übersteigen Bestellung B1 um 300.00 CHF',
    ]);
    expect(pruefe(rechnung('R2', '789.12', 250000, { bestellungId: 'B1' }), [B1(), r1]).warnungen).toEqual([]);
  });

  it('OBL-04d Gutschrift −300.00 auf B1 nach Rechnung 4300.00 → Σ 4000.00, keine Überschreitungs-Warnung', () => {
    const r1 = rechnung('R1', '789.12', 430000, { bestellungId: 'B1' });
    expect(pruefe(rechnung('G1', '789.12', -30000, { bestellungId: 'B1' }), [B1(), r1])).toEqual(ok);
  });

  it('OBL-04e [F2] EUR-Bestellung B4 10000.00 EUR @0.9523; Rechnung 10000.00 EUR @0.96 → keine Warnung (Kursdifferenz, CHF 9600.00 > 9523.00); 10001.00 EUR → «um 1.00 EUR»; Rechnung in CHF 9600.00 → «um 77.00 CHF»', () => {
    const b4 = bestellung('B4', [{ el: '699.01', nettoBwRp: 1000000 }], { waehrung: 'EUR', kursMikro: 952300 });
    const eur = (rp: number) => rechnung('R1', '699.01', rp, { waehrung: 'EUR', kursMikro: 960000, bestellungId: 'B4' });
    expect(pruefe(eur(1000000), [b4])).toEqual(ok);
    expect(pruefe(eur(1000100), [b4]).warnungen).toEqual(['Rechnungen übersteigen Bestellung B4 um 1.00 EUR']);
    expect(pruefe(rechnung('R2', '699.01', 960000, { bestellungId: 'B4' }), [b4]).warnungen).toEqual([
      'Rechnungen übersteigen Bestellung B4 um 77.00 CHF',
    ]);
  });

  it('OBL-06b B1 erledigt, R1 1500.00 vorhanden, weitere Rechnung 500.00 auf B1 → Warnung «Bestellung B1 ist als erledigt markiert», kein Fehler', () => {
    const r1 = rechnung('R1', '789.12', 150000, { bestellungId: 'B1' });
    const e = pruefe(rechnung('R3', '789.12', 50000, { bestellungId: 'B1' }), [B1({ bestellungErledigt: true }), r1]);
    expect(e.fehler).toEqual([]);
    expect(e.warnungen).toEqual(['Bestellung B1 ist als erledigt markiert']);
  });

  it('OBL-15 Bestellung B1 mit verknüpfter Rechnung R1 löschen → gesperrt; nach Löschen von R1 erlaubt; R1 selbst löschbar', () => {
    const r1 = rechnung('R1', '789.12', 150000, { bestellungId: 'B1' });
    expect(pruefeLoeschen(B1(), [B1(), r1])).toBe('Bestellung hat verknüpfte Rechnungen (1) – zuerst Verknüpfung lösen');
    expect(pruefeLoeschen(r1, [B1(), r1])).toBeNull();
    expect(pruefeLoeschen(B1(), [B1()])).toBeNull();
  });
});

describe('OBL-16 Rückverweise: Bestellung/Offerte mit verknüpften Belegen bearbeiten (QA B1, E1)', () => {
  const r1 = () => rechnung('R1', '789.12', 150000, { bestellungId: 'B1' });

  it('Bestellung unverändert bzw. um Element ergänzt → gültig', () => {
    expect(pruefe(B1(), [B1(), r1()]).fehler).toEqual([]);
    const erw = bestellung('B1', [{ el: '789.12', nettoBwRp: 400000 }, { el: '789.13', nettoBwRp: 100000 }]);
    expect(pruefe(erw, [B1(), r1()]).fehler).toEqual([]);
  });

  it('Element umkontiert, auf dem Rechnung R1 gebucht ist → Fehler (Obligo/E1 bleiben konsistent)', () => {
    const um = bestellung('B1', [{ el: '789.13', nettoBwRp: 400000 }]);
    expect(pruefe(um, [B1(), r1()]).fehler).toEqual([
      '«I.12578.01.789.12» muss in der Bestellung bleiben: Rechnung(en) R1 sind darauf gebucht (E1)',
    ]);
  });

  it('Typwechsel Bestellung → Rechnung bzw. Lieferantenwechsel → Fehler', () => {
    expect(pruefe(beleg({ id: 'B1', typ: 'rechnung', pos: [{ el: '789.12', nettoBwRp: 400000 }] }), [B1(), r1()]).fehler).toContain(
      'Typ nicht änderbar: Rechnung(en) R1 sind mit dieser Bestellung verknüpft',
    );
    expect(pruefe(B1({ lieferantId: 'l-beispiel' }), [B1(), r1()]).fehler).toEqual([
      'Lieferant nicht änderbar: Rechnung(en) R1 sind mit dieser Bestellung verknüpft',
    ]);
  });

  it('Offerte mit Verweis: Typwechsel → Fehler; ohne Verweis erlaubt', () => {
    const b = bestellung('B2', [{ el: '789.10', nettoBwRp: 320000 }], { offerteId: 'O1' });
    const alsRechnung = beleg({ id: 'O1', typ: 'rechnung', pos: [{ el: '789.10', nettoBwRp: 350000 }] });
    expect(pruefe(alsRechnung, [O1(), b]).fehler).toEqual(['Typ nicht änderbar: Beleg(e) B2 verweisen auf diese Offerte']);
    expect(pruefe(alsRechnung, [O1()]).fehler).toEqual([]);
  });
});

describe('OFF – Verknüpfungen', () => {
  it('OFF-02b Bestellung 3200.00 mit offerteId O1 → gültig; Rechnung mit offerteId O1 → gültig', () => {
    expect(pruefe(bestellung('B1', [{ el: '789.10', nettoBwRp: 320000 }], { offerteId: 'O1' }), [O1()])).toEqual(ok);
    expect(pruefe(rechnung('R1', '789.10', 320000, { offerteId: 'O1' }), [O1()])).toEqual(ok);
  });

  it('OFF-02c offerteId unbekannt bzw. auf Bestellung → Fehler «Verknüpfte Offerte nicht gefunden»; Offerte → Offerte → Fehler', () => {
    const nf = ['Verknüpfte Offerte nicht gefunden'];
    expect(pruefe(bestellung('B2', [{ el: '789.10', nettoBwRp: 1000 }], { offerteId: 'O9' }), [O1()]).fehler).toEqual(nf);
    expect(pruefe(rechnung('R1', '789.12', 1000, { offerteId: 'B1' }), [B1()]).fehler).toEqual(nf);
    expect(pruefe(beleg({ id: 'O2', typ: 'offerte', pos: [{ el: '789.10', nettoBwRp: 1000 }], offerteId: 'O1' }), [O1()]).fehler).toEqual([
      'Eine Offerte kann nicht mit einer Offerte verknüpft werden',
    ]);
  });

  it('OFF-04b Offerte O1 löschen, solange B1 darauf verweist → gesperrt; ohne Verweis erlaubt', () => {
    const b = bestellung('B1', [{ el: '789.10', nettoBwRp: 320000 }], { offerteId: 'O1' });
    expect(pruefeLoeschen(O1(), [O1(), b])).toBe('Offerte ist mit 1 Beleg(en) verknüpft – zuerst Verknüpfung lösen');
    expect(pruefeLoeschen(O1(), [O1()])).toBeNull();
  });
});

describe('DUP – Duplikate (Lieferantenname + Beleg-Nr. normalisiert, je Typ, projektübergreifend)', () => {
  // vorhanden: Rechnung «Muster AG» / «R-4711», netto 1000.00 auf 789.11, Projekt I.12578
  const vorhanden = () => rechnung('R-alt', '789.11', 100000, { belegNr: 'R-4711' });
  const neu = (lieferantId: string, belegNr: string, typ: Beleg['typ'] = 'rechnung') =>
    beleg({ id: 'R-neu', typ, pos: [{ el: '789.11', nettoBwRp: 100000 }], lieferantId, belegNr });
  const dup = (b: Beleg, alle = [{ projektNr: PNR, beleg: vorhanden() }]) => findeDuplikate(b, alle, L);
  const TEXT = 'Möglicher Duplikat-Beleg: Rechnung R-4711 vom 01.12.2026 existiert bereits (Projekt I.12578)';

  it('normalisiere / normalisiereNr', () => {
    expect(normalisiere('  Muster   AG ')).toBe('muster ag');
    expect(normalisiereNr(' R - 4711 ')).toBe('r4711');
    expect(normalisiereNr('R_47/11.')).toBe('r4711');
  });

  it('DUP-01 «muster ag» / «r-4711» → Warnung mit Verweis auf vorhandenen Beleg', () => {
    const e = pruefe(neu('l-muster-klein', 'r-4711'), [vorhanden()]);
    expect(e.fehler).toEqual([]);
    expect(e.warnungen).toEqual([TEXT]);
  });

  it('DUP-02 «  Muster AG  » / « R-4711 » → Warnung (auch bei derselben lieferantId)', () => {
    expect(dup(neu('l-muster-trim', ' R-4711 ')).map((d) => d.beleg.id)).toEqual(['R-alt']);
    expect(dup(neu('l-muster', ' R-4711 ')).map((d) => d.beleg.id)).toEqual(['R-alt']);
  });
  it.todo('DUP-02b Lieferant «  Muster AG  » wird nicht neu angelegt (bestehende lieferantId) – Lieferantenstamm/UI, Phase 3');

  it('DUP-03 «Muster  AG» (2 Leerzeichen) / «R-4711» → Warnung', () => {
    expect(dup(neu('l-muster-2ls', 'R-4711'))).toHaveLength(1);
  });

  it('DUP-04 «Muster AG» / «R-4712» → keine Warnung; anderer Lieferant mit R-4711 → keine Warnung', () => {
    expect(dup(neu('l-muster', 'R-4712'))).toEqual([]);
    expect(dup(neu('l-beispiel', 'R-4711'))).toEqual([]);
  });

  it('DUP-04b [Entscheid] Trennzeichen in der Beleg-Nr. ignoriert: «R 4711», «r4711», «R/4711», «R_4711», «R.4711» → Warnung; «R-47110», «4711» → keine', () => {
    for (const nr of ['R 4711', 'r4711', 'R/4711', 'R_4711', 'R.4711']) expect(dup(neu('l-muster', nr)), nr).toHaveLength(1);
    for (const nr of ['R-47110', '4711']) expect(dup(neu('l-muster', nr)), nr).toEqual([]);
  });

  it('DUP-05 Duplikat trotzdem speichern → erlaubt (nur Warnung); 789.11 Ist 200000 = 2000.00', () => {
    const n = neu('l-muster-klein', 'r-4711');
    expect(pruefe(n, [vorhanden()]).fehler).toEqual([]);
    const k = berechneKennzahlen(strukturG(), [vorhanden(), n], CFG_NETTO).get(id('789.11'))!;
    expect(k.ist).toBe(200000);
  });
  it.todo('DUP-05b Protokoll vermerkt «Duplikat-Warnung bestätigt» (Protokoll, Phase 3)');

  it('DUP-06 Offerte bzw. Bestellung «Muster AG» / «R-4711» → keine Warnung (je Belegtyp)', () => {
    expect(dup(neu('l-muster', 'R-4711', 'offerte'))).toEqual([]);
    expect(dup(neu('l-muster', 'R-4711', 'bestellung'))).toEqual([]);
  });

  it('DUP-07 bestehenden Beleg R-4711 bearbeiten (Bemerkung) → keine Warnung (kein Selbstvergleich)', () => {
    const v = vorhanden();
    expect(pruefe({ ...v, bemerkung: 'geändert' }, [v])).toEqual(ok);
  });

  it('DUP-08 gleiche Rechnung in anderem Projekt (I.99999) → Warnung mit Projektverweis', () => {
    const fremd = { projektNr: 'I.99999', beleg: vorhanden() };
    const e = pruefe(neu('l-muster', 'R-4711'), [], { alleBelege: [fremd] });
    expect(e.warnungen).toEqual(['Möglicher Duplikat-Beleg: Rechnung R-4711 vom 01.12.2026 existiert bereits (Projekt I.99999)']);
  });

  it('DUP-09 leere Beleg-Nr. → keine Duplikatsuche (Pflichtfeld-Fehler genügt)', () => {
    expect(dup(neu('l-muster', '  '))).toEqual([]);
  });
});

describe('Dokumentname', () => {
  it('<Datum>_<Typ>_<Lieferant>_<Nr>.pdf, bereinigt; Kollision (case-insensitive) → _2', () => {
    expect(dokumentName('2026-11-14', 'rechnung', 'Muster AG', 'R-4711')).toBe('2026-11-14_Rechnung_Muster-AG_R-4711.pdf');
    expect(dokumentName('2026-11-14', 'rechnung', 'Muster AG', 'R/4711')).toBe('2026-11-14_Rechnung_Muster-AG_R-4711.pdf');
    expect(dokumentName('2026-11-14', 'offerte', '', '', [])).toBe('2026-11-14_Offerte_Lieferant_ohne-Nr.pdf');
    expect(dokumentName('2026-11-14', 'rechnung', 'Muster AG', 'R-4711', ['2026-11-14_rechnung_muster-ag_r-4711.pdf'])).toBe(
      '2026-11-14_Rechnung_Muster-AG_R-4711_2.pdf',
    );
  });
});
