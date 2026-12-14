// Modul 3 «Dokumente»: Speichern/Löschen mit Protokoll (Reihenfolge: dokumente.json → Protokoll → Anzeige).
import { app } from './app.svelte';
import type { ProjektDaten } from '../storage/repository';
import { bereinigeDokument, bereinigeSystem, dokumentLoeschbar, feldDiff, systemLoeschbar } from '../domain/dokumente';
import { zeitstempel } from '../domain/money';
import type { CqDokument, CqDokumente, CqSystem, ProtokollEintrag } from '../domain/types';

type Eintrag = Omit<ProtokollEintrag, 'ts' | 'benutzer'>;

function aktuell(pd: ProjektDaten): CqDokumente {
  return app.stand?.projekte.find((p) => p.ordner === pd.ordner)?.cq ?? pd.cq;
}

export async function systemSpeichern(pd: ProjektDaten, s: CqSystem): Promise<boolean> {
  const cq = aktuell(pd);
  const alt = cq.systeme.find((x) => x.id === s.id);
  const neu = bereinigeSystem({ ...s, geaendert: zeitstempel() });
  const systeme = alt ? cq.systeme.map((x) => (x.id === s.id ? neu : x)) : [...cq.systeme, neu];
  const e: Eintrag = alt
    ? { objekt: 'system', objektId: s.id, aktion: 'geaendert', ...feldDiff(alt, neu) }
    : { objekt: 'system', objektId: s.id, aktion: 'erstellt', neu: { ...neu } };
  return app.cqSchreiben(pd.ordner, { ...cq, systeme }, [e], `System ${neu.nr} ${alt ? 'gespeichert' : 'angelegt'}`);
}

export async function systemLoeschen(pd: ProjektDaten, id: string): Promise<boolean> {
  const cq = aktuell(pd);
  const s = cq.systeme.find((x) => x.id === id);
  if (!s) return false;
  const l = systemLoeschbar(id, cq);
  if (!l.ok) {
    app.melde('fehler', l.grund!);
    return false;
  }
  return app.cqSchreiben(pd.ordner, { ...cq, systeme: cq.systeme.filter((x) => x.id !== id) }, [{ objekt: 'system', objektId: id, aktion: 'geloescht', alt: { ...s } }], `System ${s.nr} gelöscht`);
}

export async function dokumentSpeichern(pd: ProjektDaten, d: CqDokument, bestaetigteWarnungen: string[] = []): Promise<boolean> {
  const cq = aktuell(pd);
  const alt = cq.dokumente.find((x) => x.id === d.id);
  const neu = bereinigeDokument({ ...d, geaendert: zeitstempel() });
  const dokumente = alt ? cq.dokumente.map((x) => (x.id === d.id ? neu : x)) : [...cq.dokumente, neu];
  const bw = bestaetigteWarnungen.length ? { bestaetigteWarnungen } : {};
  const e: Eintrag = alt
    ? { objekt: 'dokument', objektId: d.id, aktion: 'geaendert', ...feldDiff(alt, neu), ...bw }
    : { objekt: 'dokument', objektId: d.id, aktion: 'erstellt', neu: { ...neu, verlauf: undefined }, ...bw };
  return app.cqSchreiben(pd.ordner, { ...cq, dokumente }, [e], alt ? 'Dokument gespeichert' : 'Dokument angelegt');
}

export async function dokumentLoeschen(pd: ProjektDaten, id: string): Promise<boolean> {
  const cq = aktuell(pd);
  const d = cq.dokumente.find((x) => x.id === id);
  if (!d) return false;
  const l = dokumentLoeschbar(id, cq);
  if (!l.ok) {
    app.melde('fehler', l.grund!);
    return false;
  }
  return app.cqSchreiben(pd.ordner, { ...cq, dokumente: cq.dokumente.filter((x) => x.id !== id) }, [{ objekt: 'dokument', objektId: id, aktion: 'geloescht', alt: { ...d } }], 'Dokument gelöscht');
}

/** Vorlage des Projekts wechseln: nur ohne Dokumente (06-dokumente.md §6). */
export async function vorlageWaehlen(pd: ProjektDaten, name: string): Promise<boolean> {
  const cq = aktuell(pd);
  if (cq.dokumente.length) {
    app.melde('fehler', 'Vorlage nur wechselbar, solange keine Dokumente bestehen');
    return false;
  }
  return app.cqSchreiben(
    pd.ordner,
    { ...cq, vorlage: name },
    [{ objekt: 'projekt', objektId: pd.projekt.projektNr, aktion: 'geaendert', alt: { dokVorlage: cq.vorlage ?? null }, neu: { dokVorlage: name } }],
    'Dokumentvorlage gewählt',
  );
}

/** Mehrere Soll-Dokumente einer Zeile auf einmal anlegen («fehlende anlegen»). */
export async function dokumenteAnlegen(pd: ProjektDaten, neue: CqDokument[]): Promise<boolean> {
  if (!neue.length) return true;
  const cq = aktuell(pd);
  return app.cqSchreiben(
    pd.ordner,
    { ...cq, dokumente: [...cq.dokumente, ...neue] },
    neue.map((d) => ({ objekt: 'dokument' as const, objektId: d.id, aktion: 'erstellt' as const, neu: { ...d, verlauf: undefined } })),
    `${neue.length} Dokument${neue.length === 1 ? '' : 'e'} angelegt`,
  );
}
