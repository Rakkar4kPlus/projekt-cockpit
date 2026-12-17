// Modul «Sitzungen» (Jour fixe): Schreibaktionen der Oberfläche. Logik in src/domain/sitzungen.ts.
// Reihenfolge bei Pendenzen (wie A3/RR5): planung.json (mit Protokoll) → sitzungen.json.
import { app } from './app.svelte';
import type { ProjektDaten } from '../storage/repository';
import type { Aufgabe, ProtokollEintrag, Sitzung, Sitzungen } from '../domain/types';
import { heuteIso, zeitstempel } from '../domain/money';
import { neueId } from '../domain/struktur';
import { feldDiff } from '../domain/dokumente';
import { aufgabeDiff } from '../domain/planung';
import { bereinigeSitzung, folgeSitzung, pendenzAenderungen, pendenzAusPunkt, pendenzVerweisEntfernen, sitzungenAnPendenz, sitzungsArten } from '../domain/sitzungen';

type Eintrag = Omit<ProtokollEintrag, 'ts' | 'benutzer'>;

/** Angaben zu einer neuen Pendenz (je Punkt-ID) bzw. Änderungen an bestehenden Pendenzen (je Aufgabe-ID). */
export interface PendenzFelder {
  verantwortlich?: string;
  faelligAm?: string;
}
export interface PendenzAenderung extends PendenzFelder {
  erledigt?: boolean;
}

function aktuellPd(pd: ProjektDaten): ProjektDaten {
  return app.stand?.projekte.find((p) => p.ordner === pd.ordner) ?? pd;
}

export function arten() {
  return sitzungsArten(app.stand?.config);
}

/**
 * Sitzung speichern. Neue Pendenz-Punkte erzeugen eine Pendenz in der Planung (Quelle = Sitzung),
 * Änderungen an Pendenzen (erledigt, Termin, verantwortlich) werden in der Planung nachgeführt.
 * Gibt die gespeicherte Sitzung zurück (mit Pendenz-Verweisen) oder null.
 */
export async function sitzungSpeichern(
  pd: ProjektDaten,
  roh: Sitzung,
  neuePendenzen: ReadonlyMap<string, PendenzFelder> = new Map(),
  aenderungen: ReadonlyMap<string, PendenzAenderung> = new Map(),
  /** QA S2 B1: erzeugte Pendenzen (Punkt-ID → Aufgabe-ID), sobald planung.json geschrieben ist – auch wenn sitzungen.json danach scheitert */
  zuordnung?: (m: ReadonlyMap<string, string>) => void,
): Promise<Sitzung | null> {
  let akt = aktuellPd(pd);
  if (akt.sitzungenFehler) {
    app.melde('fehler', 'sitzungen.json ist fehlerhaft – Sitzungen sind schreibgeschützt. Datei korrigieren und neu laden.');
    return null;
  }
  const jetzt = zeitstempel();
  const heute = heuteIso();
  let s = bereinigeSitzung({ ...roh }, heute);
  // 1. Pendenzen erzeugen (Punkte vom Typ Pendenz ohne gültigen Verweis)
  const ids = new Set(akt.planung.aufgaben.map((a) => a.id));
  // Punkte, die schon gespeichert als Pendenz ohne Verweis bestehen (Pendenz in der Planung gelöscht), nicht neu anlegen
  const altPunkte = new Map((akt.sitzungen.sitzungen.find((x) => x.id === s.id)?.punkte ?? []).map((p) => [p.id, p]));
  let aufgaben: Aufgabe[] = [...akt.planung.aufgaben];
  const eintraegePlanung: Eintrag[] = [];
  const erzeugt: string[] = [];
  const neu = new Map<string, string>();
  s = {
    ...s,
    punkte: s.punkte.map((p) => {
      if (p.typ !== 'pendenz' || (p.pendenzId && ids.has(p.pendenzId))) return p;
      // QA S2 B6: unbekannter Verweis (Pendenz gelöscht) oder gespeicherter Punkt ohne Verweis → nicht neu anlegen
      if (p.pendenzId || verwaist(altPunkte.get(p.id))) return p;
      const a = pendenzAusPunkt(s, p, neuePendenzen.get(p.id) ?? {}, { aufgaben, id: neueId(), jetzt });
      aufgaben = [...aufgaben, a];
      eintraegePlanung.push({ objekt: 'aufgabe', objektId: a.id, aktion: 'erstellt', neu: a });
      erzeugt.push(a.nr);
      neu.set(p.id, a.id);
      return { ...p, pendenzId: a.id };
    }),
  };
  // 2. Änderungen an bestehenden Pendenzen
  const r = pendenzAenderungen(aufgaben, aenderungen, heute, jetzt);
  aufgaben = r.liste;
  for (const g of r.geaendert) eintraegePlanung.push({ objekt: 'aufgabe', objektId: g.neu.id, aktion: 'geaendert', ...aufgabeDiff(g.alt, g.neu) });
  if (eintraegePlanung.length) {
    if (!(await app.planungSchreiben(pd.ordner, aufgaben, eintraegePlanung))) return null;
    if (neu.size) zuordnung?.(neu);
    akt = aktuellPd(pd);
  }
  // 3. Sitzung schreiben
  const d = akt.sitzungen;
  const alt = d.sitzungen.find((x) => x.id === s.id);
  s = { ...s, geaendert: jetzt };
  const unveraendert = !!alt && JSON.stringify(feldDiff(alt, s).neu) === '{}';
  if (unveraendert && !eintraegePlanung.length) return alt;
  const liste = alt ? d.sitzungen.map((x) => (x.id === s.id ? s : x)) : [...d.sitzungen, s];
  const e: Eintrag = alt ? { objekt: 'sitzung', objektId: s.id, aktion: 'geaendert', ...feldDiff(alt, s) } : { objekt: 'sitzung', objektId: s.id, aktion: 'erstellt', neu: { ...s } };
  const zusatz = erzeugt.length ? ` · Pendenz${erzeugt.length === 1 ? '' : 'en'} ${erzeugt.join(', ')} in der Planung erfasst` : '';
  const ok = await app.sitzungenSchreiben(pd.ordner, { ...d, sitzungen: liste }, unveraendert ? [] : [e], `Sitzung ${s.nr} gespeichert${zusatz}`);
  if (!ok) {
    if (eintraegePlanung.length) app.melde('info', 'Die Pendenzen in der Planung wurden bereits gespeichert (erneutes Speichern legt sie nicht doppelt an); die Sitzung selbst nicht.');
    return null;
  }
  return s;
}

