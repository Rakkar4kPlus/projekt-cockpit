/**
 * Export-Tabellen (CSV / Excel) – reine Funktionen.
 * Beträge werden als exakter Dezimal-String in CHF geschrieben («197450.00»), nie über Float.
 */
import type { Kennzahlen } from './kennzahlen';
import { formatProzentBp, type Rp } from './money';
import { baueIndex, budgetAktuell } from './struktur';
import type { Beleg, Element, Lieferant, Person, Personalbuchung, ProtokollEintrag } from './types';
import { TYP_TEXT } from './beleg';

/** Zellwert: Text, Betrag (Rappen → CHF), Ganzzahl, Prozent (Bp) oder leer. */
export type Zelle = { t: 's'; v: string } | { t: 'chf'; rp: Rp } | { t: 'int'; v: number } | { t: 'bp'; bp: number } | null;

export interface Tabelle {
  name: string;
  spalten: string[];
  zeilen: Zelle[][];
}

const s = (v: string | undefined | null): Zelle => (v === undefined || v === null || v === '' ? null : { t: 's', v });
const chf = (rp: Rp | undefined | null): Zelle => (rp === undefined || rp === null ? null : { t: 'chf', rp });
const bp = (v: number | null | undefined): Zelle => (v === null || v === undefined ? null : { t: 'bp', bp: v });

/** Rappen → «-1234.05» (Punkt, keine Tausendertrenner – maschinenlesbar). */
export function rpDezimal(rp: Rp): string {
  if (!Number.isSafeInteger(rp)) throw new RangeError('Betrag muss Ganzzahl (Rappen) sein');
  const neg = rp < 0;
  const a = Math.abs(rp);
  return `${neg ? '-' : ''}${Math.floor(a / 100)}.${String(a % 100).padStart(2, '0')}`;
}

/** Basispunkte → Prozentzahl als Dezimal-String («87.5» für 8750 Bp) für Excel-Prozentfelder als Zahl. */
export function bpDezimal(v: number): string {
  const neg = v < 0;
  const a = Math.abs(v);
  return `${neg ? '-' : ''}${Math.floor(a / 100)}.${String(a % 100).padStart(2, '0')}`;
}

export function zelleText(z: Zelle): string {
  if (!z) return '';
  switch (z.t) {
    case 's':
      return z.v;
    case 'chf':
      return rpDezimal(z.rp);
    case 'int':
      return String(z.v);
    case 'bp':
      return bpDezimal(z.bp);
  }
}

const isoZuCh = (d: string | null | undefined) => (d ? d.split('-').reverse().join('.') : undefined);
const AMPEL: Record<string, string> = { gruen: 'grün', orange: 'orange', rot: 'rot', neutral: '–' };

export function tabelleStruktur(elemente: readonly Element[], k: Map<string, Kennzahlen>): Tabelle {
  const idx = baueIndex(elemente);
  return {
    name: 'Strukturbaum',
    spalten: ['Nummer', 'Bezeichnung', 'Ebene', 'Blatt', 'Status', 'Budget aktuell CHF', 'Originalbudget CHF', 'Vorgabe CHF', 'Abweichung CHF', 'Offeriert CHF', 'Obligo CHF', 'Ist CHF', 'Rest CHF', 'Ausschöpfung %', 'Ist-Quote %', 'Ampel'],
    zeilen: idx.reihenfolge.map((e) => {
      const kz = k.get(e.id);
      const blatt = idx.istBlatt(e.id);
      return [
        s(e.nummer),
        s(e.bezeichnung),
        { t: 'int', v: idx.ebene(e.id) },
        s(blatt ? 'ja' : 'nein'),
        s(e.status),
        chf(kz?.budget ?? (blatt ? budgetAktuell(e) : null)),
        chf(blatt ? (e.budgetOriginalRp ?? 0) : null),
        chf(kz?.vorgabe),
        chf(kz?.abweichung),
        chf(kz?.offeriert),
        chf(kz?.obligo),
        chf(kz?.ist),
        chf(kz?.rest),
        bp(kz?.ausschoepfungBp),
        bp(kz?.istQuoteBp),
        s(kz ? AMPEL[kz.ampel] : undefined),
      ];
    }),
  };
}

