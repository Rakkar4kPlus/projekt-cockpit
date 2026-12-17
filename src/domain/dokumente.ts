/**
 * Modul 3 «Dokumente» – reine Logik (06-dokumente.md): Status/Ablauf (R1–R5), Soll-Dokumente und Matrix (§4),
 * Voraussetzungen, Fortschritt, Prüfungen, Löschschutz. Keine Browser-APIs.
 */
import type { DokTyp, DokVorlage, SollSchluessel } from './dokumentVorlage';
import { faelligkeit as aufgabeFaelligkeit, istIsoDatum, tageZwischen, vergleicheNr } from './planung';
import type { Abweichung, Aufgabe, CqDokument, CqDokumente, CqSystem, DokAblauf, DokStatus, PunchPunkt } from './types';

export const LEERE_DOKUMENTE: CqDokumente = { schemaVersion: 1, systeme: [], dokumente: [], abweichungen: [], punch: [] };

// ---------------------------------------------------------------- Status und Ablauf (§3)

export const ABLAUF_STATUS: Record<DokAblauf, readonly DokStatus[]> = {
  dokument: ['entwurf', 'inPruefung', 'freigegeben'],
  protokoll: ['entwurf', 'inPruefung', 'freigegeben', 'inAusfuehrung', 'nachgenehmigung', 'abgeschlossen'],
};

const STATUS_TEXT_ALLG: Record<DokStatus, string> = {
  entwurf: 'Entwurf',
  inPruefung: 'In Prüfung',
  freigegeben: 'Freigegeben',
  inAusfuehrung: 'In Ausführung',
  nachgenehmigung: 'Nachgenehmigung',
  abgeschlossen: 'Abgeschlossen',
  entfaellt: 'Entfällt',
};

const STATUS_KURZ: Record<DokStatus, string> = {
  entwurf: 'Entw.',
  inPruefung: 'Prüf.',
  freigegeben: 'Frg.',
  inAusfuehrung: 'Ausf.',
  nachgenehmigung: 'Nachg.',
  abgeschlossen: 'Abg.',
  entfaellt: 'n/a',
};

/** Statustext; beim Protokoll heisst «In Prüfung» «Vorgenehmigung». */
export function statusText(s: DokStatus, ablauf: DokAblauf = 'dokument'): string {
  if (s === 'inPruefung' && ablauf === 'protokoll') return 'Vorgenehmigung';
  return STATUS_TEXT_ALLG[s];
}

export function statusKurz(s: DokStatus, ablauf: DokAblauf = 'dokument'): string {
  if (s === 'inPruefung' && ablauf === 'protokoll') return 'Vorg.';
  return STATUS_KURZ[s];
}

export function statusListe(ablauf: DokAblauf): readonly DokStatus[] {
  return ABLAUF_STATUS[ablauf];
}

/** Zielstatus: Dokument = Freigegeben, Protokoll = Abgeschlossen. */
export function zielStatus(ablauf: DokAblauf): DokStatus {
  const l = ABLAUF_STATUS[ablauf];
  return l[l.length - 1]!;
}

/** Erledigt = Zielstatus oder Entfällt. */
export function istErledigt(s: DokStatus, ablauf: DokAblauf): boolean {
  return s === 'entfaellt' || s === zielStatus(ablauf);
}

/** Rang im Ablauf; -1 = gehört nicht zum Ablauf. */
export function rang(s: DokStatus, ablauf: DokAblauf): number {
  return ABLAUF_STATUS[ablauf].indexOf(s);
}

export function naechsterStatus(s: DokStatus, ablauf: DokAblauf): DokStatus | null {
  const r = rang(s, ablauf);
  if (r < 0) return null;
  return ABLAUF_STATUS[ablauf][r + 1] ?? null;
}

/** R1: Anzahl übersprungener Stufen bei einem Wechsel vorwärts (0 = kein Sprung). */
export function uebersprungeneStufen(alt: DokStatus, neu: DokStatus, ablauf: DokAblauf): number {
  const a = rang(alt, ablauf);
  const n = rang(neu, ablauf);
  if (a < 0 || n < 0) return 0;
  return Math.max(0, n - a - 1);
}

