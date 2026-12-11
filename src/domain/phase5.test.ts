/**
 * Phase 5c – Logik-Korrekturen (Review Logik R1–R7, Entscheide K4–K6).
 * Fiktive Daten.
 */
import { describe, expect, it } from 'vitest';
import { berechneKennzahlen, obligoJeElement } from './kennzahlen';
import { positionenNachAnteilen, pruefeBeleg, type BelegKontext } from './beleg';
import { pruefeBuchung } from './personal';
import { effektiverStatus, migriereStatus, baueIndex, statusVererben } from './struktur';
import type { Beleg, Element, Personalbuchung } from './types';

const cfg = { vergleichsbasis: 'netto' as const, ampel: { orangeAbBp: 8000, rotUeberBp: 10000 } };
const el = (id: string, parentId: string | null, nummer: string, extra: Partial<Element> = {}): Element => ({
  id, parentId, nummer, bezeichnung: nummer, status: 'freigegeben', sort: 0, ...extra,
});
const E: Element[] = [
  el('r', null, 'P'),
  el('a', 'r', 'P.A', { budgetOriginalRp: 1_000_000 }),
  el('b', 'r', 'P.B', { budgetOriginalRp: 1_000_000 }),
  el('c', 'r', 'P.C', { budgetOriginalRp: 1_000_000 }),
];
const beleg = (p: Partial<Beleg>): Beleg => ({
  id: 'x', typ: 'rechnung', lieferantId: 'L', belegNr: p.id ?? 'n', datum: '2026-12-01', waehrung: 'CHF',
  nettoRp: 0, mwstSatzBp: 0, mwstRp: 0, bruttoRp: 0, positionen: [], erfasst: '', geaendert: '', ...p,
});
const pos = (elementId: string, rp: number) => ({ elementId, nettoBwRp: rp, nettoChfRp: rp, bruttoChfRp: rp });
const ktx = (belege: Beleg[], extra: Partial<BelegKontext> = {}): BelegKontext => ({
  elemente: E, belege, alleBelege: [], lieferanten: [{ id: 'L', name: 'L' }, { id: 'M', name: 'M' }], ...extra,
});
const B4000 = () => beleg({ id: 'B', typ: 'bestellung', nettoRp: 400000, bruttoRp: 400000, positionen: [pos('a', 400000)] });

describe('P5 – Obligo (K6, A4, A5)', () => {
  it('P5-K6a Gutschrift mit Bestellbezug nach Schlussrechnung öffnet kein Obligo', () => {
    const R = beleg({ id: 'R', bestellungId: 'B', nettoRp: 400000, bruttoRp: 400000, positionen: [pos('a', 400000)] });
    const G = beleg({ id: 'G', bestellungId: 'B', nettoRp: -50000, bruttoRp: -50000, positionen: [pos('a', -50000)] });
    expect(obligoJeElement([B4000(), R, G], 'netto').get('a')).toBe(0);
    const k = berechneKennzahlen(E, [B4000(), R, G], cfg).get('a')!;
    expect([k.obligo, k.ist]).toEqual([0, 350000]);
  });
  it('P5-K6b Gutschrift ohne Rechnung: Obligo bleibt Bestellwert (nie darüber)', () => {
    const G = beleg({ id: 'G', bestellungId: 'B', nettoRp: -50000, bruttoRp: -50000, positionen: [pos('a', -50000)] });
    expect(obligoJeElement([B4000(), G], 'netto').get('a')).toBe(400000);
  });
  it('P5-A4 Bestellung mit negativer Position → Fehler', () => {
    const B = beleg({ id: 'B', typ: 'bestellung', nettoRp: 80000, bruttoRp: 80000, positionen: [pos('a', 100000), pos('b', -20000)] });
    expect(pruefeBeleg(B, ktx([])).fehler).toContain('Negative Positionen nur bei Rechnungen – Rabatt auf derselben Position netto erfassen');
  });
  it('P5-A5 EUR-Bestellung 3er-Split: Start-Obligo = Σ nettoChf der Bestellung', () => {
    const t = { nettoRp: 100, bruttoRp: 100, waehrung: 'EUR' as const, kursMikro: 500000 };
    const P = positionenNachAnteilen(t, [{ elementId: 'a', anteilBp: 3334 }, { elementId: 'b', anteilBp: 3333 }, { elementId: 'c', anteilBp: 3333 }]);
    const B = beleg({ id: 'B', typ: 'bestellung', ...t, positionen: P });
    const ob = obligoJeElement([B], 'netto');
    expect([...ob.values()].reduce((s, v) => s + v, 0)).toBe(P.reduce((s, p) => s + p.nettoChfRp, 0));
  });
});

