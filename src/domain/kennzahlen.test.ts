import { describe, expect, it } from 'vitest';
import { ampelFuer, berechneKennzahlen, kennzahlenNachNummer, obligoJeElement, type Kennzahlen } from './kennzahlen';
import { elementHinzufuegen, nachtragHinzufuegen } from './struktur';
import { formatBetrag, formatProzentBp, mwstAusNetto } from './money';
import { CFG_BRUTTO, CFG_NETTO, beleg, id, rechnung, strukturG } from './__fixtures__/i12578';
import type { Beleg, Element } from './types';

type Cfg = typeof CFG_NETTO;
const kz = (belege: Beleg[], el: Element[] = strukturG(), cfg: Cfg = CFG_NETTO) => {
  const k = berechneKennzahlen(el, belege, cfg);
  return (kurz: string): Kennzahlen => k.get(id(kurz))!;
};
const pct = (bp: number | null) => (bp === null ? null : formatProzentBp(bp).replace(/\s/g, ' '));
const AMPEL = CFG_NETTO.ampel;

const bestellung = (bid: string, pos: { el: string; nettoBwRp: number }[], extra: Partial<Parameters<typeof beleg>[0]> = {}) =>
  beleg({ id: bid, typ: 'bestellung', pos, ...extra });
const B1 = (extra = {}) => bestellung('B1', [{ el: '789.12', nettoBwRp: 400000 }], extra);

describe('AGG – Aggregation', () => {
  it('AGG-01 G ohne Belege → 789 1650000, .01/Wurzel 19745000, Rest Wurzel 19745000, 0.0 %, grün, Abweichung 0', () => {
    const k = kz([]);
    expect(k('789').budget).toBe(1650000);
    expect(k('01').budget).toBe(19745000);
    expect(k('').budget).toBe(19745000);
    for (const x of ['', '01', '789', '789.11']) {
      expect(k(x).obligo).toBe(0);
      expect(k(x).ist).toBe(0);
      expect(k(x).offeriert).toBe(0);
    }
    expect(k('').rest).toBe(19745000);
    expect(pct(k('').ausschoepfungBp)).toBe('0.0 %');
    expect(k('').ampel).toBe('gruen');
    expect(k('').abweichung).toBe(0);
    expect(k('789').abweichung).toBeUndefined(); // keine Vorgabe → keine Abweichung
  });

  it('AGG-02 Rechnung 789.11 netto 2345.65 → MWST 19000, brutto 253565; 789.11 Rest 365435; 789 Rest 1415435; Wurzel Rest 19510435', () => {
    const r = rechnung('R1', '789.11', 234565);
    expect(r.mwstRp).toBe(19000);
    expect(r.bruttoRp).toBe(253565);
    const k = kz([r]);
    expect(k('789.11').ist).toBe(234565);
    expect(k('789.11').rest).toBe(365435);
    expect(k('789').rest).toBe(1415435);
    expect(k('').ist).toBe(234565);
    expect(k('').rest).toBe(19510435);
    expect(formatBetrag(k('').rest)).toBe("195'104.35");
  });

  const agg03 = () => [
    rechnung('R1', '699.01', 5000000),
    rechnung('R2', '788.10', 750050),
    rechnung('R3', '789.13', 149999),
    rechnung('R4', '999.99', 1),
  ];

  it('AGG-03 4 Rechnungen → Wurzel Ist 5900050, Rest 13844950, 29.9 % grün; 789 Ist 149999 / Rest 1500001; 789.13 100.0 % orange', () => {
    const k = kz(agg03());
    expect(k('').ist).toBe(5900050);
    expect(k('').rest).toBe(13844950);
    expect(pct(k('').ausschoepfungBp)).toBe('29.9 %');
    expect(k('').ampel).toBe('gruen');
    expect(k('789').ist).toBe(149999);
    expect(k('789').rest).toBe(1500001);
    expect(pct(k('789.13').ausschoepfungBp)).toBe('100.0 %');
    expect(k('789.13').ampel).toBe('orange');
  });

  it('AGG-04 umgekehrte Beleg- und Element-Reihenfolge → identische Kennzahlen wie AGG-03', () => {
    const a = berechneKennzahlen(strukturG(), agg03(), CFG_NETTO);
    const b = berechneKennzahlen(strukturG().reverse(), agg03().reverse(), CFG_NETTO);
    expect(b.size).toBe(a.size);
    for (const [eid, v] of a) expect(b.get(eid)).toEqual(v);
    expect(b.get(id(''))!.ist).toBe(5900050);
  });
  it.todo('AGG-04b Anzeige-Filter («nur 789», «ab 01.12.2026») ändern Baum-Summen nicht (UI muss immer alle Belege übergeben, Phase 3/4)');

  it('AGG-05 4 Ebenen: 789.11.02 (Budget 0) Rechnung 1000.00 → n/a rot, Rest −100000; 789.11 16.7 % grün; 789 Rest 1550000; Wurzel 19745000', () => {
    const keine = () => 0;
    let el = elementHinzufuegen(strukturG(), id('789.11'), { nummer: 'I.12578.01.789.11.01', bezeichnung: 'a' }, keine, id('789.11.01')).elemente;
    el = elementHinzufuegen(el, id('789.11'), { nummer: 'I.12578.01.789.11.02', bezeichnung: 'b', budgetOriginalRp: 0 }, keine, id('789.11.02')).elemente;
    const k = kz([rechnung('R1', '789.11.02', 100000)], el);
    expect(k('789.11.01').budget).toBe(600000);
    expect(k('789.11.02').budget).toBe(0);
    expect(k('789.11.02').ist).toBe(100000);
    expect(k('789.11.02').rest).toBe(-100000);
    expect(k('789.11.02').ausschoepfungBp).toBeNull();
    expect(k('789.11.02').ampel).toBe('rot');
    expect(k('789.11').budget).toBe(600000);
    expect(k('789.11').ist).toBe(100000);
    expect(k('789.11').rest).toBe(500000);
    expect(pct(k('789.11').ausschoepfungBp)).toBe('16.7 %');
    expect(k('789.11').ampel).toBe('gruen');
    expect(k('789').rest).toBe(1550000);
    expect(k('').budget).toBe(19745000);
  });

  it('AGG-06 kennzahlenNachNummer findet Element über volle Nummer', () => {
    const el = strukturG();
    const k = berechneKennzahlen(el, [], CFG_NETTO);
    expect(kennzahlenNachNummer(el, k, 'I.12578.01.789')!.budget).toBe(1650000);
    expect(kennzahlenNachNummer(el, k, 'gibt es nicht')).toBeUndefined();
  });
});

