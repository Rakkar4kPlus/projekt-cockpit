// Microsoft Stufe 1 (D5): Kontext für Texte, Download der Kalenderdatei. Logik in src/domain/benachrichtigung.ts.
import { app } from './app.svelte';
import type { ProjektDaten } from '../storage/repository';
import type { Aufgabe } from '../domain/types';
import { heuteIso } from '../domain/money';
import { aufgabeKalenderEintrag, icsDateiname, icsKalender, type AufgabeTextKontext, type KalenderEintrag } from '../domain/benachrichtigung';

export function textKontext(pd: ProjektDaten): AufgabeTextKontext {
  return {
    projektNr: pd.projekt.projektNr,
    projektBezeichnung: pd.projekt.bezeichnung,
    personen: app.stand?.personen.personen ?? [],
    alle: pd.planung.aufgaben,
    heute: heuteIso(app.jetzt),
  };
}

/** Lädt eine .ics-Datei herunter (lokal über Blob-URL, kein Netzwerk). Gibt die Anzahl Einträge zurück. */
export function kalenderHerunterladen(pd: ProjektDaten, aufgaben: readonly Aufgabe[], teil: string): number {
  const k = textKontext(pd);
  const e = aufgaben.map((a) => aufgabeKalenderEintrag(a, k)).filter((x): x is KalenderEintrag => !!x);
  if (!e.length) {
    app.melde('fehler', 'Keine Einträge mit Termin');
    return 0;
  }
  app.herunterladen(icsKalender(e), icsDateiname(pd.projekt.projektNr, teil), 'text/calendar;charset=utf-8');
  app.melde('ok', `Kalenderdatei mit ${e.length === 1 ? "einem Eintrag" : `${e.length} Einträgen`} erstellt – in Outlook öffnen, um sie zu übernehmen`);
  return e.length;
}
