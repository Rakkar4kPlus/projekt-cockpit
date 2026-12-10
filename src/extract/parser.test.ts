/**
 * Belegerkennung Stufe 1 – alle Belegtexte, Namen, IBAN und UID sind fiktiv (TESTDATEN).
 */
import { describe, expect, it } from 'vitest';
import type { Lieferant } from '../domain/types';
import {
  analysiereText,
  findeBetraege,
  findeDaten,
  ibanPruefsummeOk,
  normalisiereIban,
  plusTage,
  tokenZuRp,
} from './parser';
import type { BelegFeld, BelegVorschlag, ExtraktKontext } from './types';

const LIEFERANTEN: Lieferant[] = [
  {
    id: 'l-muster',
    name: 'Muster Apparatebau AG',
    uid: 'CHE-000.000.001',
    ibans: ['CH00 0000 0000 0000 0000 1'],
    stichworte: ['Muster Apparatebau'],
    testdaten: true,
  },
  {
    id: 'l-beispiel',
    name: 'Beispiel Elektro GmbH',
    uid: 'CHE-000.000.002',
    stichworte: ['Beispiel Elektro'],
    testdaten: true,
  },
  {
    id: 'l-demo-de',
    name: 'Demo Maschinen GmbH',
    ibans: ['DE00000000000000000003'],
    testdaten: true,
  },
  {
    id: 'l-fiktiv-planer',
    name: 'Fiktiv Planung AG',
    stichworte: ['Fiktiv Planung', 'fiktiv-planung.example'],
    testdaten: true,
  },
];
const KONTEXT: ExtraktKontext = { lieferanten: LIEFERANTEN };
const LEER: ExtraktKontext = { lieferanten: [] };

function felder(v: readonly BelegVorschlag[]): Partial<Record<BelegFeld, BelegVorschlag>> {
  const aus: Partial<Record<BelegFeld, BelegVorschlag>> = {};
  for (const x of v) {
    expect(aus[x.feld], `Feld ${x.feld} doppelt`).toBeUndefined();
    expect(x.sicherheit).toBeGreaterThanOrEqual(0);
    expect(x.sicherheit).toBeLessThanOrEqual(1);
    expect((x.fundstelle ?? '').length).toBeLessThanOrEqual(60);
    if (/Rp$|Bp$/.test(x.feld)) expect(Number.isSafeInteger(x.wert)).toBe(true);
    aus[x.feld] = x;
  }
  return aus;
}

function werte(v: readonly BelegVorschlag[]): Partial<Record<BelegFeld, string | number>> {
  const f = felder(v);
  return Object.fromEntries(Object.entries(f).map(([k, x]) => [k, x.wert]));
}

// ---------------------------------------------------------------- Belegtexte (fiktiv)

const CH_RECHNUNG_QR = `Muster Apparatebau AG
Werkstrasse 1 · 9999 Musterstadt
UID CHE-000.000.001 MWST

An
Demo Projekt AG
Testweg 5
9998 Beispielhausen

Rechnung Nr. R-2026-0815
Rechnungsdatum: 14.11.2026
Ihre Bestell-Nr.: B-4711

Pos Bezeichnung Menge Preis Betrag
1 Pumpe Typ X (Testdaten) 2 500.00 1'000.00
Total exkl. MWST CHF 1'000.00
MWST 8.1 % CHF 81.00
Total inkl. MWST CHF 1'081.00
Zahlbar innert 30 Tagen netto.

Zahlteil
Konto / Zahlbar an
CH00 0000 0000 0000 0000 1
Muster Apparatebau AG
Werkstrasse 1
9999 Musterstadt
Referenz
00 00000 00000 00000 00000 00000
Zahlbar durch
Demo Projekt AG
Testweg 5
9998 Beispielhausen
Währung Betrag
CHF 1 081.00`;

const OFFERTE = `Fiktiv Planung AG | Planerweg 9 | 9997 Demodorf
www.fiktiv-planung.example

Musterhausen, 3. Dezember 2026

OFFERTE
Offerte Nr.: OF-26-117
Gültig bis 31.01.2027

Planungsleistungen Phase 31–33 (Testdaten)
Zwischentotal 12’400.–
Rabatt 5 % -620.–
Total exkl. MWST 11’780.–
MWST 8.1 % 954.20
Offertbetrag CHF 12’734.20`;