/** Status setzen mit Verlaufseintrag (gleicher Status: unverändert). */
export function statusSetzen(dok: CqDokument, neu: DokStatus, heute: string, jetzt: string, entfaelltGrund?: string): CqDokument {
  if (dok.status === neu) return dok;
  const n: CqDokument = { ...dok, status: neu, geaendert: jetzt, verlauf: [...dok.verlauf, { status: neu, datum: heute, revision: dok.revision }] };
  if (neu === 'entfaellt') n.entfaelltGrund = (entfaelltGrund ?? dok.entfaelltGrund ?? '').trim();
  else delete n.entfaelltGrund;
  return n;
}

/** «01» → «02», «9» → «10», «A» → «B»; sonst unverändert (Nutzer passt an). */
export function naechsteRevision(r: string): string {
  const t = r.trim();
  if (/^\d+$/.test(t)) return String(Number(t) + 1).padStart(t.length, '0');
  if (/^[A-Y]$/.test(t)) return String.fromCharCode(t.charCodeAt(0) + 1);
  if (/^[a-y]$/.test(t)) return String.fromCharCode(t.charCodeAt(0) + 1);
  return t;
}

/** DK-15: neue Revision → Entwurf, Revision +1, Verlauf bleibt. */
export function neueRevision(dok: CqDokument, heute: string, jetzt: string): CqDokument {
  const revision = naechsteRevision(dok.revision);
  const n: CqDokument = { ...dok, revision, status: 'entwurf', geaendert: jetzt, verlauf: [...dok.verlauf, { status: 'entwurf', datum: heute, revision }] };
  delete n.entfaelltGrund;
  return n;
}

// ---------------------------------------------------------------- Vorlage / Typen

export function typVon(v: DokVorlage, key: string): DokTyp | undefined {
  return v.typen.find((t) => t.key === key);
}

/** Ablauf eines Dokuments (unbekannter Typ → «dokument»). */
export function ablaufVon(v: DokVorlage, dok: Pick<CqDokument, 'typ'>): DokAblauf {
  return typVon(v, dok.typ)?.ablauf ?? 'dokument';
}

export function sollSchluessel(s: Pick<CqSystem, 'komplexitaet' | 'impact'> | null): SollSchluessel {
  return s ? `${s.komplexitaet}.${s.impact}` : 'projekt';
}

/** Soll-Typen einer Zeile (System oder Projekt = null), in Reihenfolge der Vorlage. */
export function sollTypen(v: DokVorlage, s: CqSystem | null): string[] {
  const soll = new Set(v.soll[sollSchluessel(s)] ?? []);
  return v.typen.filter((t) => soll.has(t.key)).map((t) => t.key);
}

export function einstufungText(s: Pick<CqSystem, 'komplexitaet' | 'impact'>): string {
  return `${s.komplexitaet === 'komplex' ? 'komplex' : 'einfach'} · ${s.impact === 'direkt' ? 'direkt' : 'nicht direkt'}`;
}

// ---------------------------------------------------------------- Fälligkeit / Verzug (R4, R5)

/** R5: Fälligkeit aus verknüpfter Aufgabe, sonst eigenes Datum. Fehlt die Aufgabe: eigenes Datum. */
export function dokFaelligkeit(dok: CqDokument, aufgaben: readonly Aufgabe[]): string | null {
  if (dok.aufgabeId) {
    const a = aufgaben.find((x) => x.id === dok.aufgabeId);
    if (a) return aufgabeFaelligkeit(a);
  }
  return dok.faelligAm ?? null;
}

/** R4: überfällig in Kalendertagen (0 = nicht überfällig). */
export function dokVerzugTage(dok: CqDokument, ablauf: DokAblauf, aufgaben: readonly Aufgabe[], heute: string): number {
  if (istErledigt(dok.status, ablauf)) return 0;
  const f = dokFaelligkeit(dok, aufgaben);
  return f && f < heute ? tageZwischen(f, heute) : 0;
}

