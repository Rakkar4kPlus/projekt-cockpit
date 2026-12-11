/**
 * Kennzahlen je Element (01-datenmodell.md §3.5).
 * Abgeleitete Werte werden nie gespeichert, immer hier berechnet.
 */
import { BP_100, divRound, mulDivRound, type Rp } from './money';
import { baueIndex, budgetAktuell } from './struktur';
import type { Beleg, Config, Element, Position, Vergleichsbasis } from './types';

export type Ampel = 'gruen' | 'orange' | 'rot' | 'neutral';

export interface Kennzahlen {
  budget: Rp;
  /** nur obere Ebenen mit Vorgabe */
  vorgabe?: Rp;
  /** Summe − Vorgabe (positiv = Summe über Vorgabe) */
  abweichung?: Rp;
  offeriert: Rp;
  obligo: Rp;
  ist: Rp;
  /** Budget − Obligo − Ist */
  rest: Rp;
  /** (Obligo + Ist) / Budget in Bp; null = n/a (Budget 0 und Verbrauch > 0) oder 0/0 */
  ausschoepfungBp: number | null;
  /** Ist / Budget in Bp */
  istQuoteBp: number | null;
  ampel: Ampel;
  /** Anzahl Blattelemente im Teilbaum mit Ampel rot (A7: verdeckte Überschreitungen sichtbar machen) */
  roteBlaetter: number;
}

function wert(p: Position, basis: Vergleichsbasis): Rp {
  return basis === 'netto' ? p.nettoChfRp : p.bruttoChfRp;
}

/** Quote in Bp (gerundet) – nur für Anzeige. */
function quoteBp(zaehler: Rp, nenner: Rp): number | null {
  if (nenner === 0) return null;
  return Number(divRound(BigInt(zaehler) * BigInt(BP_100), BigInt(nenner)));
}

/** Ampel per exaktem Integer-Vergleich (nicht auf gerundetem Anzeigewert). */
export function ampelFuer(verbrauch: Rp, budget: Rp, cfg: Config['ampel']): Ampel {
  if (budget === 0) return verbrauch > 0 ? 'rot' : verbrauch < 0 ? 'gruen' : 'neutral';
  const v = BigInt(verbrauch) * BigInt(BP_100);
  const b = BigInt(budget);
  if (v > b * BigInt(cfg.rotUeberBp)) return 'rot';
  if (v < b * BigInt(cfg.orangeAbBp)) return 'gruen';
  return 'orange';
}

/**
 * Obligo je Blatt-Element.
 * Je (Bestellung, Element): max(0, Σ Bestellpositionen − Σ Rechnungspositionen dieser Bestellung).
 * Erledigte Bestellungen → 0.
 * EUR-Bestellung und Rechnung in EUR: Abbau in Belegwährung (nettoBwRp), Rest × Bestellkurs.
 *   Brutto-Rest = round(Rest-BW × Σ bruttoChf_B / Σ nettoBw_B) [ANNAHME].
 * Rechnung in anderer Währung als die Bestellung: Abbau in CHF.
 * K6: Nur positive Rechnungspositionen bauen ab – Gutschriften (Preisnachlass) öffnen kein Obligo;
 *     Rest je Element nie > Bestellwert.
 * A5: EUR-Rest in CHF proportional zu Σ nettoChf der Bestellpositionen (unverbraucht = exakt Σ nettoChf).
 */
