/**
 * PK – Personalkosten (Phase 3b, D2/D3/D5). Fälle gemäss docs/konzept/03-testfaelle-buchungslogik.md §10.
 * Alle erwarteten Werte mit exakter Bruchrechnung nachgerechnet. Personen sind fiktiv.
 */
import { describe, expect, it } from 'vitest';
import { berechneKennzahlen, type Kennzahlen } from './kennzahlen';
import { formatBetrag } from './money';
import {
  buchungDiff,
  buchungFuer,
  formatMonat,
  istMonat,
  monatPlus,
  parseMonat,
  personalBetrag,
  personalJeElement,
  personalJeMonat,
  pruefeBuchung,
  pruefePerson,
  pruefePersonLoeschen,
  satzFuerMonat,
  vormonatUebernehmen,
  type BuchungKontext,
} from './personal';
import { CFG_BRUTTO, CFG_NETTO, PNR, id, rechnung, strukturG } from './__fixtures__/i12578';
import type { Element, Person, Personalbuchung } from './types';

const JETZT = '2026-12-10T09:00:00+01:00';

// ------------------------------------------------------------------ fiktive Testpersonen

/** Satzwechsel 01.07.2026: 120.00 → 130.00 CHF/h; Liste absichtlich unsortiert. */
const anna = (): Person => ({
  id: 'p-am',
  name: 'Anna Muster',
  kuerzel: 'AM',
  sollstundenMonat: 18200,
  stundensaetze: [
    { abMonat: '2026-07', satzRp: 13000 },
    { abMonat: '2026-01', satzRp: 12000 },
  ],
  aktiv: true,
  testdaten: true,
});
const beat = (): Person => ({
  id: 'p-bt',
  name: 'Beat Test',
  kuerzel: 'BT',
  sollstundenMonat: 16800,
  stundensaetze: [{ abMonat: '2025-01', satzRp: 9500 }],
  aktiv: true,
  testdaten: true,
});
const carla = (): Person => ({
  id: 'p-ci',
  name: 'Carla Inaktiv',
  kuerzel: 'CI',
  sollstundenMonat: 18200,
  stundensaetze: [{ abMonat: '2026-01', satzRp: 11000 }],
  aktiv: false,
  testdaten: true,
});
/** Satz erst ab 2027 → im Jahr 2026 kein gültiger Satz. */
const dario = (): Person => ({
  id: 'p-dk',
  name: 'Dario Kein',
  kuerzel: 'DK',
  sollstundenMonat: 18200,
  stundensaetze: [{ abMonat: '2027-01', satzRp: 10000 }],
  aktiv: true,
  testdaten: true,
});
const PERSONEN = (): Person[] => [anna(), beat(), carla(), dario()];

let zaehler = 0;
const neueId = () => `pk-${++zaehler}`;
const bu = (p: Person, monat: string, el: string, pensumBp: number, extra: Partial<Parameters<typeof buchungFuer>[4]> = {}) =>
  buchungFuer(p, monat, id(el), pensumBp, { id: neueId(), jetzt: JETZT, ...extra });

/** Leerzeichen vereinheitlichen (formatProzentBp nutzt geschütztes Leerzeichen vor «%»). */
const ws = (s: string) => s.replace(/\s/g, ' ');

const ktx = (b: Partial<BuchungKontext> = {}): BuchungKontext => ({
  elemente: strukturG(),
  personen: PERSONEN(),
  buchungen: [],
  alleBuchungen: [],
  heuteMonat: '2026-12',
  ...b,
});

// ------------------------------------------------------------------ Formel / Rundung

