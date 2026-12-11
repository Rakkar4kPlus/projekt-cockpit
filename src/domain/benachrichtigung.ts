/**
 * Microsoft-Schnittstelle Stufe 1 (04-ms-schnittstelle.md, D5; Regeln T16, T17):
 * Mail vorbereiten (mailto:), Teams-Chat öffnen (Deep-Link), Kalenderdatei (.ics, RFC 5545).
 * Rein: erzeugt nur Texte/Links. Gesendet wird erst, wenn der Nutzer in Outlook/Teams selbst auf «Senden» klickt.
 * Belegdaten (Beträge, Lieferanten-Belege) werden nie in Texte übernommen (harte Regel 2).
 */
import type { Aufgabe, Person } from './types';
import { ART_TEXT, STATUS_TEXT, faelligkeit, plusTage, sortiereAufgaben, verzug, verzugText } from './planung';

// ---------------------------------------------------------------- .ics (T16)

export interface KalenderEintrag {
  /** wird zu UID «<id>@projekt-cockpit» */
  id: string;
  titel: string;
  /** ISO, ganztägig, inklusive */
  start: string;
  ende: string;
  text?: string;
  ort?: string;
}

/** T16: Text maskieren (\ ; , Zeilenumbruch). */
export function icsText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');
}

const enc = new TextEncoder();

/** T16: Zeile auf ≤ 75 Oktette falten (CRLF + Leerzeichen), nie innerhalb eines UTF-8-Zeichens. */
export function icsFalten(zeile: string): string {
  const teile: string[] = [];
  let akt = '';
  let bytes = 0;
  let max = 75;
  for (const ch of zeile) {
    const n = enc.encode(ch).length;
    if (bytes + n > max) {
      teile.push(akt);
      akt = ' ';
      bytes = 1;
      max = 75;
    }
    akt += ch;
    bytes += n;
  }
  teile.push(akt);
  return teile.join('\r\n');
}

const datum = (iso: string) => iso.replace(/-/g, '');

function dtstamp(jetzt: Date): string {
  return jetzt.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/** Ganztägige Einträge als VCALENDAR (CRLF, gefaltet). DTEND = Folgetag exklusiv. */
export function icsKalender(eintraege: readonly KalenderEintrag[], jetzt: Date = new Date()): string {
  const z: string[] = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Projekt-Cockpit//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  const stamp = dtstamp(jetzt);
  for (const e of eintraege) {
    z.push('BEGIN:VEVENT');
    z.push(`UID:${e.id}@projekt-cockpit`);
    z.push(`DTSTAMP:${stamp}`);
    z.push(`DTSTART;VALUE=DATE:${datum(e.start)}`);
    z.push(`DTEND;VALUE=DATE:${datum(plusTage(e.ende, 1))}`);
    z.push(`SUMMARY:${icsText(e.titel)}`);
    if (e.text) z.push(`DESCRIPTION:${icsText(e.text)}`);
    if (e.ort) z.push(`LOCATION:${icsText(e.ort)}`);
    z.push('TRANSP:TRANSPARENT'); // ganztägig, blockiert den Kalender nicht
    z.push('END:VEVENT');
  }
  z.push('END:VCALENDAR');
  return z.map(icsFalten).join('\r\n') + '\r\n';
}

// ---------------------------------------------------------------- Texte zu Aufgaben

export interface AufgabeTextKontext {
  projektNr: string;
  projektBezeichnung: string;
  personen: readonly Person[];
  alle: readonly Aufgabe[];
  heute: string;
}

const fd = (iso?: string | null) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '');

/** Termin als Text: «14.12.2026 – 18.12.2026», «18.12.2026», «fällig 18.12.2026». */
export function terminText(a: Aufgabe): string {
  if (a.art === 'vorgang' && a.start && a.ende) return `${fd(a.start)} – ${fd(a.ende)}`;
  if (a.art === 'meilenstein' && a.datum) return fd(a.datum);
  if (a.art === 'pendenz' && a.faelligAm) return `fällig ${fd(a.faelligAm)}`;
  return 'ohne Termin';
}

/** Kalendereintrag zu einer Aufgabe; null, wenn sie keinen Termin hat (Phase, Pendenz ohne Fälligkeit). */
export function aufgabeKalenderEintrag(a: Aufgabe, k: Pick<AufgabeTextKontext, 'projektNr' | 'projektBezeichnung'>): KalenderEintrag | null {
  const t =
    a.art === 'vorgang' && a.start && a.ende && a.ende >= a.start ? { start: a.start, ende: a.ende }
    : a.art === 'meilenstein' && a.datum ? { start: a.datum, ende: a.datum }
    : a.art === 'pendenz' && a.faelligAm ? { start: a.faelligAm, ende: a.faelligAm }
    : null;
  if (!t) return null;
  const text = [`${k.projektNr} ${k.projektBezeichnung}`, `${ART_TEXT[a.art]} ${a.nr}`, a.notiz ?? ''].filter(Boolean).join('\n');
  return { id: a.id, titel: `${a.art === 'meilenstein' ? '◆ ' : ''}${a.titel} (${k.projektNr} ${a.nr})`, ...t, text };
}

