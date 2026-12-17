import { describe, expect, it } from 'vitest';
import { erstelleTestdaten, TEST_PROJEKT_NR } from './testprojekt';
import { berechneKennzahlen, kennzahlenNachNummer } from '../domain/kennzahlen';
import { validiereStruktur, baueIndex } from '../domain/struktur';
import { STANDARD_CONFIG } from '../domain/types';
import { inChf } from '../domain/money';

describe('Seed-Testprojekt', () => {
  const t = erstelleTestdaten(new Date('2026-12-10T09:00:00+01:00'));
  const k = berechneKennzahlen(t.projekt.elemente, t.belege.belege, STANDARD_CONFIG);
  const kz = (s: string) => kennzahlenNachNummer(t.projekt.elemente, k, TEST_PROJEKT_NR + s)!;

  it('SEED-01 Struktur gültig, alles als Testdaten gekennzeichnet', () => {
    expect(validiereStruktur(t.projekt.elemente)).toEqual([]);
    expect(t.projekt.testdaten).toBe(true);
    expect(t.belege.belege.every((b) => b.testdaten)).toBe(true);
    expect(t.lieferanten.lieferanten.every((l) => l.testdaten)).toBe(true);
    expect(t.belege.belege).toHaveLength(10);
  });

  it('SEED-02 Budget total 197\'450.00, Vorgabe Wurzel ohne Abweichung, .789 mit Abweichung +1\'500.00', () => {
    expect(kz('').budget).toBe(19_745_000);
    expect(kz('').abweichung).toBe(0);
    expect(kz('.01.789').abweichung).toBe(150_000);
  });

  it('SEED-03 Positionssummen = Belegtotal CHF (netto und brutto) und nur auf Blättern', () => {
    const idx = baueIndex(t.projekt.elemente);
    for (const b of t.belege.belege) {
      expect(b.bruttoRp).toBe(b.nettoRp + b.mwstRp);
      expect(b.positionen.reduce((s, p) => s + p.nettoChfRp, 0)).toBe(inChf(b.nettoRp, b.kursMikro));
      expect(b.positionen.reduce((s, p) => s + p.bruttoChfRp, 0)).toBe(inChf(b.bruttoRp, b.kursMikro));
      expect(b.positionen.reduce((s, p) => s + p.nettoBwRp, 0)).toBe(b.nettoRp);
      for (const p of b.positionen) expect(idx.istBlatt(p.elementId)).toBe(true);
    }
  });

  it('SEED-04 Projekttotal: Obligo, Ist, Rest gehen auf den Rappen auf', () => {
    const w = kz('');
    // Obligo: BE-01 120'000 − 48'000 = 72'000; BE-02 12'000 − 7'500 = 4'500
    expect(w.obligo).toBe(7_650_000);
    // Ist: 48'000 + 7'500 + 3'390.50 + 9'350 + 9'523.00 (EUR 10'000 × 0.9523)
    expect(w.ist).toBe(4_800_000 + 750_000 + 339_050 + 935_000 + 952_300);
    expect(w.rest).toBe(w.budget - w.obligo - w.ist);
    const summeBlaetter = t.projekt.elemente.filter((e) => baueIndex(t.projekt.elemente).istBlatt(e.id)).reduce((s, e) => s + k.get(e.id)!.rest, 0);
    expect(summeBlaetter).toBe(w.rest);
  });
});

describe('SEED-05 Personalkosten (Testdaten)', () => {
  it('4 Buchungen, Beträge exakt, als Testdaten markiert', () => {
    const t = erstelleTestdaten(new Date('2026-12-10T09:00:00+01:00'));
    expect(t.personen.personen.every((p) => p.testdaten)).toBe(true);
    expect(t.personal.buchungen.every((b) => b.testdaten)).toBe(true);
    expect(t.personal.buchungen.map((b) => b.betragRp)).toEqual([113_750, 113_750, 88_200, 92_400]);
  });
});

describe('SEED-06 Risiken (Testdaten)', () => {
  it('fünf fiktive Risiken, Verweise gültig, als Testdaten markiert', () => {
    const t = erstelleTestdaten(new Date('2026-12-10T09:00:00+01:00'));
    const r = t.risiken.risiken;
    expect(r).toHaveLength(5);
    expect(r.every((x) => x.testdaten)).toBe(true);
    const aufgaben = new Set(t.planung.aufgaben.map((a) => a.id));
    const systeme = new Set(t.cq.systeme.map((s) => s.id));
    for (const x of r) {
      if (x.bezug?.art === 'aufgabe') expect(aufgaben.has(x.bezug.id)).toBe(true);
      if (x.bezug?.art === 'system') expect(systeme.has(x.bezug.id)).toBe(true);
      for (const m of x.massnahmen) if (m.pendenzId) expect(aufgaben.has(m.pendenzId)).toBe(true);
    }
    expect(t.planung.aufgaben.find((a) => a.id === 'a-p09')?.quelle).toBe('Risiko R-01');
  });
  it('SEED-07 Sitzungen: Testdaten, Verweise auf Pendenzen gültig, Quelle passt', () => {
    const t = erstelleTestdaten(new Date('2026-12-10T09:00:00+01:00'));
    expect(t.sitzungen.sitzungen.every((x) => x.testdaten)).toBe(true);
    const auf = new Map(t.planung.aufgaben.map((a) => [a.id, a]));
    for (const s of t.sitzungen.sitzungen)
      for (const p of s.punkte.filter((x) => x.pendenzId)) {
        expect(auf.get(p.pendenzId!)?.art, `${s.nr} ${p.pendenzId}`).toBe('pendenz');
        expect(auf.get(p.pendenzId!)?.quelle?.startsWith(s.nr)).toBe(true);
      }
  });
});
