/** Datentypen gemäss docs/konzept/01-datenmodell.md und docs/konzept/schema/*.schema.json */
import type { Rp } from './money';

export const SCHEMA_VERSION = 1 as const;

export type Status = 'geplant' | 'freigegeben' | 'abgeschlossen';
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

export type ProtokollObjekt = 'beleg' | 'element' | 'budget' | 'projekt';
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
};
