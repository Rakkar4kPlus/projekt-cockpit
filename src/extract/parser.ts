/**
 * Belegerkennung Stufe 1: reine Textanalyse (Regex/Heuristik), ohne Browser-APIs.
 * Liefert je Feld höchstens einen Vorschlag – der Nutzer bestätigt immer (Regel 8).
 * Geld nur als Integer-Rappen (parseBetrag / money.ts), nie Float.
 */
import { mulDivRound, mwstAusNetto, parseBetrag, parseDatum, parseProzentBp, BP_100 } from '../domain/money';
import type { BelegTyp, Lieferant, Waehrung } from '../domain/types';
import type { BelegFeld, BelegVorschlag, ExtraktKontext } from './types';

const FUNDSTELLE_MAX = 60;

/**
 * Rückfall-Sätze (Bp) für die Ableitung aus Netto/MWST, wenn die Konfiguration keine liefert:
 * CH aktuell + früher, DE, AT. Konfigurierte Sätze (config.json) werden immer zuerst geprüft.
 */
const RUECKFALL_SAETZE_BP = [810, 260, 380, 770, 250, 370, 1900, 700, 2000, 1000] as const;

// ---------------------------------------------------------------- Hilfen

export function kuerze(s: string, max = FUNDSTELLE_MAX): string {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length <= max ? t : `${t.slice(0, max - 1)}…`;
}

/** Text → bereinigte Zeilen (Leerzeilen bleiben als '' erhalten, Abstände vereinheitlicht). */
export function zerlegeZeilen(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((z) => z.replace(/[\t     ]/g, ' ').replace(/ {2,}/g, ' ').trim());
}

/** Wortgrenze, die auch Umlaute kennt. */
function wort(muster: string): string {
  return String.raw`(?<![\p{L}\d])(?:${muster})(?![\p{L}])`;
}

function sammleVorschlag(
  ziel: Map<BelegFeld, BelegVorschlag>,
  v: BelegVorschlag,
): void {
  const alt = ziel.get(v.feld);
  if (!alt || v.sicherheit > alt.sicherheit) ziel.set(v.feld, v);
}

// ---------------------------------------------------------------- Belegtyp

interface TypTreffer {
  typ: BelegTyp;
  gutschrift: boolean;
  sicherheit: number;
  fundstelle: string;
}

const TYP_MUSTER: { typ: BelegTyp; re: RegExp; gutschrift?: boolean }[] = [
  {
    typ: 'rechnung',
    gutschrift: true,
    re: new RegExp(wort(String.raw`Gutschrift(?:sanzeige)?|Credit\s+Note|Note\s+de\s+crédit`), 'iu'),
  },
  {
    typ: 'rechnung',
    re: new RegExp(
      wort(String.raw`(?:Schluss|Teil|Akonto|Abschlags)?rechnung|Faktura|Invoice|Facture`),
      'iu',
    ),
  },
  {
    typ: 'offerte',
    re: new RegExp(wort(String.raw`Offerte|Angebot|Kostenvoranschlag|Quotation|Quote|Offre|Devis`), 'iu'),
  },
  {
    typ: 'bestellung',
    re: new RegExp(
      wort(String.raw`Bestellung|Bestellbestätigung|Auftragsbestätigung|Purchase\s+Order|Commande`),
      'iu',
    ),
  },
];

/** Zeilenanfänge, die auf einen Bezug (nicht den Belegtitel) hinweisen. */
const BEZUG_RE = /^(?:ihre?|unsere?|bezug|referenz|gemäss|gem\.|vgl\.|your|our|re:)\b/iu;

function erkenneTyp(zeilen: readonly string[]): TypTreffer | null {
  let titel: TypTreffer | null = null;
  let irgendwo: (TypTreffer & { zeile: number; pos: number }) | null = null;
  zeilen.forEach((zeile, i) => {
    if (zeile === '') return;
    for (const m of TYP_MUSTER) {
      const r = m.re.exec(zeile);
      if (!r) continue;
      const treffer = { typ: m.typ, gutschrift: m.gutschrift === true, fundstelle: kuerze(zeile) };
      // Titelzeile: Schlüsselwort am Zeilenanfang, kein Bezug
      if (!titel && r.index === 0 && !BEZUG_RE.test(zeile)) {
        titel = { ...treffer, sicherheit: 0.9 };
      }
      if (!irgendwo || i < irgendwo.zeile || (i === irgendwo.zeile && r.index < irgendwo.pos)) {
        irgendwo = { ...treffer, sicherheit: 0.6, zeile: i, pos: r.index };
      }
    }
  });
  if (titel) return titel;
  if (irgendwo) {
    const { typ, gutschrift, sicherheit, fundstelle } = irgendwo;
    return { typ, gutschrift, sicherheit, fundstelle };
  }
  return null;
}

// ---------------------------------------------------------------- Beleg-Nr.

type NrKategorie = BelegTyp | 'allgemein';

const NR_RE = new RegExp(
  String.raw`(?<![\p{L}])(Rechnungs?|Faktura|Gutschrifts?|Invoice|Credit\s+Note|Offerten?|Angebots?|Kostenvoranschlags?|Quotation|Quote|Bestell(?:ungs?)?|Auftragsbestätigungs?|Auftrags?|Purchase\s+Order|Order|PO|Beleg|Dokument)` +
    String.raw`\s*[-–]?\s*(?:Nr\.?|Nummer|No\.?|Number|#)(?![\p{L}])\s*[:.]?\s*([A-Z0-9][A-Z0-9\-/._]*)?`,
  'giu',
);

