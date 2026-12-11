/**
 * Kostenstruktur: Baum aus flacher Liste (parentId), Validierung und Strukturänderungen.
 * Alle Operationen sind rein: sie liefern eine neue Element-Liste oder werfen StrukturFehler.
 */
import type { Element, Nachtrag, Status } from './types';
import type { Rp } from './money';

export class StrukturFehler extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StrukturFehler';
  }
}

export function neueId(): string {
  return crypto.randomUUID();
}

/** Natürliche Sortierung nach Nummer (".789.10" nach ".789.9"), dann sort. */
export function vergleicheElemente(a: Element, b: Element): number {
  return (
    a.nummer.localeCompare(b.nummer, 'de-CH', { numeric: true, sensitivity: 'base' }) ||
    a.sort - b.sort
  );
}

export interface StrukturIndex {
  byId: Map<string, Element>;
  kinder: Map<string, Element[]>;
  wurzel: Element | undefined;
  istBlatt: (id: string) => boolean;
  /** Ebene: Wurzel = 0 */
  ebene: (id: string) => number;
  /** Alle Blätter im Teilbaum (inkl. id selbst, wenn Blatt) */
  blaetterUnter: (id: string) => Element[];
  /** id und alle Nachkommen */
  teilbaum: (id: string) => Element[];
  /** Tiefensuche in Anzeigereihenfolge */
  reihenfolge: Element[];
}

export function baueIndex(elemente: readonly Element[]): StrukturIndex {
  const byId = new Map<string, Element>();
  const kinder = new Map<string, Element[]>();
  for (const e of elemente) byId.set(e.id, e);
  let wurzel: Element | undefined;
  for (const e of elemente) {
    if (e.parentId === null) {
      wurzel ??= e;
      continue;
    }
    const liste = kinder.get(e.parentId) ?? [];
    liste.push(e);
    kinder.set(e.parentId, liste);
  }
  for (const liste of kinder.values()) liste.sort(vergleicheElemente);

  const istBlatt = (id: string) => (kinder.get(id)?.length ?? 0) === 0;

  const teilbaum = (id: string): Element[] => {
    const start = byId.get(id);
    if (!start) return [];
    const out: Element[] = [];
    const stack: Element[] = [start];
    const gesehen = new Set<string>();
    while (stack.length) {
      const e = stack.pop()!;
      if (gesehen.has(e.id)) continue; // Schutz gegen Zyklen in kaputten Daten
      gesehen.add(e.id);
      out.push(e);
      const k = kinder.get(e.id) ?? [];
      for (let i = k.length - 1; i >= 0; i--) stack.push(k[i]!);
    }
    return out;
  };

  const ebene = (id: string) => {
    let n = 0;
    let e = byId.get(id);
    const gesehen = new Set<string>();
    while (e && e.parentId !== null && !gesehen.has(e.id)) {
      gesehen.add(e.id);
      n++;
      e = byId.get(e.parentId);
    }
    return n;
  };

  const reihenfolge = wurzel ? teilbaum(wurzel.id) : [];
  return {
    byId,
    kinder,
    wurzel,
    istBlatt,
    ebene,
    teilbaum,
    blaetterUnter: (id) => teilbaum(id).filter((e) => istBlatt(e.id)),
    reihenfolge,
  };
}

/** Budget aktuell eines Blatts = Original + Σ Nachträge. */
export function budgetAktuell(e: Element): Rp {
  let s = e.budgetOriginalRp ?? 0;
  for (const n of e.nachtraege ?? []) s += n.betragRp;
  return s;
}

