// Planung (Modul 2): Schreibaktionen der Oberfläche. Logik in src/domain/planung.ts, Speichern über app.planungSchreiben.
import { app } from './app.svelte';
import type { ProjektDaten } from '../storage/repository';
import type { Aufgabe, AufgabeStatus } from '../domain/types';
import { aufgabeDiff, aufgabeEntfernen, bereinige, loeschFolgen, pruefeAufgabe, STATUS_TEXT, statusSetzen, type AufgabePruefung } from '../domain/planung';
import { heuteIso, zeitstempel } from '../domain/money';

export function kontext(pd: ProjektDaten, alle: readonly Aufgabe[] = pd.planung.aufgaben) {
  return { alle, personen: app.stand?.personen.personen ?? [], elemente: pd.projekt.elemente };
}

export function pruefe(pd: ProjektDaten, a: Aufgabe): AufgabePruefung {
  return pruefeAufgabe(a, kontext(pd));
}

/** Neu oder geändert. Fehler blockieren; Warnungen muss der Aufrufer vorher bestätigt haben (G1). */
export async function aufgabeSpeichern(pd: ProjektDaten, roh: Aufgabe, bestaetigteWarnungen: string[] = []): Promise<boolean> {
  const jetzt = zeitstempel();
  const alt = pd.planung.aufgaben.find((x) => x.id === roh.id);
  const a = bereinige({ ...roh, geaendert: jetzt, ...(alt ? { erstellt: alt.erstellt } : {}) });
  const p = pruefe(pd, a);
  if (p.fehler.length) {
    app.melde('fehler', p.fehler.join(' · '));
    return false;
  }
  const liste = alt ? pd.planung.aufgaben.map((x) => (x.id === a.id ? a : x)) : [...pd.planung.aufgaben, a];
  const warn = bestaetigteWarnungen.length ? { bestaetigteWarnungen } : {};
  const eintrag = alt
    ? { objekt: 'aufgabe' as const, objektId: a.id, aktion: 'geaendert' as const, ...aufgabeDiff(alt, a), ...warn }
    : { objekt: 'aufgabe' as const, objektId: a.id, aktion: 'erstellt' as const, neu: a, ...warn };
  if (alt && JSON.stringify(aufgabeDiff(alt, a).neu) === '{}') return true; // nichts geändert
  return app.planungSchreiben(pd.ordner, liste, [eintrag], `${alt ? 'Gespeichert' : 'Angelegt'}: ${a.nr} ${a.titel}`);
}

/** Statuswechsel (T9). «Wartet auf» ist Pflicht (N5) – der Aufrufer fragt es vorher ab. */
export async function statusAendern(pd: ProjektDaten, a: Aufgabe, status: AufgabeStatus, wartetAuf?: string): Promise<boolean> {
  if (status === a.status && (status !== 'wartet' || (wartetAuf ?? '').trim() === (a.wartetAuf ?? ''))) return true;
  if (status === 'wartet' && !(wartetAuf ?? a.wartetAuf ?? '').trim()) {
    app.melde('fehler', '«Wartet auf» angeben (Person oder Lieferant)');
    return false;
  }
  const jetzt = zeitstempel();
  const neu = { ...statusSetzen(a, status, heuteIso(), wartetAuf), geaendert: jetzt };
  const liste = pd.planung.aufgaben.map((x) => (x.id === a.id ? neu : x));
  return app.planungSchreiben(
    pd.ordner,
    liste,
    [{ objekt: 'aufgabe', objektId: a.id, aktion: 'geaendert', ...aufgabeDiff(a, neu) }],
    `${a.nr} → ${STATUS_TEXT[status]}${status === 'wartet' ? ` (${neu.wartetAuf})` : ''}`,
  );
}

/** Löschen (T13) mit Bestätigung; Verweise anderer Aufgaben werden entfernt und protokolliert. */
export async function aufgabeLoeschen(pd: ProjektDaten, id: string): Promise<boolean> {
  const a = pd.planung.aufgaben.find((x) => x.id === id);
  if (!a) return false;
  const f = loeschFolgen(id, pd.planung.aufgaben);
  if (f.sperre) {
    app.melde('fehler', f.sperre);
    return false;
  }
  const zusatz = f.betroffene.length ? `\n\nDer Verweis wird entfernt bei: ${f.betroffene.map((x) => x.nr).join(', ')}` : '';
  if (!confirm(`«${a.nr} ${a.titel}» löschen?${zusatz}`)) return false;
  const jetzt = zeitstempel();
  const liste = aufgabeEntfernen(id, pd.planung.aufgaben, jetzt);
  const neuNachId = new Map(liste.map((x) => [x.id, x]));
  return app.planungSchreiben(
    pd.ordner,
    liste,
    [
      { objekt: 'aufgabe', objektId: id, aktion: 'geloescht', alt: a },
      ...f.betroffene.map((b) => ({ objekt: 'aufgabe' as const, objektId: b.id, aktion: 'geaendert' as const, ...aufgabeDiff(b, neuNachId.get(b.id)!) })),
    ],
    `Gelöscht: ${a.nr} ${a.titel}`,
  );
}

/** Namen für «Wartet auf» (Vorschläge): aktive Personen und Lieferanten. */
export function wartetAufVorschlaege(): string[] {
  const s = app.stand;
  if (!s) return [];
  return [...s.personen.personen.filter((p) => p.aktiv).map((p) => p.name), ...s.lieferanten.lieferanten.map((l) => l.name)];
}
