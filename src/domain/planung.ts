/**
 * Modul 2 «Planung» – reine Logik (docs/konzept/05-planung.md, Regeln T1–T15, Entscheide M1–M5, N1–N5).
 * Datum immer ISO «YYYY-MM-DD», gerechnet in UTC (keine Zeitzonen-Effekte).
 */
import { BP_100, divRound } from './money';
import { feiertag } from './feiertage';
import type { Aufgabe, AufgabeArt, AufgabeStatus, Element, Person } from './types';

// ---------------------------------------------------------------- Kalender (T1, T14)

const TAG_MS = 86_400_000;

function utc(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new RangeError(`Ungültiges Datum «${iso}»`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function iso(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

export function istIsoDatum(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  return iso(utc(s)) === s;
}

/** 0 = So … 6 = Sa */
export function wochentag(d: string): number {
  return new Date(utc(d)).getUTCDay();
}

/** T1 (Q1): Mo–Fr und kein aktiver Feiertag (feiertage.ts). */
export function istArbeitstag(d: string): boolean {
  const w = wochentag(d);
  return w !== 0 && w !== 6 && !feiertag(d);
}

/** Grund, warum d kein Arbeitstag ist (für Warnungen/Anzeige), sonst null. */
export function keinArbeitstagGrund(d: string): string | null {
  const w = wochentag(d);
  if (w === 0 || w === 6) return w === 0 ? 'Sonntag' : 'Samstag';
  return feiertag(d);
}

export function plusTage(d: string, n: number): string {
  return iso(utc(d) + n * TAG_MS);
}

/** Kalendertage von a bis b (b − a). */
export function tageZwischen(a: string, b: string): number {
  return Math.round((utc(b) - utc(a)) / TAG_MS);
}

/** T1: erster Arbeitstag nach d. */
export function naechsterAT(d: string): string {
  let x = plusTage(d, 1);
  while (!istArbeitstag(x)) x = plusTage(x, 1);
  return x;
}

/** d selbst, falls Arbeitstag, sonst der nächste. */
export function aufArbeitstag(d: string): string {
  return istArbeitstag(d) ? d : naechsterAT(d);
}

/** T1: Arbeitstage von start bis ende, beide inklusive. ende < start → RangeError (T2). */
export function dauerAT(start: string, ende: string): number {
  const t = tageZwischen(start, ende);
  if (t < 0) throw new RangeError('Ende liegt vor dem Start');
  let n = 0;
  for (let i = 0; i <= t; i++) if (istArbeitstag(plusTage(start, i))) n++;
  return n;
}

/** Ende eines Vorgangs mit n AT ab start (start wird auf einen Arbeitstag gelegt). */
export function endeAusDauer(start: string, n: number): string {
  if (!Number.isInteger(n) || n < 1) throw new RangeError('Dauer muss mindestens 1 AT sein');
  let x = aufArbeitstag(start);
  for (let i = 1; i < n; i++) x = naechsterAT(x);
  return x;
}

/** T14: ISO-8601-Kalenderwoche. */
export function kalenderwoche(d: string): { jahr: number; woche: number } {
  const t = utc(d);
  const w = (new Date(t).getUTCDay() + 6) % 7; // Mo = 0
  const donnerstag = t + (3 - w) * TAG_MS;
  const jahr = new Date(donnerstag).getUTCFullYear();
  const erster = Date.UTC(jahr, 0, 1);
  return { jahr, woche: 1 + Math.floor((donnerstag - erster) / (7 * TAG_MS)) };
}

// ---------------------------------------------------------------- Texte

export const ART_TEXT: Record<AufgabeArt, string> = { phase: 'Phase', vorgang: 'Vorgang', meilenstein: 'Meilenstein', pendenz: 'Pendenz' };
export const STATUS_TEXT: Record<AufgabeStatus, string> = { offen: 'Offen', inArbeit: 'In Arbeit', wartet: 'Wartet auf', erledigt: 'Erledigt' };
export const STATUS_REIHE: readonly AufgabeStatus[] = ['offen', 'inArbeit', 'wartet', 'erledigt'];

// ---------------------------------------------------------------- Fälligkeit, Verzug (T10, T10a, N5)

/** Fälligkeit: Vorgang = Ende, Meilenstein = Datum, Pendenz = fällig am; Phase/ohne Datum = null. */
export function faelligkeit(a: Aufgabe): string | null {
  switch (a.art) {
    case 'vorgang':
      return a.ende ?? null;
    case 'meilenstein':
      return a.datum ?? null;
    case 'pendenz':
      return a.faelligAm ?? null;
    default:
      return null;
  }
}

export type VerzugArt = 'ueberfaellig' | 'startVerpasst' | 'heute';
export interface Verzug {
  art: VerzugArt;
  /** Kalendertage (N5); bei «heute» 0 */
  tage: number;
}

/** T10. «heute» = fällig heute (nur Hinweis, kein Verzug). Erledigte und Phasen: null. */
export function verzug(a: Aufgabe, heute: string): Verzug | null {
  if (a.status === 'erledigt' || a.art === 'phase') return null;
  const f = faelligkeit(a);
  if (f && f < heute) return { art: 'ueberfaellig', tage: tageZwischen(f, heute) };
  if (a.art === 'vorgang' && a.status === 'offen' && a.start && a.start < heute) return { art: 'startVerpasst', tage: tageZwischen(a.start, heute) };
  if (f === heute) return { art: 'heute', tage: 0 };
  return null;
}

export function istImVerzug(a: Aufgabe, heute: string): boolean {
  const v = verzug(a, heute);
  return !!v && v.art !== 'heute';
}

/** «3 Tage überfällig», «1 Tag überfällig», «Start verpasst (2 Tage)», «heute fällig». */
export function verzugText(v: Verzug): string {
  const t = `${v.tage} ${v.tage === 1 ? 'Tag' : 'Tage'}`;
  if (v.art === 'ueberfaellig') return `${t} überfällig`;
  if (v.art === 'startVerpasst') return `Start verpasst (${t})`;
  return 'heute fällig';
}

/**
 * T10a / N3: Meilenstein gefährdet, wenn nicht erledigt, nicht selbst überfällig und ein direkter
 * oder indirekter Vorgänger im Verzug ist. Liefert den ersten verzögerten Vorgänger oder null.
 */
export function gefaehrdetDurch(m: Aufgabe, alle: readonly Aufgabe[], heute: string): Aufgabe | null {
  if (m.art !== 'meilenstein' || m.status === 'erledigt' || istImVerzug(m, heute)) return null;
  const nachId = new Map(alle.map((a) => [a.id, a]));
  const gesehen = new Set<string>();
  const stapel = [...(m.vorgaenger ?? [])];
  while (stapel.length) {
    const id = stapel.shift()!;
    if (gesehen.has(id)) continue;
    gesehen.add(id);
    const v = nachId.get(id);
    if (!v) continue;
    if (istImVerzug(v, heute)) return v;
    stapel.push(...(v.vorgaenger ?? []));
  }
  return null;
}

// ---------------------------------------------------------------- Sortierung, Nummern (N2)

const NR = new Intl.Collator('de-CH', { numeric: true });

export function vergleicheNr(a: string, b: string): number {
  return NR.compare(a, b);
}

/** Liste/Board: Fälligkeit (ohne Datum zuletzt), dann Nr. */
export function sortiereAufgaben(liste: readonly Aufgabe[]): Aufgabe[] {
  return [...liste].sort((a, b) => {
    const fa = faelligkeit(a);
    const fb = faelligkeit(b);
    if (fa !== fb) {
      if (!fa) return 1;
      if (!fb) return -1;
      return fa < fb ? -1 : 1;
    }
    return vergleicheNr(a.nr, b.nr);
  });
}

/**
 * N2: Nummernvorschlag. Pendenz «P-01» fortlaufend (zweistellig, mehr bei Bedarf);
 * Phase: nächste ganze Zahl; Vorgang/Meilenstein in Phase «<Phase>.<n>», ohne Phase nächste ganze Zahl.
 */
export function nummernVorschlag(alle: readonly Aufgabe[], art: AufgabeArt, parentId: string | null = null): string {
  if (art === 'pendenz') {
    let max = 0;
    for (const a of alle) {
      const m = /^P-(\d+)$/i.exec(a.nr.trim());
      if (m) max = Math.max(max, Number(m[1]));
    }
    return `P-${String(max + 1).padStart(2, '0')}`;
  }
  const phase = parentId ? alle.find((a) => a.id === parentId && a.art === 'phase') : undefined;
  if (phase && art !== 'phase') {
    const praefix = `${phase.nr.trim()}.`;
    let max = 0;
    for (const a of alle) {
      const nr = a.nr.trim();
      if (!nr.startsWith(praefix)) continue;
      const rest = nr.slice(praefix.length);
      if (/^\d+$/.test(rest)) max = Math.max(max, Number(rest));
    }
    return `${praefix}${max + 1}`;
  }
  let max = 0;
  for (const a of alle) if (/^\d+$/.test(a.nr.trim())) max = Math.max(max, Number(a.nr.trim()));
  return String(max + 1);
}

// ---------------------------------------------------------------- Status (T9)

/** T9: Statuswechsel. erledigt ⇒ 100 % (Vorgang), erledigtAm = heute; zurück ⇒ erledigtAm = null. wartetAuf nur bei «wartet». */
export function statusSetzen(a: Aufgabe, status: AufgabeStatus, heute: string, wartetAuf?: string): Aufgabe {
  const n: Aufgabe = { ...a, status };
  if (status === 'erledigt') {
    if (a.status !== 'erledigt' || !a.erledigtAm) n.erledigtAm = heute;
    if (a.art === 'vorgang') n.fortschrittBp = BP_100;
  } else {
    n.erledigtAm = null;
  }
  if (status === 'wartet') n.wartetAuf = (wartetAuf ?? a.wartetAuf ?? '').trim();
  else delete n.wartetAuf;
  return n;
}

/** T9: Vorschlag aus Fortschritt (nur Hinweis). */
export function statusVorschlag(a: Aufgabe): AufgabeStatus | null {
  if (a.art !== 'vorgang' || a.fortschrittBp === undefined) return null;
  if (a.fortschrittBp >= BP_100 && a.status !== 'erledigt') return 'erledigt';
  if (a.fortschrittBp > 0 && a.status === 'offen') return 'inArbeit';
  return null;
}

// ---------------------------------------------------------------- Phase (T7)

export interface PhasenWerte {
  start: string | null;
  ende: string | null;
  /** null = «–» (leere Phase) */
  fortschrittBp: number | null;
}

export function phasenWerte(phase: Aufgabe, alle: readonly Aufgabe[]): PhasenWerte {
  const kinder = alle.filter((a) => a.parentId === phase.id);
  let start: string | null = null;
  let ende: string | null = null;
  for (const k of kinder) {
    const s = k.art === 'vorgang' ? k.start : k.art === 'meilenstein' ? k.datum : undefined;
    const e = k.art === 'vorgang' ? k.ende : k.art === 'meilenstein' ? k.datum : undefined;
    if (s && (!start || s < start)) start = s;
    if (e && (!ende || e > ende)) ende = e;
  }
  const vorgaenge = kinder.filter((k) => k.art === 'vorgang' && k.start && k.ende && k.ende >= k.start);
  let fortschrittBp: number | null = null;
  if (vorgaenge.length) {
    let zaehler = 0n;
    let nenner = 0n;
    for (const v of vorgaenge) {
      const d = BigInt(dauerAT(v.start!, v.ende!));
      const f = BigInt(v.status === 'erledigt' ? BP_100 : (v.fortschrittBp ?? 0));
      zaehler += f * d;
      nenner += d;
    }
    fortschrittBp = nenner > 0n ? Number(divRound(zaehler, nenner)) : null;
  } else {
    const ms = kinder.filter((k) => k.art === 'meilenstein');
    if (ms.length) fortschrittBp = Number(divRound(BigInt(ms.filter((m) => m.status === 'erledigt').length * BP_100), BigInt(ms.length)));
  }
  return { start, ende, fortschrittBp };
}

// ---------------------------------------------------------------- Prüfung (T2–T6, T11, T12)

export interface PlanungKontext {
  alle: readonly Aufgabe[];
  personen: readonly Person[];
  elemente: readonly Element[];
}

export interface AufgabePruefung {
  fehler: string[];
  warnungen: string[];
}

/** Massgebliches Ende eines Vorgängers (T5b: erledigt ⇒ erledigtAm). */
function vorgaengerEnde(v: Aufgabe): string | null {
  if (v.status === 'erledigt' && v.erledigtAm) return v.erledigtAm;
  return v.art === 'vorgang' ? (v.ende ?? null) : v.art === 'meilenstein' ? (v.datum ?? null) : null;
}

/** T6: entsteht mit den Vorgängern von a ein Zyklus? */
export function hatZyklus(a: Aufgabe, alle: readonly Aufgabe[]): boolean {
  const nachId = new Map(alle.map((x) => [x.id, x]));
  nachId.set(a.id, a);
  const besucht = new Set<string>();
  const stapel = [...(a.vorgaenger ?? [])];
  while (stapel.length) {
    const id = stapel.pop()!;
    if (id === a.id) return true;
    if (besucht.has(id)) continue;
    besucht.add(id);
    stapel.push(...(nachId.get(id)?.vorgaenger ?? []));
  }
  return false;
}

export function pruefeAufgabe(a: Aufgabe, k: PlanungKontext): AufgabePruefung {
  const fehler: string[] = [];
  const warnungen: string[] = [];
  const andere = k.alle.filter((x) => x.id !== a.id);
  const nachId = new Map(andere.map((x) => [x.id, x]));

  if (!a.titel.trim()) fehler.push('Titel fehlt');
  if (!a.nr.trim()) fehler.push('Nr. fehlt');
  else if (andere.some((x) => x.nr.trim().toLowerCase() === a.nr.trim().toLowerCase())) warnungen.push(`Nr. «${a.nr.trim()}» ist bereits vergeben`);

  const datumFeld = (wert: string | undefined, name: string): boolean => {
    if (wert === undefined || wert === '') return false;
    if (!istIsoDatum(wert)) {
      fehler.push(`${name}: ungültiges Datum`);
      return false;
    }
    return true;
  };

  // Felder je Art
  if (a.art === 'vorgang') {
    const s = datumFeld(a.start, 'Start');
    const e = datumFeld(a.ende, 'Ende');
    if (!a.start) fehler.push('Start fehlt');
    if (!a.ende) fehler.push('Ende fehlt');
    if (s && e) {
      if (a.ende! < a.start!) fehler.push('Ende liegt vor dem Start'); // T2
      else if (dauerAT(a.start!, a.ende!) < 1) fehler.push('Dauer 0 AT – kein Arbeitstag im Zeitraum'); // T2 vor T3
      else {
        if (!istArbeitstag(a.start!)) warnungen.push(`Start ist kein Arbeitstag (${keinArbeitstagGrund(a.start!)})`); // T3
        if (!istArbeitstag(a.ende!)) warnungen.push(`Ende ist kein Arbeitstag (${keinArbeitstagGrund(a.ende!)})`);
      }
    }
    if (a.fortschrittBp !== undefined && (!Number.isInteger(a.fortschrittBp) || a.fortschrittBp < 0 || a.fortschrittBp > BP_100))
      fehler.push('% erledigt muss zwischen 0 und 100 liegen');
  } else if (a.art === 'meilenstein') {
    if (!a.datum) fehler.push('Datum fehlt');
    else if (datumFeld(a.datum, 'Datum') && !istArbeitstag(a.datum)) warnungen.push(`Datum ist kein Arbeitstag (${keinArbeitstagGrund(a.datum)})`);
  } else if (a.art === 'pendenz') {
    datumFeld(a.faelligAm, 'Fällig am');
  }
  if (a.erledigtAm) datumFeld(a.erledigtAm, 'Erledigt am');

  // Phase / Hierarchie (eine Ebene)
  if (a.parentId) {
    const p = nachId.get(a.parentId);
    if (!p) fehler.push('Übergeordnete Phase nicht vorhanden');
    else if (p.art !== 'phase') fehler.push('Übergeordnetes Element ist keine Phase');
    if (a.art === 'phase') fehler.push('Eine Phase kann nicht unter einer Phase liegen');
  }

  // Vorgänger (T5, T5a, T5b, T6)
  const vg = a.vorgaenger ?? [];
  if (vg.length && a.art !== 'vorgang' && a.art !== 'meilenstein') fehler.push(`${ART_TEXT[a.art]} kann keine Vorgänger haben`);
  if (vg.includes(a.id)) fehler.push('Eine Aufgabe kann nicht ihr eigener Vorgänger sein');
  else if (vg.length && hatZyklus(a, andere)) fehler.push('Zyklus in den Abhängigkeiten');
  const ownStart = a.art === 'vorgang' ? a.start : a.art === 'meilenstein' ? a.datum : undefined;
  for (const id of vg) {
    if (id === a.id) continue;
    const v = nachId.get(id);
    if (!v) {
      fehler.push('Vorgänger nicht vorhanden');
      continue;
    }
    if (v.art !== 'vorgang' && v.art !== 'meilenstein') {
      fehler.push(`Vorgänger ${v.nr} ist kein Vorgang oder Meilenstein`);
      continue;
    }
    const ve = vorgaengerEnde(v);
    if (!ve || !ownStart || !istIsoDatum(ve) || !istIsoDatum(ownStart)) continue;
    const frueh = a.art === 'vorgang' ? naechsterAT(ve) : ve;
    if (ownStart < frueh) warnungen.push(`Konflikt mit Vorgänger ${v.nr} (frühestens ${frueh.split('-').reverse().join('.')})`);
  }

  // Pendenz-Bezug
  if (a.bezugAufgabeId) {
    if (a.art !== 'pendenz') fehler.push('Bezug auf Aufgabe nur bei Pendenzen');
    else if (!nachId.has(a.bezugAufgabeId)) fehler.push('Bezugsaufgabe nicht vorhanden');
  }

  // Status (T11 / N5)
  if (a.status === 'wartet' && !a.wartetAuf?.trim()) fehler.push('«Wartet auf» angeben (Person oder Lieferant)');
  if (a.art === 'phase' && a.status === 'wartet') fehler.push('Phase kann nicht «wartet» sein');

  // T12
  if (a.verantwortlich) {
    const p = k.personen.find((x) => x.id === a.verantwortlich);
    if (!p) fehler.push('Verantwortliche Person nicht vorhanden');
    else if (!p.aktiv) warnungen.push(`${p.name} ist inaktiv`);
  }
  if (a.elementId && !k.elemente.some((e) => e.id === a.elementId)) fehler.push('Kostenelement nicht vorhanden');

  return { fehler, warnungen };
}

// ---------------------------------------------------------------- Löschen (T13), Bezug Kostenelement

export interface LoeschFolgen {
  /** Fehlergrund – Löschen nicht möglich */
  sperre: string | null;
  /** Aufgaben, deren Vorgänger-/Bezugsverweis entfernt wird (Bestätigung nötig) */
  betroffene: Aufgabe[];
}

export function loeschFolgen(id: string, alle: readonly Aufgabe[]): LoeschFolgen {
  const a = alle.find((x) => x.id === id);
  if (!a) return { sperre: 'Aufgabe nicht vorhanden', betroffene: [] };
  if (a.art === 'phase' && alle.some((x) => x.parentId === id)) return { sperre: 'Phase enthält noch Aufgaben – zuerst verschieben oder löschen', betroffene: [] };
  const betroffene = alle.filter((x) => x.id !== id && ((x.vorgaenger ?? []).includes(id) || x.bezugAufgabeId === id));
  return { sperre: null, betroffene };
}

/** Entfernt eine Aufgabe samt Verweisen anderer Aufgaben darauf. */
export function aufgabeEntfernen(id: string, alle: readonly Aufgabe[], jetzt: string): Aufgabe[] {
  return alle
    .filter((x) => x.id !== id)
    .map((x) => {
      const vg = x.vorgaenger ?? [];
      if (!vg.includes(id) && x.bezugAufgabeId !== id) return x;
      const n: Aufgabe = { ...x, geaendert: jetzt };
      if (vg.includes(id)) n.vorgaenger = vg.filter((v) => v !== id);
      if (x.bezugAufgabeId === id) delete n.bezugAufgabeId;
      return n;
    });
}

/**
 * Artwechsel (QA P2 B3): Phase mit Kindern → Sperre; Wechsel weg von Vorgang/Meilenstein → Nachfolger verlieren
 * den Verweis (Bestätigung); wegfallende Termindaten werden genannt.
 */
export interface ArtwechselFolgen {
  sperre: string | null;
  /** Aufgaben, deren Vorgänger-Verweis auf diese Aufgabe entfernt wird */
  nachfolger: Aufgabe[];
  /** Klartext der wegfallenden Angaben */
  entfaellt: string[];
}

export function artwechselFolgen(alt: Aufgabe, neuArt: AufgabeArt, alle: readonly Aufgabe[]): ArtwechselFolgen {
  const f: ArtwechselFolgen = { sperre: null, nachfolger: [], entfaellt: [] };
  if (alt.art === neuArt) return f;
  if (alt.art === 'phase' && alle.some((x) => x.parentId === alt.id)) {
    f.sperre = 'Phase enthält noch Aufgaben – Art kann nicht geändert werden';
    return f;
  }
  const bleibtVorgaenger = neuArt === 'vorgang' || neuArt === 'meilenstein';
  if (!bleibtVorgaenger) f.nachfolger = alle.filter((x) => x.id !== alt.id && (x.vorgaenger ?? []).includes(alt.id));
  if (alt.art === 'vorgang') f.entfaellt.push('Start, Ende und % erledigt');
  if (alt.art === 'meilenstein') f.entfaellt.push('Datum');
  if (alt.art === 'pendenz' && alt.faelligAm) f.entfaellt.push('fällig am');
  if (alt.art === 'pendenz' && alt.bezugAufgabeId) f.entfaellt.push('Bezug auf Aufgabe');
  if (!bleibtVorgaenger && alt.vorgaenger?.length) f.entfaellt.push('eigene Vorgänger');
  return f;
}

/** Entfernt die Vorgänger-Verweise auf id bei den genannten Aufgaben. */
export function vorgaengerVerweiseEntfernen(id: string, alle: readonly Aufgabe[], jetzt: string): Aufgabe[] {
  return alle.map((x) => ((x.vorgaenger ?? []).includes(id) ? { ...x, vorgaenger: x.vorgaenger!.filter((v) => v !== id), geaendert: jetzt } : x));
}

/** Aufgaben mit Bezug auf eines der Kostenelemente (Löschschutz über Module). */
export function aufgabenAufElementen(elementIds: readonly string[], alle: readonly Aufgabe[]): Aufgabe[] {
  const s = new Set(elementIds);
  return alle.filter((a) => a.elementId && s.has(a.elementId));
}

/** Entfernt den Bezug auf die Kostenelemente; liefert neue Liste. */
export function elementBezugEntfernen(elementIds: readonly string[], alle: readonly Aufgabe[], jetzt: string): Aufgabe[] {
  const s = new Set(elementIds);
  return alle.map((a) => {
    if (!a.elementId || !s.has(a.elementId)) return a;
    const n: Aufgabe = { ...a, geaendert: jetzt };
    delete n.elementId;
    return n;
  });
}

// ---------------------------------------------------------------- Board (M3, N5)

export const BOARD_ERLEDIGT_TAGE = 30;

export interface BoardSpalten {
  offen: Aufgabe[];
  inArbeit: Aufgabe[];
  wartet: Aufgabe[];
  erledigt: Aufgabe[];
  /** Erledigte älter als 30 Tage (nicht angezeigt) */
  aeltereErledigte: number;
}

/** Board: Phasen nie; Erledigte nur der letzten 30 Tage (nach erledigtAm; ohne Datum: zählen als älter). */
export function boardSpalten(liste: readonly Aufgabe[], heute: string): BoardSpalten {
  const grenze = plusTage(heute, -BOARD_ERLEDIGT_TAGE);
  const s: BoardSpalten = { offen: [], inArbeit: [], wartet: [], erledigt: [], aeltereErledigte: 0 };
  for (const a of sortiereAufgaben(liste)) {
    if (a.art === 'phase') continue;
    if (a.status === 'erledigt') {
      if (a.erledigtAm && a.erledigtAm >= grenze) s.erledigt.push(a);
      else s.aeltereErledigte++;
    } else s[a.status].push(a);
  }
  // Erledigte: zuletzt erledigte oben
  s.erledigt.sort((a, b) => (b.erledigtAm ?? '').localeCompare(a.erledigtAm ?? '') || vergleicheNr(a.nr, b.nr));
  return s;
}

// ---------------------------------------------------------------- Neu / Diff

export function neueAufgabe(
  art: AufgabeArt,
  felder: Partial<Aufgabe> & { id: string; nr: string; titel: string },
  jetzt: string,
): Aufgabe {
  const a: Aufgabe = { parentId: null, status: 'offen', erledigtAm: null, ...felder, art, erstellt: jetzt, geaendert: jetzt };
  if (art === 'vorgang' && a.fortschrittBp === undefined) a.fortschrittBp = 0;
  return bereinige(a);
}

/** Entfernt Felder, die zur Art nicht passen, und leere optionale Texte. */
export function bereinige(a: Aufgabe): Aufgabe {
  const n: Aufgabe = { ...a, titel: a.titel.trim(), nr: a.nr.trim() };
  if (n.art !== 'vorgang') {
    delete n.start;
    delete n.ende;
    delete n.fortschrittBp;
  }
  if (n.art !== 'meilenstein') delete n.datum;
  if (n.art !== 'pendenz') {
    delete n.faelligAm;
    delete n.bezugAufgabeId;
  }
  if (n.art !== 'vorgang' && n.art !== 'meilenstein') delete n.vorgaenger;
  if (n.art === 'phase') n.parentId = null;
  if (n.status !== 'wartet') delete n.wartetAuf;
  for (const f of ['verantwortlich', 'elementId', 'quelle', 'notiz', 'faelligAm', 'bezugAufgabeId', 'wartetAuf'] as const) {
    const v = n[f];
    if (v === undefined) continue;
    const t = v.trim();
    if (t) n[f] = t;
    else delete n[f];
  }
  if (n.vorgaenger && !n.vorgaenger.length) delete n.vorgaenger;
  return n;
}

/** Feldweiser Unterschied für das Protokoll (T15); ohne «geaendert». */
export function aufgabeDiff(alt: Aufgabe, neu: Aufgabe): { alt: Partial<Aufgabe>; neu: Partial<Aufgabe> } {
  const a: Record<string, unknown> = {};
  const n: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(alt), ...Object.keys(neu)])) {
    if (key === 'geaendert') continue;
    const x = (alt as unknown as Record<string, unknown>)[key];
    const y = (neu as unknown as Record<string, unknown>)[key];
    if (JSON.stringify(x) !== JSON.stringify(y)) {
      a[key] = x;
      n[key] = y;
    }
  }
  return { alt: a as Partial<Aufgabe>, neu: n as Partial<Aufgabe> };
}

