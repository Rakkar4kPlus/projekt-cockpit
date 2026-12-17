// Modul 5 «Übersicht über alle Projekte» (08-uebersicht.md, Ü2). Reine Logik, ohne Browser-APIs.
import type { DokVorlage } from './dokumentVorlage';
import { ablaufVon, dokFaelligkeit, dokVerzugTage, dokumentName } from './dokumente';
import { abwVerzugTage } from './abweichungen';
import { punchUeberfaellig, punchVerzugTage } from './punch';
import type { Ampel, Kennzahlen } from './kennzahlen';
import { gefaehrdetDurch, istImVerzug, plusTage, tageZwischen, vergleicheNr, verzug, verzugText } from './planung';
import { kennzahl, istOffen as risikoOffen, pruefungFaellig, stufe } from './risiken';
import type { Aufgabe, CqDokumente, Risiken, Status } from './types';

/** Ampel eines Bereichs; «neutral» = nichts zu bewerten (kein Budget, keine Dokumente …); «fehler» = Datei fehlerhaft. */
export type LageAmpel = Exclude<Ampel, 'neutral'> | 'neutral' | 'fehler';

export interface LageEingabe {
  ordner: string;
  projektNr: string;
  bezeichnung: string;
  status: Status;
  testdaten?: boolean;
  /** Kennzahlen der Projektwurzel; fehlt, wenn keine Struktur */
  kosten?: Kennzahlen;
  aufgaben: readonly Aufgabe[];
  cq: CqDokumente;
  cqFehler?: string;
  vorlage: DokVorlage;
  risiken: Risiken;
  risikenFehler?: string;
}

export interface Bereich {
  ampel: LageAmpel;
  /** Kurztext für die Zelle, z. B. «2 im Verzug» */
  text: string;
  /** Gründe (nicht grün) als ganze Sätze */
  gruende: string[];
  /** davon die Gründe, die den Bereich rot machen (für «im Soll») */
  rot: string[];
}

export interface ProjektLage {
  ordner: string;
  projektNr: string;
  bezeichnung: string;
  status: Status;
  testdaten: boolean;
  kosten: Bereich;
  termine: Bereich & { vorgaengeVerzug: number; meilensteineVerzug: number; meilensteineGefaehrdet: number; pendenzenUeberfaellig: number; naechsterMeilenstein?: Aufgabe; naechsterGefaehrdet: boolean };
  dokumente: Bereich & { ueberfaellig: number; abwKritisch: number; abwMajorUeberfaellig: number; abwOffen: number; punchUeberfaellig: number };
  risiken: Bereich & { hoch: number; pruefungFaellig: number };
  /** F3: kein Bereich rot */
  imSoll: boolean;
  /** nur die Gründe, die einen Bereich rot machen */
  gruendeRot: string[];
}

const n = (z: number, ein: string, mehr: string) => `${z} ${z === 1 ? ein : mehr}`;
const prozent = (bp: number) => `${Math.round(bp / 100)} %`;

/** Kosten (Kap. 3): Ausschöpfungs-Ampel der Wurzel; rot auch bei Blatt über Budget. */
export function kostenBereich(k: Kennzahlen | undefined): Bereich {
  if (!k) return { ampel: 'neutral', text: 'keine Struktur', gruende: [], rot: [] };
  const verbrauch = k.obligo + k.ist;
  if (k.budget === 0 && verbrauch === 0 && k.roteBlaetter === 0) return { ampel: 'neutral', text: 'kein Budget', gruende: [], rot: [] };
  const gruende: string[] = [];
  const quote = k.ausschoepfungBp === null ? (k.budget === 0 && verbrauch === 0 ? 'kein Budget' : 'ohne Budget') : prozent(k.ausschoepfungBp);
  let ampel: LageAmpel = k.ampel === 'neutral' ? 'gruen' : k.ampel;
  if (k.ampel === 'rot') gruende.push(k.budget === 0 ? 'Kosten ohne Budget' : `Ausschöpfung ${quote}`);
  if (k.roteBlaetter > 0) {
    ampel = 'rot';
    gruende.push(`${n(k.roteBlaetter, 'Element', 'Elemente')} über Budget`);
  }
  if (ampel === 'orange') gruende.push(`Ausschöpfung ${quote}`);
  const text = k.roteBlaetter > 0 ? `${quote} · ${k.roteBlaetter} über Budget` : quote;
  return { ampel, text, gruende, rot: ampel === 'rot' ? gruende : [] };
}

