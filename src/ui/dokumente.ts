// Modul 3 «Dokumente»: Speichern/Löschen mit Protokoll (Reihenfolge: dokumente.json → Protokoll → Anzeige).
import { app } from './app.svelte';
import type { ProjektDaten } from '../storage/repository';
import { bereinigeDokument, bereinigeSystem, dokumentLoeschbar, feldDiff, systemLoeschbar } from '../domain/dokumente';
import { zeitstempel } from '../domain/money';
import type { Abweichung, CqDokument, CqDokumente, CqSystem, ProtokollEintrag, PunchPunkt } from '../domain/types';
import { bereinigePunch, naechstePunchNr, neuerPunch } from '../domain/punch';
import { bereinigeAbweichung, pendenzAusAbweichung } from '../domain/abweichungen';
import { heuteIso } from '../domain/money';
import { neueId } from '../domain/struktur';
import { risikoLoeschHinweis, risikoLoeschSperre, risikoVerweiseEntfernen } from './risiken';

type Eintrag = Omit<ProtokollEintrag, 'ts' | 'benutzer'>;

function aktuell(pd: ProjektDaten): CqDokumente {
  return app.stand?.projekte.find((p) => p.ordner === pd.ordner)?.cq ?? pd.cq;
}

/** R2 RR6: Risiko-Verweise entfernen, bevor ein System/Dokument gelöscht wird (Rückfrage kommt vom Panel). */
async function risikoVorLoeschen(pd: ProjektDaten, art: 'system' | 'dokument', id: string): Promise<boolean> {
  if (app.stand?.projekte.find((p) => p.ordner === pd.ordner)?.cqFehler) return true; // cqSchreiben meldet den Fehler
  const sperre = risikoLoeschSperre(pd);
  if (sperre) {
    app.melde('fehler', sperre);
    return false;
  }
  return risikoVerweiseEntfernen(pd, art, id);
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
  const mitRisiko = !!risikoLoeschHinweis(pd, 'system', id);
  if (!(await risikoVorLoeschen(pd, 'system', id))) return false;
  const ok = await app.cqSchreiben(pd.ordner, { ...aktuell(pd), systeme: aktuell(pd).systeme.filter((x) => x.id !== id) }, [{ objekt: 'system', objektId: id, aktion: 'geloescht', alt: { ...s } }], `System ${s.nr} gelöscht`);
  // QA R2 B7: Verweise sind schon entfernt – darauf hinweisen
  if (!ok && mitRisiko) app.melde('info', `System ${s.nr} nicht gelöscht; der Verweis im Risiko wurde bereits entfernt.`);
  return ok;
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
  const mitRisiko = !!risikoLoeschHinweis(pd, 'dokument', id);
  if (!(await risikoVorLoeschen(pd, 'dokument', id))) return false;
  const ok = await app.cqSchreiben(pd.ordner, { ...aktuell(pd), dokumente: aktuell(pd).dokumente.filter((x) => x.id !== id) }, [{ objekt: 'dokument', objektId: id, aktion: 'geloescht', alt: { ...d } }], 'Dokument gelöscht');
  // QA R2 B7: Verweise sind schon entfernt – darauf hinweisen
  if (!ok && mitRisiko) app.melde('info', `Dokument ${d.nr || d.typ} nicht gelöscht; der Verweis im Risiko wurde bereits entfernt.`);
  return ok;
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

// ---------------------------------------------------------------- Abweichungen (D3, 06-dokumente.md §5)

export async function abweichungSpeichern(pd: ProjektDaten, a: Abweichung, bestaetigteWarnungen: string[] = []): Promise<boolean> {
  const cq = aktuell(pd);
  const alt = cq.abweichungen.find((x) => x.id === a.id);
  const neu = bereinigeAbweichung({ ...a, geaendert: zeitstempel() }, heuteIso());
  if (alt && JSON.stringify(feldDiff(alt, neu).neu) === '{}') return true;
  const abweichungen = alt ? cq.abweichungen.map((x) => (x.id === a.id ? neu : x)) : [...cq.abweichungen, neu];
  const bw = bestaetigteWarnungen.length ? { bestaetigteWarnungen } : {};
  const e: Eintrag = alt
    ? { objekt: 'abweichung', objektId: a.id, aktion: 'geaendert', ...feldDiff(alt, neu), ...bw }
    : { objekt: 'abweichung', objektId: a.id, aktion: 'erstellt', neu: { ...neu }, ...bw };
  return app.cqSchreiben(pd.ordner, { ...cq, abweichungen }, [e], `Abweichung ${neu.nr} ${alt ? 'gespeichert' : 'erfasst'}`);
}

export async function abweichungLoeschen(pd: ProjektDaten, id: string): Promise<boolean> {
  const cq = aktuell(pd);
  const a = cq.abweichungen.find((x) => x.id === id);
  if (!a) return false;
  return app.cqSchreiben(pd.ordner, { ...cq, abweichungen: cq.abweichungen.filter((x) => x.id !== id) }, [{ objekt: 'abweichung', objektId: id, aktion: 'geloescht', alt: { ...a } }], `Abweichung ${a.nr} gelöscht`);
}

/**
 * A3: Pendenz in der Planung anlegen und an der Abweichung verknüpfen.
 * Reihenfolge: planung.json (mit Protokoll) → dokumente.json. Schlägt der zweite Schritt fehl, bleibt die Pendenz bestehen (Quelle nennt die Abweichung).
 */
export async function pendenzErzeugen(pd: ProjektDaten, a: Abweichung): Promise<string | null> {
  const cq = aktuell(pd);
  const aktPd = app.stand?.projekte.find((p) => p.ordner === pd.ordner) ?? pd;
  // QA D3 B1: ohne schreibbare dokumente.json keine Pendenz (sonst fehlt die Verknüpfung)
  if (aktPd.cqFehler) {
    app.melde('fehler', 'dokumente.json ist fehlerhaft – Dokumente sind schreibgeschützt. Datei korrigieren und neu laden.');
    return null;
  }
  if (cq.abweichungen.find((x) => x.id === a.id)?.pendenzId && aktPd.planung.aufgaben.some((x) => x.id === a.pendenzId)) return a.pendenzId ?? null;
  const jetzt = zeitstempel();
  const r = pendenzAusAbweichung(a, { daten: cq, vorlage: app.dokVorlageFuer(aktPd), aufgaben: aktPd.planung.aufgaben, id: neueId(), jetzt });
  const ok = await app.planungSchreiben(pd.ordner, [...aktPd.planung.aufgaben, r.pendenz], [{ objekt: 'aufgabe', objektId: r.pendenz.id, aktion: 'erstellt', neu: r.pendenz }]);
  if (!ok) return null;
  const cq2 = aktuell(pd);
  const ok2 = await app.cqSchreiben(
    pd.ordner,
    { ...cq2, abweichungen: cq2.abweichungen.map((x) => (x.id === a.id ? { ...x, pendenzId: r.pendenz.id, geaendert: jetzt } : x)) },
    [{ objekt: 'abweichung', objektId: a.id, aktion: 'geaendert', alt: { pendenzId: a.pendenzId ?? null }, neu: { pendenzId: r.pendenz.id } }],
    `Pendenz ${r.pendenz.nr} erzeugt`,
  );
  return ok2 ? r.pendenz.id : null;
}

// ---------------------------------------------------------------- Punchliste (S3)

export async function punchSpeichern(pd: ProjektDaten, p: PunchPunkt, bestaetigteWarnungen: string[] = []): Promise<boolean> {
  const cq = aktuell(pd);
  const alt = cq.punch.find((x) => x.id === p.id);
  const neu = bereinigePunch({ ...p, geaendert: zeitstempel() }, heuteIso());
  if (alt && JSON.stringify(feldDiff(alt, neu).neu) === '{}') return true;
  const punch = alt ? cq.punch.map((x) => (x.id === p.id ? neu : x)) : [...cq.punch, neu];
  const bw = bestaetigteWarnungen.length ? { bestaetigteWarnungen } : {};
  const e: Eintrag = alt
    ? { objekt: 'punch', objektId: p.id, aktion: 'geaendert', ...feldDiff(alt, neu), ...bw }
    : { objekt: 'punch', objektId: p.id, aktion: 'erstellt', neu: { ...neu }, ...bw };
  return app.cqSchreiben(pd.ordner, { ...cq, punch }, [e], `Punchpunkt ${neu.nr} ${alt ? 'gespeichert' : 'erfasst'}`);
}

/** Schnellerfassung: ein Punkt pro Enter, Nummer automatisch. */
export async function punchSchnell(pd: ProjektDaten, felder: Omit<Partial<PunchPunkt>, 'id' | 'nr'> & { art: PunchPunkt['art']; titel: string }): Promise<PunchPunkt | null> {
  const cq = aktuell(pd);
  const p = neuerPunch({ ...felder, id: neueId(), nr: naechstePunchNr(cq.punch) }, heuteIso(), zeitstempel());
  const ok = await app.cqSchreiben(pd.ordner, { ...cq, punch: [...cq.punch, p] }, [{ objekt: 'punch', objektId: p.id, aktion: 'erstellt', neu: { ...p } }], `Punchpunkt ${p.nr} erfasst`);
  return ok ? p : null;
}

export async function punchLoeschen(pd: ProjektDaten, id: string): Promise<boolean> {
  const cq = aktuell(pd);
  const p = cq.punch.find((x) => x.id === id);
  if (!p) return false;
  return app.cqSchreiben(pd.ordner, { ...cq, punch: cq.punch.filter((x) => x.id !== id) }, [{ objekt: 'punch', objektId: id, aktion: 'geloescht', alt: { ...p } }], `Punchpunkt ${p.nr} gelöscht`);
}
