// Modul 4 «Risiken»: Speichern/Löschen mit Protokoll (Reihenfolge: risiken.json → Protokoll → Anzeige).
import { app } from './app.svelte';
import type { ProjektDaten } from '../storage/repository';
import { feldDiff } from '../domain/dokumente';
import { heuteIso, zeitstempel } from '../domain/money';
import { neueId } from '../domain/struktur';
import { bereinigeRisiko, pendenzAusMassnahme, risikenAn, risikoBezugEntfernen } from '../domain/risiken';
import type { ProtokollEintrag, Risiken, Risiko, RisikoBezug } from '../domain/types';

type Eintrag = Omit<ProtokollEintrag, 'ts' | 'benutzer'>;

function aktuellPd(pd: ProjektDaten): ProjektDaten {
  return app.stand?.projekte.find((p) => p.ordner === pd.ordner) ?? pd;
}
function aktuell(pd: ProjektDaten): Risiken {
  return aktuellPd(pd).risiken;
}

export async function risikoSpeichern(pd: ProjektDaten, r: Risiko, bestaetigteWarnungen: string[] = []): Promise<boolean> {
  const d = aktuell(pd);
  const alt = d.risiken.find((x) => x.id === r.id);
  const neu = bereinigeRisiko({ ...r, geaendert: zeitstempel() }, heuteIso());
  if (alt && JSON.stringify(feldDiff(alt, neu).neu) === '{}') return true;
  const risiken = alt ? d.risiken.map((x) => (x.id === r.id ? neu : x)) : [...d.risiken, neu];
  const bw = bestaetigteWarnungen.length ? { bestaetigteWarnungen } : {};
  const e: Eintrag = alt
    ? { objekt: 'risiko', objektId: r.id, aktion: 'geaendert', ...feldDiff(alt, neu), ...bw }
    : { objekt: 'risiko', objektId: r.id, aktion: 'erstellt', neu: { ...neu }, ...bw };
  return app.risikenSchreiben(pd.ordner, { ...d, risiken }, [e], `Risiko ${neu.nr} ${alt ? 'gespeichert' : 'erfasst'}`);
}

export async function risikoLoeschen(pd: ProjektDaten, id: string): Promise<boolean> {
  const d = aktuell(pd);
  const r = d.risiken.find((x) => x.id === id);
  if (!r) return false;
  return app.risikenSchreiben(pd.ordner, { ...d, risiken: d.risiken.filter((x) => x.id !== id) }, [{ objekt: 'risiko', objektId: id, aktion: 'geloescht', alt: { ...r } }], `Risiko ${r.nr} gelöscht`);
}

/** RR5: Massnahme als erledigt übernehmen (Vorschlag aus der Planung). */
export async function massnahmeErledigt(pd: ProjektDaten, risikoId: string, massnahmeId: string, datum: string): Promise<boolean> {
  const d = aktuell(pd);
  const r = d.risiken.find((x) => x.id === risikoId);
  if (!r) return false;
  const neu: Risiko = { ...r, massnahmen: r.massnahmen.map((m) => (m.id === massnahmeId ? { ...m, erledigtAm: datum } : m)), geaendert: zeitstempel() };
  return app.risikenSchreiben(
    pd.ordner,
    { ...d, risiken: d.risiken.map((x) => (x.id === risikoId ? neu : x)) },
    [{ objekt: 'risiko', objektId: risikoId, aktion: 'geaendert', alt: { massnahmen: r.massnahmen }, neu: { massnahmen: neu.massnahmen } }],
    'Massnahme erledigt',
  );
}

/**
 * RR5: Pendenz in der Planung anlegen und an der Massnahme verknüpfen.
 * Reihenfolge wie A3: planung.json (mit Protokoll) → risiken.json.
 */