function nrKategorie(label: string): NrKategorie {
  const l = label.toLowerCase();
  if (/^(rechnung|faktura|gutschrift|invoice|credit)/.test(l)) return 'rechnung';
  if (/^(offert|angebot|kostenvoranschlag|quot)/.test(l)) return 'offerte';
  if (/^(bestell|auftrag|purchase|order|po)/.test(l)) return 'bestellung';
  return 'allgemein';
}

function bereinigeNr(roh: string): string | null {
  const nr = roh.replace(/[._/-]+$/, '');
  if (!/\d/.test(nr) || nr.length > 30) return null;
  return nr;
}

function erkenneBelegNr(
  zeilen: readonly string[],
  typ: BelegTyp | undefined,
): BelegVorschlag | null {
  let best: BelegVorschlag | null = null;
  zeilen.forEach((zeile, i) => {
    NR_RE.lastIndex = 0;
    for (const m of zeile.matchAll(NR_RE)) {
      const kat = nrKategorie(m[1]!);
      let sicherheit: number;
      if (kat === 'allgemein') sicherheit = 0.7;
      else if (typ === undefined) sicherheit = 0.5;
      else if (kat === typ) sicherheit = 0.85;
      else continue; // z. B. «Ihre Bestell-Nr.» auf einer Rechnung ist nicht die Beleg-Nr.
      let roh = m[2];
      let fund = zeile;
      // Wert in der nächsten Zeile (Tabellenlayout)
      if (!roh && m.index + m[0].length >= zeile.length) {
        const naechste = zeilen[i + 1] ?? '';
        const n = /^([A-Z0-9][A-Z0-9\-/._]*)/iu.exec(naechste);
        if (n) {
          roh = n[1];
          fund = `${zeile} ${naechste}`;
        }
      }
      const nr = roh ? bereinigeNr(roh) : null;
      if (!nr) continue;
      if (!best || sicherheit > best.sicherheit) {
        best = { feld: 'belegNr', wert: nr, quelle: 'muster', sicherheit, fundstelle: kuerze(fund) };
      }
    }
  });
  if (best) return best;
  // Rückfall: Titelzeile «Rechnung 2026-0815»
  const titelRe = new RegExp(
    String.raw`^(?:Rechnung|Faktura|Invoice|Gutschrift|Offerte|Angebot|Bestellung|Auftragsbestätigung)\s+([A-Z0-9][A-Z0-9\-/._]*)$`,
    'iu',
  );
  for (const zeile of zeilen) {
    const m = titelRe.exec(zeile);
    const nr = m ? bereinigeNr(m[1]!) : null;
    if (nr) return { feld: 'belegNr', wert: nr, quelle: 'muster', sicherheit: 0.6, fundstelle: kuerze(zeile) };
  }
  return null;
}

// ---------------------------------------------------------------- Datum

const MONATE: Record<string, number> = {
  januar: 1, jan: 1, january: 1, janvier: 1,
  februar: 2, feb: 2, february: 2, février: 2,
  märz: 3, maerz: 3, mär: 3, mrz: 3, march: 3, mar: 3, mars: 3,
  april: 4, apr: 4, avril: 4,
  mai: 5, may: 5,
  juni: 6, jun: 6, june: 6, juin: 6,
  juli: 7, jul: 7, july: 7, juillet: 7,
  august: 8, aug: 8, août: 8,
  september: 9, sep: 9, sept: 9, septembre: 9,
  oktober: 10, okt: 10, october: 10, oct: 10, octobre: 10,
  november: 11, nov: 11, novembre: 11,
  dezember: 12, dez: 12, december: 12, dec: 12, décembre: 12,
};

const DATUM_RE =
  /(?<![\d.])(?:(\d{4})-(\d{1,2})-(\d{1,2})|(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4}|\d{2})|(\d{1,2})\.?\s+(\p{L}{3,9})\.?\s+(\d{4}))(?![\d])/gu;

interface DatumTreffer {
  iso: string;
  index: number;
  ende: number;
}

export function findeDaten(zeile: string): DatumTreffer[] {
  const aus: DatumTreffer[] = [];
  for (const m of zeile.matchAll(DATUM_RE)) {
    let iso: string | null = null;
    if (m[1]) iso = parseDatum(`${m[1]}-${m[2]}-${m[3]}`);
    else if (m[4]) iso = parseDatum(`${m[4]}.${m[5]}.${m[6]}`);
    else if (m[7]) {
      const monat = MONATE[m[8]!.toLowerCase()];
      if (monat) iso = parseDatum(`${m[7]}.${monat}.${m[9]}`);
    }
    if (iso) aus.push({ iso, index: m.index, ende: m.index + m[0].length });
  }
  return aus;
}

/** Datum nach einem Label in der Zeile oder allein in der Folgezeile. */
function datumNachLabel(
  zeilen: readonly string[],
  re: RegExp,
): { iso: string; fund: string; zeile: number } | null {
  for (let i = 0; i < zeilen.length; i++) {
    const zeile = zeilen[i]!;
    const m = re.exec(zeile);
    if (!m) continue;
    const ende = m.index + m[0].length;
    const d = findeDaten(zeile).find((t) => t.index >= ende);
    if (d) return { iso: d.iso, fund: zeile.slice(m.index), zeile: i };
    if (zeile.slice(ende).trim().replace(/^[:.]/, '').trim() === '') {
      const naechste = zeilen[i + 1] ?? '';
      const n = findeDaten(naechste)[0];
      if (n && n.index <= 1) return { iso: n.iso, fund: `${zeile} ${naechste}`, zeile: i };
    }
  }
  return null;
}

