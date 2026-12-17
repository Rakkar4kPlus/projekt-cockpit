// Modul 6 «Sitzungen» (09-sitzungen-punchliste.md, S2). Reine Logik, ohne Browser-APIs.
import { faelligkeit, istIsoDatum, kalenderwoche, neueAufgabe, nummernVorschlag, plusTage, statusSetzen, vergleicheNr } from './planung';
import type { Aufgabe, Sitzung, SitzungsArt, SitzungsPunkt, SitzungsPunktTyp, Sitzungen } from './types';

export const LEERE_SITZUNGEN: Sitzungen = { schemaVersion: 1, sitzungen: [] };

/** AC2 F1: Standardarten; eigene Arten in den Einstellungen. */
export const STANDARD_SITZUNGSARTEN: readonly SitzungsArt[] = [
  { key: 'jourfixe', name: 'Jour fixe', kurz: 'JF' },
  { key: 'kickoff', name: 'Kick-off', kurz: 'KO' },
  { key: 'begehung', name: 'Begehung', kurz: 'BG' },
  { key: 'fat', name: 'FAT', kurz: 'FAT' },
  { key: 'sat', name: 'SAT', kurz: 'SAT' },
  { key: 'sonstige', name: 'Sonstige', kurz: 'S' },
];

export const PUNKT_TYP_TEXT: Record<SitzungsPunktTyp, string> = { info: 'Info', beschluss: 'Beschluss', pendenz: 'Pendenz' };
export const PUNKT_TYPEN: readonly SitzungsPunktTyp[] = ['info', 'beschluss', 'pendenz'];
export const SITZUNG_STATUS_TEXT: Record<Sitzung['status'], string> = { entwurf: 'Entwurf', abgeschlossen: 'Abgeschlossen' };

export function sitzungsArten(cfg: { sitzungsArten?: SitzungsArt[] } | null | undefined): SitzungsArt[] {
  return cfg?.sitzungsArten?.length ? cfg.sitzungsArten : [...STANDARD_SITZUNGSARTEN];
}

export function artVon(arten: readonly SitzungsArt[], key: string): SitzungsArt {
  return arten.find((a) => a.key === key) ?? { key, name: key, kurz: key.slice(0, 3).toUpperCase() || 'S' };
}

/** Anzeige: «Jour fixe KW 50» bzw. Titel, wenn gesetzt. */
export function sitzungTitel(s: Pick<Sitzung, 'titel' | 'art' | 'datum'>, arten: readonly SitzungsArt[]): string {
  return s.titel?.trim() || artVon(arten, s.art).name;
}