describe('PK – Formel und Rundung (D2)', () => {
  it('PK-01 Beispiel D2: 50 % × 182.00 h × 120.00 = 10\'920.00 CHF', () => {
    const b = personalBetrag(5000, 18200, 12000);
    expect(b).toBe(1092000);
    expect(formatBetrag(b)).toBe("10'920.00");
  });

  it('PK-02 genau ,5 Rappen → aufrunden (half away from zero)', () => {
    // 3333 × 18200 × 12500 / 1e6 = 758'257.5 → 758'258
    expect(personalBetrag(3333, 18200, 12500)).toBe(758258);
    // 2500 × 17325 × 9000 / 1e6 = 389'812.5 → 389'813
    expect(personalBetrag(2500, 17325, 9000)).toBe(389813);
    // kleinste Einheiten: 0.499999 → 0; 0.5 → 1; 1.5 → 2
    expect(personalBetrag(1, 1, 499999)).toBe(0);
    expect(personalBetrag(1, 1, 500000)).toBe(1);
    expect(personalBetrag(1, 1, 1500000)).toBe(2);
  });

  it('PK-03 knapp unter ,5 → abrunden; einmal gerundet', () => {
    // 3333 × 18200 × 12499 / 1e6 = 758'196.6… → 758'197 (nicht Pensum, Stunden, Satz einzeln gerundet)
    expect(personalBetrag(3333, 18200, 12499)).toBe(758197);
  });

  it('PK-04 Grosswerte: Zwischenprodukt > 2^53 bleibt exakt (BigInt)', () => {
    // 9999 × 29999 × 99'999'997 = 29'995'999'200'119'997 (> 2^53) → 29'995'999'200
    expect(personalBetrag(9999, 29999, 99999997)).toBe(29995999200);
    expect(personalBetrag(10000, 30000, 99999999)).toBe(29999999700);
  });

  it('PK-05 Ergebnis ausserhalb Number.MAX_SAFE_INTEGER bzw. Nicht-Ganzzahl → RangeError', () => {
    expect(() => personalBetrag(10000, 30000, Number.MAX_SAFE_INTEGER)).toThrow(RangeError);
    expect(() => personalBetrag(50.5, 18200, 12000)).toThrow(RangeError);
    expect(() => personalBetrag(5000, 182.5, 12000)).toThrow(RangeError);
    expect(() => personalBetrag(5000, 18200, 120.5)).toThrow(RangeError);
  });

  it('PK-06 Pensum 0 → Betrag 0', () => {
    expect(personalBetrag(0, 18200, 12000)).toBe(0);
  });
});

// ------------------------------------------------------------------ Satzwechsel

describe('PK – Stundensatz je Monat', () => {
  it('PK-07 Satzwechsel mitten im Jahr, unsortierte Liste', () => {
    const a = anna();
    expect(satzFuerMonat(a, '2025-12')).toBeNull(); // vor dem ersten Satz
    expect(satzFuerMonat(a, '2026-01')?.satzRp).toBe(12000); // Grenze inklusiv
    expect(satzFuerMonat(a, '2026-06')?.satzRp).toBe(12000);
    expect(satzFuerMonat(a, '2026-07')?.satzRp).toBe(13000); // Wechsel inklusiv
    expect(satzFuerMonat(a, '2026-12')?.satzRp).toBe(13000);
    expect(satzFuerMonat(a, '2030-05')?.satzRp).toBe(13000);
    expect(satzFuerMonat({ stundensaetze: [] }, '2026-06')).toBeNull();
  });

  it('PK-08 Juni 50 % = 10\'920.00, Juli 50 % = 11\'830.00 (Satzwechsel)', () => {
    expect(bu(anna(), '2026-06', '789.11', 5000).betragRp).toBe(1092000);
    const juli = bu(anna(), '2026-07', '789.11', 5000);
    expect(juli.satzRp).toBe(13000);
    expect(juli.betragRp).toBe(1183000);
    expect(formatBetrag(juli.betragRp)).toBe("11'830.00");
  });
});

// ------------------------------------------------------------------ Monatshilfen