/** Fachliche Validierung (über das JSON-Schema hinaus). Liefert Fehlermeldungen. */
export function validiereStruktur(elemente: readonly Element[]): string[] {
  const fehler: string[] = [];
  const wurzeln = elemente.filter((e) => e.parentId === null);
  if (wurzeln.length !== 1) fehler.push(`Genau ein Wurzelelement erwartet, gefunden: ${wurzeln.length}`);
  const ids = new Set<string>();
  const nummern = new Map<string, number>();
  for (const e of elemente) {
    if (ids.has(e.id)) fehler.push(`Doppelte ID ${e.id}`);
    ids.add(e.id);
    const key = e.nummer.trim().toLowerCase();
    nummern.set(key, (nummern.get(key) ?? 0) + 1);
  }
  for (const [nr, anz] of nummern) if (anz > 1) fehler.push(`Nummer «${nr}» kommt ${anz}× vor`);
  for (const e of elemente) {
    if (e.parentId !== null && !ids.has(e.parentId)) fehler.push(`${e.nummer}: übergeordnetes Element fehlt`);
  }
  // Zyklen
  const byId = new Map(elemente.map((e) => [e.id, e]));
  for (const e of elemente) {
    const gesehen = new Set<string>();
    let p: Element | undefined = e;
    while (p && p.parentId !== null) {
      if (gesehen.has(p.id)) {
        fehler.push(`${e.nummer}: Zyklus in der Struktur`);
        break;
      }
      gesehen.add(p.id);
      p = byId.get(p.parentId);
    }
  }
  const idx = baueIndex(elemente);
  for (const e of elemente) {
    if (idx.istBlatt(e.id)) {
      if (budgetAktuell(e) < 0) fehler.push(`${e.nummer}: aktuelles Budget ist negativ`);
      if (e.budgetVorgabeRp !== undefined) fehler.push(`${e.nummer}: Blatt darf keine Budget-Vorgabe haben`);
    } else {
      if (e.budgetOriginalRp !== undefined || (e.nachtraege?.length ?? 0) > 0)
        fehler.push(`${e.nummer}: Budget/Nachträge nur auf Blattebene zulässig`);
    }
  }
  return fehler;
}

// ---------------------------------------------------------------- Operationen

/** Anzahl Belege je Element-ID (alle Belegtypen). */
export type BelegZaehler = (elementId: string) => number;

export interface NeuesElement {
  nummer: string;
  bezeichnung: string;
  status?: Status;
  budgetOriginalRp?: Rp;
}

function pruefeNummerFrei(elemente: readonly Element[], nummer: string, ausser?: string): void {
  const n = nummer.trim();
  if (!n) throw new StrukturFehler('Nummer darf nicht leer sein');
  const key = n.toLowerCase();
  if (elemente.some((e) => e.id !== ausser && e.nummer.trim().toLowerCase() === key))
    throw new StrukturFehler(`Nummer «${n}» existiert bereits`);
}

/**
 * Fügt ein Kind unter parentId ein.
 * Ist der Parent bisher ein Blatt, darf er keine Belege haben; sein Budget und seine
 * Nachträge werden auf das neue Kind übertragen (Budget bleibt erhalten).
 */
export function elementHinzufuegen(
  elemente: readonly Element[],
  parentId: string,
  neu: NeuesElement,
  belegeAuf: BelegZaehler,
  id: string = neueId(),
): { elemente: Element[]; id: string; budgetUebertragen: boolean } {
  const idx = baueIndex(elemente);
  const parent = idx.byId.get(parentId);
  if (!parent) throw new StrukturFehler('Übergeordnetes Element nicht gefunden');
  if (!neu.bezeichnung.trim()) throw new StrukturFehler('Bezeichnung darf nicht leer sein');
  pruefeNummerFrei(elemente, neu.nummer);
  if ((neu.budgetOriginalRp ?? 0) < 0) throw new StrukturFehler('Budget darf nicht negativ sein');

  const parentWarBlatt = idx.istBlatt(parentId);
  if (parentWarBlatt && belegeAuf(parentId) > 0)
    throw new StrukturFehler(
      `«${parent.nummer}» hat Buchungen (Belege oder Personalkosten) und muss ein Blatt bleiben. Buchungen zuerst umbuchen.`,
    );

  const uebertragen =
    parentWarBlatt && (budgetAktuell(parent) !== 0 || (parent.nachtraege?.length ?? 0) > 0);

  const kind: Element = {
    id,
    parentId,
    nummer: neu.nummer.trim(),
    bezeichnung: neu.bezeichnung.trim(),
    status: neu.status ?? parent.status,
    sort: 0,
    budgetOriginalRp: uebertragen ? (parent.budgetOriginalRp ?? 0) : (neu.budgetOriginalRp ?? 0),
    nachtraege: uebertragen ? [...(parent.nachtraege ?? [])] : [],
  };

  const out = elemente.map((e) => {
    if (e.id !== parentId || !parentWarBlatt) return e;
    const { budgetOriginalRp: _b, nachtraege: _n, ...rest } = e;
    return rest;
  });
  out.push(kind);
  return { elemente: out, id, budgetUebertragen: uebertragen };
}

export interface ElementAenderung {
  nummer?: string;
  bezeichnung?: string;
  status?: Status;
  budgetOriginalRp?: Rp;
  /** null = Vorgabe entfernen */
  budgetVorgabeRp?: Rp | null;
}