describe('RND/SPL – Wirkung in Kennzahlen', () => {
  it('RND-05 MWST 0 %: netto/brutto-Umschaltung ohne Wirkung (999.99 Ist 98000)', () => {
    const r = rechnung('R1', '999.99', 98000, { mwstSatzBp: 0 });
    expect(r.mwstRp).toBe(0);
    expect(kz([r])('999.99').ist).toBe(98000);
    expect(kz([r], strukturG(), CFG_BRUTTO)('999.99').ist).toBe(98000);
  });

  it('RND-09 EUR-Rechnung 699.01: Ist netto 952300, brutto 1029436 (gespeicherte CHF-Werte)', () => {
    const r = rechnung('R1', '699.01', 1000000, { waehrung: 'EUR', kursMikro: 952300 });
    expect(kz([r])('699.01').ist).toBe(952300);
    expect(kz([r], strukturG(), CFG_BRUTTO)('699.01').ist).toBe(1029436);
  });

  it('SPL-02 Split 33.33/33.33/33.34 % gespeichert → 789 Ist netto 100000, brutto 108100', () => {
    const b: Beleg = {
      ...rechnung('R1', '789.10', 100000),
      positionen: [
        { elementId: id('789.10'), nettoBwRp: 33330, nettoChfRp: 33330, bruttoChfRp: 36030 },
        { elementId: id('789.11'), nettoBwRp: 33330, nettoChfRp: 33330, bruttoChfRp: 36030 },
        { elementId: id('789.12'), nettoBwRp: 33340, nettoChfRp: 33340, bruttoChfRp: 36040 },
      ],
    };
    expect(kz([b])('789').ist).toBe(100000);
    expect(kz([b])('789.12').ist).toBe(33340);
    expect(kz([b], strukturG(), CFG_BRUTTO)('789').ist).toBe(108100);
  });
});