/** Nummer «<Kurz>-NN», fortlaufend je Präfix (N2: Vorschlag, immer änderbar). */
export function naechsteSitzungNr(liste: readonly Sitzung[], art: SitzungsArt): string {
  const praefix = art.kurz.trim() || 'S';
  const re = new RegExp(`^${praefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(\\d+)$`, 'i');
  let max = 0;
  for (const s of liste) {
    const m = re.exec(s.nr.trim());
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${praefix}-${String(max + 1).padStart(2, '0')}`;
}

export function vorschlagTitel(art: SitzungsArt, datum: string): string {
  return art.key === 'jourfixe' ? `${art.name} KW ${kalenderwoche(datum).woche}` : '';
}

export function neueSitzung(
  felder: Partial<Sitzung> & { id: string; nr: string; art: string; datum: string },
  jetzt: string,
): Sitzung {
  return bereinigeSitzung({ teilnehmer: [], punkte: [], status: 'entwurf', ...felder, erstellt: jetzt, geaendert: jetzt });
}

/** «Nächste Sitzung»: Art, Teilnehmer, Externe, Ort und Zeit übernehmen; Datum + 7 Tage [ANNAHME]. */
export function folgeSitzung(vorher: Sitzung, k: { id: string; liste: readonly Sitzung[]; arten: readonly SitzungsArt[]; jetzt: string }): Sitzung {
  const art = artVon(k.arten, vorher.art);
  const datum = plusTage(vorher.datum, 7);
  const titel = vorschlagTitel(art, datum);
  return neueSitzung(
    {
      id: k.id,
      nr: naechsteSitzungNr(k.liste, art),
      art: vorher.art,
      datum,
      ...(titel ? { titel } : {}),
      ...(vorher.zeit ? { zeit: vorher.zeit } : {}),
      ...(vorher.ort ? { ort: vorher.ort } : {}),
      teilnehmer: [...vorher.teilnehmer, ...(vorher.entschuldigt ?? [])],
      ...(vorher.extern?.length ? { extern: vorher.extern.map((e) => ({ ...e })) } : {}),
    },
    k.jetzt,
  );
}

/** Leere Texte entfernen, leere Punkte (ohne Pendenz) streichen, abgeschlossenAm folgt dem Status. */
export function bereinigeSitzung(s: Sitzung, heute?: string): Sitzung {
  const n: Sitzung = { ...s, nr: s.nr.trim() };
  for (const f of ['titel', 'zeit', 'ort', 'notiz'] as const) {
    const v = n[f]?.trim();
    if (v) n[f] = v;
    else delete n[f];
  }
  // «9:00» / «9.00» → «09:00»
  const z = n.zeit ? /^(\d{1,2})[:.](\d{2})$/.exec(n.zeit) : null;
  if (z) n.zeit = `${z[1]!.padStart(2, '0')}:${z[2]}`;
  n.teilnehmer = [...new Set(n.teilnehmer)];
  const entschuldigt = [...new Set(n.entschuldigt ?? [])].filter((id) => !n.teilnehmer.includes(id));
  if (entschuldigt.length) n.entschuldigt = entschuldigt;
  else delete n.entschuldigt;
  const extern = (n.extern ?? []).map((e) => ({ name: e.name.trim(), ...(e.firma?.trim() ? { firma: e.firma.trim() } : {}) })).filter((e) => e.name);
  if (extern.length) n.extern = extern;
  else delete n.extern;
  n.punkte = n.punkte
    .map((p) => {
      const q: SitzungsPunkt = { ...p, titel: p.titel.trim() };
      if (q.notiz?.trim()) q.notiz = q.notiz.trim();
      else delete q.notiz;
      return q;
    })
    .filter((p) => p.titel || p.notiz || p.pendenzId);
  const stand = (n.pendenzenStand ?? []).map((x) => ({ aufgabeId: x.aufgabeId, stand: x.stand.trim() })).filter((x) => x.stand);
  if (stand.length) n.pendenzenStand = stand;
  else delete n.pendenzenStand;
  if (n.status === 'abgeschlossen') {
    if (!n.abgeschlossenAm && heute) n.abgeschlossenAm = heute;
  } else delete n.abgeschlossenAm;
  return n;
}

export interface Pruefung {
  fehler: string[];
  warnungen: string[];
}

export function pruefeSitzung(s: Sitzung, alle: readonly Sitzung[], arten: readonly SitzungsArt[]): Pruefung {
  const fehler: string[] = [];
  const warnungen: string[] = [];
  if (!s.nr.trim()) fehler.push('Nummer fehlt');
  if (!istIsoDatum(s.datum)) fehler.push('Datum fehlt oder ungültig');
  if (s.zeit && !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.zeit)) fehler.push('Zeit ungültig (HH:MM)');
  if (s.punkte.some((p) => !p.titel.trim() && (p.notiz?.trim() || p.typ === 'pendenz'))) fehler.push('Punkt ohne Titel');
  if (s.nr.trim() && alle.some((x) => x.id !== s.id && x.nr.trim().toLowerCase() === s.nr.trim().toLowerCase())) warnungen.push(`Nummer «${s.nr.trim()}» gibt es schon`);
  if (!arten.some((a) => a.key === s.art)) warnungen.push(`Art «${s.art}» ist in den Einstellungen nicht (mehr) vorhanden`);
  return { fehler, warnungen };
}

/** Neueste zuerst (Datum, dann Zeit, dann Nummer). */
export function sortiereSitzungen(l: readonly Sitzung[]): Sitzung[] {
  return [...l].sort((a, b) => b.datum.localeCompare(a.datum) || (b.zeit ?? '').localeCompare(a.zeit ?? '') || vergleicheNr(b.nr, a.nr));
}

/** Pendenz in der Planung aus einem Sitzungspunkt (Quelle «JF-03 vom 12.12.2026»). */
export function pendenzAusPunkt(
  s: Pick<Sitzung, 'nr' | 'datum'>,
  p: SitzungsPunkt,
  f: { verantwortlich?: string; faelligAm?: string },
  k: { aufgaben: readonly Aufgabe[]; id: string; jetzt: string },
): Aufgabe {
  const [j, m, t] = s.datum.split('-');
  return neueAufgabe(
    'pendenz',
    {
      id: k.id,
      nr: nummernVorschlag(k.aufgaben, 'pendenz'),
      titel: p.titel.trim(),
      ...(p.notiz?.trim() ? { notiz: p.notiz.trim() } : {}),
      ...(f.verantwortlich ? { verantwortlich: f.verantwortlich } : {}),
      ...(f.faelligAm ? { faelligAm: f.faelligAm } : {}),
      quelle: `${s.nr} vom ${t}.${m}.${j}`,
    },
    k.jetzt,
  );
}

/** F2: offene Pendenzen des Projekts zur Besprechung (ohne die in dieser Sitzung entstandenen), nach Fälligkeit. */
export function offenePendenzen(aufgaben: readonly Aufgabe[], s?: Pick<Sitzung, 'punkte'>): Aufgabe[] {
  const eigene = new Set((s?.punkte ?? []).map((p) => p.pendenzId).filter(Boolean));
  return aufgaben
    .filter((a) => a.art === 'pendenz' && a.status !== 'erledigt' && !eigene.has(a.id))
    .sort((a, b) => (faelligkeit(a) ?? '9999').localeCompare(faelligkeit(b) ?? '9999') || vergleicheNr(a.nr, b.nr));
}

/** Änderungen an Pendenzen aus der Sitzung (erledigt abhaken, Termin verschieben) auf die Planung anwenden. */
export function pendenzAenderungen(
  aufgaben: readonly Aufgabe[],
  aenderungen: ReadonlyMap<string, { erledigt?: boolean; faelligAm?: string; verantwortlich?: string }>,
  heute: string,
  jetzt: string,
): { liste: Aufgabe[]; geaendert: { alt: Aufgabe; neu: Aufgabe }[] } {
  const geaendert: { alt: Aufgabe; neu: Aufgabe }[] = [];
  const liste = aufgaben.map((a) => {
    const c = aenderungen.get(a.id);
    if (!c) return a;
    let n = a;
    if (c.faelligAm !== undefined && c.faelligAm !== (a.faelligAm ?? '') && (c.faelligAm === '' || istIsoDatum(c.faelligAm))) {
      n = { ...n };
      if (c.faelligAm) n.faelligAm = c.faelligAm;
      else delete n.faelligAm;
    }
    if (c.verantwortlich !== undefined && c.verantwortlich !== (a.verantwortlich ?? '')) {
      n = { ...n };
      if (c.verantwortlich) n.verantwortlich = c.verantwortlich;
      else delete n.verantwortlich;
    }
    if (c.erledigt && n.status !== 'erledigt') n = statusSetzen(n, 'erledigt', heute);
    if (n === a) return a;
    n = { ...n, geaendert: jetzt };
    geaendert.push({ alt: a, neu: n });
    return n;
  });
  return { liste, geaendert };
}

export function anzahlOffenePendenzen(s: Sitzung, aufgaben: readonly Aufgabe[]): number {
  const offen = new Set(aufgaben.filter((a) => a.status !== 'erledigt').map((a) => a.id));
  return s.punkte.filter((p) => p.pendenzId && offen.has(p.pendenzId)).length;
}

/** Löschschutz Aufgabe: Sitzungen, die auf diese Pendenz verweisen. */
export function sitzungenAnPendenz(aufgabeId: string, d: Sitzungen): Sitzung[] {
  return d.sitzungen.filter((s) => s.punkte.some((p) => p.pendenzId === aufgabeId) || s.pendenzenStand?.some((x) => x.aufgabeId === aufgabeId));
}

/** Verweis auf eine gelöschte Pendenz entfernen (Punkt bleibt; Stand-Eintrag entfällt). */
export function pendenzVerweisEntfernen(aufgabeId: string, d: Sitzungen, jetzt: string): Sitzungen {
  return {
    ...d,
    sitzungen: d.sitzungen.map((s) => {
      if (!sitzungenAnPendenz(aufgabeId, { ...d, sitzungen: [s] }).length) return s;
      const n: Sitzung = {
        ...s,
        punkte: s.punkte.map((p) => {
          if (p.pendenzId !== aufgabeId) return p;
          const q = { ...p };
          delete q.pendenzId;
          return q;
        }),
        geaendert: jetzt,
      };
      const stand = (s.pendenzenStand ?? []).filter((x) => x.aufgabeId !== aufgabeId);
      if (stand.length) n.pendenzenStand = stand;
      else delete n.pendenzenStand;
      return n;
    }),
  };
}

/** Sitzungsart ist irgendwo in Gebrauch (Löschen in den Einstellungen gesperrt). */
export function artInGebrauch(key: string, alle: readonly Sitzungen[]): number {
  return alle.reduce((n, d) => n + d.sitzungen.filter((s) => s.art === key).length, 0);
}

/** Schlüssel für eine neue Art aus dem Namen. */
export function neuerArtKey(name: string, vorhanden: readonly SitzungsArt[]): string {
  const basis =
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '')
      .slice(0, 20) || 'art';
  let k = basis;
  for (let i = 2; vorhanden.some((a) => a.key === k); i++) k = `${basis}${i}`;
  return k;
}

/** Arten aus den Einstellungen prüfen. */
export function pruefeArten(arten: readonly SitzungsArt[]): string[] {
  const f: string[] = [];
  if (!arten.length) f.push('Mindestens eine Sitzungsart nötig');
  const namen = new Set<string>();
  const kurz = new Set<string>();
  for (const a of arten) {
    if (!a.name.trim()) f.push('Sitzungsart ohne Namen');
    else if (namen.has(a.name.trim().toLowerCase())) f.push(`Sitzungsart «${a.name.trim()}» doppelt`);
    namen.add(a.name.trim().toLowerCase());
    if (!/^[A-Za-z0-9ÄÖÜäöü]{1,5}$/.test(a.kurz.trim())) f.push(`Kürzel «${a.kurz}» ungültig (1–5 Buchstaben/Ziffern)`);
    else if (kurz.has(a.kurz.trim().toUpperCase())) f.push(`Kürzel «${a.kurz.trim()}» doppelt`);
    kurz.add(a.kurz.trim().toUpperCase());
  }
  return f;
}

/** Lädt sitzungen.json nachsichtig: Fehler machen das Modul schreibgeschützt, die Datei bleibt unverändert. */
export function ladeSitzungDatei(roh: unknown): { daten: Sitzungen; fehler: string[] } {
  const fehler: string[] = [];
  if (!roh || typeof roh !== 'object') return { daten: { ...LEERE_SITZUNGEN, sitzungen: [] }, fehler: ['kein Objekt'] };
  const x = roh as Record<string, unknown>;
  let roheListe: Record<string, unknown>[] = [];
  if (x.sitzungen !== undefined) {
    if (!Array.isArray(x.sitzungen)) fehler.push('Feld «sitzungen» ist keine Liste');
    else {
      roheListe = x.sitzungen.filter((e): e is Record<string, unknown> => !!e && typeof e === 'object' && typeof (e as { id?: unknown }).id === 'string');
      if (roheListe.length < x.sitzungen.length) fehler.push(`«sitzungen»: ${x.sitzungen.length - roheListe.length} Eintrag/Einträge ohne ID`);
    }
  }
  const text = (v: unknown, std = ''): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : std);
  const ids = (v: unknown, wo: string): string[] => {
    if (v === undefined) return [];
    if (Array.isArray(v) && v.every((e) => typeof e === 'string')) return v;
    fehler.push(`${wo} ist keine Liste von IDs`);
    return [];
  };
  const sitzungen = roheListe.map((r) => {
    const wo = `Sitzung «${text(r.nr, '?')}»`;
    if (!istIsoDatum(r.datum)) fehler.push(`${wo}: Datum ungültig`);
    if (r.status !== 'entwurf' && r.status !== 'abgeschlossen') fehler.push(`${wo}: Status «${String(r.status)}» unbekannt`);
    if (r.abgeschlossenAm !== undefined && !istIsoDatum(r.abgeschlossenAm)) fehler.push(`${wo}: Abschlussdatum ungültig`);
    let punkte: SitzungsPunkt[] = [];
    if (Array.isArray(r.punkte)) {
      const ok = r.punkte.filter((p): p is Record<string, unknown> => !!p && typeof p === 'object' && typeof (p as { id?: unknown }).id === 'string');
      if (ok.length < r.punkte.length) fehler.push(`${wo}: ${r.punkte.length - ok.length} Punkt(e) ohne ID`);
      punkte = ok.map((p) => {
        if (!PUNKT_TYPEN.includes(p.typ as SitzungsPunktTyp)) fehler.push(`${wo}: Punkttyp «${String(p.typ)}» unbekannt`);
        if (p.notiz !== undefined && typeof p.notiz !== 'string') fehler.push(`${wo}: Notiz eines Punkts ist kein Text`);
        if (p.pendenzId !== undefined && typeof p.pendenzId !== 'string') fehler.push(`${wo}: Pendenz-Verweis ungültig`);
        return { ...p, titel: text(p.titel) } as unknown as SitzungsPunkt;
      });
    } else if (r.punkte !== undefined) fehler.push(`${wo}: «punkte» ist keine Liste`);
    if (r.pendenzenStand !== undefined && (!Array.isArray(r.pendenzenStand) || !r.pendenzenStand.every((e) => !!e && typeof e === 'object' && typeof e.aufgabeId === 'string' && typeof e.stand === 'string')))
      fehler.push(`${wo}: «pendenzenStand» ungültig (Liste mit aufgabeId und stand als Text erwartet)`);
    if (r.extern !== undefined && (!Array.isArray(r.extern) || !r.extern.every((e) => !!e && typeof e === 'object' && typeof e.name === 'string' && (e.firma === undefined || typeof e.firma === 'string'))))
      fehler.push(`${wo}: «extern» ungültig (Liste mit name/firma als Text erwartet)`);
    for (const k of ['titel', 'zeit', 'ort', 'notiz'] as const) if (r[k] !== undefined && typeof r[k] !== 'string') fehler.push(`${wo}: «${k}» ist kein Text`);
    return {
      ...r,
      nr: text(r.nr),
      art: text(r.art, 'sonstige'),
      datum: text(r.datum),
      teilnehmer: ids(r.teilnehmer, `${wo}: Teilnehmer`),
      ...(r.entschuldigt !== undefined ? { entschuldigt: ids(r.entschuldigt, `${wo}: entschuldigt`) } : {}),
      punkte,
    } as unknown as Sitzung;
  });
  return { daten: { schemaVersion: 1, sitzungen }, fehler };
}