describe('PK – Monatsrechnung', () => {
  it('PK-09 monatPlus über den Jahreswechsel', () => {
    expect(monatPlus('2026-12', 1)).toBe('2027-01');
    expect(monatPlus('2027-01', -1)).toBe('2026-12');
    expect(monatPlus('2026-11', 14)).toBe('2028-01');
    expect(monatPlus('2026-03', -15)).toBe('2024-12');
    expect(monatPlus('2026-05', 0)).toBe('2026-05');
    expect(() => monatPlus('2026-13', 1)).toThrow();
  });

  it('PK-10 istMonat / parseMonat / formatMonat', () => {
    expect(istMonat('2026-01')).toBe(true);
    expect(istMonat('2026-13')).toBe(false);
    expect(istMonat('2026-1')).toBe(false);
    expect(parseMonat('11.2026')).toBe('2026-11');
    expect(parseMonat(' 1/2027 ')).toBe('2027-01');
    expect(parseMonat('2026-11')).toBe('2026-11');
    expect(parseMonat('13.2026')).toBeNull();
    expect(parseMonat('0.2026')).toBeNull();
    expect(parseMonat('11.26')).toBeNull();
    expect(formatMonat('2027-01')).toBe('01.2027');
  });

  it('PK-11 personalJeMonat trennt Dezember und Januar', () => {
    const b = [bu(anna(), '2026-12', '789.11', 5000), bu(anna(), '2027-01', '789.11', 5000), bu(beat(), '2026-12', '789.12', 4000)];
    const m = personalJeMonat(b);
    expect(m.get('2026-12')).toBe(1183000 + 638400);
    expect(m.get('2027-01')).toBe(1183000);
    expect(m.size).toBe(2);
  });
});

// ------------------------------------------------------------------ Buchung bilden

describe('PK – buchungFuer', () => {
  it('PK-12 Momentaufnahme: Satz und Sollstunden gespeichert; spätere Änderung an Person ändert Buchung nicht', () => {
    const a = anna();
    const b = bu(a, '2026-11', '789.10', 2500, { bemerkung: '  Inbetriebnahme  ' });
    expect(b).toMatchObject({ personId: 'p-am', monat: '2026-11', elementId: id('789.10'), pensumBp: 2500, sollstundenMonat: 18200, satzRp: 13000, betragRp: 591500, bemerkung: 'Inbetriebnahme' });
    a.stundensaetze[0]!.satzRp = 99900;
    a.sollstundenMonat = 10000;
    expect(b.satzRp).toBe(13000);
    expect(b.betragRp).toBe(591500);
  });

  it('PK-13 Override Sollstunden/Satz; kein Satz → Fehler', () => {
    const b = bu(anna(), '2026-11', '789.10', 10000, { sollstundenMonat: 16000, satzRp: 12500 });
    expect(b.betragRp).toBe(2000000); // 100 % × 160.00 h × 125.00
    expect(() => bu(dario(), '2026-11', '789.10', 5000)).toThrow(/keinen Stundensatz/);
  });
});

// ------------------------------------------------------------------ pruefeBuchung

