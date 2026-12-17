/** Datentypen gemäss docs/konzept/01-datenmodell.md und docs/konzept/schema/*.schema.json */
import type { Rp } from './money';
import { STANDARD_FEIERTAG_EINSTELLUNG, type FeiertagEinstellung } from './feiertage';

export const SCHEMA_VERSION = 1 as const;

/** K5: SAP-nah. eroeffnet (CRTD) · freigegeben (REL) · teco (techn. abgeschlossen) · abgeschlossen (CLSD). Vererbt an Kinder. */
export type Status = 'eroeffnet' | 'freigegeben' | 'teco' | 'abgeschlossen';
export type Vergleichsbasis = 'netto' | 'brutto';

export interface MwstSatz {
  code: string;
  bezeichnung: string;
  satzBp: number;
  standard?: boolean;
}

export interface Config {
  schemaVersion: 1;
  benutzerKuerzel?: string;
  vergleichsbasis: Vergleichsbasis;
  ampel: { orangeAbBp: number; rotUeberBp: number };
  mwstSaetze: MwstSatz[];
  standardVorlage?: string;
  /** Q1: Feiertage für die Planung (Arbeitstage = Mo–Fr ohne diese) */
  feiertage?: FeiertagEinstellung;
  /** Modul 6 (AC2 F1): Sitzungsarten; fehlt = Standardarten */
  sitzungsArten?: SitzungsArt[];
}

export interface Nachtrag {
  id: string;
  datum: string;
  betragRp: Rp;
  begruendung: string;
}

export interface Element {
  id: string;
  parentId: string | null;
  nummer: string;
  bezeichnung: string;
  status: Status;
  sort: number;
  /** nur Blatt */
  budgetOriginalRp?: Rp;
  /** nur obere Ebene: Vergleichswert */
  budgetVorgabeRp?: Rp;
  /** nur Blatt */
  nachtraege?: Nachtrag[];
}

export interface Projekt {
  schemaVersion: 1;
  projektNr: string;
  bezeichnung: string;
  status: Status;
  beschreibung?: string;
  erstellt?: string;
  vorlage?: string;
  testdaten?: boolean;
  elemente: Element[];
}

export interface Vorlage {
  schemaVersion: 1;
  name: string;
  beschreibung?: string;
  /** nummer = relatives Suffix ('' = Wurzel, '.01', '.01.699' …) */
  elemente: Element[];
}

export type BelegTyp = 'offerte' | 'bestellung' | 'rechnung';
export type Waehrung = 'CHF' | 'EUR';

export interface Position {
  elementId: string;
  /** Anteil netto in Belegwährung (bei CHF = nettoChfRp) */
  nettoBwRp: Rp;
  nettoChfRp: Rp;
  bruttoChfRp: Rp;
}

export interface Beleg {
  id: string;
  typ: BelegTyp;
  lieferantId: string;
  belegNr: string;
  datum: string;
  faelligAm?: string;
  bezahltAm?: string | null;
  waehrung: Waehrung;
  kursMikro?: number;
  nettoRp: Rp;
  mwstSatzBp: number;
  mwstRp: Rp;
  bruttoRp: Rp;
  positionen: Position[];
  offerteId?: string | null;
  bestellungId?: string | null;
  bestellungErledigt?: boolean;
  bemerkung?: string;
  dokument?: string | null;
  erfasst: string;
  geaendert: string;
  testdaten?: boolean;
}

export interface Belege {
  schemaVersion: 1;
  belege: Beleg[];
}

export interface Lieferant {
  id: string;
  name: string;
  uid?: string;
  ibans?: string[];
  stichworte?: string[];
  letztesElement?: Record<string, string>;
  testdaten?: boolean;
}

export interface Lieferanten {
  schemaVersion: 1;
  lieferanten: Lieferant[];
}

// ------------------------------------------------------------------ Personen & Personalkosten (Phase 3b, D2/D3/D5)

/** Stundensatz gültig ab Monat (inkl.) bis zum nächsten Eintrag. */
export interface Stundensatz {
  /** YYYY-MM */
  abMonat: string;
  satzRp: Rp;
}