const BESTELLUNG = `Beispiel Elektro GmbH
Kabelweg 3, 9996 Demohausen
MWST-Nr. CHE-000.000.002 MWST

Lieferadresse:
Demo Projekt AG
Baustelle 7
9998 Beispielhausen

Auftragsbestätigung
Bestell-Nr. 4500012345
Datum 2026-11-30
Liefertermin: 15.01.2027

Schaltschrank Typ Demo 1 Stk 4500.00
Total 4'500.00
MWST 8.1% 364.50
Total CHF 4'864.50`;

const DE_RECHNUNG = `Demo Maschinen GmbH · Musterallee 12 · 99999 Beispielstadt

Rechnungsempfänger:
Demo Projekt AG
Testweg 5
CH-9998 Beispielhausen

Rechnung
Rechnungsnummer: 2026/00042
Rechnungsdatum: 01.12.2026
Fällig am: 31.12.2026

Nettobetrag 1.234,50 €
zzgl. 19 % USt 234,56 €
Gesamtbetrag 1.469,06 €

Bankverbindung: Demobank
IBAN: DE00 0000 0000 0000 0000 03
USt-IdNr.: DE000000003`;

const GUTSCHRIFT = `Muster Apparatebau AG
Gutschrift Nr. GS-2026-007
Datum: 05.12.26
Gutschrift für Rücksendung Pumpe Typ X (Testdaten)
Total exkl. MWST 500.00
MWST 8.1 % 40.50
Total inkl. MWST 540.50
IBAN CH00 0000 0000 0000 0000 1`;

const NUR_BRUTTO = `Beispiel Elektro GmbH
Rechnung 2026-555
Datum: 20.11.2026
Kleinmaterial gemäss Lieferschein (Testdaten)
Rechnungsbetrag inkl. 8.1 % MWST: CHF 1'081.00`;

const OHNE_BETRAEGE = `Beispiel Elektro GmbH
Lieferschein 2026-12
Datum: 20.11.2026
Gemäss Besprechung liefern wir das Material nächste Woche (Testdaten).`;

const UNBEKANNT = `Neu Demo Holzbau Sàrl
Chemin du Test 4, 9995 Exempleville

An:
Demo Projekt AG
Testweg 5
9998 Beispielhausen

Facture / Rechnung Nr. 77-2026
Datum 10.12.2026
Total exkl. MWST 2'000.00
MWST 8.1 % 162.00
Total CHF 2'162.00
IBAN CH00 0000 0000 0000 0000 9`;

// ---------------------------------------------------------------- Tests