// ---------------------------------------------------------------- Abweichungen (Zählung für R2 / Matrix)

export function offeneAbweichungen(dokumentId: string, abw: readonly Abweichung[]): Abweichung[] {
  return abw.filter((a) => a.dokumentId === dokumentId && a.status !== 'geschlossen');
}

// ---------------------------------------------------------------- Voraussetzungen (R3)

export interface FehlendeVoraussetzung {
  typ: string;
  /** verlangter Status */
  status: DokStatus;
  /** aktueller Status des besten vorhandenen Dokuments; null = nicht angelegt */
  ist: DokStatus | null;
}

/** Ab wann Voraussetzungen geprüft werden: Protokoll ab «In Ausführung», Dokument ab «In Prüfung». */
export function pruefeVoraussetzungenAb(ablauf: DokAblauf): DokStatus {
  return ablauf === 'protokoll' ? 'inAusfuehrung' : 'inPruefung';
}

/** Erfüllt, wenn Status ≥ verlangter Rang oder Entfällt. */
function erfuellt(ist: DokStatus, verlangt: DokStatus, ablauf: DokAblauf): boolean {
  if (ist === 'entfaellt') return true;
  const r = rang(verlangt, ablauf);
  const zielRang = r < 0 ? ABLAUF_STATUS[ablauf].length - 1 : r; // verlangter Status existiert im Ablauf nicht → Zielstatus
  return rang(ist, ablauf) >= zielRang;
}

/**
 * R3: fehlende Voraussetzungen eines Dokuments, bezogen auf dieselbe Zeile (System bzw. Projekt).
 * statusAnnahme: für die Prüfung vor einem Wechsel (neuer Status). Eine Voraussetzung, deren Typ in der Zeile
 * weder Soll noch vorhanden ist, wird ignoriert (z. B. OQ bei einem COTS-System).
 */
export function fehlendeVoraussetzungen(
  dok: CqDokument,
  daten: CqDokumente,
  v: DokVorlage,
  statusAnnahme: DokStatus = dok.status,
): FehlendeVoraussetzung[] {
  const typ = typVon(v, dok.typ);
  if (!typ?.voraussetzungen?.length || statusAnnahme === 'entfaellt') return [];
  if (rang(statusAnnahme, typ.ablauf) < rang(pruefeVoraussetzungenAb(typ.ablauf), typ.ablauf)) return [];
  const system = dok.systemId ? (daten.systeme.find((s) => s.id === dok.systemId) ?? null) : null;
  const soll = new Set(dok.systemId && !system ? [] : sollTypen(v, system));
  const zeile = daten.dokumente.filter((x) => x.systemId === dok.systemId && x.id !== dok.id);
  const fehlend: FehlendeVoraussetzung[] = [];
  for (const vs of typ.voraussetzungen) {
    const vorh = zeile.filter((x) => x.typ === vs.typ);
    if (!vorh.length && !soll.has(vs.typ)) continue;
    const vAblauf = typVon(v, vs.typ)?.ablauf ?? 'dokument';
    if (vorh.length && vorh.every((x) => erfuellt(x.status, vs.status, vAblauf))) continue;
    // schlechtestes vorhandenes Dokument zeigen
    const ist = vorh.length ? vorh.reduce((m, x) => (rangOderZiel(x.status, vAblauf) < rangOderZiel(m.status, vAblauf) ? x : m)).status : null;
    fehlend.push({ typ: vs.typ, status: vs.status, ist });
  }
  return fehlend;
}

function rangOderZiel(s: DokStatus, ablauf: DokAblauf): number {
  return s === 'entfaellt' ? 99 : rang(s, ablauf);
}

export function voraussetzungText(f: FehlendeVoraussetzung, v: DokVorlage): string {
  const t = typVon(v, f.typ);
  const kurz = t?.kurz ?? f.typ;
  const ablauf = t?.ablauf ?? 'dokument';
  return `${kurz} «${statusText(f.status, ablauf)}» fehlt (${f.ist ? `ist: ${statusText(f.ist, ablauf)}` : 'nicht angelegt'})`;
}

