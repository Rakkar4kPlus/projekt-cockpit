// Modul 4 «Risiken» (07-risiken.md, R2). Reine Logik, ohne Browser-APIs.
import { istIsoDatum, nummernVorschlag, neueAufgabe, tageZwischen, vergleicheNr } from './planung';
import type {
  Aufgabe,
  Massnahme,
  Person,
  Risiken,
  Risiko,
  RisikoBezug,
  RisikoKategorie,
  RisikoStatus,
  RisikoStrategie,
  RisikoStufe,
  Skala,
} from './types';

export const LEERE_RISIKEN: Risiken = { schemaVersion: 1, risiken: [] };

export const KATEGORIE_TEXT: Record<RisikoKategorie, string> = {
  termin: 'Termin',
  technik: 'Technik',
  qualitaet: 'Qualität/GMP',
  hse: 'HSE',
  lieferant: 'Lieferant',
  ressourcen: 'Ressourcen',
  schnittstellen: 'Schnittstellen/Betrieb',
  sonstiges: 'Sonstiges',
};
export const KATEGORIEN = Object.keys(KATEGORIE_TEXT) as RisikoKategorie[];

export const STRATEGIE_TEXT: Record<RisikoStrategie, string> = {
  vermeiden: 'Vermeiden',
  vermindern: 'Vermindern',
  uebertragen: 'Übertragen',
  akzeptieren: 'Akzeptieren',
};
export const STRATEGIEN = Object.keys(STRATEGIE_TEXT) as RisikoStrategie[];

export const RISIKO_STATUS_TEXT: Record<RisikoStatus, string> = {
  offen: 'Offen',
  inBehandlung: 'In Behandlung',
  ueberwacht: 'Überwacht',
  eingetreten: 'Eingetreten',
  geschlossen: 'Geschlossen',
};
export const RISIKO_STATUS = Object.keys(RISIKO_STATUS_TEXT) as RisikoStatus[];

export const STUFE_TEXT: Record<RisikoStufe, string> = { niedrig: 'niedrig', mittel: 'mittel', hoch: 'hoch' };
export const STUFEN: RisikoStufe[] = ['hoch', 'mittel', 'niedrig'];

/** Hilfetexte zur Einstufung (F1). */
export const W_TEXT: Record<Skala, string> = { 1: 'unwahrscheinlich (< 10 %)', 2: 'möglich (10–50 %)', 3: 'wahrscheinlich (> 50 %)' };
export const A_TEXT: Record<Skala, string> = {
  1: 'gering (Verzug < 1 Woche, kein Einfluss auf Qualität)',
  2: 'mittel (Verzug 1–4 Wochen oder Nacharbeit)',
  3: 'hoch (Verzug > 4 Wochen, Meilenstein gefährdet, GMP/HSE betroffen)',
};
export const W_KURZ: Record<Skala, string> = { 1: 'unwahrscheinlich', 2: 'möglich', 3: 'wahrscheinlich' };
export const A_KURZ: Record<Skala, string> = { 1: 'gering', 2: 'mittel', 3: 'hoch' };
export const SKALA: Skala[] = [1, 2, 3];

/** Kennzahl W × A (1–9). */
export function kennzahl(r: Pick<Risiko, 'w' | 'a'>): number {
  return r.w * r.a;
}

/** Stufe: niedrig 1–2, mittel 3–4, hoch 6–9 (F1). */
export function stufeVon(k: number): RisikoStufe {
  return k >= 6 ? 'hoch' : k >= 3 ? 'mittel' : 'niedrig';
}

export function stufe(r: Pick<Risiko, 'w' | 'a'>): RisikoStufe {
  return stufeVon(kennzahl(r));
}

export function istOffen(r: Pick<Risiko, 'status'>): boolean {
  return r.status !== 'geschlossen';
}