/** Anzahl überfälliger Aufgaben (Seitenleiste/Cockpit). */
export function anzahlUeberfaellig(liste: readonly Aufgabe[], heute: string): number {
  return liste.filter((a) => istImVerzug(a, heute)).length;
}

// ---------------------------------------------------------------- Arbeitstage verschieben

/** n Arbeitstage nach (n > 0) bzw. vor (n < 0) d; n = 0 → d auf Arbeitstag gelegt (vorwärts). */
export function plusAT(d: string, n: number): string {
  let x = aufArbeitstag(d);
  const schritt = n < 0 ? -1 : 1;
  for (let i = 0; i < Math.abs(n); i++) {
    do x = plusTage(x, schritt);
    while (!istArbeitstag(x));
  }
  return x;
}

// ---------------------------------------------------------------- Verschieben (T8, T8a, N4)

export interface Verschiebung {
  aufgabe: Aufgabe;
  /** neue Werte (nur bei art «verschieben» / «nurEnde») */
  neuStart?: string;
  neuEnde?: string;
  neuDatum?: string;
  /** erledigt/zyklus = nur Hinweis, nichts wird geändert */
  art: 'verschieben' | 'nurEnde' | 'erledigt' | 'zyklus';
  hinweis?: string;
}

/** true = die Verschiebung ändert Daten (sonst nur Hinweis). */
export function verschiebt(v: Verschiebung): boolean {
  return v.art === 'verschieben' || v.art === 'nurEnde';
}