// ---------------------------------------------------------------- Matrix und Fortschritt (§4)

export interface MatrixZelle {
  typ: string;
  soll: boolean;
  /** Dokumente dieses Typs in der Zeile (sortiert nach Nr.) */
  dokumente: CqDokument[];
  /** massgebender Status (schlechtester); null = keines angelegt */
  status: DokStatus | null;
  erledigt: boolean;
  verzugTage: number;
  offeneAbw: number;
  /** davon Major/Kritisch */
  offeneAbwSchwer: number;
  voraussetzungFehlt: boolean;
}

export interface MatrixZeile {
  system: CqSystem | null;
  zellen: Map<string, MatrixZelle>;
  erledigt: number;
  total: number;
  /** Zeile für Dokumente, deren System fehlt (gelöscht/unbekannt); `system` ist dann ein Platzhalter (QA B1) */
  verwaist?: boolean;
}

export interface Matrix {
  /** Spalten: Typen der Vorlage, die in einer Zeile Soll sind oder vorkommen */
  spalten: DokTyp[];
  zeilen: MatrixZeile[];
}

export function sortiereSysteme(s: readonly CqSystem[]): CqSystem[] {
  return [...s].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || vergleicheNr(a.nr, b.nr));
}

export function zelleFuer(
  v: DokVorlage,
  daten: CqDokumente,
  system: CqSystem | null,
  typKey: string,
  aufgaben: readonly Aufgabe[],
  heute: string,
): MatrixZelle {
  const sysId = system?.id ?? null;
  const ablauf = typVon(v, typKey)?.ablauf ?? 'dokument';
  const docs = daten.dokumente
    .filter((d) => d.systemId === sysId && d.typ === typKey)
    .sort((a, b) => vergleicheNr(a.nr, b.nr));
  const soll = sollTypen(v, system).includes(typKey);
  let status: DokStatus | null = null;
  for (const d of docs) if (status === null || rangOderZiel(d.status, ablauf) < rangOderZiel(status, ablauf)) status = d.status;
  let offeneAbw = 0;
  let offeneAbwSchwer = 0;
  for (const d of docs)
    for (const a of offeneAbweichungen(d.id, daten.abweichungen)) {
      offeneAbw++;
      if (a.klasse !== 'minor') offeneAbwSchwer++;
    }
  return {
    typ: typKey,
    soll,
    dokumente: docs,
    status,
    erledigt: docs.length > 0 && docs.every((d) => istErledigt(d.status, ablauf)),
    verzugTage: Math.max(0, ...docs.map((d) => dokVerzugTage(d, ablauf, aufgaben, heute))),
    offeneAbw,
    offeneAbwSchwer,
    voraussetzungFehlt: docs.some((d) => fehlendeVoraussetzungen(d, daten, v).length > 0),
  };
}