/** Globale Person (personen.json) – gemeinsam für Personalkosten und später Aufgaben (D5). */
export interface Person {
  id: string;
  name: string;
  kuerzel: string;
  rolle?: string;
  email?: string;
  /** nur falls ≠ E-Mail */
  teamsUpn?: string;
  /** Sollstunden pro Monat bei 100 % in 1/100 h (18200 = 182.00 h) */
  sollstundenMonat: number;
  stundensaetze: Stundensatz[];
  aktiv: boolean;
  testdaten?: boolean;
}

export interface Personen {
  schemaVersion: 1;
  personen: Person[];
}

/**
 * Personalkosten-Buchung (Ist) je Person, Monat, Blattelement.
 * Satz und Sollstunden werden beim Buchen als Momentaufnahme gespeichert: spätere Änderungen
 * an der Person verändern gebuchte Ist-Kosten nicht. [ANNAHME]
 */
export interface Personalbuchung {
  id: string;
  personId: string;
  /** YYYY-MM */
  monat: string;
  elementId: string;
  /** Pensum in Bp (5000 = 50 %) */
  pensumBp: number;
  /** Sollstunden des Monats bei 100 % in 1/100 h (Vorgabe aus Person, überschreibbar) */
  sollstundenMonat: number;
  satzRp: Rp;
  /** = round(pensumBp × sollstundenMonat × satzRp / 1'000'000), einmal gerundet */
  betragRp: Rp;
  bemerkung?: string;
  erfasst: string;
  geaendert: string;
  testdaten?: boolean;
}

export interface Personalkosten {
  schemaVersion: 1;
  buchungen: Personalbuchung[];
}

// ------------------------------------------------------------------ Planung (Modul 2, docs/konzept/05-planung.md)

export type AufgabeArt = 'phase' | 'vorgang' | 'meilenstein' | 'pendenz';
export type AufgabeStatus = 'offen' | 'inArbeit' | 'wartet' | 'erledigt';

/** Aufgabe (M2): Phase, Vorgang (mit Dauer), Meilenstein (Datum) oder Pendenz (ohne Dauer, nur Fälligkeit). */
export interface Aufgabe {
  id: string;
  nr: string;
  titel: string;
  art: AufgabeArt;
  /** nur eine Ebene: Phase oder null */
  parentId: string | null;
  sort?: number;
  /** nur vorgang (ISO, inklusive) */
  start?: string;
  ende?: string;
  /** nur meilenstein */
  datum?: string;
  /** nur pendenz (optional) */
  faelligAm?: string;
  /** Ende → Start (M1), nur vorgang/meilenstein */
  vorgaenger?: string[];
  /** Person-ID aus personen.json (D5) */
  verantwortlich?: string;
  status: AufgabeStatus;
  /** nur bei status = wartet (N5: Pflicht) */
  wartetAuf?: string;
  /** 0–10000, nur vorgang */
  fortschrittBp?: number;
  elementId?: string;
  /** nur pendenz */
  bezugAufgabeId?: string;
  quelle?: string;
  notiz?: string;
  erledigtAm?: string | null;
  erstellt: string;
  geaendert: string;
  testdaten?: boolean;
}

export interface Planung {
  schemaVersion: 1;
  aufgaben: Aufgabe[];
}

// ---------------------------------------------------------------- Modul 3 «Dokumente» (06-dokumente.md)

export type SystemImpact = 'direkt' | 'nichtDirekt';
export type SystemKomplexitaet = 'komplex' | 'einfach';

export interface CqSystem {
  id: string;
  /** System-ID, eindeutig im Projekt (z. B. R-201) */
  nr: string;
  name: string;
  impact: SystemImpact;
  komplexitaet: SystemKomplexitaet;
  gamp?: '1' | '3' | '4' | '5';
  part11?: boolean;
  elementId?: string;
  sort?: number;
  notiz?: string;
  erstellt: string;
  geaendert: string;
  testdaten?: boolean;
}

export type DokAblauf = 'dokument' | 'protokoll';
export type DokStatus = 'entwurf' | 'inPruefung' | 'freigegeben' | 'inAusfuehrung' | 'nachgenehmigung' | 'abgeschlossen' | 'entfaellt';

