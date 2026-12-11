/** Cockpit-Auswertungen (Phase 4) – Erwartungswerte exakt in Rappen, Testdaten fiktiv. */
import { describe, expect, it } from 'vitest';
import { kostenJeMonat, offenePosten, topLieferanten } from './cockpit';
import { erstelleTestdaten } from '../seed/testprojekt';
import { berechneKennzahlen } from './kennzahlen';
import { STANDARD_CONFIG } from './types';
import { summe } from './money';

const t = erstelleTestdaten(new Date('2026-12-10T09:00:00+01:00'));
const belege = t.belege.belege;
const pk = t.personal.buchungen;

describe('COC – Kosten je Monat', () => {
  const m = kostenJeMonat(belege, pk, 'netto');
  it('COC-01 durchgehende Zeitachse 08.2026–11.2026 (Lücke 09 mit 0)', () => {
    expect(m.map((x) => x.monat)).toEqual(['2026-08', '2026-09', '2026-10', '2026-11']);
    expect(m[1]).toMatchObject({ rechnungen: 0, personal: 0, total: 0 });
  });
  it('COC-02 Oktober: Rechnung 7500.00 + Personal 1137.50 + 882.00', () => {
    expect(m[2]).toMatchObject({ rechnungen: 750_000, personal: 201_950, total: 951_950 });
  });
  it('COC-03 Summe aller Monate = Ist der Wurzel im Strukturbaum (auf den Rappen)', () => {
    const k = berechneKennzahlen(t.projekt.elemente, belege, STANDARD_CONFIG, pk);
    const wurzel = t.projekt.elemente.find((e) => e.parentId === null)!;
    expect(summe(m.map((x) => x.total))).toBe(k.get(wurzel.id)!.ist);
    expect(m.at(-1)!.kumuliert).toBe(k.get(wurzel.id)!.ist);
  });
  it('COC-04 Offerten/Bestellungen zählen nicht; leere Eingabe → []', () => {
    expect(kostenJeMonat(belege.filter((b) => b.typ !== 'rechnung'), [], 'netto')).toEqual([]);
  });
  it('COC-05 Jahreswechsel 12.2026 → 01.2027', () => {
    const x = kostenJeMonat([], [{ ...pk[0]!, monat: '2026-12' }, { ...pk[1]!, monat: '2027-02' }], 'netto');
    expect(x.map((y) => y.monat)).toEqual(['2026-12', '2027-01', '2027-02']);
  });
});

describe('COC – Top-Lieferanten', () => {
  const top = topLieferanten(belege, 'netto', 5);
  it('COC-10 Rang 1 Muster: Ist 48000.00 + Obligo 72000.00', () => {
    expect(top[0]).toMatchObject({ lieferantId: 'l-muster', ist: 4_800_000, obligo: 7_200_000, total: 12_000_000 });
  });
  it('COC-11 Obligo-Summe aller Lieferanten = Obligo der Wurzel', () => {
    const alle = topLieferanten(belege, 'netto', 99);
    const k = berechneKennzahlen(t.projekt.elemente, belege, STANDARD_CONFIG);
    const wurzel = t.projekt.elemente.find((e) => e.parentId === null)!;
    expect(summe(alle.map((l) => l.obligo))).toBe(k.get(wurzel.id)!.obligo);
    expect(summe(alle.map((l) => l.ist))).toBe(k.get(wurzel.id)!.ist);
  });
  it('COC-12 absteigend sortiert, begrenzt', () => {
    expect(top.length).toBe(5);
    for (let i = 1; i < top.length; i++) expect(top[i - 1]!.total).toBeGreaterThanOrEqual(top[i]!.total);
  });
});

describe('COC – Offene Posten', () => {
  it('COC-20 Stichtag 10.12.2026: 3 offen (R-4711, DE-2026-0042, 2026-118), keine überfällig', () => {
    const o = offenePosten(belege, '2026-12-10');
    expect(o.offen.map((b) => b.belegNr)).toEqual(['R-4711', 'DE-2026-0042', '2026-118']);
    expect(o.ueberfaellig).toEqual([]);
  });
  it('COC-21 Stichtag 21.12.2026: R-4711 und DE-2026-0042 überfällig', () => {
    const o = offenePosten(belege, '2026-12-21');
    expect(o.ueberfaellig.map((b) => b.belegNr)).toEqual(['R-4711', 'DE-2026-0042']);
    expect(o.summeOffenBrutto).toBe(summe(o.offen.flatMap((b) => b.positionen.map((p) => p.bruttoChfRp))));
  });
});