/** Fortschritt einer Zeile: je Typ (Soll ∪ vorhanden) eine Einheit; erledigt, wenn alle Dokumente erledigt (DK-01, DK-04). */
export function erstelleMatrix(v: DokVorlage, daten: CqDokumente, aufgaben: readonly Aufgabe[], heute: string): Matrix {
  const verwaist = new Set(verwaisteSystemIds(daten));
  const platzhalter = [...verwaist].map((id): CqSystem => ({ id, nr: '?', name: 'System fehlt', impact: 'nichtDirekt', komplexitaet: 'einfach', erstellt: '', geaendert: '' }));
  const zeilenSys: (CqSystem | null)[] = [null, ...sortiereSysteme(daten.systeme), ...platzhalter];
  const genutzt = new Set<string>();
  const zeilen: MatrixZeile[] = zeilenSys.map((system) => {
    const sysId = system?.id ?? null;
    const istVerwaist = sysId !== null && verwaist.has(sysId);
    const typen = new Set([...(istVerwaist ? [] : sollTypen(v, system)), ...daten.dokumente.filter((d) => d.systemId === sysId).map((d) => d.typ)]);
    const zellen = new Map<string, MatrixZelle>();
    let erledigt = 0;
    for (const t of typen) {
      genutzt.add(t);
      const z = zelleFuer(v, daten, system, t, aufgaben, heute);
      if (istVerwaist) z.soll = false;
      zellen.set(t, z);
      if (z.erledigt) erledigt++;
    }
    return { system, zellen, erledigt, total: typen.size, ...(istVerwaist ? { verwaist: true } : {}) };
  });
  // unbekannte Typen (nicht in der Vorlage) als Spalte hinten anfügen
  const spalten: DokTyp[] = v.typen.filter((t) => genutzt.has(t.key));
  for (const k of genutzt) if (!typVon(v, k)) spalten.push({ key: k, kurz: k, name: `${k} (unbekannter Typ)`, ablauf: 'dokument' });
  return { spalten, zeilen };
}

// ---------------------------------------------------------------- Neu, Bereinigen, Prüfen

export function neuesDokument(
  felder: Partial<CqDokument> & { id: string; typ: string; systemId: string | null },
  heute: string,
  jetzt: string,
): CqDokument {
  const revision = felder.revision?.trim() || '01';
  const status = felder.status ?? 'entwurf';
  return bereinigeDokument({
    nr: '',
    ...felder,
    revision,
    status,
    verlauf: felder.verlauf ?? [{ status, datum: heute, revision }],
    erstellt: jetzt,
    geaendert: jetzt,
  });
}

export function bereinigeDokument(d: CqDokument): CqDokument {
  const n: CqDokument = { ...d, nr: d.nr.trim(), revision: d.revision.trim() };
  for (const f of ['titel', 'entfaelltGrund', 'verantwortlich', 'aufgabeId', 'faelligAm', 'ablage', 'notiz'] as const) {
    const x = n[f];
    if (x === undefined) continue;
    const t = x.trim();
    if (t) n[f] = t;
    else delete n[f];
  }
  if (n.status !== 'entfaellt') delete n.entfaelltGrund;
  if (n.aufgabeId) delete n.faelligAm;
  return n;
}

export function neuesSystem(felder: Partial<CqSystem> & { id: string; nr: string; name: string }, jetzt: string): CqSystem {
  return bereinigeSystem({ impact: 'direkt', komplexitaet: 'komplex', ...felder, erstellt: jetzt, geaendert: jetzt });
}

export function bereinigeSystem(s: CqSystem): CqSystem {
  const n: CqSystem = { ...s, nr: s.nr.trim(), name: s.name.trim() };
  for (const f of ['notiz', 'elementId'] as const) {
    const x = n[f];
    if (x === undefined) continue;
    const t = x.trim();
    if (t) n[f] = t;
    else delete n[f];
  }
  if (!n.gamp) delete n.gamp;
  if (!n.part11) delete n.part11;
  return n;
}

export interface Pruefung {
  fehler: string[];
  warnungen: string[];
}

export function pruefeSystem(s: CqSystem, alle: readonly CqSystem[]): Pruefung {
  const fehler: string[] = [];
  if (!s.nr.trim()) fehler.push('System-ID fehlt');
  else if (alle.some((x) => x.id !== s.id && x.nr.trim().toLowerCase() === s.nr.trim().toLowerCase())) fehler.push(`System-ID «${s.nr.trim()}» existiert bereits`);
  if (!s.name.trim()) fehler.push('Name fehlt');
  if (s.impact !== 'direkt' && s.impact !== 'nichtDirekt') fehler.push('Einstufung direkt / nicht direkt fehlt');
  if (s.komplexitaet !== 'komplex' && s.komplexitaet !== 'einfach') fehler.push('Einstufung komplex / einfach fehlt');
  return { fehler, warnungen: [] };
}

