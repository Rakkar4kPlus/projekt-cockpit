/**
 * Extractor-Schnittstelle für die Belegerkennung.
 * Stufe 1: pdf.js-Text + Mustererkennung (lokal, kostenlos).
 * Stufe 2 (später, nicht bauen): KI-Auslesen – gleiche Schnittstelle.
 * Vorschläge sind immer nur Vorschläge: der Nutzer bestätigt jedes Feld.
 */
import type { Lieferant } from '../domain/types';

export type BelegFeld =
  | 'typ'
  | 'lieferantId'
  | 'lieferantName'
  | 'belegNr'
  | 'datum'
  | 'faelligAm'
  | 'waehrung'
  | 'nettoRp'
  | 'mwstSatzBp'
  | 'mwstRp'
  | 'bruttoRp'
  | 'iban'
  | 'uid';

export interface BelegVorschlag {
  feld: BelegFeld;
  /** string für Texte/ISO-Datum/IDs, number für Rp/Bp */
  wert: string | number;
  quelle: 'muster' | 'lieferant' | 'ki';
  /** 0..1 */
  sicherheit: number;
  /** Fundstelle im Text (für Tooltip «gefunden: …») */
  fundstelle?: string;
}

export interface ExtraktKontext {
  lieferanten: readonly Lieferant[];
  /** MWST-Sätze aus config.json (Bp); werden beim Ableiten des Satzes zuerst geprüft */
  mwstSaetzeBp?: readonly number[];
}

export interface Extractor {
  id: string;
  /** Text aus PDF; leer bei Scan ohne Textebene */
  extrahiere(pdf: ArrayBuffer, kontext: ExtraktKontext): Promise<ExtraktErgebnis>;
}

export interface ExtraktErgebnis {
  text: string;
  /** true, wenn das PDF keinen (brauchbaren) Text enthält → manuelle Erfassung */
  ohneText: boolean;
  vorschlaege: BelegVorschlag[];
}
