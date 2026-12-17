// Punchliste (09-sitzungen-punchliste.md Teil B, S3). Reine Logik, ohne Browser-APIs.
// F5 Arten Aktion/Frage/Information · F6 Status nur bis «Erledigt» · E3 Frage: beantwortet = erledigt; Information ohne Status/Termin.
import { tageZwischen, vergleicheNr } from './planung';
import type { CqDokumente, PunchArt, PunchPunkt, PunchStatus } from './types';

export const PUNCH_ART_TEXT: Record<PunchArt, string> = { aktion: 'Aktion', frage: 'Frage', information: 'Information' };
export const PUNCH_ARTEN: readonly PunchArt[] = ['aktion', 'frage', 'information'];
export const PUNCH_STATUS_TEXT: Record<PunchStatus, string> = { offen: 'Offen', inArbeit: 'In Arbeit', erledigt: 'Erledigt' };
export const PUNCH_STATUS: readonly PunchStatus[] = ['offen', 'inArbeit', 'erledigt'];
/** Vorschläge für «Quelle» (frei änderbar) */
export const PUNCH_QUELLEN: readonly string[] = ['Begehung', 'Montage', 'FAT', 'SAT', 'Inbetriebnahme', 'IQ', 'OQ'];

/** Nummernvorschlag je Projekt: PL-001, PL-002 … */
export function naechstePunchNr(liste: readonly PunchPunkt[]): string {
  let max = 0;
  for (const p of liste) {
    const m = /^PL-(\d+)$/i.exec(p.nr.trim());
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `PL-${String(max + 1).padStart(3, '0')}`;
}

export function neuerPunch(felder: Partial<PunchPunkt> & { id: string; nr: string; art: PunchArt; titel: string }, heute: string, jetzt: string): PunchPunkt {
  return bereinigePunch({ status: 'offen', erfasstAm: heute, ...felder, erstellt: jetzt, geaendert: jetzt }, heute);
}

/**
 * Trimmt Texte, entfernt leere optionale Felder und setzt die Art-Regeln durch:
 * Information ohne Termin/Antwort und Status «offen»; Frage mit Antwort = erledigt (ohne Antwort nie erledigt);
 * Aktion ohne Antwort. «erledigtAm» folgt dem Status.
 */
export function bereinigePunch(p: PunchPunkt, heute: string): PunchPunkt {
  const n: PunchPunkt = { ...p, nr: p.nr.trim(), titel: p.titel.trim() };
  for (const k of ['systemId', 'ort', 'verantwortlich', 'lieferantId', 'faelligAm', 'quelle', 'verweis', 'antwort', 'notiz'] as const) {
    const v = n[k];
    if (typeof v === 'string' && v.trim()) n[k] = v.trim();
    else delete n[k];
  }
  if (n.art === 'information') {
    delete n.faelligAm;
    n.status = 'offen';
  } else if (n.art === 'frage') {
    if (n.antwort) n.status = 'erledigt';
    else if (n.status === 'erledigt') n.status = 'offen';
  }
  // QA S3 B2: Antwort geht bei Artwechsel nicht verloren – sie wandert in die Notiz
  if (n.art !== 'frage' && n.antwort) {
    n.notiz = [n.notiz, `Antwort: ${n.antwort}`].filter(Boolean).join('\n');
    delete n.antwort;
  }
  if (n.status === 'erledigt') n.erledigtAm = p.erledigtAm || heute;
  else delete n.erledigtAm;
  return n;
}

/** Offen = Aktion oder Frage, nicht erledigt (Information zählt nie). */
export function punchOffen(p: PunchPunkt): boolean {
  return p.art !== 'information' && p.status !== 'erledigt';
}

/** Verzug in Kalendertagen (nur offene mit Termin). */
export function punchVerzugTage(p: PunchPunkt, heute: string): number {
  if (!punchOffen(p) || !p.faelligAm) return 0;
  return Math.max(0, tageZwischen(p.faelligAm, heute));
}

export function punchUeberfaellig(liste: readonly PunchPunkt[], heute: string): PunchPunkt[] {
  return liste.filter((p) => punchVerzugTage(p, heute) > 0);
}

/** Offene zuerst (Aktion/Frage), dann Fälligkeit (ohne Datum zuletzt), dann Nummer; Information und Erledigte am Schluss. */
export function sortierePunch(liste: readonly PunchPunkt[]): PunchPunkt[] {
  const rang = (p: PunchPunkt) => (punchOffen(p) ? 0 : p.art === 'information' ? 1 : 2);
  return [...liste].sort((a, b) => rang(a) - rang(b) || (a.faelligAm ?? '9999').localeCompare(b.faelligAm ?? '9999') || vergleicheNr(a.nr, b.nr));
}

export interface PunchPruefung {
  fehler: string[];
  warnungen: string[];
}

/** Fehler blockieren; Warnungen werden einmal bestätigt (G1, T2). */
export function pruefePunch(p: PunchPunkt, daten: CqDokumente, heute: string): PunchPruefung {
  const fehler: string[] = [];
  const warnungen: string[] = [];
  if (!p.nr.trim()) fehler.push('Nummer fehlt');
  if (!p.titel.trim()) fehler.push('Beschreibung fehlt');
  if (p.systemId && !daten.systeme.some((s) => s.id === p.systemId)) fehler.push('System nicht gefunden');
  const nr = p.nr.trim().toLowerCase();
  if (nr && daten.punch.some((x) => x.id !== p.id && x.nr.trim().toLowerCase() === nr)) warnungen.push(`Nummer «${p.nr.trim()}» kommt im Projekt bereits vor`);
  if (punchOffen(p) && p.faelligAm && p.faelligAm < heute) warnungen.push('Fällig am liegt in der Vergangenheit');
  // QA S3 B2: Artwechsel mit Folgen vorher ansagen
  const alt = daten.punch.find((x) => x.id === p.id);
  if (alt && alt.art !== p.art) {
    if (p.art === 'information' && (alt.faelligAm || alt.status !== 'offen')) warnungen.push('Art «Information»: Termin und Status werden entfernt');
    if (alt.art === 'frage' && alt.antwort) warnungen.push('Die Antwort wird in die Notiz übernommen');
    if (alt.art === 'frage' && alt.antwort && p.art === 'aktion' && p.status === 'erledigt') warnungen.push('Aktion bleibt «Erledigt» – Status prüfen');
  }
  return { fehler, warnungen };
}

export interface PunchZaehler {
  offen: number;
  inArbeit: number;
  ueberfaellig: number;
  fragenOffen: number;
  erledigt: number;
  information: number;
}

export function punchZaehler(liste: readonly PunchPunkt[], heute: string): PunchZaehler {
  const z: PunchZaehler = { offen: 0, inArbeit: 0, ueberfaellig: 0, fragenOffen: 0, erledigt: 0, information: 0 };
  for (const p of liste) {
    if (p.art === 'information') z.information++;
    else if (p.status === 'erledigt') z.erledigt++;
    else {
      z.offen++;
      if (p.status === 'inArbeit') z.inArbeit++;
      if (p.art === 'frage') z.fragenOffen++;
      if (punchVerzugTage(p, heute) > 0) z.ueberfaellig++;
    }
  }
  return z;
}

/** Punchpunkte an einem System (Löschschutz System). */
export function punchAnSystem(systemId: string, daten: CqDokumente): PunchPunkt[] {
  return daten.punch.filter((p) => p.systemId === systemId);
}