describe('P5 – Status (K5)', () => {
  const E2: Element[] = [
    el('r', null, 'P', { status: 'teco' }),
    el('a', 'r', 'P.A', { budgetOriginalRp: 1_000_000 }),
    el('x', null, 'Q', { status: 'abgeschlossen' }),
  ];
  it('P5-K5a wirksamer Status = restriktivster auf dem Pfad; Migration geplant → eroeffnet', () => {
    const idx = baueIndex(E2);
    expect(effektiverStatus(idx, 'a')).toBe('teco');
    expect(effektiverStatus(idx, 'r')).toBe('teco');
    expect(migriereStatus('geplant')).toBe('eroeffnet');
    expect(migriereStatus('unbekannt')).toBe('eroeffnet');
    expect(migriereStatus('teco')).toBe('teco');
  });
  it('P5-K5b teco geerbt: Rechnung ohne Bestellbezug → Warnung; eroeffnet → Warnung bei Rechnung', () => {
    const R = beleg({ id: 'R', nettoRp: 1000, bruttoRp: 1000, positionen: [pos('a', 1000)] });
    expect(pruefeBeleg(R, ktx([], { elemente: E2 })).warnungen).toContain(
      'Element «P.A» ist technisch abgeschlossen – nur noch Rechnungen zu bestehenden Bestellungen',
    );
    const E3 = E.map((e) => (e.id === 'a' ? { ...e, status: 'eroeffnet' as const } : e));
    expect(pruefeBeleg(R, ktx([], { elemente: E3 })).warnungen).toContain('Element «P.A» ist noch nicht freigegeben');
    // Bestellung auf eröffnetem Element ist ok (Planungsphase)
    expect(pruefeBeleg(B4000(), ktx([], { elemente: E3 })).warnungen).toEqual([]);
  });
  it('P5-K5c bestehender Beleg ohne Kontierungsänderung (z. B. «bezahlt» setzen) → keine Statuswarnung', () => {
    const R = beleg({ id: 'R', nettoRp: 1000, bruttoRp: 1000, positionen: [pos('a', 1000)] });
    const bezahlt = { ...R, bezahltAm: '2026-12-05' };
    expect(pruefeBeleg(bezahlt, ktx([R], { elemente: E2 })).warnungen).toEqual([]);
  });
});

