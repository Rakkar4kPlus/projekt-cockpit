/**
 * Teststruktur I.12578, Grundzustand «G» (docs/konzept/03-testfaelle-buchungslogik.md).
 * Fiktive Testdaten. IDs sind sprechend: Kurzschreibweise «789.11» → id 'e-789.11'.
 */
import { inChf, mwstAusNetto, verteileProportional, type Rp } from '../money';
import { STANDARD_CONFIG, type Beleg, type BelegTyp, type Config, type Element, type Waehrung } from '../types';

export const PNR = 'I.12578';

/** Kurzschreibweise → Element-ID ('789.11' → 'e-789.11', '789' → 'e-789', '' → Wurzel). */
export const id = (kurz: string): string => (kurz === '' ? 'e-root' : `e-${kurz}`);

const oben = (kurz: string, parent: string | null, nummer: string, bez: string): Element => ({
  id: id(kurz),
  parentId: parent === null ? null : id(parent),
  nummer,
  bezeichnung: bez,
  status: 'freigegeben',
  sort: 0,
});

const blatt = (kurz: string, parent: string, nummer: string, bez: string, budgetRp: Rp): Element => ({
  ...oben(kurz, parent, nummer, bez),
  budgetOriginalRp: budgetRp,
  nachtraege: [],
});

/** Grundzustand G – jedes Mal eine frische Kopie. */
export function strukturG(): Element[] {
  return [
    { ...oben('', null, PNR, 'Testprojekt'), budgetVorgabeRp: 19745000 },
    oben('01', '', `${PNR}.01`, 'Teilprojekt'),
    oben('699', '01', `${PNR}.01.699`, 'Apparate & Maschinen'),
    blatt('699.01', '699', `${PNR}.01.699.01`, 'Apparate & Maschinen', 14500000),
    oben('788', '01', `${PNR}.01.788`, 'Externe indirekte Kosten'),
    blatt('788.10', '788', `${PNR}.01.788.10`, 'OPS (User)', 1800000),
    oben('789', '01', `${PNR}.01.789`, 'Interne indirekte Kosten'),
    blatt('789.10', '789', `${PNR}.01.789.10`, 'Engineering', 300000),
    blatt('789.11', '789', `${PNR}.01.789.11`, 'QE', 600000),
    blatt('789.12', '789', `${PNR}.01.789.12`, 'OPS (User)', 600000),
    blatt('789.13', '789', `${PNR}.01.789.13`, 'HSE', 150000),
    oben('999', '01', `${PNR}.01.999`, 'Unvorhergesehenes'),
    blatt('999.99', '999', `${PNR}.01.999.99`, 'Unvorhergesehenes', 1795000),
  ];
}

export const CFG_NETTO: Pick<Config, 'vergleichsbasis' | 'ampel'> = {
  vergleichsbasis: 'netto',
  ampel: STANDARD_CONFIG.ampel,
};
export const CFG_BRUTTO: Pick<Config, 'vergleichsbasis' | 'ampel'> = { ...CFG_NETTO, vergleichsbasis: 'brutto' };

export interface BelegSpec {
  id: string;
  typ: BelegTyp;
  /** Positionen: Element (Kurzschreibweise) + Netto in Belegwährung */
  pos: { el: string; nettoBwRp: Rp }[];
  waehrung?: Waehrung;
  kursMikro?: number;
  mwstSatzBp?: number;
  /** Beleg-Brutto in Belegwährung; Standard netto + round(netto × Satz) */
  bruttoRp?: Rp;
  bestellungId?: string;
  bestellungErledigt?: boolean;
  offerteId?: string;
  datum?: string;
  lieferantId?: string;
  belegNr?: string;
}

/**
 * Baut einen Beleg wie die Erfassung ihn speichern würde:
 * Netto/Brutto CHF auf Belegtotal umgerechnet, dann Netto CHF und Brutto CHF
 * proportional zu den Netto-Positionen verteilt (Rest → grösste Position).
 */
export function beleg(s: BelegSpec): Beleg {
  const waehrung = s.waehrung ?? 'CHF';
  const satz = s.mwstSatzBp ?? 810;
  const nettoRp = s.pos.reduce((a, p) => a + p.nettoBwRp, 0);
  const bruttoRp = s.bruttoRp ?? nettoRp + mwstAusNetto(nettoRp, satz);
  const kurs = waehrung === 'EUR' ? s.kursMikro : undefined;
  const nettoChf = inChf(nettoRp, kurs);
  const bruttoChf = inChf(bruttoRp, kurs);
  const gew = s.pos.map((p) => p.nettoBwRp);
  const nettoTeile = s.pos.length === 1 ? [nettoChf] : verteileProportional(nettoChf, gew);
  const bruttoTeile = s.pos.length === 1 ? [bruttoChf] : verteileProportional(bruttoChf, gew);
  const b: Beleg = {
    id: s.id,
    typ: s.typ,
    lieferantId: s.lieferantId ?? 'l-muster',
    belegNr: s.belegNr ?? s.id,
    datum: s.datum ?? '2026-12-01',
    waehrung,
    nettoRp,
    mwstSatzBp: satz,
    mwstRp: bruttoRp - nettoRp,
    bruttoRp,
    positionen: s.pos.map((p, i) => ({
      elementId: id(p.el),
      nettoBwRp: p.nettoBwRp,
      nettoChfRp: nettoTeile[i]!,
      bruttoChfRp: bruttoTeile[i]!,
    })),
    erfasst: '2026-12-10T09:00:00+01:00',
    geaendert: '2026-12-10T09:00:00+01:00',
    testdaten: true,
  };
  if (kurs !== undefined) b.kursMikro = kurs;
  if (s.bestellungId) b.bestellungId = s.bestellungId;
  if (s.bestellungErledigt !== undefined) b.bestellungErledigt = s.bestellungErledigt;
  if (s.offerteId) b.offerteId = s.offerteId;
  return b;
}

/** Kurzform: Rechnung CHF 8.1 % auf ein Blatt. */
export const rechnung = (bid: string, el: string, nettoRp: Rp, extra: Partial<BelegSpec> = {}): Beleg =>
  beleg({ id: bid, typ: 'rechnung', pos: [{ el, nettoBwRp: nettoRp }], ...extra });

/** Belegzähler für struktur.ts (alle Belegtypen zählen). */
export const zaehler =
  (belege: readonly Beleg[]) =>
  (elementId: string): number =>
    belege.filter((b) => b.positionen.some((p) => p.elementId === elementId)).length;