export function elementAendern(
  elemente: readonly Element[],
  id: string,
  aenderung: ElementAenderung,
): Element[] {
  const idx = baueIndex(elemente);
  const e = idx.byId.get(id);
  if (!e) throw new StrukturFehler('Element nicht gefunden');
  const blatt = idx.istBlatt(id);
  if (aenderung.nummer !== undefined) pruefeNummerFrei(elemente, aenderung.nummer, id);
  if (aenderung.bezeichnung !== undefined && !aenderung.bezeichnung.trim())
    throw new StrukturFehler('Bezeichnung darf nicht leer sein');
  if (aenderung.budgetOriginalRp !== undefined) {
    if (!blatt) throw new StrukturFehler('Budget nur auf Blattebene erfassen');
    if (aenderung.budgetOriginalRp < 0) throw new StrukturFehler('Budget darf nicht negativ sein');
    const neu = { ...e, budgetOriginalRp: aenderung.budgetOriginalRp };
    if (budgetAktuell(neu) < 0)
      throw new StrukturFehler('Aktuelles Budget (Original + Nachträge) würde negativ');
  }
  if (aenderung.budgetVorgabeRp !== undefined && aenderung.budgetVorgabeRp !== null) {
    if (blatt) throw new StrukturFehler('Budget-Vorgabe nur auf oberen Ebenen');
    if (aenderung.budgetVorgabeRp < 0) throw new StrukturFehler('Vorgabe darf nicht negativ sein');
  }
  return elemente.map((x) => {
    if (x.id !== id) return x;
    const n: Element = { ...x };
    if (aenderung.nummer !== undefined) n.nummer = aenderung.nummer.trim();
    if (aenderung.bezeichnung !== undefined) n.bezeichnung = aenderung.bezeichnung.trim();
    if (aenderung.status !== undefined) n.status = aenderung.status;
    if (aenderung.budgetOriginalRp !== undefined) n.budgetOriginalRp = aenderung.budgetOriginalRp;
    if (aenderung.budgetVorgabeRp === null) delete n.budgetVorgabeRp;
    else if (aenderung.budgetVorgabeRp !== undefined) n.budgetVorgabeRp = aenderung.budgetVorgabeRp;
    return n;
  });
}

export function nachtragHinzufuegen(
  elemente: readonly Element[],
  id: string,
  nachtrag: Omit<Nachtrag, 'id'>,
  nachtragId: string = neueId(),
): Element[] {
  const idx = baueIndex(elemente);
  const e = idx.byId.get(id);
  if (!e) throw new StrukturFehler('Element nicht gefunden');
  if (!idx.istBlatt(id)) throw new StrukturFehler('Nachträge nur auf Blattebene');
  if (!nachtrag.begruendung.trim()) throw new StrukturFehler('Begründung ist Pflicht');
  if (nachtrag.betragRp === 0) throw new StrukturFehler('Nachtrag von 0.00 ist nicht sinnvoll');
  const neu: Element = {
    ...e,
    nachtraege: [...(e.nachtraege ?? []), { ...nachtrag, begruendung: nachtrag.begruendung.trim(), id: nachtragId }],
  };
  if (budgetAktuell(neu) < 0) throw new StrukturFehler('Aktuelles Budget würde negativ');
  return elemente.map((x) => (x.id === id ? neu : x));
}

export function nachtragEntfernen(elemente: readonly Element[], id: string, nachtragId: string): Element[] {
  const e = elemente.find((x) => x.id === id);
  if (!e) throw new StrukturFehler('Element nicht gefunden');
  const neu: Element = { ...e, nachtraege: (e.nachtraege ?? []).filter((n) => n.id !== nachtragId) };
  if (budgetAktuell(neu) < 0) throw new StrukturFehler('Aktuelles Budget würde negativ');
  return elemente.map((x) => (x.id === id ? neu : x));
}

/**
 * Verschiebt id unter neuerParentId.
 * Regeln: kein Zyklus; Ziel darf kein Blatt mit Belegen sein; Wurzel nicht verschiebbar.
 * Wird das Ziel dadurch vom Blatt zum oberen Element, wird sein Budget nur übernommen,
 * wenn es 0 ist (sonst Fehler – Budget zuerst bereinigen).
 * Wird der alte Parent zum Blatt, erhält er budgetOriginalRp = 0.
 */