const DATUM_LABEL_SPEZ = new RegExp(
  wort(
    String.raw`Rechnungsdatum|Fakturadatum|Faktura-Datum|Belegdatum|Offert(?:en)?datum|Angebotsdatum|Bestelldatum|Gutschriftsdatum|Ausstellungsdatum|Dokumentdatum|Invoice\s+date|Date\s+of\s+invoice`,
  ),
  'iu',
);
const DATUM_LABEL = new RegExp(wort(String.raw`Datum|Date`), 'iu');
const FAELLIG_LABEL = new RegExp(
  wort(
    String.raw`zahlbar\s+bis(?:\s+(?:spätestens|am))?|fällig\s+(?:am|bis|per)|Fälligkeit(?:sdatum)?|Zahlungstermin|Due\s+date|Payment\s+due(?:\s+date)?|Valuta`,
  ),
  'iu',
);
const KEIN_BELEGDATUM_RE =
  /fällig|zahlbar|liefer|leistung|periode|zeitraum|gültig|valid|due|bis\b|frist|termin|geburt/iu;

function erkenneDatum(zeilen: readonly string[]): BelegVorschlag | null {
  const spez = datumNachLabel(zeilen, DATUM_LABEL_SPEZ);
  if (spez) return { feld: 'datum', wert: spez.iso, quelle: 'muster', sicherheit: 0.9, fundstelle: kuerze(spez.fund) };
  const allg = datumNachLabel(zeilen, DATUM_LABEL);
  if (allg) return { feld: 'datum', wert: allg.iso, quelle: 'muster', sicherheit: 0.8, fundstelle: kuerze(allg.fund) };
  // Briefkopf «Zürich, 14. November 2026»
  for (const zeile of zeilen) {
    const d = findeDaten(zeile)[0];
    if (!d) continue;
    if (/^[\p{L} .'-]{2,40},\s*$/u.test(zeile.slice(0, d.index)) && !KEIN_BELEGDATUM_RE.test(zeile)) {
      return { feld: 'datum', wert: d.iso, quelle: 'muster', sicherheit: 0.6, fundstelle: kuerze(zeile) };
    }
  }
  // Erstes Datum ohne Fälligkeits-/Leistungsbezug
  for (const zeile of zeilen) {
    if (KEIN_BELEGDATUM_RE.test(zeile)) continue;
    const d = findeDaten(zeile)[0];
    if (d) return { feld: 'datum', wert: d.iso, quelle: 'muster', sicherheit: 0.4, fundstelle: kuerze(zeile) };
  }
  return null;
}

/** ISO-Datum + n Tage (UTC, ganzzahlig). */
export function plusTage(iso: string, tage: number): string {
  const [j, m, t] = iso.split('-').map(Number) as [number, number, number];
  const d = new Date(Date.UTC(j, m - 1, t + tage));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
}

const FRIST_RES: RegExp[] = [
  /(?<!\d)(\d{1,3})\s*Tage(?:n)?\s+(?:netto|rein|ohne\s+Abzug)/iu,
  /(?:netto|rein)\s+(\d{1,3})\s*Tage/iu,
  /(?:innert|innerhalb(?:\s+von)?|Zahlungsfrist:?|Zahlungsziel:?|Zahlungsbedingungen?:?|Zahlungskonditionen?:?|zahlbar(?:\s+innert)?)\s*(\d{1,3})\s*Tage/iu,
  /(?:net|within)\s*(\d{1,3})\s*days|(\d{1,3})\s*days\s+net/iu,
];

function erkenneFaelligkeit(zeilen: readonly string[], datumIso: string | undefined): BelegVorschlag | null {
  const direkt = datumNachLabel(zeilen, FAELLIG_LABEL);
  if (direkt) {
    return { feld: 'faelligAm', wert: direkt.iso, quelle: 'muster', sicherheit: 0.85, fundstelle: kuerze(direkt.fund) };
  }
  if (!datumIso) return null;
  for (const re of FRIST_RES) {
    for (const zeile of zeilen) {
      const m = re.exec(zeile);
      if (!m) continue;
      const tage = Number(m[1] ?? m[2]);
      if (!Number.isInteger(tage) || tage <= 0 || tage > 365) continue;
      return {
        feld: 'faelligAm',
        wert: plusTage(datumIso, tage),
        quelle: 'muster',
        sicherheit: 0.6,
        fundstelle: kuerze(zeile.slice(m.index)),
      };
    }
  }
  return null;
}

// ---------------------------------------------------------------- Beträge

const BETRAG_RE = new RegExp(
  String.raw`(?<![\d.,'’])([-−])?(` +
    String.raw`\d{1,3}(?:\.\d{3})+,(?:\d{2}|[-–—]{1,2})` + // DE 1.234,50
    '|' +
    String.raw`\d{1,3}(?:,\d{3})+\.\d{2}` + // EN 1,234.50
    '|' +
    String.raw`\d{1,3}(?:['’ ]\d{3})+(?:[.,](?:\d{2}|[-–—]{1,2}))?` + // CH 1'234.50 / 1 234.50 / 1'234.–
    '|' +
    String.raw`\d+[.,](?:\d{2}|[-–—]{1,2})` + // 1234.50 / 1234,50 / 120.–
    '|' +
    String.raw`(?<=(?:CHF|EUR|€|Fr\.)\s?)\d+` + // CHF 1500
    ')' +
    String.raw`(?![\d]|[.,'’]\d|\s?%)`,
  'gu',
);

interface BetragTreffer {
  rp: number;
  index: number;
  ende: number;
}

/** Wandelt ein Betrags-Token in Rappen um (nur Integer-Logik + parseBetrag). */
export function tokenZuRp(token: string): number | null {
  let s = token.replace(/[-–—]+$/, '00');
  if (/^\d{1,3}(?:\.\d{3})+,/.test(s)) s = s.replace(/\./g, '');
  else if (/^\d{1,3}(?:,\d{3})+\./.test(s)) s = s.replace(/,/g, '');
  return parseBetrag(s);
}

export function findeBetraege(zeile: string): BetragTreffer[] {
  const aus: BetragTreffer[] = [];
  for (const m of zeile.matchAll(BETRAG_RE)) {
    const rp = tokenZuRp(m[2]!);
    if (rp === null) continue;
    aus.push({ rp: m[1] ? -rp : rp, index: m.index, ende: m.index + m[0].length });
  }
  return aus;
}

type BetragArt = 'netto' | 'mwst' | 'brutto' | 'total';

const MWST_WORT = String.raw`(?:MWST|MwSt\.?|Mehrwertsteuer|USt\.?|Umsatzsteuer|VAT|TVA|IVA)`;
const SATZ_OPT = String.raw`(?:\d{1,2}(?:[.,]\d{1,2})?\s?%\s*)?`;

const BETRAG_LABELS: { art: BetragArt; prio: number; re: RegExp }[] = [
  { art: 'netto', prio: 3, re: new RegExp(wort(String.raw`(?:Total|Summe|Betrag)\s+(?:exkl(?:\.|usive)?|ohne|excl\.?)\s*${SATZ_OPT}${MWST_WORT}`), 'iu') },
  { art: 'netto', prio: 3, re: new RegExp(wort(String.raw`(?:exkl(?:\.|usive)?|ohne|excl\.?|excluding)\s*${SATZ_OPT}${MWST_WORT}`), 'iu') },
  { art: 'netto', prio: 3, re: new RegExp(String.raw`(?<!(?:Tage|Tagen|days)\s)` + wort(String.raw`Netto(?:betrag|summe|total)?|Total\s+netto|Summe\s+netto|Net\s+amount|Warenwert`), 'iu') },
  { art: 'netto', prio: 2, re: new RegExp(wort(String.raw`Zwischentotal|Zwischensumme|Subtotal|Sub-total`), 'iu') },
  { art: 'brutto', prio: 3, re: new RegExp(wort(String.raw`(?:Total|Summe|Betrag)\s+(?:inkl(?:\.|usive)?|incl\.?)\s*${SATZ_OPT}${MWST_WORT}`), 'iu') },
  { art: 'brutto', prio: 3, re: new RegExp(wort(String.raw`(?:inkl(?:\.|usive)?|incl\.?|including)\s*${SATZ_OPT}${MWST_WORT}`), 'iu') },
  {
    art: 'brutto',
    prio: 3,
    re: new RegExp(
      wort(
        String.raw`Rechnungsbetrag|Rechnungstotal|Gesamtbetrag|Endbetrag|Bruttobetrag|Brutto|Zahlbetrag|zu\s+zahlen(?:der\s+Betrag)?|Totalbetrag|Gesamtsumme|Offert(?:betrag|summe|total)|Angebotssumme|Bestell(?:betrag|summe|total)|Gutschrift(?:sbetrag|stotal)|Total\s+Gutschrift|Amount\s+due|Total\s+due|Grand\s+total`,
      ),
      'iu',
    ),
  },
  { art: 'brutto', prio: 2, re: new RegExp(wort(String.raw`Total\s+(?:CHF|EUR)|(?:CHF|EUR)\s+Total`), 'iu') },
  { art: 'mwst', prio: 3, re: new RegExp(wort(String.raw`(?:(?:zzgl\.?|zuzüglich|plus)\s*${SATZ_OPT})?${MWST_WORT}`), 'iu') },
  { art: 'total', prio: 1, re: new RegExp(wort(String.raw`Total|Summe|Betrag|Amount`), 'iu') },
];

/** Zeilen mit Nummern/IDs statt Beträgen. */
const KEINE_BETRAGSZEILE_RE =
  /CHE[-\s]?\d{3}|(?<![\p{L}])(?:UID|MWST[-\s.]*(?:Nr|Nummer)|USt[-\s.]*Id\p{L}*|IBAN|Konto|Referenz|Tel|Telefon)(?![\p{L}])/iu;

interface BetragKandidat {
  art: BetragArt;
  prio: number;
  rp: number;
  zeile: number;
  fund: string;
}

const NUR_BETRAG_RE = /^(?:(?:CHF|EUR|Fr\.|€)\s*)?[-−]?\s?[\d'’ .,]+(?:[-–—]{1,2})?(?:\s*(?:CHF|EUR|€))?$/u;

function sammleBetraege(zeilen: readonly string[]): BetragKandidat[] {
  const aus: BetragKandidat[] = [];
  zeilen.forEach((zeile, i) => {
    if (zeile === '' || KEINE_BETRAGSZEILE_RE.test(zeile)) return;
    // frühestes Label gewinnt; bei Gleichstand höhere Priorität, dann längerer Treffer
    let best: { art: BetragArt; prio: number; index: number; ende: number } | null = null;
    for (const l of BETRAG_LABELS) {
      const m = l.re.exec(zeile);
      if (!m) continue;
      const kand = { art: l.art, prio: l.prio, index: m.index, ende: m.index + m[0].length };
      if (
        !best ||
        kand.index < best.index ||
        (kand.index === best.index &&
          (kand.prio > best.prio || (kand.prio === best.prio && kand.ende > best.ende)))
      ) {
        best = kand;
      }
    }
    if (!best) return;
    const label = best;
    const betraege = findeBetraege(zeile).filter((b) => b.index >= label.ende);
    let betrag = betraege[betraege.length - 1];
    let fund = zeile.slice(label.index);
    if (!betrag) {
      const naechste = zeilen[i + 1] ?? '';
      if (NUR_BETRAG_RE.test(naechste)) {
        betrag = findeBetraege(naechste).pop();
        fund = `${fund} ${naechste}`;
      }
    }
    if (!betrag) return;
    aus.push({ art: label.art, prio: label.prio, rp: betrag.rp, zeile: i, fund: kuerze(fund) });
  });
  return aus;
}

/** Bester Kandidat: höchste Priorität, dann letzte Fundstelle. */
function waehle(kands: readonly BetragKandidat[], art: BetragArt): BetragKandidat | undefined {
  let best: BetragKandidat | undefined;
  for (const k of kands) {
    if (k.art !== art) continue;
    if (!best || k.prio > best.prio || (k.prio === best.prio && k.zeile >= best.zeile)) best = k;
  }
  return best;
}

const SATZ_RE = /(?<![\d.,])(\d{1,2}(?:[.,]\d{1,2})?)\s?%/u;
const MWST_WORT_RE = new RegExp(wort(MWST_WORT), 'iu');

function erkenneSatz(zeilen: readonly string[], mwstZeile: number | undefined): { bp: number; fund: string } | null {
  const reihenfolge = mwstZeile === undefined ? zeilen.map((_, i) => i) : [mwstZeile, ...zeilen.map((_, i) => i)];
  for (const i of reihenfolge) {
    const zeile = zeilen[i]!;
    if (!MWST_WORT_RE.test(zeile) || /CHE[-\s]?\d{3}|MWST[-\s.]*(?:Nr|Nummer)/iu.test(zeile)) continue;
    const m = SATZ_RE.exec(zeile);
    if (!m) continue;
    const bp = parseProzentBp(m[1]!);
    if (bp !== null && bp <= 2700) return { bp, fund: zeile };
  }
  return null;
}

function nahe(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1;
}

interface BetragsErgebnis {
  vorschlaege: BelegVorschlag[];
}

function erkenneBetraege(zeilen: readonly string[], gutschrift: boolean, saetzeBp: readonly number[]): BetragsErgebnis {
  const kands = sammleBetraege(zeilen);
  const mwstK = waehle(kands, 'mwst');
  // generisches «Total» vor der MWST-Zeile = Netto, sonst Brutto
  for (const k of kands) {
    if (k.art === 'total') k.art = mwstK && k.zeile < mwstK.zeile ? 'netto' : 'brutto';
  }
  const nettoK = waehle(kands, 'netto');
  const bruttoK = waehle(kands, 'brutto');
  const satzT = erkenneSatz(zeilen, mwstK?.zeile);

  const basis = (k: BetragKandidat | undefined): number => (!k ? 0 : k.prio >= 3 ? 0.8 : k.prio === 2 ? 0.7 : 0.55);
  const vorz = (rp: number): number => (gutschrift && rp > 0 ? -rp : rp);

  let netto = nettoK ? { rp: vorz(nettoK.rp), s: basis(nettoK), fund: nettoK.fund } : undefined;
  let mwst = mwstK ? { rp: vorz(mwstK.rp), s: 0.75, fund: mwstK.fund } : undefined;
  let brutto = bruttoK ? { rp: vorz(bruttoK.rp), s: basis(bruttoK), fund: bruttoK.fund } : undefined;
  let satz = satzT ? { bp: satzT.bp, s: 0.8, fund: kuerze(satzT.fund) } : undefined;

  // Plausibilisierung
  if (netto && mwst && brutto) {
    if (nahe(netto.rp + mwst.rp, brutto.rp)) {
      netto.s = Math.max(netto.s, 0.95);
      mwst.s = Math.max(mwst.s, 0.95);
      brutto.s = Math.max(brutto.s, 0.95);
    } else {
      netto.s = Math.min(netto.s, 0.5);
      mwst.s = Math.min(mwst.s, 0.5);
      brutto.s = Math.min(brutto.s, 0.5);
    }
  }
  // Satz aus Text gegen Netto/MWST prüfen
  if (satz && netto && mwst) {
    if (nahe(mwstAusNetto(netto.rp, satz.bp), mwst.rp)) {
      satz.s = 0.95;
      mwst.s = Math.max(mwst.s, 0.9);
    } else {
      satz.s = 0.5;
    }
  }

  // Ableitungen (quelle 'muster', niedrigere Sicherheit)
  if (netto && brutto && !mwst) {
    mwst = { rp: brutto.rp - netto.rp, s: 0.6, fund: 'berechnet: Brutto − Netto' };
  } else if (netto && mwst && !brutto) {
    brutto = { rp: netto.rp + mwst.rp, s: 0.6, fund: 'berechnet: Netto + MWST' };
  } else if (brutto && mwst && !netto) {
    netto = { rp: brutto.rp - mwst.rp, s: 0.6, fund: 'berechnet: Brutto − MWST' };
  } else if (brutto && satz && !netto && !mwst) {
    const n = mulDivRound(brutto.rp, BP_100, BP_100 + satz.bp);
    netto = { rp: n, s: 0.5, fund: 'berechnet: Brutto ÷ (1 + Satz)' };
    mwst = { rp: brutto.rp - n, s: 0.5, fund: 'berechnet: Brutto − Netto' };
  } else if (netto && satz && !brutto && !mwst) {
    const m = mwstAusNetto(netto.rp, satz.bp);
    mwst = { rp: m, s: 0.5, fund: 'berechnet: Netto × Satz' };
    brutto = { rp: netto.rp + m, s: 0.5, fund: 'berechnet: Netto + MWST' };
  }
  // Satz ableiten
  if (!satz && netto && mwst) {
    if (mwst.rp === 0) satz = { bp: 0, s: 0.6, fund: 'berechnet: MWST = 0' };
    else {
      const r = saetzeBp.find((bp) => bp > 0 && nahe(mwstAusNetto(netto!.rp, bp), mwst!.rp));
      if (r !== undefined) satz = { bp: r, s: 0.6, fund: 'berechnet: MWST ÷ Netto' };
    }
  }

  const v: BelegVorschlag[] = [];
  const push = (feld: BelegFeld, wert: number, s: number, fund: string) =>
    v.push({ feld, wert, quelle: 'muster', sicherheit: s, fundstelle: kuerze(fund) });
  if (netto) push('nettoRp', netto.rp, netto.s, netto.fund);
  if (mwst) push('mwstRp', mwst.rp, mwst.s, mwst.fund);
  if (brutto) push('bruttoRp', brutto.rp, brutto.s, brutto.fund);
  if (satz) push('mwstSatzBp', satz.bp, satz.s, satz.fund);
  return { vorschlaege: v };
}

// ---------------------------------------------------------------- Währung

function erkenneWaehrung(zeilen: readonly string[], ibans: readonly IbanTreffer[]): BelegVorschlag | null {
  let chf = 0;
  let eur = 0;
  let fundChf = '';
  let fundEur = '';
  for (const zeile of zeilen) {
    const c = (zeile.match(/(?<![\p{L}])(?:CHF|SFr\.?|Fr\.)(?![\p{L}])/gu) ?? []).length;
    const e = (zeile.match(/(?<![\p{L}])EUR(?![\p{L}])|€/gu) ?? []).length;
    if (c && !fundChf) fundChf = zeile;
    if (e && !fundEur) fundEur = zeile;
    chf += c;
    eur += e;
  }
  if (chf > 0 || eur > 0) {
    const w: Waehrung = chf >= eur ? 'CHF' : 'EUR';
    const s = chf === 0 || eur === 0 ? 0.9 : 0.6;
    return { feld: 'waehrung', wert: w, quelle: 'muster', sicherheit: s, fundstelle: kuerze(w === 'CHF' ? fundChf : fundEur) };
  }
  const iban = ibans[0];
  if (iban) {
    const w: Waehrung = iban.kompakt.startsWith('CH') || iban.kompakt.startsWith('LI') ? 'CHF' : 'EUR';
    return { feld: 'waehrung', wert: w, quelle: 'muster', sicherheit: 0.4, fundstelle: kuerze(iban.fund) };
  }
  return null;
}

// ---------------------------------------------------------------- IBAN / UID

const IBAN_LAENGE: Record<string, number> = {
  CH: 21, LI: 21, DE: 22, AT: 20, FR: 27, IT: 27, NL: 18, BE: 16, LU: 20, ES: 24, GB: 22, LT: 20, PL: 28,
};

interface IbanTreffer {
  kompakt: string;
  zeile: number;
  fund: string;
}

export function normalisiereIban(s: string): string {
  return s.replace(/\s+/g, '').toUpperCase();
}

export function formatIban(kompakt: string): string {
  return kompakt.replace(/(.{4})(?=.)/g, '$1 ');
}

/** Mod-97-Prüfung (ISO 13616), ganzzahlig in Blöcken. */
export function ibanPruefsummeOk(kompakt: string): boolean {
  const umgestellt = kompakt.slice(4) + kompakt.slice(0, 4);
  let rest = 0;
  for (const ch of umgestellt) {
    const code = ch.charCodeAt(0);
    const ziffern = code >= 65 && code <= 90 ? String(code - 55) : ch;
    for (const z of ziffern) rest = (rest * 10 + Number(z)) % 97;
  }
  return rest === 1;
}

function findeIbans(zeilen: readonly string[]): IbanTreffer[] {
  const aus: IbanTreffer[] = [];
  zeilen.forEach((zeile, i) => {
    const re = /(?<![A-Z0-9])([A-Z]{2})(\d{2})/gu;
    for (const m of zeile.matchAll(re)) {
      const laenge = IBAN_LAENGE[m[1]!];
      if (!laenge) continue;
      // Zeichen sammeln, einzelne Leerzeichen überspringen
      let kompakt = '';
      let pos = m.index;
      while (pos < zeile.length && kompakt.length < laenge) {
        const c = zeile[pos]!;
        if (/[A-Z0-9]/.test(c)) kompakt += c;
        else if (c === ' ' && zeile[pos + 1] !== ' ') {
          /* Trenner */
        } else break;
        pos++;
      }
      if (kompakt.length !== laenge) continue;
      // danach darf kein weiteres Zeichen direkt anschliessen
      if (pos < zeile.length && /[A-Z0-9]/.test(zeile[pos]!)) continue;
      if (!/^\d+$/.test(kompakt.slice(4, 9)) && m[1] !== 'GB' && m[1] !== 'NL') continue;
      if (!aus.some((a) => a.kompakt === kompakt)) aus.push({ kompakt, zeile: i, fund: zeile });
    }
  });
  return aus;
}

interface UidTreffer {
  wert: string;
  kompakt: string;
  fund: string;
}

export function normalisiereUid(s: string): string {
  return s.replace(/[^A-Za-z0-9]/g, '').toUpperCase().replace(/(MWST|TVA|IVA|VAT)$/, '');
}

function findeUids(zeilen: readonly string[]): UidTreffer[] {
  const aus: UidTreffer[] = [];
  for (const zeile of zeilen) {
    for (const m of zeile.matchAll(/(?<![A-Z0-9])CHE[-\s.]?(\d{3})[.\s]?(\d{3})[.\s]?(\d{3})(?!\d)(\s*(?:MWST|TVA|IVA|VAT))?/gu)) {
      const wert = `CHE-${m[1]}.${m[2]}.${m[3]}`;
      aus.push({ wert, kompakt: normalisiereUid(wert), fund: zeile.slice(m.index) });
    }
    for (const m of zeile.matchAll(/(?:USt[-.\s]*Id(?:Nr)?\.?|VAT\s*(?:ID|No\.?))\s*:?\s*([A-Z]{2})\s?(\d{8,12})/giu)) {
      const wert = `${m[1]!.toUpperCase()}${m[2]}`;
      aus.push({ wert, kompakt: wert, fund: zeile.slice(m.index) });
    }
  }
  return aus;
}

// ---------------------------------------------------------------- Lieferant

const EMPFAENGER_LABEL_RE =
  /^(?:An|An:|Rechnungsadresse|Rechnungsempfänger(?:in)?|Lieferadresse|Empfänger(?:in)?|Kunde|Kundin|Kundenadresse|Besteller(?:in)?|Auftraggeber(?:in)?|Bill\s+to|Ship\s+to|Sold\s+to|Zahlbar\s+durch|Zahlungspflichtige[rn]?)(?![\p{L}])\s*:?\s*(.*)$/iu;

/** Indizes der Zeilen im Empfängerblock (bis Leerzeile, max. 4 Folgezeilen). */
function empfaengerZeilen(zeilen: readonly string[]): Set<number> {
  const set = new Set<number>();
  zeilen.forEach((zeile, i) => {
    const m = EMPFAENGER_LABEL_RE.exec(zeile);
    if (!m) return;
    set.add(i);
    for (let j = i + 1; j <= i + 4 && j < zeilen.length; j++) {
      if (zeilen[j] === '') break;
      set.add(j);
    }
  });
  return set;
}

const RECHTSFORM_RE =
  /(?<![\p{L}])(?:AG|GmbH|SA|Sàrl|Sarl|S\.à\s?r\.l\.|KG|OHG|Ltd\.?|Limited|Inc\.?|LLC|SE|e\.\s?K\.|Genossenschaft|Stiftung|S\.A\.|S\.p\.A\.|B\.V\.|BV)(?![\p{L}])/u;
const KEIN_NAME_RE =
  /bank(?![\p{L}])|(?<![\p{L}])(?:Bank|IBAN|UID|MWST|USt|Tel|Telefon|Fax|Konto|Referenz)(?![\p{L}])|CHE[-\s]?\d|@|www\.|https?:/iu;

function namensSegment(zeile: string): string | null {
  const teile = zeile.split(/\s+[·•|–]\s+|\s*\|\s*|,\s+/u);
  const t = teile.find((x) => RECHTSFORM_RE.test(x));
  if (!t) return null;
  const name = t.trim();
  if (name.length < 3 || name.length > 60 || KEIN_NAME_RE.test(name)) return null;
  return name;
}

function nameAusBriefkopf(
  zeilen: readonly string[],
  empfaenger: ReadonlySet<number>,
  ibans: readonly IbanTreffer[],
): BelegVorschlag | null {
  // QR-Zahlteil: «Konto / Zahlbar an» → IBAN → Name
  for (let i = 0; i < zeilen.length; i++) {
    if (!/Zahlbar\s+an|Account\s*\/\s*Payable\s+to|Compte\s*\/\s*Payable\s+à/iu.test(zeilen[i]!)) continue;
    for (let j = i + 1; j <= i + 3 && j < zeilen.length; j++) {
      const z = zeilen[j]!;
      if (z === '' || ibans.some((b) => b.zeile === j)) continue;
      if (!/\d{4}/.test(z) || RECHTSFORM_RE.test(z)) {
        const name = namensSegment(z) ?? (z.length <= 60 && !KEIN_NAME_RE.test(z) ? z : null);
        if (name) return { feld: 'lieferantName', wert: name, quelle: 'muster', sicherheit: 0.5, fundstelle: kuerze(z) };
      }
      break;
    }
  }
  for (let i = 0; i < zeilen.length; i++) {
    if (empfaenger.has(i)) continue;
    const z = zeilen[i]!;
    if (z === '' || KEIN_NAME_RE.test(z) && !namensSegment(z)) continue;
    const name = namensSegment(z);
    if (name) {
      return { feld: 'lieferantName', wert: name, quelle: 'muster', sicherheit: i < 12 ? 0.5 : 0.4, fundstelle: kuerze(z) };
    }
  }
  return null;
}

function normText(s: string): string {
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}

function erkenneLieferant(
  zeilen: readonly string[],
  lieferanten: readonly Lieferant[],
  ibans: readonly IbanTreffer[],
  uids: readonly UidTreffer[],
  empfaenger: ReadonlySet<number>,
): BelegVorschlag | null {
  let best: BelegVorschlag | null = null;
  const nimm = (v: BelegVorschlag) => {
    if (!best || v.sicherheit > best.sicherheit) best = v;
  };
  const textOhneEmpfaenger = zeilen
    .filter((_, i) => !empfaenger.has(i))
    .map(normText)
    .join('\n');
  for (const l of lieferanten) {
    for (const ib of l.ibans ?? []) {
      const t = ibans.find((x) => x.kompakt === normalisiereIban(ib));
      if (t) nimm({ feld: 'lieferantId', wert: l.id, quelle: 'lieferant', sicherheit: 0.95, fundstelle: kuerze(`IBAN ${formatIban(t.kompakt)} → ${l.name}`) });
    }
    if (l.uid) {
      const t = uids.find((x) => x.kompakt === normalisiereUid(l.uid!));
      if (t) nimm({ feld: 'lieferantId', wert: l.id, quelle: 'lieferant', sicherheit: 0.9, fundstelle: kuerze(`${t.wert} → ${l.name}`) });
    }
    for (const sw of [l.name, ...(l.stichworte ?? [])]) {
      const n = normText(sw);
      if (n.length < 3) continue;
      const idx = textOhneEmpfaenger.indexOf(n);
      if (idx >= 0) {
        nimm({ feld: 'lieferantId', wert: l.id, quelle: 'lieferant', sicherheit: 0.7, fundstelle: kuerze(`«${sw}» → ${l.name}`) });
      }
    }
  }
  return best;
}

// ---------------------------------------------------------------- Hauptfunktion

/**
 * Analysiert den Belegtext und liefert je Feld höchstens einen Vorschlag.
 * Rein (keine Seiteneffekte, keine Browser-APIs).
 */
export function analysiereText(text: string, kontext: ExtraktKontext): BelegVorschlag[] {
  const zeilen = zerlegeZeilen(text);
  const v = new Map<BelegFeld, BelegVorschlag>();

  const typ = erkenneTyp(zeilen);
  if (typ) {
    sammleVorschlag(v, {
      feld: 'typ',
      wert: typ.typ,
      quelle: 'muster',
      sicherheit: typ.sicherheit,
      fundstelle: typ.fundstelle,
    });
  }

  const nr = erkenneBelegNr(zeilen, typ?.typ);
  if (nr) sammleVorschlag(v, nr);

  const datum = erkenneDatum(zeilen);
  if (datum) sammleVorschlag(v, datum);
  const faellig = erkenneFaelligkeit(zeilen, datum ? String(datum.wert) : undefined);
  if (faellig) sammleVorschlag(v, faellig);

  for (const b of erkenneBetraege(zeilen, typ?.gutschrift === true, [...new Set([...(kontext.mwstSaetzeBp ?? []), ...RUECKFALL_SAETZE_BP])]).vorschlaege) sammleVorschlag(v, b);

  const ibans = findeIbans(zeilen);
  const uids = findeUids(zeilen);
  const empfaenger = empfaengerZeilen(zeilen);

  const waehrung = erkenneWaehrung(zeilen, ibans);
  if (waehrung) sammleVorschlag(v, waehrung);

  const lieferant = erkenneLieferant(zeilen, kontext.lieferanten, ibans, uids, empfaenger);
  const lieferantIban = lieferant
    ? ibans.find((x) =>
        kontext.lieferanten.find((l) => l.id === lieferant.wert)?.ibans?.some((ib) => normalisiereIban(ib) === x.kompakt),
      )
    : undefined;
  const iban = lieferantIban ?? ibans.find((x) => !empfaenger.has(x.zeile)) ?? ibans[0];
  if (iban) {
    sammleVorschlag(v, {
      feld: 'iban',
      wert: formatIban(iban.kompakt),
      quelle: lieferantIban ? 'lieferant' : 'muster',
      sicherheit: ibanPruefsummeOk(iban.kompakt) ? 0.9 : 0.6,
      fundstelle: kuerze(iban.fund),
    });
  }
  const uid = uids[0];
  if (uid) sammleVorschlag(v, { feld: 'uid', wert: uid.wert, quelle: 'muster', sicherheit: 0.85, fundstelle: kuerze(uid.fund) });

  if (lieferant) sammleVorschlag(v, lieferant);
  else {
    const name = nameAusBriefkopf(zeilen, empfaenger, ibans);
    if (name) sammleVorschlag(v, name);
  }

  return [...v.values()];
}
