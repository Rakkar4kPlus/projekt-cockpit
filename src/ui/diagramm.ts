/**
 * Hilfsfunktionen für eigene SVG-Diagramme (ohne Bibliothek, ohne Netzwerk).
 * Werte in Rappen; Achsen in ganzen CHF.
 */
import { formatBetrag } from '../domain/money';

/** «Schöne» Achsenteilung in Rappen (Schritt = Vielfaches von 1 CHF), schliesst 0 immer ein. */
export function achsenTicks(minRp: number, maxRp: number, anzahl = 4): number[] {
  const lo = Math.min(0, minRp) / 100;
  let hi = Math.max(0, maxRp) / 100;
  if (hi === lo) hi = lo + 1;
  const roh = (hi - lo) / anzahl;
  const mag = 10 ** Math.floor(Math.log10(roh));
  const schritt = Math.max(1, ([1, 2, 2.5, 5, 10].map((f) => f * mag).find((s) => s >= roh) ?? 10 * mag));
  const start = Math.floor(lo / schritt) * schritt;
  const ende = Math.ceil(hi / schritt) * schritt;
  const ticks: number[] = [];
  for (let v = start; v <= ende + schritt / 2; v += schritt) ticks.push(Math.round(v * 100));
  return ticks;
}

/** Achsenbeschriftung: «40'000», ab 1 Mio. «1.25 Mio.» */
export function achsenText(rp: number): string {
  const chf = rp / 100;
  if (Math.abs(chf) >= 1_000_000) return `${(chf / 1_000_000).toFixed(2).replace(/\.?0+$/, '')} Mio.`;
  return formatBetrag(rp).replace(/\.00$/, '');
}

/**
 * Balken als Pfad: von yBasis (Grundlinie bzw. Segmentgrenze) bis yEnde (Datenende).
 * Nur das Datenende ist gerundet (4 px), die Grundlinienseite bleibt eckig.
 */
export function balkenPfad(x: number, b: number, yBasis: number, yEnde: number, rund: boolean, r = 4): string {
  const oben = Math.min(yBasis, yEnde);
  const unten = Math.max(yBasis, yEnde);
  const h = unten - oben;
  if (h <= 0 || b <= 0) return '';
  const rr = rund ? Math.min(r, h, b / 2) : 0;
  const f = (n: number) => +n.toFixed(2);
  if (yEnde < yBasis) {
    // wächst nach oben → oben gerundet
    return `M${f(x)},${f(unten)}V${f(oben + rr)}Q${f(x)},${f(oben)} ${f(x + rr)},${f(oben)}H${f(x + b - rr)}Q${f(x + b)},${f(oben)} ${f(x + b)},${f(oben + rr)}V${f(unten)}Z`;
  }
  // wächst nach unten (negativ) → unten gerundet
  return `M${f(x)},${f(oben)}V${f(unten - rr)}Q${f(x)},${f(unten)} ${f(x + rr)},${f(unten)}H${f(x + b - rr)}Q${f(x + b)},${f(unten)} ${f(x + b)},${f(unten - rr)}V${f(oben)}Z`;
}

export interface Segment {
  /** Index der Reihe (0 = unten) */
  reihe: number;
  von: number;
  bis: number;
  /** äusserstes Segment in seiner Richtung → gerundetes Datenende */
  aussen: boolean;
}

/** Stapelt Werte (Rp) einer Kategorie: positive nach oben, negative nach unten, je ab 0. */
export function stapeln(werte: readonly number[]): Segment[] {
  const seg: Segment[] = [];
  let pos = 0;
  let neg = 0;
  werte.forEach((w, reihe) => {
    if (w > 0) {
      seg.push({ reihe, von: pos, bis: pos + w, aussen: false });
      pos += w;
    } else if (w < 0) {
      seg.push({ reihe, von: neg, bis: neg + w, aussen: false });
      neg += w;
    }
  });
  const letztePos = seg.filter((s) => s.bis > s.von).at(-1);
  const letzteNeg = seg.filter((s) => s.bis < s.von).at(-1);
  if (letztePos) letztePos.aussen = true;
  if (letzteNeg) letzteNeg.aussen = true;
  return seg;
}