export function elementVerschieben(
  elemente: readonly Element[],
  id: string,
  neuerParentId: string,
  belegeAuf: BelegZaehler,
): Element[] {
  const idx = baueIndex(elemente);
  const e = idx.byId.get(id);
  const ziel = idx.byId.get(neuerParentId);
  if (!e || !ziel) throw new StrukturFehler('Element nicht gefunden');
  if (e.parentId === null) throw new StrukturFehler('Das Wurzelelement kann nicht verschoben werden');
  if (e.parentId === neuerParentId) return [...elemente];
  if (idx.teilbaum(id).some((x) => x.id === neuerParentId))
    throw new StrukturFehler('Ein Element kann nicht unter sich selbst verschoben werden');
  if (idx.istBlatt(neuerParentId)) {
    if (belegeAuf(neuerParentId) > 0)
      throw new StrukturFehler(`«${ziel.nummer}» hat Buchungen und muss ein Blatt bleiben`);
    if (budgetAktuell(ziel) !== 0 || (ziel.nachtraege?.length ?? 0) > 0)
      throw new StrukturFehler(`«${ziel.nummer}» hat ein eigenes Budget. Zuerst auf 0 setzen.`);
  }
  const alterParentId = e.parentId;
  const alterParentWirdBlatt = (idx.kinder.get(alterParentId)?.length ?? 0) === 1;

  return elemente.map((x) => {
    if (x.id === id) return { ...x, parentId: neuerParentId };
    if (x.id === neuerParentId && idx.istBlatt(neuerParentId)) {
      const { budgetOriginalRp: _b, nachtraege: _n, ...rest } = x;
      return rest;
    }
    if (x.id === alterParentId && alterParentWirdBlatt) {
      const { budgetVorgabeRp: _v, ...rest } = x;
      return { ...rest, budgetOriginalRp: 0, nachtraege: [] };
    }
    return x;
  });
}

/** Löscht id samt Teilbaum – nur wenn im Teilbaum keine Belege hängen. */
export function elementLoeschen(
  elemente: readonly Element[],
  id: string,
  belegeAuf: BelegZaehler,
): { elemente: Element[]; geloescht: Element[] } {
  const idx = baueIndex(elemente);
  const e = idx.byId.get(id);
  if (!e) throw new StrukturFehler('Element nicht gefunden');
  if (e.parentId === null) throw new StrukturFehler('Das Wurzelelement kann nicht gelöscht werden');
  const tb = idx.teilbaum(id);
  const mitBelegen = tb.filter((x) => belegeAuf(x.id) > 0);
  if (mitBelegen.length > 0)
    throw new StrukturFehler(
      `Löschen nicht möglich: Buchungen auf ${mitBelegen.map((x) => x.nummer).join(', ')}`,
    );
  const weg = new Set(tb.map((x) => x.id));
  const parentWirdBlatt = (idx.kinder.get(e.parentId)?.length ?? 0) === 1;
  const out = elemente
    .filter((x) => !weg.has(x.id))
    .map((x) => {
      if (x.id === e.parentId && parentWirdBlatt) {
        const { budgetVorgabeRp: _v, ...rest } = x;
        return { ...rest, budgetOriginalRp: 0, nachtraege: [] };
      }
      return x;
    });
  return { elemente: out, geloescht: tb };
}

const STATUS_RANG: Record<Status, number> = { freigegeben: 0, eroeffnet: 1, teco: 2, abgeschlossen: 3 };

/** K5: wirksamer Status = restriktivster Status auf dem Pfad zur Wurzel (Vererbung an Kinder). */
export function effektiverStatus(idx: Pick<StrukturIndex, 'byId'>, id: string): Status {
  let st: Status = 'freigegeben';
  const gesehen = new Set<string>();
  for (let e = idx.byId.get(id); e && !gesehen.has(e.id); e = e.parentId ? idx.byId.get(e.parentId) : undefined) {
    gesehen.add(e.id);
    const s = migriereStatus(e.status);
    if (STATUS_RANG[s] > STATUS_RANG[st]) st = s;
  }
  return st;
}

/** Datenmigration v1.0 → K5: «geplant» → «eroeffnet»; Unbekanntes → «eroeffnet». */
export function migriereStatus(s: string): Status {
  if (s === 'geplant') return 'eroeffnet';
  return s === 'eroeffnet' || s === 'freigegeben' || s === 'teco' || s === 'abgeschlossen' ? s : 'eroeffnet';
}

/** QA B1 (K5): Status eines Elements inkl. aller Unterelemente setzen (wie Freigabe in SAP, nach unten vererbt). */
export function statusVererben(elemente: readonly Element[], id: string, status: Status): Element[] {
  const ids = new Set(baueIndex(elemente).teilbaum(id).map((e) => e.id));
  return elemente.map((e) => (ids.has(e.id) && e.status !== status ? { ...e, status } : e));
}