describe('OBL – Obligo', () => {
  it('OBL-01 B1 789.12 4000.00 → Obligo 400000, Ist 0, Rest 200000, 66.7 % grün; 789 Obligo 400000, Rest 1250000', () => {
    const k = kz([B1()]);
    expect(k('789.12').obligo).toBe(400000);
    expect(k('789.12').ist).toBe(0);
    expect(k('789.12').rest).toBe(200000);
    expect(pct(k('789.12').ausschoepfungBp)).toBe('66.7 %');
    expect(k('789.12').ampel).toBe('gruen');
    expect(k('789').obligo).toBe(400000);
    expect(k('789').rest).toBe(1250000);
  });

  it('OBL-02 Teilrechnung 1500.00 auf B1 → Obligo 250000, Ist 150000, Rest 200000', () => {
    const k = kz([B1(), rechnung('R1', '789.12', 150000, { bestellungId: 'B1' })]);
    expect(k('789.12').obligo).toBe(250000);
    expect(k('789.12').ist).toBe(150000);
    expect(k('789.12').rest).toBe(200000);
  });

  it('OBL-03 + Teilrechnung 2500.00 → Obligo 0, Ist 400000, Rest 200000', () => {
    const k = kz([
      B1(),
      rechnung('R1', '789.12', 150000, { bestellungId: 'B1' }),
      rechnung('R2', '789.12', 250000, { bestellungId: 'B1' }),
    ]);
    expect(k('789.12').obligo).toBe(0);
    expect(k('789.12').ist).toBe(400000);
    expect(k('789.12').rest).toBe(200000);
  });

  it('OBL-04 Rechnung 4300.00 > Bestellung → Obligo 0 (nicht −30000), Ist 430000, Rest 170000, 71.7 % grün', () => {
    const k = kz([B1(), rechnung('R1', '789.12', 430000, { bestellungId: 'B1' })]);
    expect(k('789.12').obligo).toBe(0);
    expect(k('789.12').ist).toBe(430000);
    expect(k('789.12').rest).toBe(170000);
    expect(pct(k('789.12').ausschoepfungBp)).toBe('71.7 %');
    expect(k('789.12').ampel).toBe('gruen');
  });
  it.todo('OBL-04b Warnung «Rechnungen übersteigen Bestellung B1 um 300.00» (Belegerfassung, Phase 3)');

  it('OBL-05 B1 erledigt → Obligo 0, Ist 150000, Rest 450000, 25.0 %', () => {
    const k = kz([B1({ bestellungErledigt: true }), rechnung('R1', '789.12', 150000, { bestellungId: 'B1' })]);
    expect(k('789.12').obligo).toBe(0);
    expect(k('789.12').ist).toBe(150000);
    expect(k('789.12').rest).toBe(450000);
    expect(pct(k('789.12').ausschoepfungBp)).toBe('25.0 %');
  });
  it.todo('OBL-05b Protokoll «geaendert» bestellungErledigt false → true (Phase 3)');

  it('OBL-06 erledigt + weitere Rechnung 500.00 → Obligo 0, Ist 200000, Rest 400000; zurücksetzen → Obligo 200000', () => {
    const r = [
      rechnung('R1', '789.12', 150000, { bestellungId: 'B1' }),
      rechnung('R3', '789.12', 50000, { bestellungId: 'B1' }),
    ];
    const k = kz([B1({ bestellungErledigt: true }), ...r]);
    expect(k('789.12').obligo).toBe(0);
    expect(k('789.12').ist).toBe(200000);
    expect(k('789.12').rest).toBe(400000);
    const k2 = kz([B1({ bestellungErledigt: false }), ...r]);
    expect(k2('789.12').obligo).toBe(200000);
    expect(k2('789.12').rest).toBe(200000);
  });
  it.todo('OBL-06b Warnung «Bestellung B1 ist erledigt» bei weiterer Rechnung (Phase 3)');

  it('OBL-07 Rechnung 1500.00 ohne bestellungId → Obligo bleibt 400000, Ist 150000, Rest 50000, 91.7 % orange', () => {
    const k = kz([B1(), rechnung('R1', '789.12', 150000)]);
    expect(k('789.12').obligo).toBe(400000);
    expect(k('789.12').ist).toBe(150000);
    expect(k('789.12').rest).toBe(50000);
    expect(pct(k('789.12').ausschoepfungBp)).toBe('91.7 %');
    expect(k('789.12').ampel).toBe('orange');
  });
  it.todo('OBL-07b Hinweis «offene Bestellung desselben Lieferanten – verknüpfen?» (Phase 3)');

  // E1 = Option B (SAP): Erfassung einer solchen Rechnung wird in Phase 3 gesperrt.
  // Die Kennzahlen-Berechnung bleibt robust für trotzdem vorhandene Daten (z. B. Import): kein Abbau auf fremdem Element.
  it('OBL-08 [E1=B] Daten mit bestellungId B1 auf fremdem Element 789.13 → kein Abbau: 789.12 Obligo 400000/Rest 200000; 789.13 Ist 150000/Rest 0, 100.0 % orange; 789 Obligo 400000, Ist 150000, Rest 1100000', () => {
    const k = kz([B1(), rechnung('R1', '789.13', 150000, { bestellungId: 'B1' })]);
    expect(k('789.12').obligo).toBe(400000);
    expect(k('789.12').rest).toBe(200000);
    expect(k('789.13').ist).toBe(150000);
    expect(k('789.13').obligo).toBe(0);
    expect(k('789.13').rest).toBe(0);
    expect(pct(k('789.13').ausschoepfungBp)).toBe('100.0 %');
    expect(k('789.13').ampel).toBe('orange');
    expect(k('789').obligo).toBe(400000);
    expect(k('789').ist).toBe(150000);
    expect(k('789').rest).toBe(1100000);
  });
  it.todo('OBL-08b [E1=B] Rechnung mit bestellungId auf Element ausserhalb der Bestellung → Erfassung gesperrt (Belegvalidierung, Phase 3)');

  it('OBL-09 B2 789.10 1000.00 + 789.11 3000.00; Rechnung 2000.00 nur 789.11 → 789.11 Obligo 100000/Ist 200000/Rest 300000; 789.10 Obligo 100000/Rest 200000; 789 O 200000/I 200000/Rest 1250000', () => {
    const b2 = bestellung('B2', [
      { el: '789.10', nettoBwRp: 100000 },
      { el: '789.11', nettoBwRp: 300000 },
    ]);
    const k = kz([b2, rechnung('R1', '789.11', 200000, { bestellungId: 'B2' })]);
    expect(k('789.11').obligo).toBe(100000);
    expect(k('789.11').ist).toBe(200000);
    expect(k('789.11').rest).toBe(300000);
    expect(k('789.10').obligo).toBe(100000);
    expect(k('789.10').rest).toBe(200000);
    expect(k('789').obligo).toBe(200000);
    expect(k('789').ist).toBe(200000);
    expect(k('789').rest).toBe(1250000);
  });

  it('OBL-10 B3 zwei Positionen auf 789.11 (1000.00 + 3000.00), Rechnung 3500.00 → Obligo 50000, Ist 350000, Rest 200000', () => {
    const b3 = bestellung('B3', [
      { el: '789.11', nettoBwRp: 100000 },
      { el: '789.11', nettoBwRp: 300000 },
    ]);
    const k = kz([b3, rechnung('R1', '789.11', 350000, { bestellungId: 'B3' })]);
    expect(k('789.11').obligo).toBe(50000);
    expect(k('789.11').ist).toBe(350000);
    expect(k('789.11').rest).toBe(200000);
  });

  const b4 = () => bestellung('B4', [{ el: '699.01', nettoBwRp: 1000000 }], { waehrung: 'EUR', kursMikro: 952300 });
  const eurR = (rid: string, rp: number) =>
    rechnung(rid, '699.01', rp, { waehrung: 'EUR', kursMikro: 940000, bestellungId: 'B4' });

  it('OBL-11 [F2 ★] EUR B4 10000.00 @0.9523, Teilrechnung 4000.00 @0.94 → Start 952300; Ist 376000; Obligo 571380; Rest 13552620', () => {
    expect(kz([b4()])('699.01').obligo).toBe(952300);
    const k = kz([b4(), eurR('R1', 400000)]);
    expect(k('699.01').ist).toBe(376000);
    expect(k('699.01').obligo).toBe(571380);
    expect(k('699.01').rest).toBe(13552620);
  });

  it('OBL-12 [F2 ★] + Schlussrechnung 6000.00 EUR @0.94 → Ist 940000, Obligo 0, Rest 13560000', () => {
    const k = kz([b4(), eurR('R1', 400000), eurR('R2', 600000)]);
    expect(k('699.01').ist).toBe(940000);
    expect(k('699.01').obligo).toBe(0);
    expect(k('699.01').rest).toBe(13560000);
  });

  it('OBL-13 B1 brutto 4324.00, Rechnung netto 1500.00/brutto 1621.50 → netto O 250000/I 150000/R 200000; brutto O 270250/I 162150/R 167600', () => {
    const best = B1();
    expect(best.bruttoRp).toBe(432400);
    const r = rechnung('R1', '789.12', 150000, { bestellungId: 'B1' });
    expect(r.bruttoRp).toBe(162150);
    const n = kz([best, r]);
    expect([n('789.12').obligo, n('789.12').ist, n('789.12').rest]).toEqual([250000, 150000, 200000]);
    const b = kz([best, r], strukturG(), CFG_BRUTTO);
    expect([b('789.12').budget, b('789.12').obligo, b('789.12').ist, b('789.12').rest]).toEqual([600000, 270250, 162150, 167600]);
  });

  it('OBL-14 Rechnung R1 löschen (aus OBL-02) → Obligo wieder 400000, Ist 0', () => {
    const k = kz([B1()]); // Beleg-Liste ohne R1
    expect(k('789.12').obligo).toBe(400000);
    expect(k('789.12').ist).toBe(0);
  });
  it.todo('OBL-14b Protokoll «geloescht» mit Snapshot (Phase 3)');
  it.todo('OBL-15 Bestellung B1 mit verknüpfter Rechnung löschen → gesperrt «Bestellung hat verknüpfte Rechnungen (1)» (Phase 3)');

  it('OBL-16 obligoJeElement: unabhängig von Belegreihenfolge; Rechnung vor Bestellung in Liste', () => {
    const belege = [rechnung('R1', '789.12', 150000, { bestellungId: 'B1' }), B1()];
    expect(obligoJeElement(belege, 'netto').get(id('789.12'))).toBe(250000);
    expect(obligoJeElement([...belege].reverse(), 'netto').get(id('789.12'))).toBe(250000);
  });
});

