/** Planungsvorlagen (M4, N1): Phasen, Vorgänge, Meilensteine mit Dauer in AT und Vorgängern (per Nr). */
import type { Aufgabe, AufgabeArt } from './types';
import { aufArbeitstag, dauerAT, endeAusDauer, naechsterAT, neueAufgabe, vergleicheNr, wirksamesEnde } from './planung';

export interface PlanungVorlageZeile {
  nr: string;
  titel: string;
  art: Exclude<AufgabeArt, 'pendenz'>;
  /** nur vorgang, ≥ 1 */
  dauerAT?: number;
  /** Nr der Vorgänger (Ende → Start) */
  vorgaenger?: string[];
  /** Nr der Phase; fehlt → Präfix vor dem ersten Punkt */
  phase?: string;
}

export interface PlanungVorlage {
  schemaVersion: 1;
  typ: 'planung';
  /** Dateiname ohne .json, beginnt mit «planung-» */
  name: string;
  bezeichnung: string;
  beschreibung?: string;
  zeilen: PlanungVorlageZeile[];
}

const z = (nr: string, titel: string, art: PlanungVorlageZeile['art'], dauerAT?: number, ...vorgaenger: string[]): PlanungVorlageZeile => {
  const r: PlanungVorlageZeile = { nr, titel, art };
  if (dauerAT !== undefined) r.dauerAT = dauerAT;
  if (vorgaenger.length) r.vorgaenger = vorgaenger;
  return r;
};

/** N1: aktive Standardvorlage. Dauern sind Startwerte [ANNAHME]. */
export const VORLAGE_CQ_ERWEITERT: PlanungVorlage = {
  schemaVersion: 1,
  typ: 'planung',
  name: 'planung-cq-erweitert',
  bezeichnung: 'C&Q erweitert',
  beschreibung: 'Engineering → Lieferung (FAT) → Inbetriebnahme (SAT) → IQ → OQ → PQ → Übergabe; Protokolle je Stufe',
  zeilen: [
    z('1', 'Engineering', 'phase'),
    z('1.1', 'URS / Lastenheft', 'vorgang', 10),
    z('1.2', 'Risikoanalyse, DQ', 'vorgang', 10, '1.1'),
    z('1.3', 'Freigabe DQ', 'meilenstein', undefined, '1.2'),
    z('2', 'Lieferung', 'phase'),
    z('2.1', 'Fertigung Lieferant', 'vorgang', 40, '1.3'),
    z('2.2', 'FAT', 'vorgang', 3, '2.1'),
    z('2.3', 'FAT bestanden', 'meilenstein', undefined, '2.2'),
    z('2.4', 'Lieferung / Montage', 'vorgang', 10, '2.3'),
    z('3', 'Inbetriebnahme', 'phase'),
    z('3.1', 'Inbetriebnahme (Commissioning)', 'vorgang', 10, '2.4'),
    z('3.2', 'SAT', 'vorgang', 3, '3.1'),
    z('4', 'IQ', 'phase'),
    z('4.1', 'IQ-Protokoll erstellen/freigeben', 'vorgang', 5, '1.3'),
    z('4.2', 'IQ Durchführung', 'vorgang', 5, '3.2', '4.1'),
    z('4.3', 'Freigabe IQ', 'meilenstein', undefined, '4.2'),
    z('5', 'OQ', 'phase'),
    z('5.1', 'OQ-Protokoll erstellen/freigeben', 'vorgang', 5, '4.1'),
    z('5.2', 'OQ Durchführung', 'vorgang', 10, '4.3', '5.1'),
    z('5.3', 'Freigabe OQ', 'meilenstein', undefined, '5.2'),
    z('6', 'PQ', 'phase'),
    z('6.1', 'PQ-Protokoll erstellen/freigeben', 'vorgang', 5, '5.1'),
    z('6.2', 'PQ Durchführung', 'vorgang', 15, '5.3', '6.1'),
    z('6.3', 'Abschlussbericht', 'vorgang', 5, '6.2'),
    z('7', 'Übergabe', 'phase'),
    z('7.1', 'Übergabe an Betrieb', 'meilenstein', undefined, '6.3'),
  ],
};

