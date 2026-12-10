import { describe, expect, it } from 'vitest';
import {
  divRound,
  formatBetrag,
  formatProzentBp,
  inChf,
  mulDivRound,
  mwstAusNetto,
  parseBetrag,
  parseDatum,
  formatDatum,
  parseKurs,
  parseProzentBp,
  verteileNachAnteilen,
  verteileProportional,
} from './money';

const ws = (s: string) => s.replace(/\s/g, ' ');

describe('RND – Rundung, Währung, MWST, Format', () => {
  it('RND-00 divRound: half away from zero (40.5 → 41, −40.5 → −41, 40.49 → 40)', () => {
    expect(divRound(81n, 2n)).toBe(41n);
    expect(divRound(-81n, 2n)).toBe(-41n);
    expect(divRound(81n, -2n)).toBe(-41n);
    expect(divRound(4049n, 100n)).toBe(40n);
    expect(() => divRound(1n, 0n)).toThrow();
  });

  it('RND-01 MWST 8.1 % auf 1235.00 → 100.04, brutto 1335.04', () => {
    const m = mwstAusNetto(123500, 810);
    expect(m).toBe(10004);
    expect(123500 + m).toBe(133504);
    expect(formatBetrag(123500 + m)).toBe("1'335.04");
  });

  it('RND-02 MWST 8.1 % auf ±5.00 → ±0.41 (nicht −0.40)', () => {
    expect(mwstAusNetto(500, 810)).toBe(41);
    expect(mwstAusNetto(-500, 810)).toBe(-41);
  });

  it('RND-03 MWST 2.6 % auf 1002.50 → 26.07, brutto 1028.57', () => {
    expect(mwstAusNetto(100250, 260)).toBe(2607);
    expect(100250 + 2607).toBe(102857);
  });

  it('RND-04 MWST 3.8 % auf 1000.00 → 38.00', () => {
    expect(mwstAusNetto(100000, 380)).toBe(3800);
  });

  it('RND-05 MWST 0 % auf 980.00 → 0.00, brutto = netto', () => {
    expect(mwstAusNetto(98000, 0)).toBe(0);
  });

  it.todo('RND-06 Beleg-MWST weicht 0.01 vom Rechenwert ab → gespeichert mit Hinweis (Belegvalidierung, Phase 3)');
  it.todo('RND-07 Beleg-MWST weicht 0.02 ab → Warnung mit Pflichtbestätigung (Phase 3)');
  it.todo('RND-08 brutto ≠ netto + MWST (Diff 0.01) → Fehler, Speichern gesperrt (Phase 3)');

  it('RND-09 EUR 10000.00/10810.00 × 0.9523 → netto 9523.00, brutto 10294.36, MWST CHF 771.36', () => {
    expect(mwstAusNetto(1000000, 810)).toBe(81000);
    const n = inChf(1000000, 952300);
    const b = inChf(1081000, 952300);
    expect(n).toBe(952300);
    expect(b).toBe(1029436);
    expect(b - n).toBe(77136);
  });

  it('RND-10 EUR 123.50 × 0.95 → 117.33 CHF', () => {
    expect(inChf(12350, 950000)).toBe(11733);
  });

  it('RND-11 EUR 1000.00 × 0.937125 → 937.13 CHF', () => {
    expect(inChf(100000, 937125)).toBe(93713);
  });

  it('RND-11b CHF ohne Kurs → unverändert', () => {
    expect(inChf(12345)).toBe(12345);
  });

  it('RND-12 Kurs: 7 Nachkommastellen / 0 / leer → abgelehnt; 0.9523 → 952300', () => {
    expect(parseKurs('0.9523456')).toBeNull();
    expect(parseKurs('0')).toBeNull();
    expect(parseKurs('0.000000')).toBeNull();
    expect(parseKurs('')).toBeNull();
    expect(parseKurs('0.9523')).toBe(952300);
    expect(parseKurs('0,937125')).toBe(937125);
  });
  it.todo('RND-12b Bei CHF muss kursMikro fehlen/null sein; bei EUR Pflicht (Belegvalidierung, Phase 3)');

  it('RND-13 Robustheit > 2^53: 75751302273 × 0.866652 → 65650017617 (BigInt, nicht …618)', () => {
    expect(inChf(75751302273, 866652)).toBe(65650017617);
    expect(formatBetrag(65650017617)).toBe("656'500'176.17");
  });

  it('RND-13b mulDivRound lehnt unsichere Ganzzahlen/Floats ab', () => {
    expect(() => mulDivRound(1.5, 1, 1)).toThrow(RangeError);
    expect(() => mulDivRound(2 ** 53, 1, 1)).toThrow(RangeError);
  });

  it('RND-14 Formatierung CH (negativ mit echtem Minus «−» gemäss 02-designsystem)', () => {
    expect(formatBetrag(19745000)).toBe("197'450.00");
    expect(formatBetrag(-634565)).toBe("−6'345.65");
    expect(formatBetrag(5)).toBe('0.05');
    expect(formatBetrag(0)).toBe('0.00');
    expect(formatBetrag(100000000000)).toBe("1'000'000'000.00");
  });

  it('RND-15 parseBetrag: CH-Eingaben → Rappen; > 2 Nachkommastellen → null', () => {
    expect(parseBetrag("197'450.00")).toBe(19745000);
    expect(parseBetrag('2345.65')).toBe(234565);
    expect(parseBetrag('0.01')).toBe(1);
    expect(parseBetrag('1300')).toBe(130000);
    expect(parseBetrag('-1300')).toBe(-130000);
    expect(parseBetrag("−1'300.00")).toBe(-130000);
    expect(parseBetrag('197 450,5')).toBe(19745050);
    expect(parseBetrag('1.234')).toBeNull();
    expect(parseBetrag('abc')).toBeNull();
    expect(parseBetrag('')).toBeNull();
    // Rundreise
    for (const rp of [0, 1, -1, 99, 19745000, -634565]) expect(parseBetrag(formatBetrag(rp))).toBe(rp);
  });

  it('RND-16 Prozent: Bp → 1 Nachkommastelle kaufmännisch; Eingabe → Bp', () => {
    expect(ws(formatProzentBp(7999))).toBe('80.0 %'); // 79.99 → 80.0
    expect(ws(formatProzentBp(2988))).toBe('29.9 %');
    expect(ws(formatProzentBp(10089))).toBe('100.9 %');
    expect(ws(formatProzentBp(0))).toBe('0.0 %');
    expect(ws(formatProzentBp(1665))).toBe('16.7 %'); // 16.65 → 16.7 (half up)
    expect(parseProzentBp('8.1')).toBe(810);
    expect(parseProzentBp('8,10 %')).toBe(810);
    expect(parseProzentBp('2.6')).toBe(260);
    expect(parseProzentBp('8.105')).toBeNull();
  });

  it('RND-17 Datum TT.MM.JJJJ ↔ ISO', () => {
    expect(formatDatum('2026-12-01')).toBe('01.12.2026');
    expect(parseDatum('01.12.2026')).toBe('2026-12-01');
    expect(parseDatum('1.12.26')).toBe('2026-12-01');
    expect(parseDatum('31.02.2026')).toBeNull();
  });
});