export interface DokPruefKontext {
  vorlage: DokVorlage;
  daten: CqDokumente;
  /** Dokument vor der Änderung (für R1/R2); undefined = neu */
  alt?: CqDokument;
}

/** Prüft ein Dokument vor dem Speichern: Fehler blockieren, Warnungen werden einmal bestätigt (G1). */
export function pruefeDokument(d: CqDokument, k: DokPruefKontext): Pruefung {
  const fehler: string[] = [];
  const warnungen: string[] = [];
  const typ = typVon(k.vorlage, d.typ);
  if (!typ) fehler.push(`Dokumenttyp «${d.typ}» ist in der Vorlage nicht bekannt`);
  const ablauf = typ?.ablauf ?? 'dokument';
  if (d.systemId !== null && !k.daten.systeme.some((s) => s.id === d.systemId)) fehler.push('System nicht gefunden');
  if (!d.revision.trim()) fehler.push('Revision fehlt');
  if (d.status !== 'entfaellt' && rang(d.status, ablauf) < 0) fehler.push(`Status «${statusText(d.status, ablauf)}» gibt es beim Ablauf «${ablauf}» nicht`);
  if (d.status === 'entfaellt' && !d.entfaelltGrund?.trim()) fehler.push('Begründung nötig, wenn das Dokument entfällt'); // DK-03
  if (d.faelligAm && !istIsoDatum(d.faelligAm)) fehler.push('Fälligkeit ist kein gültiges Datum');
  if (d.ablage && d.ablage.length > 1000) fehler.push('Ablage-Verweis zu lang (max. 1000 Zeichen)');
  const nr = d.nr.trim().toLowerCase();
  if (nr && k.daten.dokumente.some((x) => x.id !== d.id && x.nr.trim().toLowerCase() === nr)) warnungen.push(`Dokumentnummer «${d.nr.trim()}» kommt im Projekt bereits vor`);
  const altStatus = k.alt?.status;
  if (altStatus && altStatus !== d.status) {
    const sprung = uebersprungeneStufen(altStatus, d.status, ablauf); // R1
    if (sprung > 0) warnungen.push(`Statuswechsel überspringt ${sprung} Stufe${sprung === 1 ? '' : 'n'} (${statusText(altStatus, ablauf)} → ${statusText(d.status, ablauf)})`);
  }
  if (d.status === zielStatus(ablauf) && altStatus !== d.status) {
    const offen = offeneAbweichungen(d.id, k.daten.abweichungen).length; // R2
    if (offen) warnungen.push(`${offen} offene Abweichung${offen === 1 ? '' : 'en'} am Dokument`);
  }
  if (typ && altStatus !== d.status) {
    for (const f of fehlendeVoraussetzungen(d, k.daten, k.vorlage)) warnungen.push(`Voraussetzung: ${voraussetzungText(f, k.vorlage)}`); // R3
  }
  return { fehler, warnungen };
}

// ---------------------------------------------------------------- Löschschutz (§2)

export function systemLoeschbar(id: string, daten: CqDokumente): { ok: boolean; grund?: string } {
  const n = daten.dokumente.filter((d) => d.systemId === id).length;
  if (n) return { ok: false, grund: `System hat ${n} Dokument${n === 1 ? '' : 'e'} – zuerst die Dokumente löschen` };
  const p = (daten.punch ?? []).filter((x) => x.systemId === id).length;
  return p ? { ok: false, grund: `System hat ${p} Punchpunkt${p === 1 ? '' : 'e'} – zuerst dort das System entfernen oder die Punchpunkte löschen` } : { ok: true };
}

export function dokumentLoeschbar(id: string, daten: CqDokumente): { ok: boolean; grund?: string } {
  const n = daten.abweichungen.filter((a) => a.dokumentId === id).length;
  return n ? { ok: false, grund: `Dokument hat ${n} Abweichung${n === 1 ? '' : 'en'} – zuerst die Abweichungen löschen` } : { ok: true };
}