export interface DokVerlauf {
  status: DokStatus;
  datum: string;
  revision: string;
}

export interface CqDokument {
  id: string;
  /** null = projektweit */
  systemId: string | null;
  /** Schlüssel des Dokumenttyps aus der Vorlage */
  typ: string;
  nr: string;
  titel?: string;
  revision: string;
  status: DokStatus;
  /** Pflicht bei status = entfaellt */
  entfaelltGrund?: string;
  verantwortlich?: string;
  /** Fälligkeit aus der Planung (Vorgang-Ende / Meilenstein-Datum / Pendenz fällig am) */
  aufgabeId?: string;
  /** nur ohne aufgabeId */
  faelligAm?: string;
  /** Verweis (Pfad/Link), keine Kopie */
  ablage?: string;
  verlauf: DokVerlauf[];
  notiz?: string;
  erstellt: string;
  geaendert: string;
  testdaten?: boolean;
}

export type AbwKlasse = 'minor' | 'major' | 'kritisch';
export type AbwStatus = 'offen' | 'inBearbeitung' | 'zurGenehmigung' | 'geschlossen';

export interface Abweichung {
  id: string;
  nr: string;
  dokumentId: string;
  pruefpunkt?: string;
  titel: string;
  klasse: AbwKlasse;
  status: AbwStatus;
  retest: boolean;
  retestErledigtAm?: string | null;
  qualityRecord?: string;
  verantwortlich?: string;
  faelligAm?: string;
  pendenzId?: string;
  erfasstAm: string;
  geschlossenAm?: string | null;
  notiz?: string;
  erstellt: string;
  geaendert: string;
  testdaten?: boolean;
}

/** Punchliste (09-sitzungen-punchliste.md Teil B): F5 Arten, F6 nur «Erledigt», E3 Frage mit Antwort, Information ohne Status/Termin. */
export type PunchArt = 'aktion' | 'frage' | 'information';
export type PunchStatus = 'offen' | 'inArbeit' | 'erledigt';

export interface PunchPunkt {
  id: string;
  /** PL-001 … (Vorschlag, änderbar) */
  nr: string;
  art: PunchArt;
  /** Beschreibung */
  titel: string;
  systemId?: string;
  /** Ort / Tag-Nr. */
  ort?: string;
  /** Person-ID */
  verantwortlich?: string;
  lieferantId?: string;
  /** nicht bei Information */
  faelligAm?: string;
  /** z. B. Begehung, FAT, SAT, JF-03 */
  quelle?: string;
  /** F7: Pfad oder Link zu Foto/Datei */
  verweis?: string;
  /** nur Frage: beantwortet = erledigt (E3) */
  antwort?: string;
  notiz?: string;
  /** bei Information immer «offen» (ohne Bedeutung) */
  status: PunchStatus;
  erfasstAm: string;
  erledigtAm?: string;
  erstellt: string;
  geaendert: string;
  testdaten?: boolean;
}

export interface CqDokumente {
  schemaVersion: 1;
  /** Name der Dokumentvorlage (Standard: cq-standard) */
  vorlage?: string;
  systeme: CqSystem[];
  dokumente: CqDokument[];
  abweichungen: Abweichung[];
  /** Punchliste (S3); fehlt in älteren Dateien → leer */
  punch: PunchPunkt[];
}

// ---------------------------------------------------------------- Modul 4 «Risiken» (07-risiken.md)

export type RisikoKategorie = 'termin' | 'technik' | 'qualitaet' | 'hse' | 'lieferant' | 'ressourcen' | 'schnittstellen' | 'sonstiges';
export type RisikoStrategie = 'vermeiden' | 'vermindern' | 'uebertragen' | 'akzeptieren';
export type RisikoStatus = 'offen' | 'inBehandlung' | 'ueberwacht' | 'eingetreten' | 'geschlossen';
export type RisikoStufe = 'niedrig' | 'mittel' | 'hoch';
export type Skala = 1 | 2 | 3;

export interface RisikoBezug {
  art: 'system' | 'dokument' | 'aufgabe';
  id: string;
}