describe('PK – pruefeBuchung Fehler', () => {
  it('PK-14 gültige Buchung → keine Fehler, keine Warnungen', () => {
    const r = pruefeBuchung(bu(anna(), '2026-11', '789.11', 5000), ktx());
    expect(r).toEqual({ fehler: [], warnungen: [] });
  });

  it('PK-15 kein Blatt / unbekanntes Element → Fehler', () => {
    const r = pruefeBuchung(bu(anna(), '2026-11', '789', 5000), ktx());
    expect(r.fehler).toEqual([`«${PNR}.01.789» ist kein Blattelement – Buchung nicht möglich`]);
    const r2 = pruefeBuchung(bu(anna(), '2026-11', 'gibtsnicht', 5000), ktx());
    expect(r2.fehler).toContain('Element wählen');
  });

  it('PK-16 Duplikat Person+Monat+Element → Fehler; eigene Zeile (gleiche id) → kein Fehler', () => {
    const alt = bu(anna(), '2026-11', '789.11', 3000);
    const neu = bu(anna(), '2026-11', '789.11', 2000);
    const r = pruefeBuchung(neu, ktx({ buchungen: [alt] }));
    expect(r.fehler).toEqual(['Anna Muster ist für 11.2026 auf «I.12578.01.789.11» bereits gebucht – bestehende Zeile anpassen']);
    // anderes Element oder anderer Monat → kein Duplikat
    expect(pruefeBuchung(bu(anna(), '2026-11', '789.12', 2000), ktx({ buchungen: [alt] })).fehler).toEqual([]);
    expect(pruefeBuchung(bu(anna(), '2026-10', '789.11', 2000), ktx({ buchungen: [alt] })).fehler).toEqual([]);
    // Bearbeiten derselben Zeile
    expect(pruefeBuchung({ ...alt }, ktx({ buchungen: [alt] })).fehler).toEqual([]);
  });

  it('PK-17 Pensum 0 und > 100 % → Fehler; 100 % und 0.01 % zulässig', () => {
    const msg = 'Pensum muss zwischen 0.01 % und 100 % liegen';
    expect(pruefeBuchung(bu(anna(), '2026-11', '789.11', 0), ktx()).fehler).toEqual([msg]);
    expect(pruefeBuchung(bu(anna(), '2026-11', '789.11', 10001), ktx()).fehler).toEqual([msg]);
    expect(pruefeBuchung(bu(anna(), '2026-11', '789.11', 10000), ktx()).fehler).toEqual([]);
    expect(pruefeBuchung(bu(anna(), '2026-11', '789.11', 1), ktx()).fehler).toEqual([]);
  });

  it('PK-18 Betrag manipuliert (±1 Rappen) → Fehler', () => {
    const b = bu(anna(), '2026-11', '789.11', 5000);
    const msg = 'Betrag stimmt nicht mit Pensum × Sollstunden × Satz überein';
    expect(pruefeBuchung({ ...b, betragRp: b.betragRp + 1 }, ktx()).fehler).toEqual([msg]);
    expect(pruefeBuchung({ ...b, betragRp: b.betragRp - 1 }, ktx()).fehler).toEqual([msg]);
    expect(pruefeBuchung({ ...b, pensumBp: 4000 }, ktx()).fehler).toEqual([msg]); // Pensum geändert, Betrag nicht nachgeführt
  });

  it('PK-19 Person fehlt, Monat ungültig, Sollstunden/Satz ungültig → Fehler', () => {
    const b = bu(anna(), '2026-11', '789.11', 5000);
    expect(pruefeBuchung({ ...b, personId: 'p-x' }, ktx()).fehler).toEqual(['Person fehlt']);
    expect(pruefeBuchung({ ...b, monat: '2026-13' }, ktx()).fehler).toContain('Monat ungültig (MM.JJJJ)');
    expect(pruefeBuchung({ ...b, sollstundenMonat: 0, betragRp: 0 }, ktx()).fehler).toEqual(['Sollstunden müssen zwischen 0.01 und 300.00 h liegen']);
    expect(pruefeBuchung({ ...b, satzRp: 0, betragRp: 0 }, ktx()).fehler).toEqual(['Stundensatz muss > 0 sein']);
  });
});