export async function pendenzAusMassnahmeErzeugen(pd: ProjektDaten, risikoId: string, massnahmeId: string): Promise<string | null> {
  const aktPd = aktuellPd(pd);
  if (aktPd.risikenFehler) {
    app.melde('fehler', 'risiken.json ist fehlerhaft – Risiken sind schreibgeschützt. Datei korrigieren und neu laden.');
    return null;
  }
  const r = aktPd.risiken.risiken.find((x) => x.id === risikoId);
  const m = r?.massnahmen.find((x) => x.id === massnahmeId);
  if (!r || !m) return null;
  if (m.pendenzId && aktPd.planung.aufgaben.some((x) => x.id === m.pendenzId)) return m.pendenzId;
  const jetzt = zeitstempel();
  const e = pendenzAusMassnahme(r, massnahmeId, { aufgaben: aktPd.planung.aufgaben, id: neueId(), jetzt });
  const ok = await app.planungSchreiben(pd.ordner, [...aktPd.planung.aufgaben, e.pendenz], [{ objekt: 'aufgabe', objektId: e.pendenz.id, aktion: 'erstellt', neu: e.pendenz }]);
  if (!ok) return null;
  const d2 = aktuell(pd);
  const r2 = d2.risiken.find((x) => x.id === risikoId);
  if (!r2) return null;
  const neu: Risiko = { ...r2, massnahmen: r2.massnahmen.map((x) => (x.id === massnahmeId ? { ...x, pendenzId: e.pendenz.id } : x)), geaendert: jetzt };
  const ok2 = await app.risikenSchreiben(
    pd.ordner,
    { ...d2, risiken: d2.risiken.map((x) => (x.id === risikoId ? neu : x)) },
    [{ objekt: 'risiko', objektId: risikoId, aktion: 'geaendert', alt: { massnahmen: r2.massnahmen }, neu: { massnahmen: neu.massnahmen } }],
    `Pendenz ${e.pendenz.nr} erzeugt`,
  );
  return ok2 ? e.pendenz.id : null;
}

// ---------------------------------------------------------------- Löschschutz (RR6)

const ART_TEXT: Record<RisikoBezug['art'], string> = { system: 'System', dokument: 'Dokument', aufgabe: 'Aufgabe' };

/** Text für die Rückfrage beim Löschen (leer, wenn keine Risiken betroffen). */
export function risikoLoeschHinweis(pd: ProjektDaten, art: RisikoBezug['art'], id: string): string {
  const l = risikenAn(art, id, aktuell(pd));
  return l.length ? `\n\nVerknüpft mit Risiko ${l.map((r) => r.nr).join(', ')}: der Verweis wird entfernt.` : '';
}

/** Sperre, wenn risiken.json fehlerhaft ist (Verweise unbekannt). */
export function risikoLoeschSperre(pd: ProjektDaten): string | null {
  return aktuellPd(pd).risikenFehler ? 'risiken.json ist fehlerhaft – Löschen erst nach der Korrektur möglich (Verweise aus Risiken könnten verwaisen)' : null;
}

/** Verweise auf ein gelöschtes Objekt entfernen und protokollieren (vor dem eigentlichen Löschen aufrufen). */
export async function risikoVerweiseEntfernen(pd: ProjektDaten, art: RisikoBezug['art'], id: string): Promise<boolean> {
  const d = aktuell(pd);
  if (!risikenAn(art, id, d).length) return true;
  const neu = risikoBezugEntfernen(art, id, d, zeitstempel());
  const alt = new Map(d.risiken.map((r) => [r.id, r]));
  const eintraege: Eintrag[] = neu.risiken
    .filter((r) => alt.get(r.id) !== r)
    .map((r) => ({ objekt: 'risiko', objektId: r.id, aktion: 'geaendert', ...feldDiff(alt.get(r.id)!, r) }));
  return app.risikenSchreiben(pd.ordner, neu, eintraege, undefined).then((ok) => {
    if (!ok) app.melde('fehler', `${ART_TEXT[art]} nicht gelöscht – Verweise in Risiken konnten nicht entfernt werden`);
    return ok;
  });
}
