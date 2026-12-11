/**
 * Geld, Prozente, Kurse – ausschliesslich ganzzahlig.
 *  - Beträge: Rappen/Cent (Integer, Feldsuffix `Rp`)
 *  - Sätze: Basispunkte (8.1 % = 810, Suffix `Bp`)
 *  - Kurse: CHF je 1 EUR × 1'000'000 (`kursMikro`)
 * Rundung: kaufmännisch (half away from zero), einmal je Position.
 * Zwischenprodukte mit BigInt → kein Überlauf über 2^53.
 */

export type Rp = number;

export const BP_100 = 10_000;
export const KURS_SKALA = 1_000_000;

function assertInt(n: number, name: string): void {
  if (!Number.isSafeInteger(n)) throw new RangeError(`${name} ist keine sichere Ganzzahl: ${n}`);
}

/** round(a / b) half away from zero, exakt mit BigInt. */
export function divRound(a: bigint, b: bigint): bigint {
  if (b === 0n) throw new RangeError('Division durch 0');
  const neg = (a < 0n) !== (b < 0n);
  const aa = a < 0n ? -a : a;
  const bb = b < 0n ? -b : b;
  const q = (2n * aa + bb) / (2n * bb); // floor((aa/bb) + 0.5)
  return neg ? -q : q;
}

/** round(a × b / c), exakt. */
export function mulDivRound(a: number, b: number, c: number): number {
  assertInt(a, 'a');
  assertInt(b, 'b');
  assertInt(c, 'c');
  const r = divRound(BigInt(a) * BigInt(b), BigInt(c));
  const n = Number(r);
  assertInt(n, 'Ergebnis');
  return n;
}

/** Betrag in Belegwährung → CHF (gerundet). Bei CHF kursMikro = undefined. */
export function inChf(betragRp: Rp, kursMikro?: number): Rp {
  if (kursMikro === undefined) return betragRp;
  return mulDivRound(betragRp, kursMikro, KURS_SKALA);
}

/** MWST-Betrag aus Netto und Satz. */
export function mwstAusNetto(nettoRp: Rp, satzBp: number): Rp {
  return mulDivRound(nettoRp, satzBp, BP_100);
}

/** Summe (Integer-sicher). */
export function summe(werte: readonly Rp[]): Rp {
  let s = 0;
  for (const w of werte) {
    s += w;
  }
  assertInt(s, 'Summe');
  return s;
}

/** Index des betragsmässig grössten Werts (Gleichstand: erster). */
function indexGroesster(werte: readonly number[]): number {
  let idx = 0;
  for (let i = 1; i < werte.length; i++) {
    if (Math.abs(werte[i]!) > Math.abs(werte[idx]!)) idx = i;
  }
  return idx;
}

/**
 * Verteilt total nach Anteilen in Basispunkten (Σ muss 10'000 sein).
 * Rundungsrest → grösster Anteil (Gleichstand: erste Position).
 */
export function verteileNachAnteilen(totalRp: Rp, anteileBp: readonly number[]): Rp[] {
  if (anteileBp.length === 0) throw new RangeError('Keine Anteile');
  if (summe(anteileBp) !== BP_100) throw new RangeError('Summe der Anteile muss 100.00 % sein');
  const teile = anteileBp.map((bp) => mulDivRound(totalRp, bp, BP_100));
  const rest = totalRp - summe(teile);
  const i = indexGroesster(anteileBp);
  teile[i] = teile[i]! + rest;
  return teile;
}

/**
 * Verteilt total proportional zu Gewichten (z. B. Brutto nach Netto-Positionen).
 * Rundungsrest → betragsmässig grösstes Gewicht (Gleichstand: erstes).
 */
export function verteileProportional(totalRp: Rp, gewichte: readonly Rp[]): Rp[] {
  if (gewichte.length === 0) throw new RangeError('Keine Gewichte');
  const basis = summe(gewichte);
  if (basis === 0) throw new RangeError('Summe der Gewichte ist 0');
  const teile = gewichte.map((g) => mulDivRound(totalRp, g, basis));
  const rest = totalRp - summe(teile);
  const i = indexGroesster(gewichte);
  teile[i] = teile[i]! + rest;
  return teile;
}

// ---------------------------------------------------------------- Format

const MINUS = '−'; // echtes Minus «−»

function tausender(ganz: string): string {
  return ganz.replace(/\B(?=(\d{3})+(?!\d))/g, "'");
}

/** 19745000 → "197'450.00"; −130000 → "−1'300.00" */
export function formatBetrag(rp: Rp): string {
  assertInt(rp, 'Betrag');
  const neg = rp < 0;
  const abs = Math.abs(rp);
  const franken = Math.floor(abs / 100);
  const rappen = abs % 100;
  return `${neg ? MINUS : ''}${tausender(String(franken))}.${String(rappen).padStart(2, '0')}`;
}

/** "197'450.00 CHF" */
export function formatChf(rp: Rp): string {
  return `${formatBetrag(rp)} CHF`;
}

/**
 * Eingabe → Rappen. Akzeptiert: 197450 · 197'450.00 · 197 450,5 · -1300 · −1'300.00
 * Liefert null bei ungültiger Eingabe oder mehr als 2 Nachkommastellen.
 */