/** Dokumente, deren Fälligkeit an einer Aufgabe hängt (Löschschutz Planung). */
export function dokumenteAnAufgabe(aufgabeId: string, daten: CqDokumente): CqDokument[] {
  return daten.dokumente.filter((d) => d.aufgabeId === aufgabeId);
}

/** Bezug auf eine gelöschte Aufgabe entfernen: Fälligkeit bleibt als festes Datum erhalten. */
export function aufgabeBezugEntfernen(aufgabe: Aufgabe, daten: CqDokumente, jetzt: string): CqDokumente {
  const f = aufgabeFaelligkeit(aufgabe);
  return {
    ...daten,
    dokumente: daten.dokumente.map((d) => {
      if (d.aufgabeId !== aufgabe.id) return d;
      const n: CqDokument = { ...d, geaendert: jetzt };
      delete n.aufgabeId;
      if (f) n.faelligAm = f;
      return n;
    }),
  };
}

/** Feldweiser Unterschied für das Protokoll (ohne «geaendert»). */
export function feldDiff<T extends object>(alt: T, neu: T): { alt: Partial<T>; neu: Partial<T> } {
  const a: Record<string, unknown> = {};
  const n: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(alt), ...Object.keys(neu)])) {
    if (key === 'geaendert' || key === 'verlauf') continue;
    const x = (alt as Record<string, unknown>)[key];
    const y = (neu as Record<string, unknown>)[key];
    if (JSON.stringify(x) !== JSON.stringify(y)) {
      a[key] = x;
      n[key] = y;
    }
  }
  return { alt: a as Partial<T>, neu: n as Partial<T> };
}

/** Lesbarer Name eines Dokuments: Nr. oder «<Kürzel> <System-Nr>». */
export function dokumentName(d: CqDokument, v: DokVorlage, systeme: readonly CqSystem[]): string {
  if (d.nr) return d.nr;
  const kurz = typVon(v, d.typ)?.kurz ?? d.typ;
  const s = d.systemId ? systeme.find((x) => x.id === d.systemId) : null;
  return `${kurz} ${s ? s.nr : d.systemId ? '(System fehlt)' : 'Projekt'}`;
}

/**
 * Lädt eine dokumente.json nachsichtig (QA B2/B3): fehlende Listen → leer, fehlende Pflichtfelder
 * werden ergänzt. Strukturfehler (Feld keine Liste, Eintrag ohne ID) landen in `fehler` – das Modul
 * ist dann schreibgeschützt, damit beim Speichern nichts verloren geht; der Rest des Projekts lädt.
 */
