/**
 * Dokumentvorlagen Modul 3 (06-dokumente.md §6): Dokumenttypen, Abläufe, Soll-Regeln, Voraussetzungen.
 * Eingebaut nur allgemeine C&Q-Begriffe; firmenspezifische Angaben (Vorlagennummern, Rollen)
 * stehen ausschliesslich in lokalen Dateien vorlagen/dokumente-*.json (nie im Repo, T1).
 */
import type { DokAblauf, DokStatus, SystemImpact, SystemKomplexitaet } from './types';

export type SollSchluessel = `${SystemKomplexitaet}.${SystemImpact}` | 'projekt';
export const SOLL_SCHLUESSEL: readonly SollSchluessel[] = ['komplex.direkt', 'komplex.nichtDirekt', 'einfach.direkt', 'einfach.nichtDirekt', 'projekt'];

export interface DokVoraussetzung {
  typ: string;
  status: DokStatus;
}

export interface DokTyp {
  key: string;
  kurz: string;
  name: string;
  ablauf: DokAblauf;
  /** nur lokale Vorlage */
  vorlageNr?: string;
  /** nur lokale Vorlage: Rollen (Anzeige) */
  rollen?: { autor?: string; pruefer?: string[]; freigeber?: string };
  voraussetzungen?: DokVoraussetzung[];
}

export interface DokVorlage {
  schemaVersion: 1;
  typ: 'dokumente';
  name: string;
  bezeichnung: string;
  beschreibung?: string;
  /** Reihenfolge = Spalten der Matrix */
  typen: DokTyp[];
  soll: Partial<Record<SollSchluessel, string[]>>;
}

const STATUS_ALLE: readonly DokStatus[] = ['entwurf', 'inPruefung', 'freigegeben', 'inAusfuehrung', 'nachgenehmigung', 'abgeschlossen', 'entfaellt'];

const d = (key: string, kurz: string, name: string, voraussetzungen?: DokVoraussetzung[]): DokTyp => ({
  key,
  kurz,
  name,
  ablauf: 'dokument',
  ...(voraussetzungen ? { voraussetzungen } : {}),
});
const p = (key: string, kurz: string, name: string, voraussetzungen?: DokVoraussetzung[]): DokTyp => ({
  key,
  kurz,
  name,
  ablauf: 'protokoll',
  ...(voraussetzungen ? { voraussetzungen } : {}),
});

/** Eingebaute Vorlage «C&Q Standard (allgemein)» (06-dokumente.md §4, T3). */
export const VORLAGE_CQ_STANDARD: DokVorlage = {
  schemaVersion: 1,
  typ: 'dokumente',
  name: 'cq-standard',
  bezeichnung: 'C&Q Standard (allgemein)',
  beschreibung: 'Allgemeine C&Q-Dokumente nach Systemeinstufung (direkt / nicht direkt, komplex / einfach)',
  typen: [
    d('plan', 'Plan', 'C&Q-(Master-)Plan'),
    d('sia', 'SIA', 'System Impact Assessment'),
    d('urs', 'URS', 'User Requirement Specification'),
    d('qra', 'QRA', 'Quality Risk Assessment', [{ typ: 'urs', status: 'freigegeben' }]),
    d('dq', 'DQ', 'Design Qualification', [{ typ: 'qra', status: 'freigegeben' }]),
    p('fat', 'FAT', 'Factory Acceptance Test', [{ typ: 'dq', status: 'freigegeben' }]),
    p('sat', 'SAT', 'Site Acceptance Test', [
      { typ: 'urs', status: 'freigegeben' },
      { typ: 'dq', status: 'freigegeben' },
      { typ: 'fat', status: 'abgeschlossen' },
    ]),
    p('ioc', 'IOC', 'Installation & Operational Commissioning', [{ typ: 'sat', status: 'abgeschlossen' }]),
    d('ibr', 'IB-Ber.', 'Inbetriebnahmebericht', [{ typ: 'ioc', status: 'abgeschlossen' }]),
    p('iq', 'IQ', 'Installation Qualification', [{ typ: 'ioc', status: 'nachgenehmigung' }]),
    p('oq', 'OQ', 'Operational Qualification', [
      { typ: 'ioc', status: 'abgeschlossen' },
      { typ: 'iq', status: 'abgeschlossen' },
    ]),
    p('pq', 'PQ', 'Performance Qualification', [{ typ: 'oq', status: 'abgeschlossen' }]),
    d('qra2', 'QRA II', 'Quality Risk Assessment Stufe II', [{ typ: 'pq', status: 'abgeschlossen' }]),
    d('qr', 'QR', 'Qualifizierungsbericht', [{ typ: 'qra2', status: 'freigegeben' }]),
    d('cotsUrs', 'COTS URS', 'COTS URS/RA/DQ'),
    p('cotsTest', 'COTS Test', 'COTS Testprotokoll', [{ typ: 'cotsUrs', status: 'freigegeben' }]),
    d('cotsReport', 'COTS Rep.', 'COTS Report', [{ typ: 'cotsTest', status: 'abgeschlossen' }]),
    d('qsr', 'QSR', 'Qualification Summary Report'),
  ],
  soll: {
    projekt: ['plan', 'sia', 'qsr'],
    'komplex.direkt': ['urs', 'qra', 'dq', 'fat', 'sat', 'ioc', 'iq', 'oq', 'pq', 'qra2', 'qr'],
    'komplex.nichtDirekt': ['urs', 'sat', 'ioc', 'ibr'],
    'einfach.direkt': ['cotsUrs', 'cotsTest', 'pq', 'cotsReport'],
    'einfach.nichtDirekt': ['cotsUrs', 'cotsTest', 'cotsReport'],
  },
};

