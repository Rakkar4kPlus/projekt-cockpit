import { describe, expect, it } from 'vitest';
import { achsenText, achsenTicks, balkenPfad, stapeln } from './diagramm';

describe('Diagramm-Hilfen', () => {
  it('DIA-01 Ticks schliessen 0 und Maximum ein, Schritt «schön»', () => {
    expect(achsenTicks(0, 3_700_000)).toEqual([0, 1_000_000, 2_000_000, 3_000_000, 4_000_000]);
    expect(achsenTicks(0, 0)).toEqual([0, 100]); // Mindestschritt 1 CHF
  });
  it('DIA-02 negative Werte: Achse geht unter 0', () => {
    const t = achsenTicks(-500_000, 1_500_000);
    expect(t[0]).toBeLessThanOrEqual(-500_000);
    expect(t).toContain(0);
    expect(t.at(-1)).toBeGreaterThanOrEqual(1_500_000);
  });
  it('DIA-03 Achsentext CH-Format, Mio. abgekürzt', () => {
    expect(achsenText(4_000_000)).toBe("40'000");
    expect(achsenText(125_000_000)).toBe('1.25 Mio.');
    expect(achsenText(200_000_000)).toBe('2 Mio.');
    expect(achsenText(0)).toBe('0');
  });
  it('DIA-04 Stapel: äusserste Segmente je Richtung markiert', () => {
    expect(stapeln([300, 200])).toEqual([
      { reihe: 0, von: 0, bis: 300, aussen: false },
      { reihe: 1, von: 300, bis: 500, aussen: true },
    ]);
    expect(stapeln([-100, 50])).toEqual([
      { reihe: 0, von: 0, bis: -100, aussen: true },
      { reihe: 1, von: 0, bis: 50, aussen: true },
    ]);
    expect(stapeln([0, 0])).toEqual([]);
  });
  it('DIA-05 Balkenpfad leer bei Höhe 0, gerundet nur am Datenende', () => {
    expect(balkenPfad(0, 10, 100, 100, true)).toBe('');
    expect(balkenPfad(0, 10, 100, 50, true)).toBe('M0,100V54Q0,50 4,50H6Q10,50 10,54V100Z');
    expect(balkenPfad(0, 10, 100, 50, false)).toBe('M0,100V50Q0,50 0,50H10Q10,50 10,50V100Z');
  });
});