/** Termine (Kap. 3, F2): rot = Vorgang/Meilenstein im Verzug; orange = Pendenz überfällig oder Meilenstein gefährdet. */
export function termineBereich(aufgaben: readonly Aufgabe[], heute: string): ProjektLage['termine'] {
  const vorgaengeVerzug = aufgaben.filter((a) => a.art === 'vorgang' && istImVerzug(a, heute)).length;
  const meilensteineVerzug = aufgaben.filter((a) => a.art === 'meilenstein' && istImVerzug(a, heute)).length;
  const pendenzenUeberfaellig = aufgaben.filter((a) => a.art === 'pendenz' && istImVerzug(a, heute)).length;
  const meilensteineGefaehrdet = aufgaben.filter((a) => a.art === 'meilenstein' && gefaehrdetDurch(a, aufgaben, heute)).length;
  const naechsterMeilenstein = aufgaben
    .filter((a) => a.art === 'meilenstein' && a.status !== 'erledigt' && a.datum && a.datum >= heute)
    .sort((a, b) => a.datum!.localeCompare(b.datum!) || vergleicheNr(a.nr, b.nr))[0];
  const rotG: string[] = [];
  if (vorgaengeVerzug) rotG.push(`${n(vorgaengeVerzug, 'Vorgang', 'Vorgänge')} im Verzug`);
  if (meilensteineVerzug) rotG.push(`${n(meilensteineVerzug, 'Meilenstein', 'Meilensteine')} im Verzug`);
  const gruende = [...rotG];
  if (meilensteineGefaehrdet) gruende.push(`${n(meilensteineGefaehrdet, 'Meilenstein', 'Meilensteine')} gefährdet`);
  if (pendenzenUeberfaellig) gruende.push(`${n(pendenzenUeberfaellig, 'Pendenz', 'Pendenzen')} überfällig`);
  const rot = vorgaengeVerzug + meilensteineVerzug;
  const ampel: LageAmpel = !aufgaben.length ? 'neutral' : rot ? 'rot' : pendenzenUeberfaellig || meilensteineGefaehrdet ? 'orange' : 'gruen';
  const text = !aufgaben.length ? 'keine Planung' : (gruende[0] ?? 'im Plan');
  const naechsterGefaehrdet = !!naechsterMeilenstein && !!gefaehrdetDurch(naechsterMeilenstein, aufgaben, heute);
  return {
    ampel,
    text,
    gruende,
    rot: rotG,
    vorgaengeVerzug,
    meilensteineVerzug,
    meilensteineGefaehrdet,
    pendenzenUeberfaellig,
    naechsterGefaehrdet,
    ...(naechsterMeilenstein ? { naechsterMeilenstein } : {}),
  };
}

/** Dokumente (Kap. 3): rot = Abweichung Kritisch offen; orange = Dokument, Abweichung Major oder Punchpunkt (Aktion/Frage) überfällig (F8). */
export function dokumenteBereich(cq: CqDokumente, cqFehler: string | undefined, v: DokVorlage, aufgaben: readonly Aufgabe[], heute: string): ProjektLage['dokumente'] {
  const leer = { ueberfaellig: 0, abwKritisch: 0, abwMajorUeberfaellig: 0, abwOffen: 0, punchUeberfaellig: 0 };
  if (cqFehler) return { ampel: 'fehler', text: 'Datei fehlerhaft', gruende: ['dokumente.json fehlerhaft'], rot: [], ...leer };
  if (!cq.dokumente.length && !cq.abweichungen.length && !(cq.punch ?? []).some((p) => p.art !== 'information')) return { ampel: 'neutral', text: 'keine Dokumente', gruende: [], rot: [], ...leer };
  const ueberfaellig = cq.dokumente.filter((d) => dokVerzugTage(d, ablaufVon(v, d), aufgaben, heute) > 0).length;
  const offen = cq.abweichungen.filter((a) => a.status !== 'geschlossen');
  const abwKritisch = offen.filter((a) => a.klasse === 'kritisch').length;
  const abwMajorUeberfaellig = offen.filter((a) => a.klasse === 'major' && abwVerzugTage(a, heute) > 0).length;
  const gruende: string[] = [];
  if (abwKritisch) gruende.push(`${n(abwKritisch, 'kritische Abweichung', 'kritische Abweichungen')} offen`);
  if (ueberfaellig) gruende.push(`${n(ueberfaellig, 'Dokument', 'Dokumente')} überfällig`);
  if (abwMajorUeberfaellig) gruende.push(`${n(abwMajorUeberfaellig, 'Abweichung Major', 'Abweichungen Major')} überfällig`);
  const pu = punchUeberfaellig(cq.punch ?? [], heute).length;
  if (pu) gruende.push(`${n(pu, 'Punchpunkt', 'Punchpunkte')} überfällig`);
  const ampel: LageAmpel = abwKritisch ? 'rot' : ueberfaellig || abwMajorUeberfaellig || pu ? 'orange' : 'gruen';
  return { ampel, text: gruende[0] ?? 'im Plan', gruende, rot: abwKritisch ? [gruende[0]!] : [], ueberfaellig, abwKritisch, abwMajorUeberfaellig, abwOffen: offen.length, punchUeberfaellig: pu };
}