/** M4: Basisvorlage (05-planung.md §6). */
export const VORLAGE_CQ_BASIS: PlanungVorlage = {
  schemaVersion: 1,
  typ: 'planung',
  name: 'planung-cq-basis',
  bezeichnung: 'C&Q Basis',
  beschreibung: 'Engineering → Lieferung → IQ → OQ → PQ → Übergabe',
  zeilen: [
    z('1', 'Engineering', 'phase'),
    z('1.1', 'URS / Lastenheft', 'vorgang', 10),
    z('1.2', 'Risikoanalyse, DQ', 'vorgang', 10, '1.1'),
    z('1.3', 'Freigabe DQ', 'meilenstein', undefined, '1.2'),
    z('2', 'Lieferung', 'phase'),
    z('2.1', 'Fertigung Lieferant', 'vorgang', 40, '1.3'),
    z('2.2', 'FAT', 'meilenstein', undefined, '2.1'),
    z('2.3', 'Lieferung / Montage', 'vorgang', 10, '2.2'),
    z('3', 'IQ', 'phase'),
    z('3.1', 'IQ Durchführung (inkl. SAT)', 'vorgang', 5, '2.3'),
    z('3.2', 'Freigabe IQ', 'meilenstein', undefined, '3.1'),
    z('4', 'OQ', 'phase'),
    z('4.1', 'OQ Durchführung', 'vorgang', 10, '3.2'),
    z('4.2', 'Freigabe OQ', 'meilenstein', undefined, '4.1'),
    z('5', 'PQ', 'phase'),
    z('5.1', 'PQ Durchführung', 'vorgang', 15, '4.2'),
    z('5.2', 'Abschlussbericht', 'vorgang', 5, '5.1'),
    z('6', 'Übergabe', 'phase'),
    z('6.1', 'Übergabe an Betrieb', 'meilenstein', undefined, '5.2'),
  ],
};

export const EINGEBAUTE_PLANUNGSVORLAGEN: readonly PlanungVorlage[] = [VORLAGE_CQ_ERWEITERT, VORLAGE_CQ_BASIS];

/** QA P3 B6: Obergrenze gegen fehlerhafte Dateien (≈ 8 Jahre). */
export const MAX_DAUER_AT = 2000;

export function istPlanungVorlage(x: unknown): x is PlanungVorlage {
  return !!x && typeof x === 'object' && (x as PlanungVorlage).typ === 'planung' && Array.isArray((x as PlanungVorlage).zeilen);
}

function phaseVon(zl: PlanungVorlageZeile): string | null {
  if (zl.art === 'phase') return null;
  if (zl.phase !== undefined) return zl.phase || null;
  const i = zl.nr.indexOf('.');
  return i > 0 ? zl.nr.slice(0, i) : null;
}

/** Prüft eine Vorlage; leere Liste = gültig. */
export function pruefePlanungVorlage(v: PlanungVorlage): string[] {
  const f: string[] = [];
  if (!v.bezeichnung?.trim()) f.push('Bezeichnung fehlt');
  const nrs = new Map<string, PlanungVorlageZeile>();
  for (const zl of v.zeilen) {
    if (!zl.nr?.trim() || !zl.titel?.trim()) f.push(`Zeile ohne Nr oder Titel (${zl.nr ?? '?'})`);
    if (nrs.has(zl.nr)) f.push(`Nr ${zl.nr} doppelt`);
    nrs.set(zl.nr, zl);
    if (!['phase', 'vorgang', 'meilenstein'].includes(zl.art)) f.push(`${zl.nr}: Art «${String(zl.art)}» ungültig`);
    if (zl.art === 'vorgang' && !(Number.isInteger(zl.dauerAT) && (zl.dauerAT ?? 0) >= 1)) f.push(`${zl.nr}: Dauer muss mindestens 1 AT sein`);
    else if (zl.art === 'vorgang' && zl.dauerAT! > MAX_DAUER_AT) f.push(`${zl.nr}: Dauer höchstens ${MAX_DAUER_AT} AT`);
  }
  for (const zl of v.zeilen) {
    const p = phaseVon(zl);
    if (p && nrs.get(p)?.art !== 'phase') f.push(`${zl.nr}: Phase ${p} fehlt`);
    for (const n of zl.vorgaenger ?? []) {
      const x = nrs.get(n);
      if (!x) f.push(`${zl.nr}: Vorgänger ${n} fehlt`);
      else if (x.art === 'phase' || zl.art === 'phase') f.push(`${zl.nr}: Phasen haben keine Vorgänger-Beziehung`);
    }
  }
  if (!f.length && topologisch(v.zeilen) === null) f.push('Vorgänger bilden einen Zyklus');
  return f;
}

function topologisch(zeilen: readonly PlanungVorlageZeile[]): PlanungVorlageZeile[] | null {
  const rest = new Map(zeilen.filter((x) => x.art !== 'phase').map((x) => [x.nr, x]));
  const fertig = new Set<string>();
  const r: PlanungVorlageZeile[] = [];
  while (rest.size) {
    const bereit = [...rest.values()]
      .filter((x) => (x.vorgaenger ?? []).every((n) => fertig.has(n) || !rest.has(n)))
      .sort((a, b) => vergleicheNr(a.nr, b.nr));
    if (!bereit.length) return null;
    for (const x of bereit) {
      rest.delete(x.nr);
      fertig.add(x.nr);
      r.push(x);
    }
  }
  return r;
}