describe('analysiereText – Belegtypen', () => {
  it('CH-Rechnung mit QR-Zahlteil: alle Felder, plausibel, Lieferant via IBAN', () => {
    const v = analysiereText(CH_RECHNUNG_QR, KONTEXT);
    const w = werte(v);
    expect(w).toMatchObject({
      typ: 'rechnung',
      belegNr: 'R-2026-0815', // nicht die «Ihre Bestell-Nr.»
      datum: '2026-11-14',
      faelligAm: '2026-12-14', // 30 Tage netto
      waehrung: 'CHF',
      nettoRp: 100000,
      mwstRp: 8100,
      bruttoRp: 108100,
      mwstSatzBp: 810,
      iban: 'CH00 0000 0000 0000 0000 1',
      uid: 'CHE-000.000.001',
      lieferantId: 'l-muster',
    });
    const f = felder(v);
    expect(f.lieferantId?.sicherheit).toBe(0.95);
    expect(f.lieferantId?.quelle).toBe('lieferant');
    expect(f.bruttoRp?.sicherheit).toBeGreaterThanOrEqual(0.95);
    expect(f.mwstSatzBp?.sicherheit).toBeGreaterThanOrEqual(0.95);
    expect(f.lieferantName).toBeUndefined();
    expect(f.bruttoRp?.fundstelle).toContain('Total inkl. MWST');
  });

  it('Offerte: Datum «3. Dezember 2026», Beträge mit «.–» und ’, Lieferant via Stichwort', () => {
    const v = analysiereText(OFFERTE, KONTEXT);
    expect(werte(v)).toMatchObject({
      typ: 'offerte',
      belegNr: 'OF-26-117',
      datum: '2026-12-03',
      nettoRp: 1178000,
      mwstRp: 95420,
      bruttoRp: 1273420,
      mwstSatzBp: 810,
      lieferantId: 'l-fiktiv-planer',
    });
    const f = felder(v);
    expect(f.lieferantId?.sicherheit).toBe(0.7);
    expect(f.faelligAm).toBeUndefined(); // «Gültig bis» ist keine Fälligkeit
  });

  it('Bestellung/Auftragsbestätigung: ISO-Datum, «Total» vor MWST = Netto, Lieferant via UID', () => {
    const v = analysiereText(BESTELLUNG, KONTEXT);
    expect(werte(v)).toMatchObject({
      typ: 'bestellung',
      belegNr: '4500012345',
      datum: '2026-11-30',
      nettoRp: 450000,
      mwstRp: 36450,
      bruttoRp: 486450,
      mwstSatzBp: 810,
      uid: 'CHE-000.000.002',
      lieferantId: 'l-beispiel',
    });
    expect(felder(v).lieferantId?.sicherheit).toBe(0.9);
  });

  it('DE-Rechnung EUR 19 %: deutsches Zahlformat, fällig am, IBAN DE, USt-IdNr.', () => {
    const v = analysiereText(DE_RECHNUNG, KONTEXT);
    expect(werte(v)).toMatchObject({
      typ: 'rechnung',
      belegNr: '2026/00042',
      datum: '2026-12-01',
      faelligAm: '2026-12-31',
      waehrung: 'EUR',
      nettoRp: 123450,
      mwstRp: 23456,
      bruttoRp: 146906,
      mwstSatzBp: 1900,
      iban: 'DE00 0000 0000 0000 0000 03',
      uid: 'DE000000003',
      lieferantId: 'l-demo-de',
    });
    const f = felder(v);
    // fiktive IBAN mit Nullen: Prüfsumme falsch → trotzdem Vorschlag, aber tiefere Sicherheit
    expect(f.iban?.sicherheit).toBe(0.6);
    expect(f.faelligAm?.sicherheit).toBe(0.85);
  });

  it('Gutschrift: Typ rechnung, Beträge negativ, Datum T.M.JJ', () => {
    const v = analysiereText(GUTSCHRIFT, KONTEXT);
    expect(werte(v)).toMatchObject({
      typ: 'rechnung',
      belegNr: 'GS-2026-007',
      datum: '2026-12-05',
      nettoRp: -50000,
      mwstRp: -4050,
      bruttoRp: -54050,
      mwstSatzBp: 810,
      lieferantId: 'l-muster',
    });
    expect(felder(v).typ?.fundstelle).toContain('Gutschrift');
  });

  it('nur Brutto + Satz: Netto/MWST abgeleitet (Integer, Sicherheit 0.5)', () => {
    const v = analysiereText(NUR_BRUTTO, KONTEXT);
    expect(werte(v)).toMatchObject({
      typ: 'rechnung',
      belegNr: '2026-555',
      bruttoRp: 108100,
      mwstSatzBp: 810,
      nettoRp: 100000,
      mwstRp: 8100,
    });
    const f = felder(v);
    expect(f.nettoRp?.sicherheit).toBe(0.5);
    expect(f.nettoRp?.quelle).toBe('muster');
    expect(f.bruttoRp?.sicherheit).toBeGreaterThan(f.nettoRp!.sicherheit);
  });

  it('Text ohne Beträge: keine Betragsfelder, kein Typ', () => {
    const w = werte(analysiereText(OHNE_BETRAEGE, KONTEXT));
    expect(w.nettoRp).toBeUndefined();
    expect(w.mwstRp).toBeUndefined();
    expect(w.bruttoRp).toBeUndefined();
    expect(w.typ).toBeUndefined();
    expect(w.datum).toBe('2026-11-20');
    expect(w.lieferantId).toBe('l-beispiel');
  });

  it('leerer Text → keine Vorschläge', () => {
    expect(analysiereText('', KONTEXT)).toEqual([]);
    expect(analysiereText('   \n \n', LEER)).toEqual([]);
  });
});