export function obligoJeElement(belege: readonly Beleg[], basis: Vergleichsbasis): Map<string, Rp> {
  const out = new Map<string, Rp>();
  const rechnungenJeBestellung = new Map<string, Beleg[]>();
  for (const b of belege) {
    if (b.typ === 'rechnung' && b.bestellungId) {
      const l = rechnungenJeBestellung.get(b.bestellungId) ?? [];
      l.push(b);
      rechnungenJeBestellung.set(b.bestellungId, l);
    }
  }
  for (const best of belege) {
    if (best.typ !== 'bestellung' || best.bestellungErledigt) continue;
    const rechnungen = rechnungenJeBestellung.get(best.id) ?? [];
    const elementIds = new Set(best.positionen.map((p) => p.elementId));
    for (const eid of elementIds) {
      const bPos = best.positionen.filter((p) => p.elementId === eid);
      let rest: Rp;
      if (best.waehrung === 'EUR' && best.kursMikro !== undefined) {
        const bestBw = bPos.reduce((s, p) => s + p.nettoBwRp, 0);
        let abgebautBw = 0;
        let abgebautChf = 0;
        for (const r of rechnungen) {
          for (const p of r.positionen) {
            if (p.elementId !== eid) continue;
            if (r.waehrung === 'EUR') abgebautBw += Math.max(0, p.nettoBwRp);
            else abgebautChf += Math.max(0, wert(p, basis));
          }
        }
        const restBw = Math.max(0, bestBw - abgebautBw);
        let restChf: Rp;
        const bestChf = bPos.reduce((s, p) => s + wert(p, basis), 0);
        restChf = bestBw === 0 ? 0 : restBw === bestBw ? bestChf : mulDivRound(restBw, bestChf, bestBw);
        rest = Math.max(0, restChf - abgebautChf);
      } else {
        const bestSumme = bPos.reduce((s, p) => s + wert(p, basis), 0);
        let abgebaut = 0;
        for (const r of rechnungen)
          for (const p of r.positionen) if (p.elementId === eid) abgebaut += Math.max(0, wert(p, basis));
        rest = Math.min(Math.max(0, bestSumme), Math.max(0, bestSumme - abgebaut));
      }
      out.set(eid, (out.get(eid) ?? 0) + rest);
    }
  }
  return out;
}

/** Kennzahlen für alle Elemente eines Projekts. */
export function berechneKennzahlen(
  elemente: readonly Element[],
  belege: readonly Beleg[],
  config: Pick<Config, 'vergleichsbasis' | 'ampel'>,
  /** Personalkosten (Ist, ohne MWST – zählen in netto- und brutto-Basis gleich), Phase 3b */
  personal: readonly { elementId: string; betragRp: Rp }[] = [],
): Map<string, Kennzahlen> {
  const basis = config.vergleichsbasis;
  const idx = baueIndex(elemente);

  // Blattwerte
  const offeriert = new Map<string, Rp>();
  const ist = new Map<string, Rp>();
  const add = (m: Map<string, Rp>, k: string, v: Rp) => m.set(k, (m.get(k) ?? 0) + v);
  for (const b of belege) {
    if (b.typ === 'bestellung') continue;
    const ziel = b.typ === 'offerte' ? offeriert : ist;
    for (const p of b.positionen) add(ziel, p.elementId, wert(p, basis));
  }
  for (const p of personal) add(ist, p.elementId, p.betragRp);
  const obligo = obligoJeElement(belege, basis);

  const out = new Map<string, Kennzahlen>();
  // Post-Order: Kinder vor Eltern
  const ordnung = [...idx.reihenfolge].reverse();
  for (const e of ordnung) {
    let k: Omit<Kennzahlen, 'rest' | 'ausschoepfungBp' | 'istQuoteBp' | 'ampel' | 'roteBlaetter'>;
    let roteBlaetter = 0;
    if (idx.istBlatt(e.id)) {
      k = {
        budget: budgetAktuell(e),
        offeriert: offeriert.get(e.id) ?? 0,
        obligo: obligo.get(e.id) ?? 0,
        ist: ist.get(e.id) ?? 0,
      };
    } else {
      const s = { budget: 0, offeriert: 0, obligo: 0, ist: 0 };
      for (const c of idx.kinder.get(e.id) ?? []) {
        const kc = out.get(c.id)!;
        s.budget += kc.budget;
        s.offeriert += kc.offeriert;
        s.obligo += kc.obligo;
        s.ist += kc.ist;
        roteBlaetter += kc.roteBlaetter;
      }
      k = s;
      if (e.budgetVorgabeRp !== undefined) {
        k.vorgabe = e.budgetVorgabeRp;
        k.abweichung = s.budget - e.budgetVorgabeRp;
      }
    }
    const verbrauch = k.obligo + k.ist;
    const ampel = ampelFuer(verbrauch, k.budget, config.ampel);
    if (idx.istBlatt(e.id) && ampel === 'rot') roteBlaetter = 1;
    out.set(e.id, {
      ...k,
      rest: k.budget - verbrauch,
      ausschoepfungBp: quoteBp(verbrauch, k.budget),
      istQuoteBp: quoteBp(k.ist, k.budget),
      ampel,
      roteBlaetter,
    });
  }
  return out;
}

/** Hilfsfunktion für Tests/Export: Kennzahlen eines Elements nach Nummer. */
export function kennzahlenNachNummer(
  elemente: readonly Element[],
  k: Map<string, Kennzahlen>,
  nummer: string,
): Kennzahlen | undefined {
  const e = elemente.find((x) => x.nummer === nummer);
  return e ? k.get(e.id) : undefined;
}