describe('OFF – Offerten', () => {
  const o1 = () => beleg({ id: 'O1', typ: 'offerte', pos: [{ el: '789.10', nettoBwRp: 350000 }] });

  it('OFF-01 Offerte 789.10 3500.00 → Offeriert 350000; Obligo/Ist 0; Rest 300000; 0.0 % grün; Wurzel Offeriert 350000, Rest 19745000', () => {
    const k = kz([o1()]);
    expect(k('789.10').offeriert).toBe(350000);
    expect(k('789.10').obligo).toBe(0);
    expect(k('789.10').ist).toBe(0);
    expect(k('789.10').rest).toBe(300000);
    expect(pct(k('789.10').ausschoepfungBp)).toBe('0.0 %');
    expect(k('789.10').ampel).toBe('gruen');
    expect(k('').offeriert).toBe(350000);
    expect(k('').rest).toBe(19745000);
  });

  it('OFF-02 + Bestellung 3200.00 mit offerteId → Offeriert 350000, Obligo 320000, Rest −20000, 106.7 % rot', () => {
    const b = bestellung('B1', [{ el: '789.10', nettoBwRp: 320000 }], { offerteId: 'O1' });
    const k = kz([o1(), b]);
    expect(k('789.10').offeriert).toBe(350000);
    expect(k('789.10').obligo).toBe(320000);
    expect(k('789.10').rest).toBe(-20000);
    expect(pct(k('789.10').ausschoepfungBp)).toBe('106.7 %');
    expect(k('789.10').ampel).toBe('rot');
  });

  it('OFF-03 Offerte EUR 2000.00 @0.9523 auf 999.99 → Offeriert 190460; Ist/Obligo 0; Rest 1795000', () => {
    const o = beleg({ id: 'O2', typ: 'offerte', pos: [{ el: '999.99', nettoBwRp: 200000 }], waehrung: 'EUR', kursMikro: 952300 });
    const k = kz([o]);
    expect(k('999.99').offeriert).toBe(190460);
    expect(k('999.99').ist).toBe(0);
    expect(k('999.99').obligo).toBe(0);
    expect(k('999.99').rest).toBe(1795000);
  });

  it('OFF-04 Offerte löschen → Offeriert 0, übrige Kennzahlen unverändert', () => {
    const mit = kz([o1()]);
    const ohne = kz([]);
    expect(ohne('789.10').offeriert).toBe(0);
    for (const x of ['789.10', '789', '']) expect({ ...mit(x), offeriert: 0 }).toEqual(ohne(x));
  });
});

