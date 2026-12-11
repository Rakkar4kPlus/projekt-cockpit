/** Vorlagen: Standard-Kostenstruktur und Instanziierung für neue Projekte. */
import { neueId, validiereStruktur, StrukturFehler } from './struktur';
import type { Element, Projekt, Vorlage } from './types';
import { zeitstempel } from './money';

const v = (id: string, parentId: string | null, nummer: string, bezeichnung: string): Element => ({
  id,
  parentId,
  nummer,
  bezeichnung,
  status: 'eroeffnet',
  sort: 0,
});

/** Vorlage «Standard» gemäss Briefing (Nummern relativ zur Projektnummer). */
export const STANDARD_VORLAGE: Vorlage = {
  schemaVersion: 1,
  name: 'kostenstruktur-standard',
  beschreibung: 'Standard: Apparate, externe/interne indirekte Kosten, Unvorhergesehenes',
  elemente: [
    v('v-root', null, '', 'Projekt'),
    v('v-01', 'v-root', '.01', 'Teilprojekt'),
    v('v-699', 'v-01', '.01.699', 'Apparate & Maschinen'),
    { ...v('v-699-01', 'v-699', '.01.699.01', 'Apparate & Maschinen'), budgetOriginalRp: 0, nachtraege: [] },
    v('v-788', 'v-01', '.01.788', 'Externe indirekte Kosten'),
    { ...v('v-788-10', 'v-788', '.01.788.10', 'OPS (User)'), budgetOriginalRp: 0, nachtraege: [] },
    v('v-789', 'v-01', '.01.789', 'Interne indirekte Kosten'),
    { ...v('v-789-10', 'v-789', '.01.789.10', 'Engineering'), budgetOriginalRp: 0, nachtraege: [] },
    { ...v('v-789-11', 'v-789', '.01.789.11', 'QE'), budgetOriginalRp: 0, nachtraege: [] },
    { ...v('v-789-12', 'v-789', '.01.789.12', 'OPS (User)'), budgetOriginalRp: 0, nachtraege: [] },
    { ...v('v-789-13', 'v-789', '.01.789.13', 'HSE'), budgetOriginalRp: 0, nachtraege: [] },
    v('v-999', 'v-01', '.01.999', 'Unvorhergesehenes'),
    { ...v('v-999-99', 'v-999', '.01.999.99', 'Unvorhergesehenes'), budgetOriginalRp: 0, nachtraege: [] },
  ],
};

export interface NeuesProjekt {
  projektNr: string;
  bezeichnung: string;
  beschreibung?: string;
  testdaten?: boolean;
}

/**
 * Erstellt ein Projekt aus einer Vorlage: Kopie mit neuen IDs, Nummer = Projektnummer + Suffix.
 * Die Nummern sind danach frei änderbar (Nutzer gibt sie selbst ein).
 */
export function projektAusVorlage(
  vorlage: Vorlage,
  neu: NeuesProjekt,
  idGen: () => string = neueId,
  jetzt: Date = new Date(),
): Projekt {
  const nr = neu.projektNr.trim();
  if (!nr) throw new StrukturFehler('Projektnummer ist Pflicht');
  if (!neu.bezeichnung.trim()) throw new StrukturFehler('Bezeichnung ist Pflicht');
  const idMap = new Map<string, string>();
  for (const e of vorlage.elemente) idMap.set(e.id, idGen());
  const elemente: Element[] = vorlage.elemente.map((e) => {
    const kopie: Element = {
      // JSON-Kopie statt structuredClone: Vorlagen aus dem App-Zustand sind Svelte-Proxys (Hotfix 1.0.1)
      ...(JSON.parse(JSON.stringify(e)) as Element),
      id: idMap.get(e.id)!,
      parentId: e.parentId === null ? null : (idMap.get(e.parentId) ?? null),
      nummer: nr + e.nummer,
      bezeichnung: e.parentId === null ? neu.bezeichnung.trim() : e.bezeichnung,
    };
    if (kopie.nachtraege) kopie.nachtraege = [];
    return kopie;
  });
  const fehler = validiereStruktur(elemente);
  if (fehler.length) throw new StrukturFehler(`Vorlage ungültig: ${fehler.join('; ')}`);
  const p: Projekt = {
    schemaVersion: 1,
    projektNr: nr,
    bezeichnung: neu.bezeichnung.trim(),
    status: 'eroeffnet',
    beschreibung: neu.beschreibung ?? '',
    erstellt: zeitstempel(jetzt),
    vorlage: vorlage.name,
    elemente,
  };
  if (neu.testdaten) p.testdaten = true;
  return p;
}

/** Leeres Projekt ohne Vorlage: nur Wurzel (Blatt). */
export function leeresProjekt(neu: NeuesProjekt, idGen: () => string = neueId): Projekt {
  return projektAusVorlage(
    { schemaVersion: 1, name: 'leer', elemente: [{ ...v('r', null, '', ''), budgetOriginalRp: 0, nachtraege: [] }] },
    neu,
    idGen,
  );
}

/** Speichert ein bestehendes Projekt als Vorlage (relative Nummern, Budgets 0). */
export function vorlageAusProjekt(p: Projekt, name: string, beschreibung = ''): Vorlage {
  const prefix = p.projektNr;
  return {
    schemaVersion: 1,
    name,
    beschreibung,
    elemente: p.elemente.map((e) => {
      const n: Element = {
        id: e.id,
        parentId: e.parentId,
        nummer: e.nummer.startsWith(prefix) ? e.nummer.slice(prefix.length) : e.nummer,
        bezeichnung: e.bezeichnung,
        status: 'eroeffnet',
        sort: e.sort,
      };
      if (e.budgetOriginalRp !== undefined) {
        n.budgetOriginalRp = 0;
        n.nachtraege = [];
      }
      return n;
    }),
  };
}

/** Dateiname-sicherer Ordnername für eine Projektnummer. */
export function ordnerName(projektNr: string): string {
  return projektNr.trim().replace(/[/\\:*?"<>|]/g, '-').replace(/\s+/g, '_') || 'projekt';
}