describe('analysiereText – Lieferant', () => {
  it('unbekannter Lieferant: Name aus Briefkopf (Sàrl), nicht der Empfänger', () => {
    const v = analysiereText(UNBEKANNT, KONTEXT);
    const f = felder(v);
    expect(f.lieferantId).toBeUndefined();
    expect(f.lieferantName?.wert).toBe('Neu Demo Holzbau Sàrl');
    expect(f.lieferantName!.sicherheit).toBeLessThanOrEqual(0.5);
    expect(werte(v)).toMatchObject({ typ: 'rechnung', belegNr: '77-2026', bruttoRp: 216200, nettoRp: 200000 });
  });

  it('Empfänger zuerst im Text: Empfänger (An:) wird übersprungen', () => {
    const text = `An: Demo Projekt AG
Testweg 5
9998 Beispielhausen

Beispielhaft Gerüste GmbH, Gerüstweg 1, 9994 Testingen
Rechnung Nr. 5
Total CHF 100.00`;
    const f = felder(analysiereText(text, LEER));
    expect(f.lieferantName?.wert).toBe('Beispielhaft Gerüste GmbH');
  });

  it('QR-Zahlteil liefert Namen nach «Zahlbar an», wenn Lieferant unbekannt', () => {
    const f = felder(analysiereText(CH_RECHNUNG_QR, LEER));
    expect(f.lieferantId).toBeUndefined();
    expect(f.lieferantName?.wert).toBe('Muster Apparatebau AG');
    expect(f.lieferantName?.sicherheit).toBe(0.5);
  });

  it('IBAN-Treffer schlägt Stichwort; IBAN ohne Leerzeichen wird erkannt', () => {
    const text = `Rechnung Nr. 9
Fiktiv Planung AG (Untervertrag)
IBAN CH0000000000000000001
Total CHF 50.00`;
    const f = felder(analysiereText(text, KONTEXT));
    expect(f.lieferantId?.wert).toBe('l-muster');
    expect(f.lieferantId?.sicherheit).toBe(0.95);
    expect(f.iban?.wert).toBe('CH00 0000 0000 0000 0000 1');
  });
});

describe('analysiereText – Plausibilisierung und Ableitung', () => {
  it('inkonsistente Beträge (brutto ≠ netto + mwst) → Sicherheit ≤ 0.5', () => {
    const text = `Rechnung Nr. 1
Total exkl. MWST 1'000.00
MWST 8.1 % 81.00
Total inkl. MWST 1'090.00`;
    const f = felder(analysiereText(text, LEER));
    expect(f.bruttoRp?.wert).toBe(109000);
    expect(f.bruttoRp!.sicherheit).toBeLessThanOrEqual(0.5);
    expect(f.nettoRp!.sicherheit).toBeLessThanOrEqual(0.5);
  });

  it('Netto + MWST ohne Satz und Brutto: Brutto und Satz abgeleitet (2.6 %)', () => {
    const text = `Invoice No. INV-26-3
Date: 2026-10-01
Net amount CHF 200.00
VAT 5.20
Payment net 10 days`;
    const f = felder(analysiereText(text, LEER));
    expect(werte(analysiereText(text, LEER))).toMatchObject({
      typ: 'rechnung',
      belegNr: 'INV-26-3',
      datum: '2026-10-01',
      faelligAm: '2026-10-11',
      nettoRp: 20000,
      mwstRp: 520,
      bruttoRp: 20520,
      mwstSatzBp: 260,
    });
    expect(f.bruttoRp?.sicherheit).toBe(0.6);
    expect(f.mwstSatzBp?.sicherheit).toBe(0.6);
  });

  it('MWST 0 %: Satz 0, Brutto = Netto', () => {
    const text = `Rechnung Nr. 0-1
Total exkl. MWST 300.00
MWST 0 % 0.00
Total inkl. MWST 300.00`;
    expect(werte(analysiereText(text, LEER))).toMatchObject({ nettoRp: 30000, mwstRp: 0, bruttoRp: 30000, mwstSatzBp: 0 });
  });

  it('Beherbergung 3.8 %, Fälligkeit «zahlbar bis 1.2.27»', () => {
    const text = `Rechnung Nr. H-12
Datum: 15.12.2026
Total exkl. MWST 1'000.00
MWST 3.8 % 38.00
Rechnungsbetrag 1'038.00
zahlbar bis 1.2.27`;
    expect(werte(analysiereText(text, LEER))).toMatchObject({
      mwstSatzBp: 380,
      mwstRp: 3800,
      bruttoRp: 103800,
      faelligAm: '2027-02-01',
    });
  });

  it('Label und Betrag in getrennten Zeilen (Tabellenlayout)', () => {
    const text = `Rechnung
Rechnungsnummer
RE-77
Total exkl. MWST
CHF 2'000.00
MWST 8.1 %
CHF 162.00
Total inkl. MWST
CHF 2'162.00`;
    expect(werte(analysiereText(text, LEER))).toMatchObject({
      belegNr: 'RE-77',
      nettoRp: 200000,
      mwstRp: 16200,
      bruttoRp: 216200,
      mwstSatzBp: 810,
    });
  });
});