/** Betreff und Text einer Mail/Teams-Nachricht zu einer Aufgabe (ohne Belegdaten). */
export function aufgabeNachricht(a: Aufgabe, k: AufgabeTextKontext): { betreff: string; text: string } {
  const person = a.verantwortlich ? k.personen.find((p) => p.id === a.verantwortlich) : undefined;
  const v = verzug(a, k.heute);
  const zeilen = [
    `${ART_TEXT[a.art]} ${a.nr}: ${a.titel}`,
    `Projekt: ${k.projektNr} ${k.projektBezeichnung}`,
    `Termin: ${terminText(a)}${v ? ` (${verzugText(v)})` : ''}`,
    `Status: ${STATUS_TEXT[a.status]}${a.status === 'wartet' && a.wartetAuf ? ` – wartet auf ${a.wartetAuf}` : ''}`,
    ...(person ? [`Verantwortlich: ${person.name}`] : []),
    ...(a.quelle ? [`Quelle: ${a.quelle}`] : []),
    ...(a.notiz ? ['', a.notiz] : []),
  ];
  return { betreff: `${k.projektNr} · ${a.nr} ${a.titel}`, text: zeilen.join('\n') };
}

/** Offene Aufgaben einer Person (nicht erledigt, ohne Phasen) als Liste, nach Fälligkeit. */
export function pendenzenListe(personId: string, k: AufgabeTextKontext): { betreff: string; text: string; anzahl: number } {
  const offen = sortiereAufgaben(k.alle.filter((a) => a.verantwortlich === personId && a.art !== 'phase' && a.status !== 'erledigt'));
  const person = k.personen.find((p) => p.id === personId);
  const zeilen = offen.map((a) => {
    const v = verzug(a, k.heute);
    const f = faelligkeit(a);
    return `- ${a.nr} ${a.titel}${f ? ` – ${a.art === 'pendenz' ? 'fällig ' : 'bis '}${fd(f)}` : ''}${v ? ` (${verzugText(v)})` : ''}${a.status === 'wartet' && a.wartetAuf ? ` – wartet auf ${a.wartetAuf}` : ''}`;
  });
  const text = [
    `Hallo ${person?.name.split(' ').slice(-1)[0] ?? ''}`.trim(),
    '',
    `Offene Pendenzen im Projekt ${k.projektNr} ${k.projektBezeichnung} (Stand ${fd(k.heute)}):`,
    '',
    ...(zeilen.length ? zeilen : ['- keine']),
    '',
    'Bitte um kurze Rückmeldung zum Stand.',
  ].join('\n');
  return { betreff: `${k.projektNr} · Offene Pendenzen ${person?.kuerzel ?? ''} (${fd(k.heute)})`.replace(/\s+\(/, ' ('), text, anzahl: offen.length };
}

// ---------------------------------------------------------------- mailto (T17) und Teams-Deep-Link

export const MAX_LINK = 1800;
const GEKUERZT = '\n… (gekürzt)';

/** Kürzt `text` an einer Zeichengrenze, bis `bau(text)` ≤ max Zeichen ist. Gibt den Link und ob gekürzt wurde. */
function kuerzen(text: string, bau: (t: string) => string, max: number): { link: string; gekuerzt: boolean } {
  const voll = bau(text);
  if (voll.length <= max) return { link: voll, gekuerzt: false };
  const zeichen = [...text];
  let lo = 0;
  let hi = zeichen.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (bau(zeichen.slice(0, mid).join('') + GEKUERZT).length <= max) lo = mid;
    else hi = mid - 1;
  }
  return { link: bau(zeichen.slice(0, lo).join('') + GEKUERZT), gekuerzt: true };
}

/** RFC 6068: Zeilenumbruch als CRLF, alles ausser unreservierten Zeichen prozentkodiert. */
function rfc6068(s: string): string {
  return encodeURIComponent(s.replace(/\r\n|\r|\n/g, '\r\n'));
}

/** QA P4 B3: Betreff vorab auf so viele Zeichen begrenzen (Kürzung greift sonst nur am Text). */
export const MAX_BETREFF = 200;

export function mailtoLink(an: readonly string[], betreffRoh: string, text: string, max = MAX_LINK): { link: string; gekuerzt: boolean } {
  const z = [...betreffRoh];
  const betreff = z.length > MAX_BETREFF ? z.slice(0, MAX_BETREFF - 1).join('') + '…' : betreffRoh;
  const adressen = an.map((x) => encodeURIComponent(x.trim()).replace(/%40/g, '@')).join(',');
  return kuerzen(text, (t) => `mailto:${adressen}?subject=${rfc6068(betreff)}&body=${rfc6068(t)}`, max);
}

export function teamsChatLink(an: readonly string[], text: string, max = MAX_LINK): { link: string; gekuerzt: boolean } {
  const users = an.map((x) => encodeURIComponent(x.trim()).replace(/%40/g, '@')).join(',');
  return kuerzen(text, (t) => `https://teams.microsoft.com/l/chat/0/0?users=${users}&message=${encodeURIComponent(t)}`, max);
}

/** Teams-Adresse einer Person (UPN, sonst E-Mail). */
export function teamsAdresse(p: Person | undefined): string | null {
  return p?.teamsUpn?.trim() || p?.email?.trim() || null;
}

/** Dateiname für .ics: «<Projekt>_<Teil>.ics» ohne problematische Zeichen. */
export function icsDateiname(projektNr: string, teil: string): string {
  return `${projektNr}_${teil}.ics`.replace(/[/\\:*?"<>|\s]+/g, '_');
}