describe('P5 – Hinweise (A1, K4)', () => {
  it('P5-A1 Rechnung ohne Bestellbezug bei offener Bestellung desselben Lieferanten → Warnung', () => {
    const R = beleg({ id: 'R', nettoRp: 400000, bruttoRp: 400000, positionen: [pos('a', 400000)] });
    expect(pruefeBeleg(R, ktx([B4000()])).warnungen).toEqual([
      'Offene Bestellung B desselben Lieferanten (Rest-Obligo 4\'000.00 CHF netto) – Rechnung mit der Bestellung verknüpfen, sonst wird doppelt gezählt',
    ]);
    // anderer Lieferant oder verknüpft → kein Hinweis
    expect(pruefeBeleg({ ...R, lieferantId: 'M' }, ktx([B4000()])).warnungen).toEqual([]);
    expect(pruefeBeleg({ ...R, bestellungId: 'B' }, ktx([B4000()])).warnungen).toEqual([]);
  });
  it('P5-K4a Budgetüberschreitung Blatt → Warnung (nur wenn Verbrauch steigt)', () => {
    const R = beleg({ id: 'R', nettoRp: 1_200_000, bruttoRp: 1_200_000, positionen: [pos('a', 1_200_000)] });
    expect(pruefeBeleg(R, ktx([], { config: cfg })).warnungen).toEqual([
      "Budget «P.A» überschritten: Obligo + Ist 12'000.00 von Budget 10'000.00 CHF netto (+2'000.00)",
    ]);
    // Rechnung zu Bestellung baut Obligo ab: Verbrauch steigt nicht → keine Warnung
    const B = beleg({ id: 'B', typ: 'bestellung', nettoRp: 1_200_000, bruttoRp: 1_200_000, positionen: [pos('a', 1_200_000)] });
    const RB = beleg({ id: 'RB', bestellungId: 'B', nettoRp: 600_000, bruttoRp: 600_000, positionen: [pos('a', 600_000)] });
    expect(pruefeBeleg(RB, ktx([B], { config: cfg })).warnungen).toEqual([]);
  });
  it('P5-K4b Personalbuchung über Budget → Warnung', () => {
    const R = beleg({ id: 'R', nettoRp: 990_000, bruttoRp: 990_000, positionen: [pos('a', 990_000)] });
    const b: Personalbuchung = {
      id: 'pk', personId: 'p', monat: '2026-11', elementId: 'a', pensumBp: 1000, sollstundenMonat: 16800,
      satzRp: 10000, betragRp: 168000, erfasst: '', geaendert: '',
    };
    const r = pruefeBuchung(b, {
      elemente: E, buchungen: [], alleBuchungen: [], heuteMonat: '2026-12', config: cfg, belege: [R],
      personen: [{ id: 'p', kuerzel: 'P', name: 'Person', aktiv: true, sollstundenMonat: 16800, stundensaetze: [{ abMonat: '2026-01', satzRp: 10000 }] }],
    });
    expect(r.fehler).toEqual([]);
    expect(r.warnungen).toEqual(["Budget «P.A» überschritten: Obligo + Ist 11'580.00 von Budget 10'000.00 (+1'580.00)"]);
  });
  it('P5-K4c (QA B5) Senkung eines bestehenden Belegs bzw. Textänderung einer Buchung warnt nicht', () => {
    const alt = beleg({ id: 'R', nettoRp: 1_500_000, bruttoRp: 1_500_000, positionen: [pos('a', 1_500_000)] });
    const neu = beleg({ id: 'R', nettoRp: 1_200_000, bruttoRp: 1_200_000, positionen: [pos('a', 1_200_000)] });
    expect(pruefeBeleg(neu, ktx([alt], { config: cfg })).warnungen).toEqual([]);
    const b: Personalbuchung = {
      id: 'pk', personId: 'p', monat: '2026-11', elementId: 'a', pensumBp: 1000, sollstundenMonat: 16800,
      satzRp: 10000, betragRp: 168000, erfasst: '', geaendert: '',
    };
    const r = pruefeBuchung({ ...b, bemerkung: 'neu' } as Personalbuchung, {
      elemente: E, buchungen: [b], alleBuchungen: [], heuteMonat: '2026-12', config: cfg, belege: [alt],
      personen: [{ id: 'p', kuerzel: 'P', name: 'Person', aktiv: true, sollstundenMonat: 16800, stundensaetze: [{ abMonat: '2026-01', satzRp: 10000 }] }],
    });
    expect(r.warnungen).toEqual([]);
  });
});

describe('P5 – Kennzahlen (A7)', () => {
  it('P5-A7 rote Blätter werden nach oben gezählt, auch wenn das Eltern-Element grün ist', () => {
    const R = beleg({ id: 'R', nettoRp: 1_500_000, bruttoRp: 1_500_000, positionen: [pos('a', 1_500_000)] });
    const k = berechneKennzahlen(E, [R], cfg);
    expect([k.get('a')!.ampel, k.get('r')!.ampel, k.get('r')!.roteBlaetter, k.get('b')!.roteBlaetter]).toEqual(['rot', 'gruen', 1, 0]);
  });
});

describe('P5 – Status vererben (QA B1)', () => {
  it('P5-K5d Freigabe oben setzt alle Unterelemente', () => {
    const roh = E.map((e) => ({ ...e, status: 'eroeffnet' as const }));
    const neu = statusVererben(roh, 'r', 'freigegeben');
    const idx = baueIndex(neu);
    expect(neu.every((e) => effektiverStatus(idx, e.id) === 'freigegeben')).toBe(true);
    expect(statusVererben(neu, 'a', 'abgeschlossen').filter((e) => e.status === 'abgeschlossen').map((e) => e.id)).toEqual(['a']);
  });
});