/**
 * Wendet eine Vorlage ab Startdatum an (Wochenende → nächster AT).
 * Vorgang ohne Vorgänger startet am Projektstart, sonst am AT nach dem spätesten Vorgänger-Ende.
 * Meilenstein liegt auf dem spätesten Vorgänger-Ende (bzw. Start).
 */
export function vorlageAnwenden(v: PlanungVorlage, start: string, idGen: () => string, jetzt: string, testdaten = false): Aufgabe[] {
  const fehler = pruefePlanungVorlage(v);
  if (fehler.length) throw new Error(`Vorlage «${v.bezeichnung}» ungültig: ${fehler.join('; ')}`);
  const s0 = aufArbeitstag(start);
  const ids = new Map(v.zeilen.map((zl) => [zl.nr, idGen()]));
  const ende = new Map<string, string>();
  const termine = new Map<string, { start?: string; ende?: string; datum?: string }>();
  for (const zl of topologisch(v.zeilen)!) {
    const vEnde = (zl.vorgaenger ?? []).map((n) => ende.get(n)!).sort();
    const spaetest = vEnde[vEnde.length - 1];
    if (zl.art === 'vorgang') {
      const s = spaetest ? naechsterAT(spaetest) : s0;
      const e = endeAusDauer(s, zl.dauerAT!);
      termine.set(zl.nr, { start: s, ende: e });
      ende.set(zl.nr, e);
    } else {
      const d = spaetest ? aufArbeitstag(spaetest) : s0;
      termine.set(zl.nr, { datum: d });
      ende.set(zl.nr, d);
    }
  }
  return v.zeilen.map((zl) => {
    const p = phaseVon(zl);
    const felder: Partial<Aufgabe> & { id: string; nr: string; titel: string } = {
      id: ids.get(zl.nr)!,
      nr: zl.nr,
      titel: zl.titel,
      parentId: p ? ids.get(p)! : null,
      ...termine.get(zl.nr),
    };
    if (zl.vorgaenger?.length) felder.vorgaenger = zl.vorgaenger.map((n) => ids.get(n)!);
    if (testdaten) felder.testdaten = true;
    return neueAufgabe(zl.art, felder, jetzt);
  });
}

/** Spätestes Ende (Vorgang-Ende / Meilenstein-Datum) einer Vorlage ab Start – für die Vorschau. */
export function vorlageEnde(v: PlanungVorlage, start: string): string | null {
  let n = 0;
  const a = vorlageAnwenden(v, start, () => `x${n++}`, '1970-01-01T00:00:00');
  return a.map(wirksamesEnde).filter((x): x is string => !!x).sort().pop() ?? null;
}

/** Struktur der aktuellen Planung als Vorlage (ohne Pendenzen, Personen, Status, Daten). */
export function planAlsVorlage(aufgaben: readonly Aufgabe[], name: string, bezeichnung: string, beschreibung?: string): PlanungVorlage {
  const teil = aufgaben.filter((a) => a.art !== 'pendenz');
  const nrVon = new Map(teil.map((a) => [a.id, a.nr]));
  const zeilen = [...teil]
    .sort((a, b) => vergleicheNr(a.nr, b.nr))
    .map((a) => {
      const zl: PlanungVorlageZeile = { nr: a.nr, titel: a.titel, art: a.art as PlanungVorlageZeile['art'] };
      if (a.art === 'vorgang') zl.dauerAT = a.start && a.ende && a.ende >= a.start ? Math.max(1, dauerAT(a.start, a.ende)) : 1; // U1
      const vg = (a.vorgaenger ?? []).map((id) => nrVon.get(id)).filter((x): x is string => !!x);
      if (vg.length) zl.vorgaenger = vg;
      if (a.art !== 'phase') zl.phase = a.parentId ? (nrVon.get(a.parentId) ?? '') : '';
      return zl;
    });
  const v: PlanungVorlage = { schemaVersion: 1, typ: 'planung', name, bezeichnung: bezeichnung.trim(), zeilen };
  if (beschreibung?.trim()) v.beschreibung = beschreibung.trim();
  return v;
}

/** Dateiname-tauglicher Name «planung-…». */
export function vorlagenName(bezeichnung: string): string {
  const s = bezeichnung
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `planung-${s || 'eigene'}`;
}

/** Vorlage nur anwendbar, solange der Plan keine Phasen/Vorgänge/Meilensteine hat [ANNAHME]. */
export function vorlageAnwendbar(aufgaben: readonly Aufgabe[]): boolean {
  return !aufgaben.some((a) => a.art !== 'pendenz');
}