describe('PK – pruefeBuchung Warnungen', () => {
  it('PK-20 Pensum-Summe über Projekte > 100 % → Warnung; genau 100 % → keine', () => {
    const fremd = { projektNr: 'I.99999', buchung: bu(anna(), '2026-11', '789.12', 6000) };
    const b = bu(anna(), '2026-11', '789.11', 5000);
    const r = pruefeBuchung(b, ktx({ alleBuchungen: [fremd] }));
    expect(r.fehler).toEqual([]);
    expect(r.warnungen.map(ws)).toEqual(['Anna Muster ist im 11.2026 insgesamt mit 110.00 % verbucht (über 100 %)']);
    const b100 = bu(anna(), '2026-11', '789.11', 4000);
    expect(pruefeBuchung(b100, ktx({ alleBuchungen: [fremd] })).warnungen).toEqual([]);
    // eigene Zeile in alleBuchungen wird nicht doppelt gezählt
    expect(pruefeBuchung(b100, ktx({ alleBuchungen: [fremd, { projektNr: PNR, buchung: b100 }] })).warnungen).toEqual([]);
    // anderer Monat zählt nicht
    const fremdOkt = { projektNr: 'I.99999', buchung: bu(anna(), '2026-10', '789.12', 9000) };
    expect(pruefeBuchung(b, ktx({ alleBuchungen: [fremdOkt] })).warnungen).toEqual([]);
  });

  it('PK-21 Person inaktiv → Warnung', () => {
    const r = pruefeBuchung(bu(carla(), '2026-11', '789.13', 3000), ktx());
    expect(r.fehler).toEqual([]);
    expect(r.warnungen).toEqual(['Carla Inaktiv ist inaktiv']);
  });

  it('PK-22 Element abgeschlossen (K5): neue Buchung → Fehler', () => {
    const el: Element[] = strukturG().map((e) => (e.id === id('789.11') ? { ...e, status: 'abgeschlossen' } : e));
    const r = pruefeBuchung(bu(anna(), '2026-11', '789.11', 5000), ktx({ elemente: el }));
    expect(r.fehler).toEqual([`Element «${PNR}.01.789.11» ist abgeschlossen – keine neuen Buchungen`]);
  });

  it('PK-23 Zukunftsmonat → Warnung; laufender Monat → keine', () => {
    const r = pruefeBuchung(bu(anna(), '2027-01', '789.11', 5000), ktx());
    expect(r.warnungen).toEqual(['01.2027 liegt in der Zukunft – Personalkosten sind Ist-Kosten (D3)']);
    expect(pruefeBuchung(bu(anna(), '2026-12', '789.11', 5000), ktx()).warnungen).toEqual([]);
  });

  it('PK-24 Satz ≠ gültiger Satz → Warnung (Betrag mit gebuchtem Satz korrekt)', () => {
    const b = bu(anna(), '2026-11', '789.11', 5000, { satzRp: 12500 });
    expect(b.betragRp).toBe(1137500); // 50 % × 182.00 × 125.00 = 11'375.00
    const r = pruefeBuchung(b, ktx());
    expect(r.fehler).toEqual([]);
    expect(r.warnungen).toEqual(['Satz 125.00 weicht vom gültigen Satz 130.00 (ab 07.2026) ab']);
  });
});

// ------------------------------------------------------------------ Vormonat übernehmen

describe('PK – vormonatUebernehmen', () => {
  const ids = () => {
    let n = 0;
    return () => `v-${++n}`;
  };

  it('PK-25 Juni → Juli: neuer Satz, Auslassungen, keine Doppelten', () => {
    const juni = [
      bu(anna(), '2026-06', '789.11', 5000),
      bu(anna(), '2026-06', '789.10', 2000),
      bu(beat(), '2026-06', '789.12', 4000, { bemerkung: 'Inbetriebnahme' }),
      bu(carla(), '2026-06', '789.13', 3000),
      bu(dario(), '2026-06', '789.13', 1000, { satzRp: 10000 }), // manueller Satz, 2026 ohne gültigen Satz
      { ...bu(anna(), '2026-06', '999.99', 1000), personId: 'p-unbekannt' },
      bu(anna(), '2026-05', '699.01', 5000), // nicht Vormonat
    ];
    const juliBestehend = bu(anna(), '2026-07', '789.10', 2000);
    const { neu, ausgelassen } = vormonatUebernehmen([...juni, juliBestehend], PERSONEN(), '2026-07', ids(), JETZT);
    expect(neu.map((b) => [b.id, b.personId, b.elementId, b.pensumBp, b.satzRp, b.betragRp, b.monat])).toEqual([
      ['v-1', 'p-am', id('789.11'), 5000, 13000, 1183000, '2026-07'],
      ['v-2', 'p-bt', id('789.12'), 4000, 9500, 638400, '2026-07'],
    ]);
    expect(neu[1]!.bemerkung).toBe('Inbetriebnahme');
    expect(neu[0]!.erfasst).toBe(JETZT);
    expect(ausgelassen).toEqual([
      'Carla Inaktiv: inaktiv',
      'Dario Kein: kein Stundensatz für 07.2026',
      expect.stringMatching(/^Unbekannte Person \(p-unbekannt\) – Buchung .+ nicht übernommen$/), // F-PK3: gemeldet statt still
    ]);
  });

  it('PK-26 Jahreswechsel Dezember → Januar; doppelte Vormonatszeile ergibt nur einen Vorschlag', () => {
    const dez = [bu(anna(), '2026-12', '789.11', 5000), bu(anna(), '2026-12', '789.11', 3000)];
    const { neu } = vormonatUebernehmen(dez, PERSONEN(), '2027-01', ids(), JETZT);
    expect(neu).toHaveLength(1);
    expect(neu[0]).toMatchObject({ monat: '2027-01', pensumBp: 5000, satzRp: 13000, betragRp: 1183000 });
  });

  it('PK-27 zweimal übernehmen → beim zweiten Mal nichts Neues', () => {
    const juni = [bu(anna(), '2026-06', '789.11', 5000)];
    const r1 = vormonatUebernehmen(juni, PERSONEN(), '2026-07', ids(), JETZT);
    const r2 = vormonatUebernehmen([...juni, ...r1.neu], PERSONEN(), '2026-07', ids(), JETZT);
    expect(r1.neu).toHaveLength(1);
    expect(r2.neu).toEqual([]);
    expect(r2.ausgelassen).toEqual([]);
  });
});