describe('AMP – Ampel, Prozent, netto/brutto', () => {
  const k13 = (istRp: number, el = strukturG()) => kz(istRp === 0 ? [] : [rechnung('R1', '789.13', istRp)], el)('789.13');
  const g0 = () => nachtragHinzufuegen(strukturG(), id('789.13'), { datum: '2026-12-01', betragRp: -150000, begruendung: 'BUD-02' }, 'n');

  it('AMP-01 Ist 1199.99 / 1500.00 → 80.0 % (Anzeige), aber grün (exakter Vergleich)', () => {
    const k = k13(119999);
    expect(pct(k.ausschoepfungBp)).toBe('80.0 %');
    expect(k.ampel).toBe('gruen');
  });

  it('AMP-02 Ist 1200.00 → 80.0 %, orange (Grenze inklusiv)', () => {
    const k = k13(120000);
    expect(k.ausschoepfungBp).toBe(8000);
    expect(k.ampel).toBe('orange');
  });

  it('AMP-03 Ist 1500.00 → 100.0 %, orange, Rest 0', () => {
    const k = k13(150000);
    expect(k.ausschoepfungBp).toBe(10000);
    expect(k.ampel).toBe('orange');
    expect(k.rest).toBe(0);
  });

  it('AMP-04 Ist 1500.01 → Anzeige 100.0 %, rot, Rest −1', () => {
    const k = k13(150001);
    expect(pct(k.ausschoepfungBp)).toBe('100.0 %');
    expect(k.ampel).toBe('rot');
    expect(k.rest).toBe(-1);
  });

  it('AMP-05 Budget 0 (BUD-02), Ist 0.01 → n/a, rot, Rest −1; 789: 1/1500000 → 0.0 % grün', () => {
    const el = g0();
    const k = kz([rechnung('R1', '789.13', 1)], el);
    expect(k('789.13').ausschoepfungBp).toBeNull();
    expect(k('789.13').ampel).toBe('rot');
    expect(k('789.13').rest).toBe(-1);
    expect(pct(k('789').ausschoepfungBp)).toBe('0.0 %');
    expect(k('789').ampel).toBe('gruen');
  });

  it('AMP-06 Budget 0, keine Belege → «–», neutral, Rest 0', () => {
    const k = k13(0, g0());
    expect(k.ausschoepfungBp).toBeNull();
    expect(k.ampel).toBe('neutral');
    expect(k.rest).toBe(0);
  });

  it('AMP-07 [E2] 788.10 Bestellung 10000.00 + Rechnung 5000.00 ohne Bezug → 83.3 % orange, Rest 300000; Ist-Quote 27.8 %', () => {
    const k = kz([
      bestellung('B1', [{ el: '788.10', nettoBwRp: 1000000 }]),
      rechnung('R1', '788.10', 500000),
    ])('788.10');
    expect(pct(k.ausschoepfungBp)).toBe('83.3 %');
    expect(k.ampel).toBe('orange');
    expect(k.rest).toBe(300000);
    expect(pct(k.istQuoteBp)).toBe('27.8 %');
  });

  it('AMP-08 789.11 netto 5600.00 / brutto 6053.60 → netto 93.3 % orange Rest 40000; brutto 100.9 % rot Rest −5360; Budget 600000', () => {
    const r = rechnung('R1', '789.11', 560000);
    expect(mwstAusNetto(560000, 810)).toBe(45360);
    const n = kz([r])('789.11');
    expect([n.ist, n.rest, n.budget]).toEqual([560000, 40000, 600000]);
    expect(pct(n.ausschoepfungBp)).toBe('93.3 %');
    expect(n.ampel).toBe('orange');
    const b = kz([r], strukturG(), CFG_BRUTTO)('789.11');
    expect([b.ist, b.rest, b.budget]).toEqual([605360, -5360, 600000]);
    expect(pct(b.ausschoepfungBp)).toBe('100.9 %');
    expect(b.ampel).toBe('rot');
  });

  it('AMP-09 Prozent oberer Ebene = Σ(O+I)/Σ Budget (5900050/19745000 → 29.9 %), kein Mittelwert', () => {
    const k = kz([
      rechnung('R1', '699.01', 5000000),
      rechnung('R2', '788.10', 750050),
      rechnung('R3', '789.13', 149999),
      rechnung('R4', '999.99', 1),
    ]);
    expect(k('').ausschoepfungBp).toBe(2988);
    expect(pct(k('').ausschoepfungBp)).toBe('29.9 %');
  });

  it('AMP-10 ampelFuer: Grenzen exakt, konfigurierbar; Budget 0 → rot/neutral', () => {
    expect(ampelFuer(7999, 10000, AMPEL)).toBe('gruen');
    expect(ampelFuer(8000, 10000, AMPEL)).toBe('orange');
    expect(ampelFuer(10000, 10000, AMPEL)).toBe('orange');
    expect(ampelFuer(10001, 10000, AMPEL)).toBe('rot');
    expect(ampelFuer(1, 0, AMPEL)).toBe('rot');
    expect(ampelFuer(0, 0, AMPEL)).toBe('neutral');
    expect(ampelFuer(8999, 10000, { orangeAbBp: 9000, rotUeberBp: 11000 })).toBe('gruen');
    expect(ampelFuer(11000, 10000, { orangeAbBp: 9000, rotUeberBp: 11000 })).toBe('orange');
  });
});