/** Nummernvorschlag je Projekt: R-01, R-02 … (immer änderbar). */
export function naechsteRisikoNr(liste: readonly Risiko[]): string {
  let max = 0;
  for (const r of liste) {
    const m = /^R-(\d+)$/i.exec(r.nr.trim());
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `R-${String(max + 1).padStart(2, '0')}`;
}

export function neuesRisiko(
  felder: Partial<Risiko> & { id: string; nr: string; titel: string },
  heute: string,
  jetzt: string,
): Risiko {
  return bereinigeRisiko(
    {
      kategorie: 'sonstiges',
      w: 2,
      a: 2,
      strategie: 'vermindern',
      status: 'offen',
      massnahmen: [],
      erfasstAm: heute,
      ...felder,
      erstellt: jetzt,
      geaendert: jetzt,
    },
    heute,
  );
}

function bereinigeMassnahme(m: Massnahme): Massnahme {
  const n: Massnahme = { ...m, text: m.text.trim() };
  for (const k of ['verantwortlich', 'faelligAm', 'pendenzId'] as const) {
    const v = n[k];
    if (typeof v === 'string' && v.trim()) n[k] = v.trim();
    else delete n[k];
  }
  if (!n.erledigtAm) delete n.erledigtAm;
  return n;
}

/** Trimmt Texte, entfernt leere optionale Felder und leere Massnahmen; «geschlossenAm» folgt dem Status. */
export function bereinigeRisiko(r: Risiko, heute: string): Risiko {
  const n: Risiko = { ...r, nr: r.nr.trim(), titel: r.titel.trim(), massnahmen: r.massnahmen.map(bereinigeMassnahme).filter((m) => m.text) };
  for (const k of ['ursache', 'auswirkung', 'verantwortlich', 'naechstePruefung', 'notiz'] as const) {
    const v = n[k];
    if (typeof v === 'string' && v.trim()) n[k] = v.trim();
    else delete n[k];
  }
  if (!n.bezug || !n.bezug.id) delete n.bezug;
  if (n.status === 'geschlossen') n.geschlossenAm = r.geschlossenAm || heute;
  else delete n.geschlossenAm;
  return n;
}

export function offeneMassnahmen(r: Pick<Risiko, 'massnahmen'>): Massnahme[] {
  return r.massnahmen.filter((m) => !m.erledigtAm);
}

export interface RisikoPruefung {
  fehler: string[];
  warnungen: string[];
}

/** Fehler blockieren; Warnungen (RR1, RR2, doppelte Nr.) werden einmal bestätigt (G1, T2). */
export function pruefeRisiko(r: Risiko, alle: readonly Risiko[]): RisikoPruefung {
  const fehler: string[] = [];
  const warnungen: string[] = [];
  if (!r.nr.trim()) fehler.push('Nummer fehlt');
  if (!r.titel.trim()) fehler.push('Titel fehlt');
  if (!SKALA.includes(r.w) || !SKALA.includes(r.a)) fehler.push('Bewertung ungültig (1–3)');
  const nr = r.nr.trim().toLowerCase();
  if (nr && alle.some((x) => x.id !== r.id && x.nr.trim().toLowerCase() === nr)) warnungen.push(`Nummer «${r.nr.trim()}» kommt im Projekt bereits vor`);
  const mit = r.massnahmen.filter((m) => m.text.trim());
  if (istOffen(r) && stufe(r) === 'hoch' && r.strategie !== 'akzeptieren' && mit.length === 0) warnungen.push('Risiko «hoch» ohne Massnahme (RR1)');
  const leerMitPendenz = r.massnahmen.filter((m) => !m.text.trim() && m.pendenzId).length;
  if (leerMitPendenz) warnungen.push(`${leerMitPendenz} Massnahme${leerMitPendenz === 1 ? '' : 'n'} mit Pendenz ohne Text – wird entfernt, die Pendenz in der Planung bleibt bestehen`);
  if (r.status === 'geschlossen') {
    const n = mit.filter((m) => !m.erledigtAm).length;
    if (n) warnungen.push(`Geschlossen mit ${n} offener Massnahme${n === 1 ? '' : 'n'} (RR2)`);
  }
  return { fehler, warnungen };
}

/** RR3: Überprüfung fällig (Datum ≤ heute, nicht geschlossen). */
export function pruefungFaellig(r: Risiko, heute: string): boolean {
  return istOffen(r) && !!r.naechstePruefung && r.naechstePruefung <= heute;
}

/** RR4: Verzug einer Massnahme in Kalendertagen. */
export function massnahmeVerzugTage(m: Massnahme, heute: string): number {
  if (m.erledigtAm || !m.faelligAm) return 0;
  return Math.max(0, tageZwischen(m.faelligAm, heute));
}

/** Register: offene zuerst, dann Kennzahl absteigend, dann Prüfdatum, dann Nummer. */
export function sortiereRisiken(liste: readonly Risiko[]): Risiko[] {
  return [...liste].sort(
    (a, b) =>
      Number(!istOffen(a)) - Number(!istOffen(b)) ||
      kennzahl(b) - kennzahl(a) ||
      (a.naechstePruefung ?? '9999').localeCompare(b.naechstePruefung ?? '9999') ||
      vergleicheNr(a.nr, b.nr),
  );
}

/** Cockpit «Top-Risiken»: offene, höchste Kennzahl zuerst, dann Prüfdatum (max. n). */
export function topRisiken(liste: readonly Risiko[], n = 5): Risiko[] {
  return sortiereRisiken(liste.filter(istOffen)).slice(0, n);
}

/** Matrix: Anzahl offener Risiken je Feld; Index [w-1][a-1]. */
export function matrixZaehlung(liste: readonly Risiko[]): number[][] {
  const m = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (const r of liste) if (istOffen(r) && SKALA.includes(r.w) && SKALA.includes(r.a)) m[r.w - 1]![r.a - 1]!++;
  return m;
}

/** Zähler Seitenleiste: offene Risiken «hoch» oder mit fälliger Überprüfung. */
export function anzahlRisikoHinweise(liste: readonly Risiko[], heute: string): number {
  return liste.filter((r) => istOffen(r) && (stufe(r) === 'hoch' || pruefungFaellig(r, heute))).length;
}

// ---------------------------------------------------------------- Massnahme → Pendenz (RR5)

/** Neue Pendenz zu einer Massnahme; Rückgabe: Pendenz und Risiko mit gesetzter pendenzId. */
export function pendenzAusMassnahme(
  r: Risiko,
  massnahmeId: string,
  k: { aufgaben: readonly Aufgabe[]; id: string; jetzt: string },
): { pendenz: Aufgabe; risiko: Risiko } {
  const m = r.massnahmen.find((x) => x.id === massnahmeId);
  if (!m) throw new Error('Massnahme nicht gefunden');
  const verantwortlich = m.verantwortlich ?? r.verantwortlich;
  const pendenz = neueAufgabe(
    'pendenz',
    {
      id: k.id,
      nr: nummernVorschlag(k.aufgaben, 'pendenz'),
      titel: `${r.nr}: ${m.text}`,
      ...(verantwortlich ? { verantwortlich } : {}),
      ...(m.faelligAm ? { faelligAm: m.faelligAm } : {}),
      quelle: `Risiko ${r.nr}`,
    },
    k.jetzt,
  );
  return {
    pendenz,
    risiko: { ...r, massnahmen: r.massnahmen.map((x) => (x.id === massnahmeId ? { ...x, pendenzId: k.id } : x)), geaendert: k.jetzt },
  };
}

/** RR5: Pendenz in der Planung erledigt, Massnahme noch offen → Vorschlag «erledigt übernehmen». */
export function erledigtVorschlag(m: Massnahme, aufgaben: readonly Aufgabe[]): string | null {
  if (m.erledigtAm || !m.pendenzId) return null;
  const p = aufgaben.find((a) => a.id === m.pendenzId);
  return p && p.status === 'erledigt' ? p.erledigtAm || '' : null;
}

// ---------------------------------------------------------------- Löschschutz (RR6)

/** Risiken, die auf ein Objekt zeigen (Bezug oder Pendenz einer Massnahme). */
export function risikenAn(art: RisikoBezug['art'], id: string, daten: Risiken): Risiko[] {
  return daten.risiken.filter((r) => (r.bezug?.art === art && r.bezug.id === id) || (art === 'aufgabe' && r.massnahmen.some((m) => m.pendenzId === id)));
}

/** Objekt gelöscht: Bezug und Pendenz-Verweise entfernen. */
export function risikoBezugEntfernen(art: RisikoBezug['art'], id: string, daten: Risiken, jetzt: string): Risiken {
  return {
    ...daten,
    risiken: daten.risiken.map((r) => {
      const bezug = r.bezug?.art === art && r.bezug.id === id;
      const pend = art === 'aufgabe' && r.massnahmen.some((m) => m.pendenzId === id);
      if (!bezug && !pend) return r;
      const n: Risiko = { ...r, geaendert: jetzt };
      if (bezug) delete n.bezug;
      if (pend)
        n.massnahmen = r.massnahmen.map((m) => {
          if (m.pendenzId !== id) return m;
          const x = { ...m };
          delete x.pendenzId;
          return x;
        });
      return n;
    }),
  };
}

// ---------------------------------------------------------------- Laden (RK-12)

/** Lädt eine risiken.json nachsichtig; Strukturfehler → `fehler` (Modul schreibgeschützt). */
export function ladeRisikoDatei(roh: unknown): { daten: Risiken; fehler: string[] } {
  const fehler: string[] = [];
  if (!roh || typeof roh !== 'object') return { daten: { ...LEERE_RISIKEN, risiken: [] }, fehler: ['kein Objekt'] };
  const x = roh as Record<string, unknown>;
  let roheListe: Record<string, unknown>[] = [];
  if (x.risiken !== undefined) {
    if (!Array.isArray(x.risiken)) fehler.push('Feld «risiken» ist keine Liste');
    else {
      roheListe = x.risiken.filter((e): e is Record<string, unknown> => !!e && typeof e === 'object' && typeof (e as { id?: unknown }).id === 'string');
      if (roheListe.length < x.risiken.length) fehler.push(`«risiken»: ${x.risiken.length - roheListe.length} Eintrag/Einträge ohne ID`);
    }
  }
  const text = (v: unknown, std = ''): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : std);
  // QA R2 B1/B2: ungültige Werte nicht still ersetzen, sondern als Fehler melden (Modul schreibgeschützt, Datei bleibt unverändert)
  const datum = (v: unknown, wo: string): string | undefined => {
    if (v === undefined || v === null || v === '') return undefined;
    if (istIsoDatum(v)) return v;
    fehler.push(`${wo}: Datum ungültig`);
    return undefined;
  };
  const risiken = roheListe.map((r) => {
    const nr = text(r.nr, '?');
    const wo = `Risiko «${nr}»`;
    const skala = (v: unknown, feld: string): Skala => {
      if (v === 1 || v === 2 || v === 3) return v;
      fehler.push(`${wo}: ${feld} ungültig (1–3)`);
      return 2;
    };
    const auswahl = <T extends string>(v: unknown, liste: readonly T[], std: T, feld: string): T => {
      if (v === undefined) return std;
      if (liste.includes(v as T)) return v as T;
      fehler.push(`${wo}: ${feld} «${String(v)}» unbekannt`);
      return std;
    };
    let massnahmen: Massnahme[] = [];
    if (Array.isArray(r.massnahmen)) {
      const ok = r.massnahmen.filter((m): m is Record<string, unknown> => !!m && typeof m === 'object' && typeof (m as { id?: unknown }).id === 'string');
      if (ok.length < r.massnahmen.length) fehler.push(`${wo}: ${r.massnahmen.length - ok.length} Massnahme(n) ohne ID`);
      massnahmen = ok.map((m) => {
        const n = { ...m, text: text(m.text) } as unknown as Massnahme;
        const f = datum(m.faelligAm, `${wo}, Massnahme`);
        if (f) n.faelligAm = f;
        else delete n.faelligAm;
        const e = datum(m.erledigtAm, `${wo}, Massnahme`);
        if (e) n.erledigtAm = e;
        else delete n.erledigtAm;
        return n;
      });
    } else if (r.massnahmen !== undefined) fehler.push(`${wo}: «massnahmen» ist keine Liste`);
    const n = {
      ...r,
      nr,
      titel: text(r.titel),
      kategorie: auswahl(r.kategorie, KATEGORIEN, 'sonstiges', 'Kategorie'),
      w: skala(r.w, 'Wahrscheinlichkeit'),
      a: skala(r.a, 'Auswirkung'),
      strategie: auswahl(r.strategie, STRATEGIEN, 'vermindern', 'Strategie'),
      status: auswahl(r.status, RISIKO_STATUS, 'offen', 'Status'),
      massnahmen,
      erfasstAm: text(r.erfasstAm),
      erstellt: text(r.erstellt),
      geaendert: text(r.geaendert),
    } as unknown as Risiko;
    const np = datum(r.naechstePruefung, wo);
    if (np) n.naechstePruefung = np;
    else delete n.naechstePruefung;
    const gz = datum(r.geschlossenAm, wo);
    if (gz) n.geschlossenAm = gz;
    else delete n.geschlossenAm;
    return n;
  });
  return { daten: { ...(x as object), schemaVersion: 1, risiken } as Risiken, fehler };
}

