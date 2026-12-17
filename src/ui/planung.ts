// Planung (Modul 2): Schreibaktionen der Oberfläche. Logik in src/domain/planung.ts, Speichern über app.planungSchreiben.
import { app } from './app.svelte';
import type { ProjektDaten } from '../storage/repository';
import type { Aufgabe, AufgabeStatus, ProtokollEintrag } from '../domain/types';
import { verschiebeVorschlag, verschiebt, verschiebungenAnwenden, wirksamesEnde, type Verschiebung } from '../domain/planung';
import { artwechselFolgen, aufgabeDiff, aufgabeEntfernen, bereinige, vorgaengerVerweiseEntfernen, loeschFolgen, pruefeAufgabe, ART_TEXT, STATUS_TEXT, statusSetzen, type AufgabePruefung } from '../domain/planung';
import { heuteIso, zeitstempel } from '../domain/money';
import { aufgabeBezugEntfernen, dokumenteAnAufgabe, dokumentName, feldDiff } from '../domain/dokumente';
import { abweichungenAnPendenz, pendenzBezugEntfernen } from '../domain/abweichungen';
import { risikoLoeschHinweis, risikoLoeschSperre, risikoVerweiseEntfernen } from './risiken';
import { sitzungLoeschHinweis, sitzungLoeschSperre, sitzungVerweiseEntfernen } from './sitzungen';

export function kontext(pd: ProjektDaten, alle: readonly Aufgabe[] = pd.planung.aufgaben) {
  return { alle, personen: app.stand?.personen.personen ?? [], elemente: pd.projekt.elemente };
}

/** Prüfung wie beim Speichern: bereinigt (artfremde Felder weg), Artwechsel-Folgen berücksichtigt. */
export function pruefe(pd: ProjektDaten, roh: Aufgabe): AufgabePruefung {
  const a = bereinige(roh);
  const alt = pd.planung.aufgaben.find((x) => x.id === a.id);
  const basis = alt && alt.art !== a.art && artwechselFolgen(alt, a.art, pd.planung.aufgaben).nachfolger.length
    ? vorgaengerVerweiseEntfernen(a.id, pd.planung.aufgaben, '')
    : pd.planung.aufgaben;
  return pruefeAufgabe(a, kontext(pd, basis));
}

/**
 * T8/N4: Verschiebe-Vorschlag für die Nachfolger einer geänderten Aufgabe (nur bestehende Vorgänge/Meilensteine).
 * Leer, wenn nichts zu verschieben ist (reine «erledigt»-Hinweise zählen nicht).
 */
export function verschiebeVorschlagFuer(pd: ProjektDaten, roh: Aufgabe, fixiert: ReadonlySet<string> = new Set()): Verschiebung[] {
  const a = bereinige(roh);
  const alt = pd.planung.aufgaben.find((x) => x.id === a.id);
  if (!alt || (a.art !== 'vorgang' && a.art !== 'meilenstein')) return [];
  // QA P3 B2: nur wenn das massgebliche Ende später wird (T8: kein Vorschlag bei reinen Textänderungen/Altkonflikten)
  const eAlt = alt.art === 'vorgang' || alt.art === 'meilenstein' ? wirksamesEnde(alt) : null;
  const eNeu = wirksamesEnde(a);
  if (!eNeu || (eAlt && eNeu <= eAlt)) return [];
  // QA P3 B4: Verweise nur entfernen, wenn der Artwechsel sie tatsächlich entfernt
  const basis = alt.art !== a.art && artwechselFolgen(alt, a.art, pd.planung.aufgaben).nachfolger.length
    ? vorgaengerVerweiseEntfernen(a.id, pd.planung.aufgaben, '')
    : pd.planung.aufgaben;
  return verschiebeVorschlag(basis, a, fixiert);
}

/** true, wenn der Vorschlag (ohne Abwahl) etwas zu verschieben hätte. */
export function hatVerschiebungen(v: readonly Verschiebung[]): boolean {
  return v.some(verschiebt);
}

/**
 * Neu oder geändert. Fehler blockieren; Warnungen muss der Aufrufer vorher bestätigt haben (G1).
 * Artwechsel (QA P2 B3): Sperre bzw. Rückfrage; Vorgänger-Verweise der Nachfolger werden entfernt und protokolliert.
 */
