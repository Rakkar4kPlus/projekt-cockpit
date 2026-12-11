/**
 * Auswertungen für das Projekt-Cockpit (Phase 4): Kosten je Monat, Top-Lieferanten, offene Rechnungen.
 * Reine Funktionen, Beträge in Rappen. Basis (netto/brutto) wie Strukturbaum.
 */
import { obligoJeElement } from './kennzahlen';
import { summe, type Rp } from './money';
import type { Beleg, Personalbuchung, Vergleichsbasis } from './types';

const wert = (b: Beleg, basis: Vergleichsbasis): Rp =>
  summe(b.positionen.map((p) => (basis === 'netto' ? p.nettoChfRp : p.bruttoChfRp)));

export interface MonatsKosten {
  /** YYYY-MM */
  monat: string;
  /** Ist aus Rechnungen (nach Belegdatum) */
  rechnungen: Rp;
  /** Ist aus Personalkosten (nach Buchungsmonat) */
  personal: Rp;
  total: Rp;
  /** kumuliertes Ist bis und mit diesem Monat */
  kumuliert: Rp;
}

/**
 * Ist-Kosten je Monat. Rechnungen nach Belegdatum [ANNAHME: nicht Zahldatum], Personalkosten nach Monat.
 * Lücken zwischen erstem und letztem Monat werden mit 0 aufgefüllt (durchgehende Zeitachse).
 */
export function kostenJeMonat(
  belege: readonly Beleg[],
  personal: readonly Personalbuchung[],
  basis: Vergleichsbasis,
): MonatsKosten[] {
  const r = new Map<string, Rp>();
  const p = new Map<string, Rp>();
  for (const b of belege) if (b.typ === 'rechnung') r.set(b.datum.slice(0, 7), (r.get(b.datum.slice(0, 7)) ?? 0) + wert(b, basis));
  for (const x of personal) p.set(x.monat, (p.get(x.monat) ?? 0) + x.betragRp);
  const monate = [...new Set([...r.keys(), ...p.keys()])].sort();
  if (!monate.length) return [];
  const out: MonatsKosten[] = [];
  let kum = 0;
  for (let m = monate[0]!; m <= monate.at(-1)!; m = naechster(m)) {
    const re = r.get(m) ?? 0;
    const pe = p.get(m) ?? 0;
    kum += re + pe;
    out.push({ monat: m, rechnungen: re, personal: pe, total: re + pe, kumuliert: kum });
  }
  return out;
}

function naechster(m: string): string {
  const j = Number(m.slice(0, 4));
  const mm = Number(m.slice(5, 7));
  return mm === 12 ? `${j + 1}-01` : `${j}-${String(mm + 1).padStart(2, '0')}`;
}

export interface LieferantKennzahl {
  lieferantId: string;
  /** Ist aus Rechnungen */
  ist: Rp;
  /** offenes Obligo aus Bestellungen (gleiche Logik wie Strukturbaum) */
  obligo: Rp;
  /** Ist + Obligo */
  total: Rp;
  offeriert: Rp;
  anzahlBelege: number;
}

/**
 * Lieferanten nach Ist + Obligo absteigend (bei Gleichstand: Ist, dann id).
 * Obligo je Lieferant über obligoJeElement auf dessen Belegen (Bestellbezug ist immer derselbe Lieferant, E1/OBL).
 */
export function topLieferanten(belege: readonly Beleg[], basis: Vergleichsbasis, anzahl = 5): LieferantKennzahl[] {
  const jeLief = new Map<string, Beleg[]>();
  for (const b of belege) jeLief.set(b.lieferantId, [...(jeLief.get(b.lieferantId) ?? []), b]);
  const liste: LieferantKennzahl[] = [];
  for (const [lieferantId, bl] of jeLief) {
    const ist = summe(bl.filter((b) => b.typ === 'rechnung').map((b) => wert(b, basis)));
    const offeriert = summe(bl.filter((b) => b.typ === 'offerte').map((b) => wert(b, basis)));
    const obligo = summe([...obligoJeElement(bl, basis).values()]);
    liste.push({ lieferantId, ist, obligo, total: ist + obligo, offeriert, anzahlBelege: bl.length });
  }
  return liste
    .filter((l) => l.total !== 0 || l.offeriert !== 0)
    .sort((a, b) => b.total - a.total || b.ist - a.ist || a.lieferantId.localeCompare(b.lieferantId))
    .slice(0, anzahl);
}

export interface OffenePosten {
  /** unbezahlte Rechnungen (ohne Gutschriften), nach Fälligkeit aufsteigend */
  offen: Beleg[];
  ueberfaellig: Beleg[];
  /** Summe brutto CHF der offenen Rechnungen (Zahlungssicht: immer brutto) */
  summeOffenBrutto: Rp;
  summeUeberfaelligBrutto: Rp;
}

/** Offene und überfällige Rechnungen (Zahlungssicht, immer brutto CHF). */
export function offenePosten(belege: readonly Beleg[], heuteIso: string): OffenePosten {
  const offen = belege
    .filter((b) => b.typ === 'rechnung' && !b.bezahltAm && b.bruttoRp > 0)
    .sort((a, b) => (a.faelligAm ?? '9999').localeCompare(b.faelligAm ?? '9999') || a.belegNr.localeCompare(b.belegNr));
  const ueberfaellig = offen.filter((b) => b.faelligAm !== undefined && b.faelligAm < heuteIso);
  const brutto = (b: Beleg) => summe(b.positionen.map((p) => p.bruttoChfRp));
  return {
    offen,
    ueberfaellig,
    summeOffenBrutto: summe(offen.map(brutto)),
    summeUeberfaelligBrutto: summe(ueberfaellig.map(brutto)),
  };
}