describe('DUP – Duplikate (Phase 3)', () => {
  it.todo('DUP-01 «muster ag» / «r-4711» → Warnung möglicher Duplikat-Beleg');
  it.todo('DUP-02 «  Muster AG  » / « R-4711 » → Warnung, bestehende lieferantId');
  it.todo('DUP-03 «Muster  AG» (2 Leerzeichen) / «R-4711» → Warnung');
  it.todo('DUP-04 «Muster AG» / «R-4712» → keine Warnung');
  it.todo('DUP-05 Duplikat trotzdem speichern → erlaubt; 789.11 Ist 200000; Protokoll «Duplikat-Warnung bestätigt»');
  it.todo('DUP-06 Offerte mit gleichem Lieferant/Nr. → keine Warnung (je Belegtyp)');
  it.todo('DUP-07 bestehenden Beleg bearbeiten → keine Warnung (kein Selbstvergleich)');
  it.todo('DUP-08 gleiche Rechnung in anderem Projekt → Warnung (projektübergreifend)');
});

describe('OBL – Ergänzung Brutto bei EUR-Bestellung', () => {
  it('OBL-17 [ANNAHME Brutto-Rest proportional] B4 EUR brutto 10810.00 @0.9523, Teilrechnung 4000.00 EUR → Obligo brutto round(600000 × 1029436 / 1000000) = 617662', () => {
    const b4 = beleg({ id: 'B4', typ: 'bestellung', pos: [{ el: '699.01', nettoBwRp: 1000000 }], waehrung: 'EUR', kursMikro: 952300 });
    const r = rechnung('R1', '699.01', 400000, { waehrung: 'EUR', kursMikro: 940000, bestellungId: 'B4' });
    expect(kz([b4], strukturG(), CFG_BRUTTO)('699.01').obligo).toBe(1029436);
    const k = kz([b4, r], strukturG(), CFG_BRUTTO)('699.01');
    expect(k.obligo).toBe(617662);
    expect(k.ist).toBe(406456); // 432400 × 0.94
  });
});
