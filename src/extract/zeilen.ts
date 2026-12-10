/**
 * Zeilen-Rekonstruktion aus pdf.js-TextItems (rein, ohne pdf.js-Import → in Node testbar).
 * pdf.js liefert Textstücke mit Transformationsmatrix; Stücke mit ähnlicher y-Koordinate
 * bilden eine Zeile («Total inkl. MWST … 1'081.00»), sortiert nach x.
 */

export interface TextStueck {
  str: string;
  /** [a, b, c, d, e (x), f (y)] */
  transform: readonly number[];
  width: number;
  height: number;
}

interface Positioniert {
  str: string;
  x: number;
  y: number;
  breite: number;
  hoehe: number;
}

/** Mindestanzahl Nicht-Leerzeichen, damit ein PDF als «mit Text» gilt. */
export const MIN_TEXTZEICHEN = 20;

export function istOhneText(text: string): boolean {
  return text.replace(/\s/g, '').length < MIN_TEXTZEICHEN;
}

/** Rekonstruiert die Zeilen einer Seite (oben → unten). Grosse vertikale Lücken → Leerzeile. */
export function zeilenAusStuecken(stuecke: readonly TextStueck[]): string[] {
  const teile: Positioniert[] = stuecke
    .filter((s) => s.str.trim() !== '')
    .map((s) => ({
      str: s.str,
      x: s.transform[4] ?? 0,
      y: s.transform[5] ?? 0,
      breite: s.width,
      hoehe: Math.abs(s.height) || Math.abs(s.transform[3] ?? 0) || 10,
    }));
  // oben zuerst (PDF-y wächst nach oben), dann links → rechts
  teile.sort((a, b) => b.y - a.y || a.x - b.x);

  const zeilen: Positioniert[][] = [];
  for (const t of teile) {
    const letzte = zeilen[zeilen.length - 1];
    const ref = letzte?.[0];
    if (letzte && ref && Math.abs(ref.y - t.y) <= Math.max(2, Math.min(ref.hoehe, t.hoehe) * 0.5)) {
      letzte.push(t);
    } else {
      zeilen.push([t]);
    }
  }

  const aus: string[] = [];
  let vorherY: number | null = null;
  let vorherH = 10;
  for (const z of zeilen) {
    z.sort((a, b) => a.x - b.x);
    let s = '';
    let ende: number | null = null;
    for (const t of z) {
      if (ende !== null) {
        const luecke = t.x - ende;
        // Lücke ≥ ~¼ Zeichenhöhe → Leerzeichen
        if (luecke > t.hoehe * 0.25 && !s.endsWith(' ') && !t.str.startsWith(' ')) s += ' ';
      }
      s += t.str;
      ende = t.x + t.breite;
    }
    const y = z[0]!.y;
    if (vorherY !== null && vorherY - y > vorherH * 2.2) aus.push('');
    aus.push(s.replace(/\s+/g, ' ').trim());
    vorherY = y;
    vorherH = z[0]!.hoehe;
  }
  return aus;
}

function istTextStueck(x: unknown): x is TextStueck {
  return typeof x === 'object' && x !== null && 'str' in x && 'transform' in x;
}

/** Minimale Sicht auf ein pdf.js-Dokument (Browser- und Node-Build). */
export interface TextDokument {
  numPages: number;
  getPage(nr: number): Promise<{
    getTextContent(): Promise<{ items: readonly unknown[] }>;
    cleanup(): unknown;
  }>;
}

/** Text aller Seiten, Zeilen anhand der y-Koordinate rekonstruiert; Seiten durch Leerzeile getrennt. */
export async function textAusDokument(doc: TextDokument): Promise<string> {
  const seiten: string[] = [];
  for (let nr = 1; nr <= doc.numPages; nr++) {
    const seite = await doc.getPage(nr);
    const inhalt = await seite.getTextContent();
    seiten.push(zeilenAusStuecken(inhalt.items.filter(istTextStueck)).join('\n'));
    seite.cleanup();
  }
  return seiten.join('\n\n');
}