export const EINGEBAUTE_DOKVORLAGEN: readonly DokVorlage[] = [VORLAGE_CQ_STANDARD];
export const STANDARD_DOKVORLAGE = VORLAGE_CQ_STANDARD.name;

export function istDokVorlage(v: unknown): v is DokVorlage {
  return typeof v === 'object' && v !== null && (v as { typ?: unknown }).typ === 'dokumente';
}

const KEY_RE = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/;

/**
 * Prüft und bereinigt eine Dokumentvorlage (DK-16): ungültige Typen, unbekannte Voraussetzungen und
 * Soll-Einträge werden ignoriert und als Fehler gemeldet; der Rest bleibt gültig.
 * fatal = Vorlage unbrauchbar (z. B. kein Name, keine Typen).
 */
export function bereinigeDokVorlage(roh: unknown): { vorlage: DokVorlage | null; fehler: string[]; fatal: boolean } {
  const fehler: string[] = [];
  if (!istDokVorlage(roh)) return { vorlage: null, fehler: ['kein Dokumentvorlagen-Format (typ ≠ «dokumente»)'], fatal: true };
  const v = roh as unknown as Record<string, unknown>;
  if (v.schemaVersion !== 1) return { vorlage: null, fehler: [`Schema-Version ${String(v.schemaVersion)} wird nicht unterstützt`], fatal: true };
  const name = typeof v.name === 'string' ? v.name.trim() : '';
  const bezeichnung = typeof v.bezeichnung === 'string' && v.bezeichnung.trim() ? v.bezeichnung.trim() : name;
  if (!name) return { vorlage: null, fehler: ['Name fehlt'], fatal: true };
  const typen: DokTyp[] = [];
  const keys = new Set<string>();
  const rohTypen = Array.isArray(v.typen) ? (v.typen as unknown[]) : [];
  rohTypen.forEach((t, i) => {
    const x = (t ?? {}) as Record<string, unknown>;
    const key = typeof x.key === 'string' ? x.key.trim() : '';
    const nr = `Typ ${i + 1}${key ? ` «${key}»` : ''}`;
    if (!KEY_RE.test(key)) return void fehler.push(`${nr}: Schlüssel ungültig`);
    if (keys.has(key)) return void fehler.push(`${nr}: Schlüssel doppelt`);
    const kurz = typeof x.kurz === 'string' ? x.kurz.trim() : '';
    const tname = typeof x.name === 'string' ? x.name.trim() : '';
    if (!kurz || !tname) return void fehler.push(`${nr}: Kürzel oder Name fehlt`);
    if (x.ablauf !== 'dokument' && x.ablauf !== 'protokoll') return void fehler.push(`${nr}: Ablauf muss «dokument» oder «protokoll» sein`);
    keys.add(key);
    const typ: DokTyp = { key, kurz: kurz.slice(0, 16), name: tname.slice(0, 120), ablauf: x.ablauf };
    if (typeof x.vorlageNr === 'string' && x.vorlageNr.trim()) typ.vorlageNr = x.vorlageNr.trim().slice(0, 60);
    if (typeof x.rollen === 'object' && x.rollen !== null) {
      const r = x.rollen as Record<string, unknown>;
      const rollen: NonNullable<DokTyp['rollen']> = {};
      if (typeof r.autor === 'string' && r.autor.trim()) rollen.autor = r.autor.trim();
      if (Array.isArray(r.pruefer)) {
        const pr = r.pruefer.filter((s): s is string => typeof s === 'string' && !!s.trim()).map((s) => s.trim());
        if (pr.length) rollen.pruefer = pr;
      }
      if (typeof r.freigeber === 'string' && r.freigeber.trim()) rollen.freigeber = r.freigeber.trim();
      if (Object.keys(rollen).length) typ.rollen = rollen;
    }
    if (Array.isArray(x.voraussetzungen)) typ.voraussetzungen = x.voraussetzungen as DokVoraussetzung[];
    typen.push(typ);
  });
  if (!typen.length) return { vorlage: null, fehler: [...fehler, 'keine gültigen Dokumenttypen'], fatal: true };
  // Voraussetzungen erst jetzt prüfen (Verweise auf alle Typen)
  for (const t of typen) {
    if (!t.voraussetzungen) continue;
    const ok: DokVoraussetzung[] = [];
    for (const vs of t.voraussetzungen) {
      const vtyp = (vs as unknown as Record<string, unknown> | null)?.typ;
      const vstatus = (vs as unknown as Record<string, unknown> | null)?.status;
      if (typeof vtyp !== 'string' || !keys.has(vtyp)) fehler.push(`Typ «${t.key}»: Voraussetzung «${String(vtyp)}» unbekannt – ignoriert`);
      else if (vtyp === t.key) fehler.push(`Typ «${t.key}»: Voraussetzung auf sich selbst – ignoriert`);
      else if (typeof vstatus !== 'string' || !STATUS_ALLE.includes(vstatus as DokStatus) || vstatus === 'entfaellt')
        fehler.push(`Typ «${t.key}»: Status «${String(vstatus)}» der Voraussetzung ungültig – ignoriert`);
      else ok.push({ typ: vtyp, status: vstatus as DokStatus });
    }
    if (ok.length) t.voraussetzungen = ok;
    else delete t.voraussetzungen;
  }
  const soll: DokVorlage['soll'] = {};
  const rohSoll = typeof v.soll === 'object' && v.soll !== null ? (v.soll as Record<string, unknown>) : {};
  for (const [k, liste] of Object.entries(rohSoll)) {
    if (!SOLL_SCHLUESSEL.includes(k as SollSchluessel)) {
      fehler.push(`Soll «${k}»: unbekannte Einstufung – ignoriert`);
      continue;
    }
    if (!Array.isArray(liste)) {
      fehler.push(`Soll «${k}»: keine Liste – ignoriert`);
      continue;
    }
    const gut: string[] = [];
    for (const key of liste) {
      if (typeof key === 'string' && keys.has(key)) {
        if (!gut.includes(key)) gut.push(key);
      } else fehler.push(`Soll «${k}»: Typ «${String(key)}» unbekannt – ignoriert`);
    }
    soll[k as SollSchluessel] = gut;
  }
  const vorlage: DokVorlage = { schemaVersion: 1, typ: 'dokumente', name, bezeichnung, typen, soll };
  if (typeof v.beschreibung === 'string' && v.beschreibung.trim()) vorlage.beschreibung = v.beschreibung.trim();
  return { vorlage, fehler, fatal: false };
}
