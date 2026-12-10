/**
 * End-to-End der Textextraktion mit den fiktiven Test-PDFs (tests/fixtures/belege, TESTDATEN).
 * In Node mit dem pdf.js-Legacy-Build; gleiche Zeilenlogik (textAusDokument) wie im Browser-Extractor.
 */
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import type { Lieferant } from '../domain/types';
import { analysiereText } from './parser';
import type { BelegFeld } from './types';
import { istOhneText, textAusDokument, zeilenAusStuecken } from './zeilen';

// Vite bettet die PDFs als data-URL ein (ohne Node-Typen/-APIs)
const PDFS = import.meta.glob<string>('../../tests/fixtures/belege/*.pdf', {
  query: '?inline',
  import: 'default',
  eager: true,
});

function bytes(datei: string): Uint8Array {
  const url = PDFS[`../../tests/fixtures/belege/${datei}`];
  if (!url) throw new Error(`Fixture fehlt: ${datei}`);
  const bin = atob(url.slice(url.indexOf(',') + 1));
  const aus = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) aus[i] = bin.charCodeAt(i);
  return aus;
}

async function lies(datei: string): Promise<string> {
  const daten = bytes(datei);
  const aufgabe = getDocument({ data: daten, useSystemFonts: false, verbosity: 0 });
  try {
    return await textAusDokument(await aufgabe.promise);
  } finally {
    await aufgabe.destroy();
  }
}

const LIEFERANTEN: Lieferant[] = [
  { id: 'l-muster', name: 'Muster Apparatebau AG', ibans: ['CH00 0000 0000 0000 0000 1'], testdaten: true },
];

function werte(text: string, lieferanten: Lieferant[] = []): Partial<Record<BelegFeld, string | number>> {
  return Object.fromEntries(analysiereText(text, { lieferanten }).map((v) => [v.feld, v.wert]));
}

describe('Test-PDFs (fiktiv)', () => {
  it('CH-Rechnung: Text vorhanden, Label und Betrag in einer Zeile, Werte erkannt', async () => {
    const text = await lies('ch-rechnung-testdaten.pdf');
    expect(istOhneText(text)).toBe(false);
    expect(text).toContain('TESTDATEN');
    expect(text).toMatch(/Total inkl\. MWST CHF 1'334\.50/);
    expect(werte(text, LIEFERANTEN)).toMatchObject({
      typ: 'rechnung',
      belegNr: 'R-2026-0815',
      datum: '2026-11-14',
      faelligAm: '2026-12-14',
      waehrung: 'CHF',
      nettoRp: 123450,
      mwstRp: 10000,
      bruttoRp: 133450,
      mwstSatzBp: 810,
      iban: 'CH00 0000 0000 0000 0000 1',
      uid: 'CHE-000.000.001',
      lieferantId: 'l-muster',
    });
    // ohne Lieferantenstamm: Name aus Briefkopf, nicht der Empfänger
    expect(werte(text).lieferantName).toBe('Muster Apparatebau AG');
  });

  it('DE-Rechnung EUR: Werte erkannt', async () => {
    const text = await lies('de-rechnung-eur-testdaten.pdf');
    expect(istOhneText(text)).toBe(false);
    expect(werte(text)).toMatchObject({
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
      lieferantName: 'Demo Maschinen GmbH',
    });
  });

  it('Scan ohne Textebene → ohneText', async () => {
    const text = await lies('scan-ohne-text-testdaten.pdf');
    expect(istOhneText(text)).toBe(true);
  });
});

describe('zeilenAusStuecken', () => {
  const st = (str: string, x: number, y: number, width = str.length * 5) => ({ str, transform: [10, 0, 0, 10, x, y], width, height: 10 });

  it('gruppiert nach y (Toleranz), sortiert nach x, Leerzeile bei grosser Lücke', () => {
    const zeilen = zeilenAusStuecken([
      st('1\'081.00', 400, 600.6),
      st('Total inkl. MWST', 50, 600),
      st('MWST 8.1 %', 50, 615),
      st('81.00', 400, 615),
      st('IBAN', 50, 500),
    ]);
    expect(zeilen).toEqual(['MWST 8.1 % 81.00', "Total inkl. MWST 1'081.00", '', 'IBAN']);
  });

  it('anschliessende Stücke ohne Lücke werden ohne Leerzeichen verbunden', () => {
    expect(zeilenAusStuecken([st('Rech', 50, 100, 20), st('nung', 70, 100, 20)])).toEqual(['Rechnung']);
  });
});