export async function aufgabeSpeichern(
  pd: ProjektDaten,
  roh: Aufgabe,
  bestaetigteWarnungen: string[] = [],
  verschiebungen: readonly Verschiebung[] = [],
): Promise<boolean> {
  const jetzt = zeitstempel();
  const alt = pd.planung.aufgaben.find((x) => x.id === roh.id);
  const a = bereinige({ ...roh, geaendert: jetzt, ...(alt ? { erstellt: alt.erstellt } : {}) });
  let basis = pd.planung.aufgaben;
  let folgeEintraege: Omit<ProtokollEintrag, 'ts' | 'benutzer'>[] = [];
  if (alt && alt.art !== a.art) {
    const f = artwechselFolgen(alt, a.art, basis);
    if (f.sperre) {
      app.melde('fehler', f.sperre);
      return false;
    }
    const teile = [
      ...(f.entfaellt.length ? [`Es entfallen: ${f.entfaellt.join(', ')}.`] : []),
      ...(f.nachfolger.length ? [`Der Vorgänger-Verweis wird entfernt bei: ${f.nachfolger.map((x) => x.nr).join(', ')}.`] : []),
    ];
    if (teile.length && !confirm(`Art von «${alt.nr}» ändern: ${ART_TEXT[alt.art]} → ${ART_TEXT[a.art]}?\n\n${teile.join('\n')}`)) return false;
    if (f.nachfolger.length) {
      basis = vorgaengerVerweiseEntfernen(a.id, basis, jetzt);
      const nachId = new Map(basis.map((x) => [x.id, x]));
      folgeEintraege = f.nachfolger.map((n) => ({ objekt: 'aufgabe' as const, objektId: n.id, aktion: 'geaendert' as const, ...aufgabeDiff(n, nachId.get(n.id)!) }));
    }
  }
  const p = pruefeAufgabe(a, kontext(pd, basis));
  if (p.fehler.length) {
    app.melde('fehler', p.fehler.join(' · '));
    return false;
  }
  const schieben = verschiebungen.filter((x) => verschiebt(x) && x.aufgabe.id !== a.id);
  if (alt && !folgeEintraege.length && !schieben.length && JSON.stringify(aufgabeDiff(alt, a).neu) === '{}') return true; // nichts geändert
  let liste = alt ? basis.map((x) => (x.id === a.id ? a : x)) : [...basis, a];
  if (schieben.length) {
    // T8: Nachfolger in derselben Schreiboperation verschieben; je Nachfolger ein Protokolleintrag «verschoben»
    const vorher = new Map(liste.map((x) => [x.id, x]));
    liste = verschiebungenAnwenden(liste, schieben, jetzt);
    for (const n of liste) {
      const v = vorher.get(n.id)!;
      if (v !== n) folgeEintraege.push({ objekt: 'aufgabe', objektId: n.id, aktion: 'verschoben', ...aufgabeDiff(v, n) });
    }
  }
  const warn = bestaetigteWarnungen.length ? { bestaetigteWarnungen } : {};
  const eintrag = alt
    ? { objekt: 'aufgabe' as const, objektId: a.id, aktion: 'geaendert' as const, ...aufgabeDiff(alt, a), ...warn }
    : { objekt: 'aufgabe' as const, objektId: a.id, aktion: 'erstellt' as const, neu: a, ...warn };
  return app.planungSchreiben(pd.ordner, liste, [eintrag, ...folgeEintraege], `${alt ? 'Gespeichert' : 'Angelegt'}: ${a.nr} ${a.titel}${schieben.length ? ` · ${schieben.length} Nachfolger verschoben` : ''}`);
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
  // QA D3 B2/B4: bei fehlerhafter dokumente.json sind Verweise unbekannt → Löschen sperren, vor der Rückfrage
  if (pd.cqFehler) {
    app.melde('fehler', 'dokumente.json ist fehlerhaft – Aufgaben können erst nach der Korrektur gelöscht werden (Termine von Dokumenten könnten verloren gehen)');
    return false;
  }
  const sperreRisiko = risikoLoeschSperre(pd);
  if (sperreRisiko) {
    app.melde('fehler', sperreRisiko);
    return false;
  }
  const sperreSitzung = sitzungLoeschSperre(pd);
  if (sperreSitzung) {
    app.melde('fehler', sperreSitzung);
    return false;
  }
  // D3: Löschschutz – Dokumente mit Termin aus dieser Aufgabe, Abweichungen mit dieser Pendenz
  const docs = dokumenteAnAufgabe(id, pd.cq);
  const abws = abweichungenAnPendenz(id, pd.cq);
  const v = app.dokVorlageFuer(pd);
  const zusatzDok = [
    ...(docs.length ? [`\n\nTermin aus dieser Aufgabe bei ${docs.length} Dokument${docs.length === 1 ? '' : 'en'} (${docs.map((d) => dokumentName(d, v, pd.cq.systeme)).join(', ')}): der Bezug wird entfernt, das Datum bleibt als fester Termin.`] : []),
    ...(abws.length ? [`\n\nVerknüpft mit Abweichung ${abws.map((x) => x.nr).join(', ')}: der Verweis wird entfernt.`] : []),
  ].join('');
  const zusatzRisiko = risikoLoeschHinweis(pd, 'aufgabe', id);
  const zusatzSitzung = sitzungLoeschHinweis(pd, id);
  if (!confirm(`«${a.nr} ${a.titel}» löschen?${zusatz}${zusatzDok}${zusatzRisiko}${zusatzSitzung}`)) return false;
  const jetzt = zeitstempel();
  // R2 RR6: Risiko-Verweise (Bezug, Pendenz einer Massnahme) zuerst entfernen
  if (zusatzRisiko) {
    if (!(await risikoVerweiseEntfernen(pd, 'aufgabe', id))) return false;
    pd = app.stand?.projekte.find((p) => p.ordner === pd.ordner) ?? pd;
  }
  if (docs.length || abws.length) {
    let cq = aufgabeBezugEntfernen(a, pd.cq, jetzt);
    cq = pendenzBezugEntfernen(id, cq, jetzt);
    const altDok = new Map(pd.cq.dokumente.map((d) => [d.id, d]));
    const altAbw = new Map(pd.cq.abweichungen.map((x) => [x.id, x]));
    const eintraege = [
      ...cq.dokumente.filter((d) => altDok.get(d.id) !== d).map((d) => ({ objekt: 'dokument' as const, objektId: d.id, aktion: 'geaendert' as const, ...feldDiff(altDok.get(d.id)!, d) })),
      ...cq.abweichungen.filter((x) => altAbw.get(x.id) !== x).map((x) => ({ objekt: 'abweichung' as const, objektId: x.id, aktion: 'geaendert' as const, ...feldDiff(altAbw.get(x.id)!, x) })),
    ];
    if (!(await app.cqSchreiben(pd.ordner, cq, eintraege))) {
      if (zusatzRisiko) app.melde('info', `${a.nr} nicht gelöscht; der Verweis im Risiko wurde bereits entfernt.`);
      return false;
    }
    pd = app.stand?.projekte.find((p) => p.ordner === pd.ordner) ?? pd;
  }
  const liste = aufgabeEntfernen(id, pd.planung.aufgaben, jetzt);
  const neuNachId = new Map(liste.map((x) => [x.id, x]));
  const ok = await app.planungSchreiben(
    pd.ordner,
    liste,
    [
      { objekt: 'aufgabe', objektId: id, aktion: 'geloescht', alt: a },
      ...f.betroffene.map((b) => ({ objekt: 'aufgabe' as const, objektId: b.id, aktion: 'geaendert' as const, ...aufgabeDiff(b, neuNachId.get(b.id)!) })),
    ],
    `Gelöscht: ${a.nr} ${a.titel}`,
  );
  // Sitzungs-Verweise erst nach dem Löschen entfernen (QA S2 B6): scheitert dies, zeigt die Sitzung den Punkt
  // trotzdem als «Pendenz gelöscht» (unbekannter Verweis), es geht keine Verknüpfung verloren.
  if (ok && zusatzSitzung) await sitzungVerweiseEntfernen(pd, id);
  // QA R2 B7
  if (!ok && zusatzRisiko) app.melde('info', `${a.nr} nicht gelöscht; der Verweis im Risiko wurde bereits entfernt.`);
  return ok;
}

/** Namen für «Wartet auf» (Vorschläge): aktive Personen und Lieferanten. */
export function wartetAufVorschlaege(): string[] {
  const s = app.stand;
  if (!s) return [];
  return [...s.personen.personen.filter((p) => p.aktiv).map((p) => p.name), ...s.lieferanten.lieferanten.map((l) => l.name)];
}
