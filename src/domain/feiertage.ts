/**
 * Feiertage (Entscheid Q1, ersetzt «ohne Feiertage» aus M5): Arbeitstage = Mo–Fr ohne gewählte Feiertage.
 * Regeln je Jahr berechnet (Ostern nach dem gregorianischen Algorithmus), dazu eigene Daten (z. B. Betriebsferien).
 * Aktiver Kalender ist modulweit gesetzt (setzeFeiertage), damit die Kalenderfunktionen rein bleiben.
 */

export interface FeiertagRegel {
  id: string;
  text: string;
  /** Monat/Tag fest oder Abstand zu Ostersonntag */
  fest?: [monat: number, tag: number];
  ostern?: number;
}

export const FEIERTAG_REGELN: readonly FeiertagRegel[] = [
  { id: 'neujahr', text: 'Neujahr (1.1.)', fest: [1, 1] },
  { id: 'berchtoldstag', text: 'Berchtoldstag (2.1.)', fest: [1, 2] },
  { id: 'karfreitag', text: 'Karfreitag', ostern: -2 },
  { id: 'ostermontag', text: 'Ostermontag', ostern: 1 },
  { id: 'tagDerArbeit', text: 'Tag der Arbeit (1.5.)', fest: [5, 1] },
  { id: 'auffahrt', text: 'Auffahrt', ostern: 39 },
  { id: 'pfingstmontag', text: 'Pfingstmontag', ostern: 50 },
  { id: 'fronleichnam', text: 'Fronleichnam', ostern: 60 },
  { id: 'bundesfeier', text: 'Bundesfeier (1.8.)', fest: [8, 1] },
  { id: 'mariaHimmelfahrt', text: 'Mariä Himmelfahrt (15.8.)', fest: [8, 15] },
  { id: 'allerheiligen', text: 'Allerheiligen (1.11.)', fest: [11, 1] },
  { id: 'mariaEmpfaengnis', text: 'Mariä Empfängnis (8.12.)', fest: [12, 8] },
  { id: 'weihnachten', text: 'Weihnachten (25.12.)', fest: [12, 25] },
  { id: 'stephanstag', text: 'Stephanstag (26.12.)', fest: [12, 26] },
];

/**
 * Standard (Entscheid R1): gesetzliche Feiertage Kanton Basel-Landschaft [ANNAHME: ohne Berchtoldstag, da in BL kein
 * gesetzlicher Feiertag – mit dem Firmenkalender abgleichen]. Im Einstellungs-Register anpassbar.
 */
export const STANDARD_FEIERTAGE: readonly string[] = [
  'neujahr',
  'karfreitag',
  'ostermontag',
  'tagDerArbeit',
  'auffahrt',
  'pfingstmontag',
  'bundesfeier',
  'weihnachten',
  'stephanstag',
];

export interface ZusatzFeiertag {
  /** ISO YYYY-MM-DD */
  datum: string;
  text: string;
}

export interface FeiertagEinstellung {
  regeln: string[];
  zusatz: ZusatzFeiertag[];
}

export const STANDARD_FEIERTAG_EINSTELLUNG: FeiertagEinstellung = { regeln: [...STANDARD_FEIERTAGE], zusatz: [] };

const zwei = (n: number) => String(n).padStart(2, '0');

/** Ostersonntag (gregorianisch, Meeus/Jones/Butcher) als ISO-Datum. */
export function ostersonntag(jahr: number): string {
  const a = jahr % 19;
  const b = Math.floor(jahr / 100);
  const c = jahr % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const monat = Math.floor((h + l - 7 * m + 114) / 31);
  const tag = ((h + l - 7 * m + 114) % 31) + 1;
  return `${jahr}-${zwei(monat)}-${zwei(tag)}`;
}

function verschiebe(isoDatum: string, tage: number): string {
  const [j, m, t] = isoDatum.split('-').map(Number) as [number, number, number];
  const d = new Date(Date.UTC(j, m - 1, t) + tage * 86_400_000);
  return `${d.getUTCFullYear()}-${zwei(d.getUTCMonth() + 1)}-${zwei(d.getUTCDate())}`;
}