export function parseBetrag(eingabe: string): Rp | null {
  let s = eingabe.trim().replace(/\s|'|’| | /g, '').replace(MINUS, '-');
  if (s === '') return null;
  let neg = false;
  if (s.startsWith('-')) {
    neg = true;
    s = s.slice(1);
  }
  const m = /^(\d+)(?:[.,](\d{0,2}))?$/.exec(s);
  if (!m) return null;
  const franken = m[1]!;
  const rappen = (m[2] ?? '').padEnd(2, '0');
  const n = Number(franken) * 100 + Number(rappen);
  if (!Number.isSafeInteger(n)) return null;
  return neg ? -n : n;
}

/** Basispunkte → "79.4 %" (eine Nachkommastelle, kaufmännisch gerundet). */
export function formatProzentBp(bp: number, stellen = 1): string {
  const skala = 10 ** (2 - stellen); // bp hat 2 Nachkommastellen in %
  const gerundet = Number(divRound(BigInt(bp), BigInt(skala)));
  const neg = gerundet < 0;
  const abs = Math.abs(gerundet);
  const teiler = 10 ** stellen;
  const ganz = Math.floor(abs / teiler);
  const nach = abs % teiler;
  const zahl = stellen > 0 ? `${ganz}.${String(nach).padStart(stellen, '0')}` : `${ganz}`;
  return `${neg ? MINUS : ''}${zahl} %`;
}

/** "8.1" / "8,1" / "8.10 %" → 810 Bp; null wenn ungültig oder > 2 Nachkommastellen. */
export function parseProzentBp(eingabe: string): number | null {
  const s = eingabe.trim().replace(/%|\s/g, '');
  const m = /^(\d+)(?:[.,](\d{0,2}))?$/.exec(s);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}

/** "0.9523" → 952300; mehr als 6 Nachkommastellen → null (ablehnen, nicht runden). */
export function parseKurs(eingabe: string): number | null {
  const s = eingabe.trim().replace(',', '.');
  const m = /^(\d+)(?:\.(\d{0,6}))?$/.exec(s);
  if (!m) return null;
  const n = Number(m[1]) * KURS_SKALA + Number((m[2] ?? '').padEnd(6, '0'));
  return n > 0 && Number.isSafeInteger(n) ? n : null;
}

/** Rappen → «-1234.05» (Punkt, keine Tausendertrenner – maschinenlesbar, für Export). */
export function rpDezimal(rp: Rp): string {
  if (!Number.isSafeInteger(rp)) throw new RangeError('Betrag muss Ganzzahl (Rappen) sein');
  const neg = rp < 0;
  const a = Math.abs(rp);
  return `${neg ? '-' : ''}${Math.floor(a / 100)}.${String(a % 100).padStart(2, '0')}`;
}

/** Basispunkte → Prozentzahl als Dezimal-String («87.50» für 8750 Bp). */
export function bpDezimal(v: number): string {
  if (!Number.isSafeInteger(v)) throw new RangeError('Prozentwert muss Ganzzahl (Bp) sein');
  return rpDezimal(v);
}

export function formatKurs(kursMikro: number): string {
  const ganz = Math.floor(kursMikro / KURS_SKALA);
  const nach = String(kursMikro % KURS_SKALA).padStart(6, '0');
  return `${ganz}.${nach}`;
}

// ---------------------------------------------------------------- Datum

/** "2026-11-14" → "14.11.2026" */
export function formatDatum(iso: string | null | undefined): string {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
}

/** "14.11.2026" / "14.11.26" / "2026-11-14" → "2026-11-14"; ungültig → null */
export function parseDatum(eingabe: string): string | null {
  const s = eingabe.trim();
  let j: number, mo: number, t: number;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) {
    j = Number(m[1]); mo = Number(m[2]); t = Number(m[3]);
  } else {
    m = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(s);
    if (!m) return null;
    t = Number(m[1]); mo = Number(m[2]); j = Number(m[3]);
    if (j < 100) j += 2000;
  }
  const d = new Date(Date.UTC(j, mo - 1, t));
  if (d.getUTCFullYear() !== j || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== t) return null;
  return `${j}-${String(mo).padStart(2, '0')}-${String(t).padStart(2, '0')}`;
}

/** Heutiges Datum (lokal) als ISO. */
export function heuteIso(jetzt: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${jetzt.getFullYear()}-${p(jetzt.getMonth() + 1)}-${p(jetzt.getDate())}`;
}

/** Zeitstempel ISO 8601 mit lokaler Zeitzone, z. B. 2026-12-10T09:12:00+01:00 */
export function zeitstempel(jetzt: Date = new Date()): string {
  const p = (n: number) => String(Math.abs(n)).padStart(2, '0');
  const off = -jetzt.getTimezoneOffset();
  const vz = off >= 0 ? '+' : '-';
  return (
    `${heuteIso(jetzt)}T${p(jetzt.getHours())}:${p(jetzt.getMinutes())}:${p(jetzt.getSeconds())}` +
    `${vz}${p(Math.trunc(off / 60))}:${p(off % 60)}`
  );
}