export interface Massnahme {
  id: string;
  text: string;
  verantwortlich?: string;
  faelligAm?: string;
  erledigtAm?: string | null;
  pendenzId?: string;
}

export interface Risiko {
  id: string;
  nr: string;
  titel: string;
  kategorie: RisikoKategorie;
  ursache?: string;
  auswirkung?: string;
  /** Wahrscheinlichkeit 1–3 */
  w: Skala;
  /** Auswirkung 1–3 */
  a: Skala;
  strategie: RisikoStrategie;
  status: RisikoStatus;
  verantwortlich?: string;
  naechstePruefung?: string;
  bezug?: RisikoBezug;
  massnahmen: Massnahme[];
  erfasstAm: string;
  geschlossenAm?: string | null;
  notiz?: string;
  erstellt: string;
  geaendert: string;
  testdaten?: boolean;
}

export interface Risiken {
  schemaVersion: 1;
  risiken: Risiko[];
}

// ---------------------------------------------------------------- Modul 6 «Sitzungen» (09-sitzungen-punchliste.md)

export interface SitzungsArt {
  /** fester Schlüssel (wird in sitzungen.json gespeichert) */
  key: string;
  name: string;
  /** Präfix der Nummer, z. B. «JF» → JF-01 */
  kurz: string;
}

export type SitzungsPunktTyp = 'info' | 'beschluss' | 'pendenz';

export interface SitzungsPunkt {
  id: string;
  titel: string;
  notiz?: string;
  typ: SitzungsPunktTyp;
  /** typ = pendenz: verknüpfte Pendenz in der Planung */
  pendenzId?: string;
}

export interface Sitzung {
  id: string;
  nr: string;
  art: string;
  titel?: string;
  datum: string;
  zeit?: string;
  ort?: string;
  /** Personen-IDs */
  teilnehmer: string[];
  extern?: { name: string; firma?: string }[];
  /** Personen-IDs */
  entschuldigt?: string[];
  punkte: SitzungsPunkt[];
  /** in der Sitzung festgehaltener Stand offener Pendenzen */
  pendenzenStand?: { aufgabeId: string; stand: string }[];
  status: 'entwurf' | 'abgeschlossen';
  abgeschlossenAm?: string;
  notiz?: string;
  erstellt: string;
  geaendert: string;
  testdaten?: boolean;
}

export interface Sitzungen {
  schemaVersion: 1;
  sitzungen: Sitzung[];
}

export type ProtokollObjekt =
  | 'beleg'
  | 'element'
  | 'budget'
  | 'projekt'
  | 'personalkosten'
  | 'person'
  | 'lieferant'
  | 'aufgabe'
  | 'system'
  | 'dokument'
  | 'abweichung'
  | 'risiko'
  | 'sitzung'
  | 'punch';
export type ProtokollAktion =
  | 'erstellt'
  | 'geaendert'
  | 'geloescht'
  | 'verschoben'
  | 'budget-geaendert'
  | 'budget-nachtrag';

export interface ProtokollEintrag {
  ts: string;
  benutzer: string;
  objekt: ProtokollObjekt;
  objektId: string;
  aktion: ProtokollAktion;
  alt?: unknown;
  neu?: unknown;
  /** Vom Nutzer vor dem Speichern bestätigte Warnungen (Entscheid G1) */
  bestaetigteWarnungen?: string[];
}

export interface Protokoll {
  schemaVersion: 1;
  eintraege: ProtokollEintrag[];
}

export const STANDARD_CONFIG: Config = {
  schemaVersion: 1,
  benutzerKuerzel: '',
  vergleichsbasis: 'netto',
  ampel: { orangeAbBp: 8000, rotUeberBp: 10000 },
  mwstSaetze: [
    { code: 'N', bezeichnung: 'Normalsatz', satzBp: 810, standard: true },
    { code: 'B', bezeichnung: 'Beherbergung', satzBp: 380 },
    { code: 'R', bezeichnung: 'Reduzierter Satz', satzBp: 260 },
    { code: '0', bezeichnung: 'ohne MWST', satzBp: 0 },
  ],
  standardVorlage: 'kostenstruktur-standard',
  feiertage: STANDARD_FEIERTAG_EINSTELLUNG,
};