/** Alle Feiertage eines Jahres gemäss Einstellung: Datum → Bezeichnung. */
export function feiertageImJahr(jahr: number, e: FeiertagEinstellung): Map<string, string> {
  const r = new Map<string, string>();
  const ostern = ostersonntag(jahr);
  for (const id of e.regeln) {
    const regel = FEIERTAG_REGELN.find((x) => x.id === id);
    if (!regel) continue;
    const d = regel.fest ? `${jahr}-${zwei(regel.fest[0])}-${zwei(regel.fest[1])}` : verschiebe(ostern, regel.ostern!);
    r.set(d, regel.text.replace(/\s*\(.*\)$/, ''));
  }
  for (const z of e.zusatz) if (z.datum.startsWith(`${jahr}-`)) r.set(z.datum, z.text || 'Feiertag');
  return r;
}

// ---- aktiver Kalender (Standard in der Domäne: keine Feiertage; die App setzt die Einstellung aus config.json)

let aktiv: FeiertagEinstellung = { regeln: [], zusatz: [] };
const cache = new Map<number, Map<string, string>>();

export function setzeFeiertage(e: FeiertagEinstellung | null | undefined): void {
  aktiv = e ? { regeln: [...e.regeln], zusatz: e.zusatz.map((z) => ({ ...z })) } : { regeln: [], zusatz: [] };
  cache.clear();
}

export function aktiveFeiertage(): FeiertagEinstellung {
  return aktiv;
}

/** Bezeichnung, falls d (ISO) ein aktiver Feiertag ist, sonst null. */
export function feiertag(d: string): string | null {
  if (!aktiv.regeln.length && !aktiv.zusatz.length) return null;
  const jahr = Number(d.slice(0, 4));
  let m = cache.get(jahr);
  if (!m) {
    m = feiertageImJahr(jahr, aktiv);
    cache.set(jahr, m);
  }
  return m.get(d) ?? null;
}

function istKalenderdatum(d: unknown): d is string {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  return verschiebe(d, 0) === d; // 2026-02-30 → 2026-03-02 ≠ Eingabe
}

/** Prüft eine Einstellung (aus config.json oder Formular). */
export function pruefeFeiertage(e: unknown): string[] {
  return bereinigeFeiertage(e).fehler;
}

/**
 * QA P4 B2/B4: behält gültige Regeln und Zusatztage, verwirft nur Ungültiges (mit Fehlertext).
 * Fehlt die Einstellung ganz oder ist sie kein Objekt → Standard (Basel-Landschaft).
 */
export function bereinigeFeiertage(e: unknown): { einstellung: FeiertagEinstellung; fehler: string[] } {
  const fehler: string[] = [];
  if (e === undefined) return { einstellung: STANDARD_FEIERTAG_EINSTELLUNG, fehler };
  const x = e as Partial<FeiertagEinstellung> | null;
  if (!x || typeof x !== 'object') return { einstellung: STANDARD_FEIERTAG_EINSTELLUNG, fehler: ['Feiertage: ungültiges Format'] };
  const regeln: string[] = [];
  if (Array.isArray(x.regeln)) {
    for (const id of x.regeln) {
      if (FEIERTAG_REGELN.some((r) => r.id === id)) regeln.push(id);
      else fehler.push(`Feiertag «${String(id)}» unbekannt`);
    }
  } else fehler.push('Feiertage: Liste «regeln» fehlt');
  const zusatz: ZusatzFeiertag[] = [];
  if (Array.isArray(x.zusatz)) {
    for (const z of x.zusatz) {
      if (!z || !istKalenderdatum(z.datum)) fehler.push(`Zusätzlicher Feiertag: ungültiges Datum «${String(z?.datum)}»`);
      else if (z.text !== undefined && typeof z.text !== 'string') fehler.push(`Zusätzlicher Feiertag ${z.datum}: Bezeichnung ist kein Text`);
      else zusatz.push({ datum: z.datum, text: z.text ?? '' });
    }
  } else if (x.zusatz !== undefined) fehler.push('Feiertage: «zusatz» ist keine Liste');
  return { einstellung: { regeln, zusatz }, fehler };
}