describe('Zahl- und Datumsformate', () => {
  it.each([
    ["1'234.50", 123450],
    ['1’234.50', 123450],
    ['1 234.50', 123450],
    ['1234.50', 123450],
    ["1'234.–", 123400],
    ['1\'234.-', 123400],
    ['1.234,50', 123450],
    ['12a.50', null],
    ['1,234.50', 123450],
    ["12'345'678.90", 1234567890],
  ])('tokenZuRp(%s) = %s', (s, rp) => {
    expect(tokenZuRp(s)).toBe(rp);
  });

  it('findeBetraege: letzte Zahl, Vorzeichen, Währung, keine Prozente/Daten', () => {
    expect(findeBetraege("Total CHF 1'234.50").map((b) => b.rp)).toEqual([123450]);
    expect(findeBetraege('Gesamt 1.234,50 €').map((b) => b.rp)).toEqual([123450]);
    expect(findeBetraege('Rabatt -620.–').map((b) => b.rp)).toEqual([-62000]);
    expect(findeBetraege('Pauschal CHF 1500').map((b) => b.rp)).toEqual([150000]);
    expect(findeBetraege('MWST 8.10 % am 14.11.2026')).toEqual([]);
    expect(findeBetraege('Betrag − 12.00').map((b) => b.rp)).toEqual([1200]);
  });

  it('findeDaten: TT.MM.JJJJ, T.M.JJ, ISO, Monatsnamen; ungültige verworfen', () => {
    const iso = (s: string) => findeDaten(s).map((d) => d.iso);
    expect(iso('Datum 14.11.2026')).toEqual(['2026-11-14']);
    expect(iso('am 1.2.26')).toEqual(['2026-02-01']);
    expect(iso('Date 2026-11-14')).toEqual(['2026-11-14']);
    expect(iso('Zürich, 14. November 2026')).toEqual(['2026-11-14']);
    expect(iso('3. Dez. 2026 / 7 März 2027')).toEqual(['2026-12-03', '2027-03-07']);
    expect(iso('31.02.2026')).toEqual([]);
    expect(iso('14. Brumaire 2026')).toEqual([]);
  });

  it('plusTage über Monats-/Jahresende und Schaltjahr', () => {
    expect(plusTage('2026-12-14', 30)).toBe('2027-01-13');
    expect(plusTage('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('IBAN: Normalisierung und Prüfsumme (mod 97)', () => {
    expect(normalisiereIban('ch00 0000 0000 0000 0000 1')).toBe('CH0000000000000000001');
    // Prüfziffern für fiktive Null-Kontonummer selbst berechnet: CH36 0000 0000 0000 0000 0
    expect(ibanPruefsummeOk('CH3600000000000000000')).toBe(true);
    expect(ibanPruefsummeOk('CH0000000000000000000')).toBe(false);
  });
});

describe('analysiereText – MWST-Sätze aus der Konfiguration', () => {
  // Fiktiver Satz 5.5 % (nicht in der Rückfall-Liste): ohne Satzangabe im Text ableitbar nur via config
  const TEXT = ['Rechnung', 'Rechnungs-Nr.: TST-55', 'Datum: 01.12.2026', 'Total netto CHF 1000.00', 'MWST CHF 55.00', 'Total CHF 1055.00'].join('\n');
  it('ohne konfigurierten Satz: kein Satzvorschlag', () => {
    expect(werte(analysiereText(TEXT, { lieferanten: [] })).mwstSatzBp).toBeUndefined();
  });
  it('mit konfiguriertem Satz 550 Bp: Satz wird abgeleitet', () => {
    expect(werte(analysiereText(TEXT, { lieferanten: [], mwstSaetzeBp: [550] })).mwstSatzBp).toBe(550);
  });
});