export function ladeCqDatei(roh: unknown): { cq: CqDokumente; fehler: string[] } {
  const fehler: string[] = [];
  const x = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>;
  if (!roh || typeof roh !== 'object') fehler.push('kein Objekt');
  const liste = (k: 'systeme' | 'dokumente' | 'abweichungen' | 'punch'): Record<string, unknown>[] => {
    const v = x[k];
    if (v === undefined) return [];
    if (!Array.isArray(v)) {
      fehler.push(`Feld «${k}» ist keine Liste`);
      return [];
    }
    const ok = v.filter((e): e is Record<string, unknown> => !!e && typeof e === 'object' && typeof (e as { id?: unknown }).id === 'string');
    if (ok.length < v.length) fehler.push(`«${k}»: ${v.length - ok.length} Eintrag/Einträge ohne ID`);
    return ok;
  };
  const text = (v: unknown, std = ''): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : std);
  const systeme = liste('systeme').map((s) => ({ ...s, nr: text(s.nr, '?'), name: text(s.name), erstellt: text(s.erstellt), geaendert: text(s.geaendert) }) as unknown as CqSystem);
  const dokumente = liste('dokumente').map((d) => {
    const revision = text(d.revision, '01');
    const status = text(d.status, 'entwurf') as DokStatus;
    return {
      ...d,
      typ: text(d.typ, '?'),
      nr: text(d.nr),
      systemId: typeof d.systemId === 'string' ? d.systemId : null,
      revision,
      status,
      verlauf: Array.isArray(d.verlauf) ? d.verlauf.filter((v) => !!v && typeof v === 'object') : [],
      erstellt: text(d.erstellt),
      geaendert: text(d.geaendert),
    } as unknown as CqDokument;
  });
  // QA D3 B3: Abweichungen ebenso nachsichtig ergänzen (unbekannte Klasse/Status → Standard)
  const KLASSEN = ['minor', 'major', 'kritisch'];
  const STATI = ['offen', 'inBearbeitung', 'zurGenehmigung', 'geschlossen'];
  const abweichungen = liste('abweichungen').map((a) => {
    const klasse = KLASSEN.includes(a.klasse as string) ? a.klasse : 'major';
    return {
      ...a,
      nr: text(a.nr, '?'),
      titel: text(a.titel),
      dokumentId: text(a.dokumentId),
      klasse,
      status: STATI.includes(a.status as string) ? a.status : 'offen',
      retest: typeof a.retest === 'boolean' ? a.retest : klasse === 'major',
      erfasstAm: text(a.erfasstAm),
      erstellt: text(a.erstellt),
      geaendert: text(a.geaendert),
    } as unknown as Abweichung;
  });
  // S3: Punchliste – Art/Status/Texte prüfen; Unbekanntes macht das Modul schreibgeschützt (nichts geht verloren)
  const ARTEN = ['aktion', 'frage', 'information'];
  const PSTATI = ['offen', 'inArbeit', 'erledigt'];
  const punch = liste('punch').map((p) => {
    const wo = `Punchpunkt «${text(p.nr, '?')}»`;
    if (!ARTEN.includes(p.art as string)) fehler.push(`${wo}: Art «${String(p.art)}» unbekannt`);
    if (p.status !== undefined && !PSTATI.includes(p.status as string)) fehler.push(`${wo}: Status «${String(p.status)}» unbekannt`);
    for (const k of ['systemId', 'ort', 'verantwortlich', 'lieferantId', 'faelligAm', 'quelle', 'verweis', 'antwort', 'notiz', 'erledigtAm'])
      if (p[k] !== undefined && typeof p[k] !== 'string') fehler.push(`${wo}: «${k}» ist kein Text`);
    // QA S3 B4: echte Datumsprüfung
    for (const k of ['faelligAm', 'erledigtAm', 'erfasstAm']) if (typeof p[k] === 'string' && p[k] && !istIsoDatum(p[k])) fehler.push(`${wo}: «${k}» ist kein gültiges Datum`);
    if (p.erfasstAm !== undefined && typeof p.erfasstAm !== 'string') fehler.push(`${wo}: «erfasstAm» ist kein Text`);
    return {
      ...p,
      nr: text(p.nr, '?'),
      titel: text(p.titel),
      art: ARTEN.includes(p.art as string) ? p.art : 'aktion',
      status: PSTATI.includes(p.status as string) ? p.status : 'offen',
      erfasstAm: text(p.erfasstAm),
      erstellt: text(p.erstellt),
      geaendert: text(p.geaendert),
    } as unknown as PunchPunkt;
  });
  return { cq: { ...(x as object), schemaVersion: 1, systeme, dokumente, abweichungen, punch } as CqDokumente, fehler };
}

/** IDs von Systemen, auf die Dokumente zeigen, die es aber nicht (mehr) gibt (QA B1). */
export function verwaisteSystemIds(daten: CqDokumente): string[] {
  const ids = new Set(daten.systeme.map((s) => s.id));
  return [...new Set(daten.dokumente.map((d) => d.systemId).filter((id): id is string => id !== null && !ids.has(id)))];
}

/** Anzahl überfälliger Dokumente eines Projekts (Seitenleiste/Cockpit). */
export function anzahlDokUeberfaellig(pd: { cq: CqDokumente; planung: { aufgaben: readonly Aufgabe[] } }, v: DokVorlage, heute: string): number {
  return pd.cq.dokumente.filter((d) => dokVerzugTage(d, ablaufVon(v, d), pd.planung.aufgaben, heute) > 0).length;
}