/** Massgebliches Ende für Nachfolger (T5b). */
export function wirksamesEnde(a: Aufgabe): string | null {
  if (a.status === 'erledigt' && a.erledigtAm) return a.erledigtAm;
  return a.art === 'vorgang' ? (a.ende ?? null) : a.art === 'meilenstein' ? (a.datum ?? null) : null;
}

/**
 * T8: Vorschlag für alle direkten und indirekten Nachfolger der geänderten Aufgabe, in topologischer Reihenfolge,
 * jeder genau einmal (Raute). Verschoben wird nur, wenn der heutige Start vor dem frühesten zulässigen liegt
 * (kein Vorziehen). Dauer in AT bleibt. T8a: erledigt → nie, Hinweis; in Arbeit → nur das Ende.
 * N4: `fixiert` = abgewählte Nachfolger; sie behalten ihre Daten, ihre Nachfolger rechnen damit weiter.
 */
export function verschiebeVorschlag(alle: readonly Aufgabe[], geaendert: Aufgabe, fixiert: ReadonlySet<string> = new Set()): Verschiebung[] {
  const stand = new Map(alle.map((a) => [a.id, a]));
  stand.set(geaendert.id, geaendert);
  // Nachfolger-Liste
  const nachfolger = new Map<string, string[]>();
  for (const a of stand.values()) for (const v of a.vorgaenger ?? []) nachfolger.set(v, [...(nachfolger.get(v) ?? []), a.id]);
  // erreichbare Nachfolger
  const erreichbar = new Set<string>();
  const stapel = [...(nachfolger.get(geaendert.id) ?? [])];
  while (stapel.length) {
    const id = stapel.pop()!;
    if (erreichbar.has(id) || id === geaendert.id) continue;
    erreichbar.add(id);
    stapel.push(...(nachfolger.get(id) ?? []));
  }
  // Kahn über die erreichbaren Knoten (Kanten nur innerhalb + von der geänderten Aufgabe)
  const grad = new Map<string, number>();
  for (const id of erreichbar) grad.set(id, (stand.get(id)!.vorgaenger ?? []).filter((v) => erreichbar.has(v)).length);
  const warteschlange = [...erreichbar].filter((id) => grad.get(id) === 0).sort((x, y) => vergleicheNr(stand.get(x)!.nr, stand.get(y)!.nr));
  const reihe: string[] = [];
  while (warteschlange.length) {
    const id = warteschlange.shift()!;
    reihe.push(id);
    for (const n of nachfolger.get(id) ?? []) {
      if (!erreichbar.has(n)) continue;
      grad.set(n, grad.get(n)! - 1);
      if (grad.get(n) === 0) warteschlange.push(n);
    }
  }
  const ergebnis: Verschiebung[] = [];
  for (const id of reihe) {
    const a = stand.get(id)!;
    if (a.status === 'erledigt') {
      ergebnis.push({ aufgabe: a, art: 'erledigt', hinweis: `Nachfolger ${a.nr} bereits erledigt` });
      continue;
    }
    if (fixiert.has(id)) continue;
    let fruehEnde: string | null = null;
    for (const v of a.vorgaenger ?? []) {
      const p = stand.get(v);
      const e = p ? wirksamesEnde(p) : null;
      if (e && (!fruehEnde || e > fruehEnde)) fruehEnde = e;
    }
    if (!fruehEnde) continue;
    if (a.art === 'vorgang' && a.start && a.ende) {
      const frueh = naechsterAT(fruehEnde);
      if (a.start >= frueh) continue;
      if (a.status === 'inArbeit') {
        // Start (Ist) bleibt; Ende um die AT verschieben, um die der Start zu früh liegt
        const delta = dauerAT(aufArbeitstag(a.start), frueh) - 1;
        const neuEnde = plusAT(a.ende, delta);
        const n = { ...a, ende: neuEnde };
        stand.set(id, n);
        ergebnis.push({ aufgabe: a, art: 'nurEnde', neuStart: a.start, neuEnde, hinweis: `${a.nr} ist in Arbeit – nur das Ende wird verschoben` });
      } else {
        const dauer = Math.max(1, a.ende >= a.start ? dauerAT(a.start, a.ende) : 1);
        const neuEnde = endeAusDauer(frueh, dauer);
        stand.set(id, { ...a, start: frueh, ende: neuEnde });
        ergebnis.push({ aufgabe: a, art: 'verschieben', neuStart: frueh, neuEnde });
      }
    } else if (a.art === 'meilenstein' && a.datum) {
      const frueh = aufArbeitstag(fruehEnde); // T5a, Wochenende → nächster AT (PL-32)
      if (a.datum >= frueh) continue;
      stand.set(id, { ...a, datum: frueh });
      ergebnis.push({ aufgabe: a, art: 'verschieben', neuDatum: frueh });
    }
  }
  // QA P3 B5: Zyklen (nur aus externen/alten Daten möglich, T6) – nicht sortierbare Knoten als Hinweis
  const inReihe = new Set(reihe);
  for (const id of [...erreichbar].filter((x) => !inReihe.has(x)).sort((x, y) => vergleicheNr(stand.get(x)!.nr, stand.get(y)!.nr))) {
    const a = stand.get(id)!;
    ergebnis.push({ aufgabe: a, art: 'zyklus', hinweis: `${a.nr} liegt in einem Abhängigkeits-Zyklus – nicht verschoben` });
  }
  return ergebnis;
}

/** Wendet die Verschiebungen an (nur Arten verschieben/nurEnde). */
export function verschiebungenAnwenden(alle: readonly Aufgabe[], v: readonly Verschiebung[], jetzt: string): Aufgabe[] {
  const m = new Map(v.filter(verschiebt).map((x) => [x.aufgabe.id, x]));
  return alle.map((a) => {
    const x = m.get(a.id);
    if (!x) return a;
    if (a.art === 'meilenstein') return { ...a, datum: x.neuDatum!, geaendert: jetzt };
    return { ...a, start: x.neuStart!, ende: x.neuEnde!, geaendert: jetzt };
  });
}
