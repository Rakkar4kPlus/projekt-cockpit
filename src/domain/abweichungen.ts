// Modul 3 «Dokumente», Schritt D3: Abweichungen (06-dokumente.md §5, A1–A5). Reine Logik, ohne Browser-APIs.
import type { DokVorlage } from './dokumentVorlage';
import { dokumentName } from './dokumente';
import { nummernVorschlag, neueAufgabe, tageZwischen, vergleicheNr } from './planung';
import type { AbwKlasse, AbwStatus, Abweichung, Aufgabe, CqDokument, CqDokumente, Person } from './types';

export const KLASSE_TEXT: Record<AbwKlasse, string> = { minor: 'Minor', major: 'Major', kritisch: 'Kritisch' };
export const ABW_STATUS_TEXT: Record<AbwStatus, string> = {
  offen: 'Offen',
  inBearbeitung: 'In Bearbeitung',
  zurGenehmigung: 'Zur Genehmigung',
  geschlossen: 'Geschlossen',
};
export const ABW_STATUS: AbwStatus[] = ['offen', 'inBearbeitung', 'zurGenehmigung', 'geschlossen'];
export const ABW_KLASSEN: AbwKlasse[] = ['minor', 'major', 'kritisch'];

/** Schwere für Sortierung (Kritisch zuerst). */
export function schwere(k: AbwKlasse): number {
  return k === 'kritisch' ? 0 : k === 'major' ? 1 : 2;
}

/** Nummernvorschlag je Projekt: ABW-001, ABW-002 … (immer änderbar). */
export function naechsteAbwNr(abw: readonly Abweichung[]): string {
  let max = 0;
  for (const a of abw) {
    const m = /^ABW-(\d+)$/i.exec(a.nr.trim());
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `ABW-${String(max + 1).padStart(3, '0')}`;
}

/** A1: Retest-Vorbelegung – nur Major (Konzept §5); bei Kritisch von Hand setzbar. */
export function retestVorbelegung(k: AbwKlasse): boolean {
  return k === 'major';
}

export function neueAbweichung(
  felder: Partial<Abweichung> & { id: string; nr: string; dokumentId: string; titel: string; klasse: AbwKlasse },
  heute: string,
  jetzt: string,
): Abweichung {
  return bereinigeAbweichung(
    { status: 'offen', retest: retestVorbelegung(felder.klasse), erfasstAm: heute, ...felder, erstellt: jetzt, geaendert: jetzt },
    heute,
  );
}

/** Trimmt Texte, entfernt leere optionale Felder; «geschlossenAm» folgt dem Status. */
export function bereinigeAbweichung(a: Abweichung, heute: string): Abweichung {
  const n: Abweichung = { ...a, nr: a.nr.trim(), titel: a.titel.trim() };
  for (const k of ['pruefpunkt', 'qualityRecord', 'verantwortlich', 'faelligAm', 'notiz', 'pendenzId'] as const) {
    const v = n[k];
    if (typeof v === 'string' && v.trim()) n[k] = v.trim();
    else delete n[k];
  }
  if (!n.retest || !n.retestErledigtAm) delete n.retestErledigtAm;
  if (n.status === 'geschlossen') n.geschlossenAm = a.geschlossenAm || heute;
  else delete n.geschlossenAm;
  return n;
}

export interface AbwPruefung {
  fehler: string[];
  warnungen: string[];
}

/** Fehler blockieren; Warnungen (A1, A2, doppelte Nr.) werden einmal bestätigt (G1, T2). */
export function pruefeAbweichung(a: Abweichung, daten: CqDokumente): AbwPruefung {
  const fehler: string[] = [];
  const warnungen: string[] = [];
  if (!a.nr.trim()) fehler.push('Nummer fehlt');
  if (!a.titel.trim()) fehler.push('Beschreibung fehlt');
  if (!daten.dokumente.some((d) => d.id === a.dokumentId)) fehler.push('Dokument nicht gefunden');
  const nr = a.nr.trim().toLowerCase();
  if (nr && daten.abweichungen.some((x) => x.id !== a.id && x.nr.trim().toLowerCase() === nr)) warnungen.push(`Nummer «${a.nr.trim()}» kommt im Projekt bereits vor`);
  if (a.status === 'geschlossen' && a.retest && !a.retestErledigtAm) warnungen.push('Geschlossen ohne erledigten Retest (A1)');
  if (a.klasse === 'kritisch' && !a.qualityRecord?.trim()) warnungen.push('Kritisch ohne Nummer des Qualitätsdatensatzes (A2)');
  return { fehler, warnungen };
}

export function istOffen(a: Abweichung): boolean {
  return a.status !== 'geschlossen';
}

/** Verzug in Kalendertagen (nur offene mit Fälligkeit). */
export function abwVerzugTage(a: Abweichung, heute: string): number {
  if (!istOffen(a) || !a.faelligAm) return 0;
  return Math.max(0, tageZwischen(a.faelligAm, heute));
}

/** A4: offene zuerst, dann Fälligkeit (ohne Datum zuletzt), dann Schwere, dann Nummer. */
export function sortiereAbweichungen(liste: readonly Abweichung[]): Abweichung[] {
  return [...liste].sort(
    (a, b) =>
      Number(!istOffen(a)) - Number(!istOffen(b)) ||
      (a.faelligAm ?? '9999').localeCompare(b.faelligAm ?? '9999') ||
      schwere(a.klasse) - schwere(b.klasse) ||
      vergleicheNr(a.nr, b.nr),
  );
}

/** Cockpit: offene Abweichungen, Major/Kritisch zuerst, dann Fälligkeit. */
export function offeneNachSchwere(liste: readonly Abweichung[]): Abweichung[] {
  return liste
    .filter(istOffen)
    .sort((a, b) => schwere(a.klasse) - schwere(b.klasse) || (a.faelligAm ?? '9999').localeCompare(b.faelligAm ?? '9999') || vergleicheNr(a.nr, b.nr));
}

/** Quelle der Pendenz: «OQ-R201-001 · PP 5.3.2». */
export function abwQuelle(a: Abweichung, d: CqDokument | undefined, v: DokVorlage, daten: CqDokumente): string {
  const name = d ? dokumentName(d, v, daten.systeme) : 'Dokument?';
  return a.pruefpunkt ? `${name} · PP ${a.pruefpunkt}` : name;
}

/**
 * A3: Pendenz aus einer Abweichung (Titel «ABW-001: …», verantwortlich, fällig, Quelle).
 * Rückgabe: neue Pendenz und die Abweichung mit gesetzter pendenzId.
 */
export function pendenzAusAbweichung(
  a: Abweichung,
  k: { daten: CqDokumente; vorlage: DokVorlage; aufgaben: readonly Aufgabe[]; id: string; jetzt: string },
): { pendenz: Aufgabe; abweichung: Abweichung } {
  const d = k.daten.dokumente.find((x) => x.id === a.dokumentId);
  const pendenz = neueAufgabe(
    'pendenz',
    {
      id: k.id,
      nr: nummernVorschlag(k.aufgaben, 'pendenz'),
      titel: `${a.nr}: ${a.titel}`,
      ...(a.verantwortlich ? { verantwortlich: a.verantwortlich } : {}),
      ...(a.faelligAm ? { faelligAm: a.faelligAm } : {}),
      quelle: abwQuelle(a, d, k.vorlage, k.daten),
    },
    k.jetzt,
  );
  return { pendenz, abweichung: { ...a, pendenzId: k.id, geaendert: k.jetzt } };
}

/** Abweichungen, die auf eine Pendenz zeigen (Löschschutz Planung). */
export function abweichungenAnPendenz(aufgabeId: string, daten: CqDokumente): Abweichung[] {
  return daten.abweichungen.filter((a) => a.pendenzId === aufgabeId);
}

/** Pendenz gelöscht: Verweis entfernen. */
export function pendenzBezugEntfernen(aufgabeId: string, daten: CqDokumente, jetzt: string): CqDokumente {
  return {
    ...daten,
    abweichungen: daten.abweichungen.map((a) => {
      if (a.pendenzId !== aufgabeId) return a;
      const n: Abweichung = { ...a, geaendert: jetzt };
      delete n.pendenzId;
      return n;
    }),
  };
}

const fd = (iso?: string | null) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '');