/** Risiken (Kap. 3): rot = Risiko «hoch» offen; orange = Überprüfung fällig. */
export function risikenBereich(r: Risiken, fehler: string | undefined, heute: string): ProjektLage['risiken'] {
  if (fehler) return { ampel: 'fehler', text: 'Datei fehlerhaft', gruende: ['risiken.json fehlerhaft'], rot: [], hoch: 0, pruefungFaellig: 0 };
  const offen = r.risiken.filter(risikoOffen);
  if (!r.risiken.length) return { ampel: 'neutral', text: 'keine Risiken', gruende: [], rot: [], hoch: 0, pruefungFaellig: 0 };
  const hoch = offen.filter((x) => stufe(x) === 'hoch').length;
  const pf = offen.filter((x) => pruefungFaellig(x, heute)).length;
  const gruende: string[] = [];
  if (hoch) gruende.push(`${n(hoch, 'Risiko', 'Risiken')} «hoch»`);
  if (pf) gruende.push(`${n(pf, 'Überprüfung', 'Überprüfungen')} fällig`);
  const ampel: LageAmpel = hoch ? 'rot' : pf ? 'orange' : 'gruen';
  return { ampel, text: gruende[0] ?? `${offen.length} offen`, gruende, rot: hoch ? [gruende[0]!] : [], hoch, pruefungFaellig: pf };
}

export function lageProjekt(e: LageEingabe, heute: string): ProjektLage {
  const kosten = kostenBereich(e.kosten);
  const termine = termineBereich(e.aufgaben, heute);
  const dokumente = dokumenteBereich(e.cq, e.cqFehler, e.vorlage, e.aufgaben, heute);
  const risiken = risikenBereich(e.risiken, e.risikenFehler, heute);
  const bereiche = [kosten, termine, dokumente, risiken];
  const gruendeRot = bereiche.flatMap((b) => b.rot);
  return {
    ordner: e.ordner,
    projektNr: e.projektNr,
    bezeichnung: e.bezeichnung,
    status: e.status,
    testdaten: !!e.testdaten,
    kosten,
    termine,
    dokumente,
    risiken,
    imSoll: !bereiche.some((b) => b.ampel === 'rot'),
    gruendeRot,
  };
}

export interface Kopfzahlen {
  projekte: number;
  imSoll: number;
  budget: number;
  ist: number;
  rest: number;
  pendenzenUeberfaellig: number;
  /** Meilensteine in Gefahr: gefährdet oder selbst im Verzug */
  meilensteineGefaehrdet: number;
  risikenHoch: number;
}

/** Kopfkennzahlen über die (sichtbaren) Projekte; Geld in Rappen, Summen aus den Wurzel-Kennzahlen. */
export function kopfzahlen(l: readonly ProjektLage[], kosten: ReadonlyMap<string, Kennzahlen | undefined>): Kopfzahlen {
  const z: Kopfzahlen = { projekte: l.length, imSoll: 0, budget: 0, ist: 0, rest: 0, pendenzenUeberfaellig: 0, meilensteineGefaehrdet: 0, risikenHoch: 0 };
  for (const x of l) {
    if (x.imSoll) z.imSoll++;
    const k = kosten.get(x.ordner);
    if (k) {
      z.budget += k.budget;
      z.ist += k.ist;
      z.rest += k.rest;
    }
    z.pendenzenUeberfaellig += x.termine.pendenzenUeberfaellig;
    z.meilensteineGefaehrdet += x.termine.meilensteineGefaehrdet + x.termine.meilensteineVerzug;
    z.risikenHoch += x.risiken.hoch;
  }
  return z;
}

/** Abgeschlossene standardmässig ausblenden; «nur nicht im Soll». */
export function filtereLagen(l: readonly ProjektLage[], f: { abgeschlossene: boolean; nurNichtImSoll: boolean }): ProjektLage[] {
  return l.filter((x) => (f.abgeschlossene || x.status !== 'abgeschlossen') && (!f.nurNichtImSoll || !x.imSoll));
}

// ---------------------------------------------------------------- Listen über alle Projekte (F5)

export interface ListenProjekt {
  ordner: string;
  projektNr: string;
  aufgaben: readonly Aufgabe[];
  cq: CqDokumente;
  vorlage: DokVorlage;
  risiken: Risiken;
}

export interface MeilensteinZeile {
  ordner: string;
  projektNr: string;
  aufgabe: Aufgabe;
  datum: string;
  inTagen: number;
  gefaehrdet: boolean;
}