// ------------------------------------------------------------------ Personen

describe('PK – pruefePerson / pruefePersonLoeschen', () => {
  it('PK-28 gültige Person → keine Fehler/Warnungen; Bearbeiten derselben Person kollidiert nicht mit sich', () => {
    expect(pruefePerson(anna(), PERSONEN())).toEqual({ fehler: [], warnungen: [] });
  });

  it('PK-29 Kürzel eindeutig, case-insensitive und getrimmt', () => {
    const neu: Person = { ...beat(), id: 'p-neu', name: 'Andreas Meier', kuerzel: ' am ' };
    expect(pruefePerson(neu, PERSONEN()).fehler).toEqual(['Kürzel «am» ist bereits vergeben']);
    expect(pruefePerson({ ...neu, kuerzel: 'AMX' }, PERSONEN()).fehler).toEqual([]);
  });

  it('PK-30 Pflichtfelder, Sollstunden-Grenzen, Sätze, Adressen', () => {
    const p = anna();
    expect(pruefePerson({ ...p, name: ' ', kuerzel: '' }, []).fehler).toEqual(['Name fehlt', 'Kürzel fehlt']);
    const sMsg = 'Sollstunden/Monat müssen zwischen 0.01 und 300.00 h liegen';
    expect(pruefePerson({ ...p, sollstundenMonat: 0 }, []).fehler).toEqual([sMsg]);
    expect(pruefePerson({ ...p, sollstundenMonat: 30001 }, []).fehler).toEqual([sMsg]);
    expect(pruefePerson({ ...p, sollstundenMonat: 30000 }, []).fehler).toEqual([]);
    expect(
      pruefePerson({ ...p, stundensaetze: [{ abMonat: '2026-01', satzRp: 12000 }, { abMonat: '2026-01', satzRp: 0 }, { abMonat: '2026-13', satzRp: 100 }] }, []).fehler,
    ).toEqual(['Stundensatz ab 01.2026 doppelt', 'Stundensatz ab 01.2026 muss > 0 sein', 'Stundensatz: Monat «2026-13» ungültig']);
    expect(pruefePerson({ ...p, stundensaetze: [] }, []).warnungen).toEqual(['Kein Stundensatz erfasst – Personalkosten können noch nicht gebucht werden']);
    expect(pruefePerson({ ...p, email: 'anna.muster@beispiel', teamsUpn: 'a m@x.ch' }, []).fehler).toEqual(['E-Mail-Adresse ungültig', 'Teams-Adresse (UPN) ungültig']);
    expect(pruefePerson({ ...p, email: 'anna.muster@beispiel.ch' }, []).fehler).toEqual([]);
  });

  it('PK-31 gleicher Name → nur Warnung', () => {
    const r = pruefePerson({ ...beat(), id: 'p-neu', kuerzel: 'AM2', name: ' anna muster' }, PERSONEN());
    expect(r.fehler).toEqual([]);
    expect(r.warnungen).toEqual(['Eine Person «anna muster» existiert bereits']);
  });

  it('PK-32 Person löschen nur ohne Buchungen (projektübergreifend)', () => {
    const alle = [
      { projektNr: PNR, buchung: bu(anna(), '2026-10', '789.11', 5000) },
      { projektNr: 'I.99999', buchung: bu(anna(), '2026-11', '789.11', 5000) },
      { projektNr: PNR, buchung: bu(anna(), '2026-11', '789.11', 5000) },
      { projektNr: PNR, buchung: bu(beat(), '2026-11', '789.12', 4000) },
    ];
    expect(pruefePersonLoeschen('p-am', alle)).toBe(
      `Person hat 3 Personalkosten-Buchung(en) (Projekt ${PNR}, I.99999) – nicht löschbar, stattdessen deaktivieren`,
    );
    expect(pruefePersonLoeschen('p-ci', alle)).toBeNull();
  });

  it('Löschschutz auch für Dokumente/Abweichungen (QA D3 B9)', () => {
    const cq = [{ projektNr: PNR, nr: 'ABW-001', verantwortlich: 'p-ci' }, { projektNr: PNR, nr: 'OQ-1' }];
    expect(pruefePersonLoeschen('p-ci', [], [], cq)).toBe(`Person ist für 1 Dokument(e)/Abweichung(en)/Punchpunkt(e)/Risiken verantwortlich (${PNR} ABW-001) – nicht löschbar, stattdessen deaktivieren`);
    expect(pruefePersonLoeschen('p-xx', [], [], cq)).toBeNull();
  });
});