// ---------------------------------------------------------------- Weitergeben (wie A5)

const fd = (iso?: string | null) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '');

export function risikoNachricht(
  r: Risiko,
  k: { projektNr: string; projektBezeichnung: string; personen: readonly Person[] },
): { betreff: string; text: string } {
  const name = (id?: string) => (id ? k.personen.find((p) => p.id === id)?.name : undefined);
  const person = name(r.verantwortlich);
  const z = kennzahl(r);
  const zeilen = [
    `Risiko ${r.nr} (${STUFE_TEXT[stufeVon(z)]}, ${r.w}×${r.a} = ${z}): ${r.titel}`,
    `Projekt: ${k.projektNr} ${k.projektBezeichnung}`,
    `Kategorie: ${KATEGORIE_TEXT[r.kategorie]} · Strategie: ${STRATEGIE_TEXT[r.strategie]} · Status: ${RISIKO_STATUS_TEXT[r.status]}`,
    ...(r.ursache ? [`Ursache: ${r.ursache}`] : []),
    ...(r.auswirkung ? [`Auswirkung: ${r.auswirkung}`] : []),
    ...(person ? [`Verantwortlich: ${person}`] : []),
    ...(r.naechstePruefung ? [`Nächste Überprüfung: ${fd(r.naechstePruefung)}`] : []),
    ...(r.massnahmen.length
      ? [
          '',
          'Massnahmen:',
          ...r.massnahmen.map((m) => {
            const p = name(m.verantwortlich);
            return `- ${m.erledigtAm ? '[erledigt] ' : ''}${m.text}${p ? ` (${p})` : ''}${m.faelligAm ? `, fällig ${fd(m.faelligAm)}` : ''}`;
          }),
        ]
      : []),
  ];
  return { betreff: `${k.projektNr} · ${r.nr} ${r.titel}`, text: zeilen.join('\n') };
}