export interface UeberfaelligZeile {
  ordner: string;
  projektNr: string;
  art: 'aufgabe' | 'dokument' | 'punch';
  aufgabeArt?: Aufgabe['art'];
  id: string;
  nr: string;
  titel: string;
  faellig: string;
  tage: number;
  /** «3 Tage überfällig», «Start verpasst (2 Tage)» */
  text: string;
  verantwortlich?: string;
}

export interface RisikoZeile {
  ordner: string;
  projektNr: string;
  id: string;
  nr: string;
  titel: string;
  kennzahl: number;
  verantwortlich?: string;
}

/** Offene Meilensteine von heute bis heute + tage, nach Datum. */
export function naechsteMeilensteine(p: readonly ListenProjekt[], heute: string, tage = 30): MeilensteinZeile[] {
  const bis = plusTage(heute, tage);
  return p
    .flatMap((x) =>
      x.aufgaben
        .filter((a) => a.art === 'meilenstein' && a.status !== 'erledigt' && a.datum && a.datum >= heute && a.datum <= bis)
        .map((a) => ({ ordner: x.ordner, projektNr: x.projektNr, aufgabe: a, datum: a.datum!, inTagen: tageZwischen(heute, a.datum!), gefaehrdet: !!gefaehrdetDurch(a, x.aufgaben, heute) })),
    )
    .sort((a, b) => a.datum.localeCompare(b.datum) || vergleicheNr(a.projektNr, b.projektNr) || vergleicheNr(a.aufgabe.nr, b.aufgabe.nr));
}

/** Überfällige Aufgaben (Vorgänge, Meilensteine, Pendenzen), Dokumente und Punchpunkte, am längsten überfällig zuerst. */
export function ueberfaelliges(p: readonly ListenProjekt[], heute: string): UeberfaelligZeile[] {
  const z: UeberfaelligZeile[] = [];
  for (const x of p) {
    for (const a of x.aufgaben) {
      const v = verzug(a, heute);
      if (!v || v.art === 'heute') continue;
      z.push({ ordner: x.ordner, projektNr: x.projektNr, art: 'aufgabe', aufgabeArt: a.art, id: a.id, nr: a.nr, titel: a.titel, faellig: plusTage(heute, -v.tage), tage: v.tage, text: verzugText(v), ...(a.verantwortlich ? { verantwortlich: a.verantwortlich } : {}) });
    }
    for (const d of x.cq.dokumente) {
      const t = dokVerzugTage(d, ablaufVon(x.vorlage, d), x.aufgaben, heute);
      if (!t) continue;
      z.push({ ordner: x.ordner, projektNr: x.projektNr, art: 'dokument', id: d.id, nr: dokumentName(d, x.vorlage, x.cq.systeme), titel: d.titel ?? x.vorlage.typen.find((ty) => ty.key === d.typ)?.name ?? d.typ, faellig: dokFaelligkeit(d, x.aufgaben) ?? plusTage(heute, -t), tage: t, text: `${t} ${t === 1 ? 'Tag' : 'Tage'} überfällig`, ...(d.verantwortlich ? { verantwortlich: d.verantwortlich } : {}) });
    }
  }
  for (const x of p)
    for (const q of punchUeberfaellig(x.cq.punch ?? [], heute)) {
      const t = punchVerzugTage(q, heute);
      z.push({ ordner: x.ordner, projektNr: x.projektNr, art: 'punch', id: q.id, nr: q.nr, titel: q.titel, faellig: q.faelligAm!, tage: t, text: `${t} ${t === 1 ? 'Tag' : 'Tage'} überfällig`, ...(q.verantwortlich ? { verantwortlich: q.verantwortlich } : {}) });
    }
  return z.sort((a, b) => b.tage - a.tage || vergleicheNr(a.projektNr, b.projektNr) || vergleicheNr(a.nr, b.nr));
}

/** Offene Risiken «hoch», höchste Kennzahl zuerst. */
export function risikenHoch(p: readonly ListenProjekt[]): RisikoZeile[] {
  return p
    .flatMap((x) =>
      x.risiken.risiken
        .filter((r) => risikoOffen(r) && stufe(r) === 'hoch')
        .map((r) => ({ ordner: x.ordner, projektNr: x.projektNr, id: r.id, nr: r.nr, titel: r.titel, kennzahl: kennzahl(r), ...(r.verantwortlich ? { verantwortlich: r.verantwortlich } : {}) })),
    )
    .sort((a, b) => b.kennzahl - a.kennzahl || vergleicheNr(a.projektNr, b.projektNr) || vergleicheNr(a.nr, b.nr));
}