/** Sitzung löschen (Pendenzen in der Planung bleiben bestehen). */
export async function sitzungLoeschen(pd: ProjektDaten, id: string): Promise<boolean> {
  const d = aktuellPd(pd).sitzungen;
  const s = d.sitzungen.find((x) => x.id === id);
  if (!s) return false;
  const n = s.punkte.filter((p) => p.pendenzId).length;
  const hinweis = n ? `\n\n${n} Pendenz${n === 1 ? '' : 'en'} aus dieser Sitzung bleiben in der Planung bestehen.` : '';
  if (!confirm(`Sitzung «${s.nr}» löschen?${hinweis}`)) return false;
  return app.sitzungenSchreiben(pd.ordner, { ...d, sitzungen: d.sitzungen.filter((x) => x.id !== id) }, [{ objekt: 'sitzung', objektId: id, aktion: 'geloescht', alt: { ...s } }], `Sitzung ${s.nr} gelöscht`);
}

/** Folgesitzung als Entwurf (noch nicht gespeichert). */
export function folgeEntwurf(pd: ProjektDaten, vorher: Sitzung): Sitzung {
  return folgeSitzung(vorher, { id: neueId(), liste: aktuellPd(pd).sitzungen.sitzungen, arten: arten(), jetzt: zeitstempel() });
}

/** Gespeicherter Pendenz-Punkt, dessen Pendenz in der Planung gelöscht wurde (kein oder unbekannter Verweis). */
export function verwaist(p: { typ: string; pendenzId?: string } | undefined, aufgabeIds?: ReadonlySet<string>): boolean {
  return !!p && p.typ === 'pendenz' && (!p.pendenzId || (!!aufgabeIds && !aufgabeIds.has(p.pendenzId)));
}

// ---------------------------------------------------------------- Löschschutz Pendenzen

export function sitzungLoeschHinweis(pd: ProjektDaten, aufgabeId: string): string {
  const l = sitzungenAnPendenz(aufgabeId, aktuellPd(pd).sitzungen);
  return l.length ? `\n\nAus Sitzung ${l.map((s) => s.nr).join(', ')}: der Verweis wird entfernt, der Punkt bleibt.` : '';
}

export function sitzungLoeschSperre(pd: ProjektDaten): string | null {
  return aktuellPd(pd).sitzungenFehler ? 'sitzungen.json ist fehlerhaft – Löschen erst nach der Korrektur möglich (Verweise aus Sitzungen könnten verwaisen)' : null;
}

export async function sitzungVerweiseEntfernen(pd: ProjektDaten, aufgabeId: string): Promise<boolean> {
  const d = aktuellPd(pd).sitzungen;
  if (!sitzungenAnPendenz(aufgabeId, d).length) return true;
  const neu: Sitzungen = pendenzVerweisEntfernen(aufgabeId, d, zeitstempel());
  const alt = new Map(d.sitzungen.map((s) => [s.id, s]));
  const eintraege: Eintrag[] = neu.sitzungen.filter((s) => alt.get(s.id) !== s).map((s) => ({ objekt: 'sitzung', objektId: s.id, aktion: 'geaendert', ...feldDiff(alt.get(s.id)!, s) }));
  const ok = await app.sitzungenSchreiben(pd.ordner, neu, eintraege);
  if (!ok) app.melde('info', 'Pendenz gelöscht; der Verweis in der Sitzung konnte nicht entfernt werden – der Punkt zeigt «Pendenz gelöscht».');
  return ok;
}