describe('SPL – Split (Verteilfunktionen)', () => {
  it('SPL-01 netto 1000.01 / brutto 1081.01, 50/50 → 500.00/500.01 und 540.50/540.51', () => {
    expect(mwstAusNetto(100001, 810)).toBe(8100);
    const n = verteileNachAnteilen(100001, [5000, 5000]);
    const b = verteileNachAnteilen(108101, [5000, 5000]);
    expect(n).toEqual([50000, 50001]);
    expect(b).toEqual([54050, 54051]);
    expect(n[0]! + n[1]!).toBe(100001);
    expect(b[0]! + b[1]!).toBe(108101);
  });

  it('SPL-02 netto 1000.00 / brutto 1081.00, 33.33/33.33/33.34 → 333.30/333.30/333.40 und 360.30/360.30/360.40', () => {
    expect(verteileNachAnteilen(100000, [3333, 3333, 3334])).toEqual([33330, 33330, 33340]);
    expect(verteileNachAnteilen(108100, [3333, 3333, 3334])).toEqual([36030, 36030, 36040]);
  });

  it('SPL-03 netto 100.01, 33.33/33.33/33.34 → 33.33/33.33/33.35 (Rest +1 → grösster Anteil)', () => {
    expect(verteileNachAnteilen(10001, [3333, 3333, 3334])).toEqual([3333, 3333, 3335]);
  });

  it('SPL-04 Anteile Σ 99.99 % → Fehler', () => {
    expect(() => verteileNachAnteilen(100000, [3333, 3333, 3333])).toThrow(RangeError);
    expect(() => verteileNachAnteilen(100000, [])).toThrow(RangeError);
  });

  it.todo('SPL-05 Netto-Eingabe Σ 999.99 ≠ Beleg 1000.00 → Fehler (Belegvalidierung, Phase 3)');

  it('SPL-06 netto 300.03 / brutto 324.33, Netto-Eingabe 100.05/100.05/99.93 → Brutto 108.16/108.15/108.02', () => {
    expect(mwstAusNetto(30003, 810)).toBe(2430);
    expect(verteileProportional(32433, [10005, 10005, 9993])).toEqual([10816, 10815, 10802]);
  });

  it('SPL-07 Netto-Eingabe 333.33/666.67, brutto 1081.00 → 360.33/720.67 (kein Rest)', () => {
    expect(verteileProportional(108100, [33333, 66667])).toEqual([36033, 72067]);
  });

  it('SPL-08 EUR-Split auf CHF-Totalen: netto 3174.02/3174.02/3174.96, brutto 3431.11/3431.11/3432.14', () => {
    const n = inChf(1000000, 952300);
    const b = inChf(1081000, 952300);
    expect(verteileNachAnteilen(n, [3333, 3333, 3334])).toEqual([317402, 317402, 317496]);
    expect(verteileNachAnteilen(b, [3333, 3333, 3334])).toEqual([343111, 343111, 343214]);
  });

  it('SPL-08b verteileProportional: Gewichtssumme 0 → Fehler; negative Beträge (Gutschrift) gehen auf', () => {
    expect(() => verteileProportional(100, [0, 0])).toThrow(RangeError);
    const t = verteileNachAnteilen(-100001, [5000, 5000]);
    expect(t[0]! + t[1]!).toBe(-100001);
  });

  it.todo('SPL-09 Split-Position auf oberes Element 789 → Fehler «Buchung nur auf Blattelemente» (Phase 3)');
  it.todo('SPL-10 gespeicherte Split-Position nachträglich auf Σ 999.99 ändern → Fehler (Phase 3)');
});