// ------------------------------------------------------------------ Diff

describe('PK – buchungDiff', () => {
  it('PK-33 nur geänderte Felder in alt/neu', () => {
    const alt = bu(anna(), '2026-11', '789.11', 5000);
    const neu: Personalbuchung = { ...alt, pensumBp: 4000, betragRp: personalBetrag(4000, 18200, 13000), geaendert: '2026-12-11T08:00:00+01:00' };
    expect(buchungDiff(alt, neu)).toEqual({ alt: { pensumBp: 5000, betragRp: 1183000 }, neu: { pensumBp: 4000, betragRp: 946400 } });
  });
});

// ------------------------------------------------------------------ Kennzahlen mit Personal

describe('PK – berechneKennzahlen mit Personalkosten', () => {
  /**
   * 789.11: Anna 06.2026 25 % → 5'460.00 + Rechnung netto 100.00 (brutto 108.10)
   * 789.12: Beat 11.2026 40 % → 6'384.00
   * 789.10: Anna 11.2026 10 % → 2'366.00
   */
  const personal = () => [bu(anna(), '2026-06', '789.11', 2500), bu(beat(), '2026-11', '789.12', 4000), bu(anna(), '2026-11', '789.10', 1000)];
  const belege = () => [rechnung('R1', '789.11', 10000)];
  const kz = (cfg = CFG_NETTO, p: Personalbuchung[] = personal()) => {
    const k = berechneKennzahlen(strukturG(), belege(), cfg, p);
    return (kurz: string): Kennzahlen => k.get(id(kurz))!;
  };

  it('PK-34 Beträge der Einzelbuchungen', () => {
    expect(personal().map((b) => b.betragRp)).toEqual([546000, 638400, 236600]);
    expect(personalJeElement(personal())).toEqual(
      new Map([
        [id('789.11'), 546000],
        [id('789.12'), 638400],
        [id('789.10'), 236600],
      ]),
    );
  });

  it('PK-35 netto: Blätter, 789, Wurzel – Ist, Rest, Quote, Ampel', () => {
    const k = kz();
    expect(k('789.11')).toMatchObject({ ist: 556000, rest: 44000, ausschoepfungBp: 9267, ampel: 'orange' });
    expect(k('789.12')).toMatchObject({ ist: 638400, rest: -38400, ausschoepfungBp: 10640, ampel: 'rot' });
    expect(k('789.10')).toMatchObject({ ist: 236600, rest: 63400, ausschoepfungBp: 7887, ampel: 'gruen' });
    expect(k('789.13')).toMatchObject({ ist: 0, rest: 150000 });
    expect(k('789')).toMatchObject({ budget: 1650000, ist: 1431000, rest: 219000, ausschoepfungBp: 8673, istQuoteBp: 8673, ampel: 'orange' });
    expect(k('01')).toMatchObject({ ist: 1431000, rest: 18314000 });
    expect(k('')).toMatchObject({ budget: 19745000, ist: 1431000, rest: 18314000, ausschoepfungBp: 725, ampel: 'gruen', abweichung: 0 });
    expect(formatBetrag(k('').rest)).toBe("183'140.00");
    // Personal ist kein Obligo und keine Offerte
    expect(k('').obligo).toBe(0);
    expect(k('').offeriert).toBe(0);
  });

  it('PK-36 brutto: Personalkosten unverändert, nur Rechnung mit MWST', () => {
    const k = kz(CFG_BRUTTO);
    expect(k('789.11')).toMatchObject({ ist: 556810, rest: 43190, ausschoepfungBp: 9280, ampel: 'orange' });
    expect(k('789.12').ist).toBe(638400);
    expect(k('789.10').ist).toBe(236600);
    expect(k('')).toMatchObject({ ist: 1431810, rest: 18313190 });
  });

  it('PK-37 nur Personal: netto und brutto identisch', () => {
    const n = berechneKennzahlen(strukturG(), [], CFG_NETTO, personal());
    const b = berechneKennzahlen(strukturG(), [], CFG_BRUTTO, personal());
    expect([...b.entries()]).toEqual([...n.entries()]);
    expect(n.get(id(''))!.ist).toBe(1421000);
  });

  it('PK-38 Reihenfolge der Buchungen ohne Einfluss', () => {
    const vor = kz(CFG_NETTO, personal());
    const rueck = kz(CFG_NETTO, personal().reverse());
    for (const x of ['', '01', '789', '789.10', '789.11', '789.12']) expect(rueck(x)).toEqual(vor(x));
  });

  it('PK-39 ohne Parameter personal → wie bisher (Rückwärtskompatibilität)', () => {
    const k = berechneKennzahlen(strukturG(), belege(), CFG_NETTO);
    expect(k.get(id(''))!.ist).toBe(10000);
  });

  it('PK-40 Buchung auf Summenelement (kaputte Daten) wird nicht gezählt', () => {
    const falsch = { ...bu(anna(), '2026-11', '789.10', 1000), elementId: id('789') };
    const k = kz(CFG_NETTO, [falsch]);
    expect(k('789').ist).toBe(10000); // nur Rechnung R1 auf 789.11
    expect(k('').ist).toBe(10000);
  });
});

describe('QA P2 B4: Person mit Aufgaben', () => {
  it('Löschen gesperrt, wenn verantwortlich für Aufgaben', async () => {
    const { pruefePersonLoeschen } = await import('./personal');
    expect(pruefePersonLoeschen('p1', [], [{ projektNr: 'I.1', aufgabe: { nr: 'P-06', verantwortlich: 'p1' } }])).toMatch(/1 Aufgabe\(n\) verantwortlich \(I\.1 P-06\)/);
    expect(pruefePersonLoeschen('p2', [], [{ projektNr: 'I.1', aufgabe: { nr: 'P-06', verantwortlich: 'p1' } }])).toBeNull();
  });
});