/** A5: Betreff/Text für Mail oder Teams (ohne Belegdaten). */
export function abwNachricht(
  a: Abweichung,
  k: { projektNr: string; projektBezeichnung: string; personen: readonly Person[]; daten: CqDokumente; vorlage: DokVorlage; heute: string },
): { betreff: string; text: string } {
  const d = k.daten.dokumente.find((x) => x.id === a.dokumentId);
  const person = a.verantwortlich ? k.personen.find((p) => p.id === a.verantwortlich) : undefined;
  const vz = abwVerzugTage(a, k.heute);
  const zeilen = [
    `Abweichung ${a.nr} (${KLASSE_TEXT[a.klasse]}): ${a.titel}`,
    `Projekt: ${k.projektNr} ${k.projektBezeichnung}`,
    `Dokument: ${abwQuelle(a, d, k.vorlage, k.daten)}`,
    `Status: ${ABW_STATUS_TEXT[a.status]}${a.retest ? ` · Retest ${a.retestErledigtAm ? `erledigt ${fd(a.retestErledigtAm)}` : 'nötig'}` : ''}`,
    ...(a.faelligAm ? [`Fällig: ${fd(a.faelligAm)}${vz ? ` (${vz} Tag${vz === 1 ? '' : 'e'} überfällig)` : ''}`] : []),
    ...(person ? [`Verantwortlich: ${person.name}`] : []),
    ...(a.notiz ? ['', a.notiz] : []),
  ];
  return { betreff: `${k.projektNr} · ${a.nr} ${a.titel}`, text: zeilen.join('\n') };
}