/** Belege: eine Zeile je Position (Split sichtbar), Kopfdaten wiederholt. */
export function tabelleBelege(belege: readonly Beleg[], elemente: readonly Element[], lieferanten: readonly Lieferant[]): Tabelle {
  const el = new Map(elemente.map((e) => [e.id, e]));
  const lf = new Map(lieferanten.map((l) => [l.id, l.name]));
  const nr = new Map(belege.map((b) => [b.id, b.belegNr]));
  const zeilen: Zelle[][] = [];
  for (const b of [...belege].sort((a, c) => a.datum.localeCompare(c.datum) || a.belegNr.localeCompare(c.belegNr))) {
    b.positionen.forEach((p, i) => {
      zeilen.push([
        s(TYP_TEXT[b.typ]),
        s(b.belegNr),
        s(lf.get(b.lieferantId) ?? b.lieferantId),
        s(isoZuCh(b.datum)),
        s(isoZuCh(b.faelligAm)),
        s(isoZuCh(b.bezahltAm)),
        s(b.waehrung),
        s(b.kursMikro != null ? `${Math.floor(b.kursMikro / 1_000_000)}.${String(b.kursMikro % 1_000_000).padStart(6, '0')}` : undefined),
        { t: 'int', v: i + 1 },
        s(el.get(p.elementId)?.nummer ?? p.elementId),
        s(el.get(p.elementId)?.bezeichnung),
        chf(p.nettoBwRp),
        chf(p.nettoChfRp),
        chf(p.bruttoChfRp),
        bp(b.mwstSatzBp),
        s(b.bestellungId ? nr.get(b.bestellungId) : undefined),
        s(b.offerteId ? nr.get(b.offerteId) : undefined),
        s(b.typ === 'bestellung' ? (b.bestellungErledigt ? 'ja' : 'nein') : undefined),
        s(b.bemerkung),
        s(b.dokument ?? undefined),
        s(b.testdaten ? 'ja' : undefined),
      ]);
    });
  }
  return {
    name: 'Belege',
    spalten: ['Typ', 'Beleg-Nr.', 'Lieferant', 'Datum', 'Fällig', 'Bezahlt', 'Währung', 'Kurs', 'Pos.', 'Element', 'Bezeichnung', 'Netto Belegwährung', 'Netto CHF', 'Brutto CHF', 'MWST %', 'Bestellung', 'Offerte', 'Bestellung erledigt', 'Bemerkung', 'PDF', 'Testdaten'],
    zeilen,
  };
}

export function tabellePersonal(buchungen: readonly Personalbuchung[], elemente: readonly Element[], personen: readonly Person[]): Tabelle {
  const el = new Map(elemente.map((e) => [e.id, e]));
  const pe = new Map(personen.map((p) => [p.id, p]));
  return {
    name: 'Personalkosten',
    spalten: ['Monat', 'Kürzel', 'Person', 'Rolle', 'Element', 'Bezeichnung', 'Pensum %', 'Sollstunden', 'Satz CHF/h', 'Betrag CHF', 'Bemerkung', 'Testdaten'],
    zeilen: [...buchungen]
      .sort((a, b) => a.monat.localeCompare(b.monat) || (pe.get(a.personId)?.kuerzel ?? '').localeCompare(pe.get(b.personId)?.kuerzel ?? ''))
      .map((b) => [
        s(`${b.monat.slice(5, 7)}.${b.monat.slice(0, 4)}`),
        s(pe.get(b.personId)?.kuerzel),
        s(pe.get(b.personId)?.name ?? b.personId),
        s(pe.get(b.personId)?.rolle),
        s(el.get(b.elementId)?.nummer ?? b.elementId),
        s(el.get(b.elementId)?.bezeichnung),
        bp(b.pensumBp),
        { t: 'chf', rp: b.sollstundenMonat }, // 1/100 h → «182.00»
        chf(b.satzRp),
        chf(b.betragRp),
        s(b.bemerkung),
        s(b.testdaten ? 'ja' : undefined),
      ]),
  };
}

export function tabelleProtokoll(eintraege: readonly ProtokollEintrag[], name = 'Protokoll'): Tabelle {
  return {
    name,
    spalten: ['Zeitstempel', 'Benutzer', 'Objekt', 'Objekt-ID', 'Aktion', 'Bestätigte Warnungen', 'Alt (JSON)', 'Neu (JSON)'],
    zeilen: [...eintraege].map((e) => [
      s(e.ts),
      s(e.benutzer),
      s(e.objekt),
      s(e.objektId),
      s(e.aktion),
      s(e.bestaetigteWarnungen?.join(' | ')),
      s(e.alt === undefined ? undefined : JSON.stringify(e.alt)),
      s(e.neu === undefined ? undefined : JSON.stringify(e.neu)),
    ]),
  };
}

/**
 * CSV für Excel (CH): Semikolon, CRLF, UTF-8 mit BOM, Dezimalpunkt.
 * Felder mit ; " CR LF werden gequotet. Führende = + - @ in Textfeldern werden mit ' entschärft (CSV-Injection).
 */
export function zuCsv(t: Tabelle): string {
  const feld = (z: Zelle): string => {
    let v = zelleText(z);
    if (z?.t === 's' && /^[=+\-@\t\r]/.test(v)) v = `'${v}`;
    return /[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  const zeilen = [t.spalten.map((x) => feld({ t: 's', v: x })), ...t.zeilen.map((r) => r.map(feld))];
  return '﻿' + zeilen.map((r) => r.join(';')).join('\r\n') + '\r\n';
}

/** Dateiname: <Projektnr>_<Name>_<YYYY-MM-DD>.<ext>, nur sichere Zeichen. */
export function exportName(projektNr: string, name: string, heuteIso: string, ext: 'csv' | 'xlsx'): string {
  const sauber = (x: string) => x.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  return `${sauber(projektNr)}_${sauber(name)}_${heuteIso}.${ext}`;
}

/** Anzeige-Hilfe für Kopfzeilen von Prozentspalten (nicht für Werte). */
export const prozentText = (v: number) => formatProzentBp(v, 2);
