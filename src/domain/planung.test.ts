import { describe, expect, it } from 'vitest';
import {
  aufgabeEntfernen,
  aufgabenAufElementen,
  bereinige,
  boardSpalten,
  dauerAT,
  elementBezugEntfernen,
  endeAusDauer,
  gefaehrdetDurch,
  istArbeitstag,
  istImVerzug,
  kalenderwoche,
  loeschFolgen,
  naechsterAT,
  nummernVorschlag,
  phasenWerte,
  pruefeAufgabe,
  sortiereAufgaben,
  statusSetzen,
  statusVorschlag,
  verzug,
  verzugText,
  type PlanungKontext,
} from './planung';
import type { Aufgabe, Element, Person } from './types';

const HEUTE = '2026-12-11'; // Fr, KW 50 (Konzept §4)
const TS = '2026-12-11T09:00:00+01:00';

function a(id: string, felder: Partial<Aufgabe> = {}): Aufgabe {
  return { id, nr: id, titel: `Aufgabe ${id}`, art: 'pendenz', parentId: null, status: 'offen', erstellt: TS, geaendert: TS, ...felder };
}
const vg = (id: string, start: string, ende: string, f: Partial<Aufgabe> = {}) => a(id, { art: 'vorgang', start, ende, fortschrittBp: 0, ...f });
const ms = (id: string, datum: string, f: Partial<Aufgabe> = {}) => a(id, { art: 'meilenstein', datum, ...f });

const PERSONEN: Person[] = [
  { id: 'p1', name: 'Muster Hans', kuerzel: 'HM', sollstundenMonat: 18200, stundensaetze: [], aktiv: true },
  { id: 'p2', name: 'Test Lukas', kuerzel: 'LT', sollstundenMonat: 18200, stundensaetze: [], aktiv: false },
];
const ELEMENTE = [{ id: 'e1' }] as unknown as Element[];
const ctx = (alle: Aufgabe[]): PlanungKontext => ({ alle, personen: PERSONEN, elemente: ELEMENTE });
const pruefe = (x: Aufgabe, alle: Aufgabe[] = [x]) => pruefeAufgabe(x, ctx(alle));

describe('Kalender T1/T14', () => {
  it('PL-01/02 dauerAT', () => {
    expect(dauerAT('2026-12-14', '2026-12-18')).toBe(5);
    expect(dauerAT('2026-12-14', '2026-12-21')).toBe(6);
    expect(dauerAT('2026-12-14', '2027-01-29')).toBe(35);
    expect(dauerAT('2026-12-12', '2026-12-13')).toBe(0);
  });
  it('PL-03 Ende vor Start → Fehler T2', () => {
    expect(() => dauerAT('2026-12-18', '2026-12-14')).toThrow();
    expect(pruefe(vg('A', '2026-12-18', '2026-12-14')).fehler).toContain('Ende liegt vor dem Start');
  });
  it('PL-04 naechsterAT', () => {
    expect(naechsterAT('2026-12-18')).toBe('2026-12-21');
    expect(naechsterAT('2026-12-19')).toBe('2026-12-21');
    expect(naechsterAT('2026-12-14')).toBe('2026-12-15');
  });
  it('PL-05/27 endeAusDauer', () => {
    expect(endeAusDauer('2026-12-21', 10)).toBe('2027-01-01');
    expect(endeAusDauer('2026-12-28', 5)).toBe('2027-01-01');
    expect(endeAusDauer('2026-12-14', 1)).toBe('2026-12-14');
    expect(endeAusDauer('2026-12-12', 1)).toBe('2026-12-14'); // Sa → Mo
  });
  it('PL-18/26 ISO-KW (2026 hat KW 53)', () => {
    expect(kalenderwoche('2026-12-11')).toEqual({ jahr: 2026, woche: 50 });
    expect(kalenderwoche('2026-12-31')).toEqual({ jahr: 2026, woche: 53 });
    expect(kalenderwoche('2026-12-28')).toEqual({ jahr: 2026, woche: 53 });
    expect(kalenderwoche('2027-01-01')).toEqual({ jahr: 2026, woche: 53 });
    expect(kalenderwoche('2027-01-03')).toEqual({ jahr: 2026, woche: 53 });
    expect(kalenderwoche('2027-01-04')).toEqual({ jahr: 2027, woche: 1 });
    expect(kalenderwoche('2025-12-29')).toEqual({ jahr: 2026, woche: 1 });
  });
  it('Arbeitstag', () => {
    expect(istArbeitstag('2026-12-11')).toBe(true);
    expect(istArbeitstag('2026-12-12')).toBe(false);
    expect(istArbeitstag('2026-12-13')).toBe(false);
  });
});

describe('Prüfung T2–T6, T11, T12', () => {
  it('PL-06 Start Sa → Warnung T3', () => {
    const p = pruefe(vg('A', '2026-12-12', '2026-12-18'));
    expect(p.fehler).toEqual([]);
    expect(p.warnungen).toContain('Start ist kein Arbeitstag (Samstag)');
  });
  it('PL-25 Start = Ende = Sa → Fehler T2 (Vorrang vor T3)', () => {
    const p = pruefe(vg('A', '2026-12-12', '2026-12-12'));
    expect(p.fehler).toContain('Dauer 0 AT – kein Arbeitstag im Zeitraum');
    expect(p.warnungen).toEqual([]);
  });
  it('PL-07/08 Vorgänger', () => {
    const A = vg('A', '2026-12-14', '2026-12-18');
    expect(pruefe(vg('B', '2026-12-21', '2026-12-22', { vorgaenger: ['A'] }), [A]).warnungen).toEqual([]);
    expect(pruefe(vg('B', '2026-12-18', '2026-12-22', { vorgaenger: ['A'] }), [A]).warnungen).toEqual(['Konflikt mit Vorgänger A (frühestens 21.12.2026)']);
  });
  it('PL-13 Meilenstein als Vorgänger: Nachfolger frühestens nächster AT', () => {
    const M = ms('M', '2026-12-18');
    expect(pruefe(vg('B', '2026-12-18', '2026-12-22', { vorgaenger: ['M'] }), [M]).warnungen[0]).toContain('21.12.2026');
    expect(pruefe(vg('B', '2026-12-21', '2026-12-22', { vorgaenger: ['M'] }), [M]).warnungen).toEqual([]);
  });
  it('T5a Meilenstein am selben Tag wie Vorgänger-Ende zulässig', () => {
    const A = vg('A', '2026-12-14', '2026-12-18');
    expect(pruefe(ms('M', '2026-12-18', { vorgaenger: ['A'] }), [A]).warnungen).toEqual([]);
    expect(pruefe(ms('M', '2026-12-17', { vorgaenger: ['A'] }), [A]).warnungen).toHaveLength(1);
  });
  it('PL-33 erledigter Vorgänger zählt mit erledigtAm (T5b)', () => {
    const A = vg('A', '2026-12-14', '2026-12-18', { status: 'erledigt', erledigtAm: '2026-12-16', fortschrittBp: 10000 });
    expect(pruefe(vg('B', '2026-12-17', '2026-12-22', { vorgaenger: ['A'] }), [A]).warnungen).toEqual([]);
  });
  it('PL-09 Zyklus → Fehler T6', () => {
    const A = vg('A', '2026-12-14', '2026-12-18', { vorgaenger: ['B'] });
    const B = vg('B', '2026-12-21', '2026-12-22', { vorgaenger: ['A'] });
    expect(pruefe(A, [A, B]).fehler).toContain('Zyklus in den Abhängigkeiten');
    expect(pruefe(vg('C', '2026-12-14', '2026-12-18', { vorgaenger: ['C'] })).fehler).toContain('Eine Aufgabe kann nicht ihr eigener Vorgänger sein');
  });
  it('N5 «Wartet auf» Pflicht', () => {
    expect(pruefe(a('P', { status: 'wartet' })).fehler).toContain('«Wartet auf» angeben (Person oder Lieferant)');
    expect(pruefe(a('P', { status: 'wartet', wartetAuf: 'Muster Apparatebau AG' })).fehler).toEqual([]);
  });
  it('T12 Person inaktiv / Element fehlt', () => {
    expect(pruefe(a('P', { verantwortlich: 'p2' })).warnungen).toContain('Test Lukas ist inaktiv');
    expect(pruefe(a('P', { verantwortlich: 'px' })).fehler).toContain('Verantwortliche Person nicht vorhanden');
    expect(pruefe(a('P', { elementId: 'e9' })).fehler).toContain('Kostenelement nicht vorhanden');
    expect(pruefe(a('P', { elementId: 'e1', verantwortlich: 'p1' }))).toEqual({ fehler: [], warnungen: [] });
  });
  it('Pflichtfelder je Art, Phase, doppelte Nr.', () => {
    expect(pruefe(a('V', { art: 'vorgang' })).fehler).toEqual(['Start fehlt', 'Ende fehlt']);
    expect(pruefe(a('M', { art: 'meilenstein' })).fehler).toEqual(['Datum fehlt']);
    expect(pruefe(a('P', { titel: ' ' })).fehler).toContain('Titel fehlt');
    expect(pruefe(a('P', { faelligAm: '2026-02-30' })).fehler).toContain('Fällig am: ungültiges Datum');
    const P1 = a('P1', { nr: 'P-01' });
    expect(pruefe(a('X', { parentId: 'P1' }), [P1]).fehler).toContain('Übergeordnetes Element ist keine Phase');
    expect(pruefe(a('X', { nr: 'p-01 ' }), [P1]).warnungen).toContain('Nr. «p-01» ist bereits vergeben');
    expect(pruefe(a('X', { vorgaenger: ['P1'] }), [P1]).fehler).toContain('Pendenz kann keine Vorgänger haben');
    expect(pruefe(a('X', { bezugAufgabeId: 'P1' }), [P1]).fehler).toEqual([]);
  });
});

describe('Verzug T10/T10a, N5 (Kalendertage)', () => {
  it('PL-15 Vorgang Ende gestern, In Arbeit → überfällig', () => {
    expect(verzug(vg('A', '2026-12-07', '2026-12-10', { status: 'inArbeit' }), HEUTE)).toEqual({ art: 'ueberfaellig', tage: 1 });
  });
  it('PL-16 Start verpasst', () => {
    const v = verzug(vg('A', '2026-12-07', '2026-12-18'), HEUTE)!;
    expect(v).toEqual({ art: 'startVerpasst', tage: 4 });
    expect(verzugText(v)).toBe('Start verpasst (4 Tage)');
    expect(verzug(vg('A', '2026-12-07', '2026-12-18', { status: 'inArbeit' }), HEUTE)).toBeNull();
  });
  it('PL-17 Pendenz heute fällig → nicht überfällig', () => {
    expect(verzug(a('P', { faelligAm: HEUTE }), HEUTE)).toEqual({ art: 'heute', tage: 0 });
    const v = verzug(a('P', { faelligAm: '2026-12-04' }), HEUTE)!;
    expect(verzugText(v)).toBe('7 Tage überfällig');
    expect(verzugText({ art: 'ueberfaellig', tage: 1 })).toBe('1 Tag überfällig');
    expect(verzug(a('P', { faelligAm: '2026-12-04', status: 'erledigt' }), HEUTE)).toBeNull();
    expect(verzug(a('P'), HEUTE)).toBeNull();
  });
  it('N3 Meilenstein gefährdet bei Vorgänger im Verzug (auch indirekt)', () => {
    const A = vg('A', '2026-12-07', '2026-12-10', { status: 'inArbeit', nr: '1.3' });
    const B = vg('B', '2026-12-14', '2026-12-15', { vorgaenger: ['A'] });
    const M = ms('M', '2026-12-16', { vorgaenger: ['B'] });
    expect(gefaehrdetDurch(M, [A, B, M], HEUTE)?.nr).toBe('1.3');
    expect(gefaehrdetDurch({ ...M, status: 'erledigt' }, [A, B, M], HEUTE)).toBeNull();
    expect(gefaehrdetDurch(M, [{ ...A, status: 'erledigt' }, B, M], HEUTE)).toBeNull();
    expect(gefaehrdetDurch({ ...M, datum: '2026-12-09' }, [A, B, M], HEUTE)).toBeNull(); // selbst überfällig
  });
});

describe('Status T9', () => {
  it('PL-19 erledigt ⇒ 100 %, erledigtAm heute; zurück ⇒ null', () => {
    const e = statusSetzen(vg('A', '2026-12-14', '2026-12-18', { fortschrittBp: 4000 }), 'erledigt', HEUTE);
    expect(e.fortschrittBp).toBe(10000);
    expect(e.erledigtAm).toBe('2026-12-11');
    const z = statusSetzen(e, 'inArbeit', HEUTE);
    expect(z.erledigtAm).toBeNull();
    expect(z.fortschrittBp).toBe(10000);
    expect(statusSetzen({ ...e, erledigtAm: '2026-12-09' }, 'erledigt', HEUTE).erledigtAm).toBe('2026-12-09');
  });
  it('wartet setzt/entfernt wartetAuf', () => {
    const w = statusSetzen(a('P'), 'wartet', HEUTE, ' Lieferant X ');
    expect(w.wartetAuf).toBe('Lieferant X');
    expect('wartetAuf' in statusSetzen(w, 'offen', HEUTE)).toBe(false);
  });
  it('Vorschlag aus Fortschritt', () => {
    expect(statusVorschlag(vg('A', '2026-12-14', '2026-12-18', { fortschrittBp: 10000, status: 'inArbeit' }))).toBe('erledigt');
    expect(statusVorschlag(vg('A', '2026-12-14', '2026-12-18', { fortschrittBp: 100 }))).toBe('inArbeit');
    expect(statusVorschlag(vg('A', '2026-12-14', '2026-12-18'))).toBeNull();
  });
});

describe('Phase T7', () => {
  it('PL-14 50 %, Start/Ende aus Kindern', () => {
    const P = a('P', { art: 'phase' });
    const A = vg('A', '2026-12-14', '2026-12-18', { parentId: 'P', fortschrittBp: 10000 });
    const B = vg('B', '2026-12-21', '2026-12-25', { parentId: 'P' });
    expect(phasenWerte(P, [P, A, B])).toEqual({ start: '2026-12-14', ende: '2026-12-25', fortschrittBp: 5000 });
  });
  it('PL-28 gewichtet, einmal gerundet → 2778 Bp', () => {
    const P = a('P', { art: 'phase' });
    const A = vg('A', '2026-12-14', '2026-12-16', { parentId: 'P', fortschrittBp: 5000 });
    const B = vg('B', '2026-12-14', '2026-12-17', { parentId: 'P', fortschrittBp: 2500 });
    const C = vg('C', '2026-12-14', '2026-12-15', { parentId: 'P', fortschrittBp: 0 });
    expect(phasenWerte(P, [P, A, B, C]).fortschrittBp).toBe(2778);
  });
  it('nur Meilensteine / leer', () => {
    const P = a('P', { art: 'phase' });
    expect(phasenWerte(P, [P]).fortschrittBp).toBeNull();
    const M1 = ms('M1', '2026-12-14', { parentId: 'P', status: 'erledigt' });
    const M2 = ms('M2', '2026-12-18', { parentId: 'P' });
    const M3 = ms('M3', '2026-12-18', { parentId: 'P' });
    expect(phasenWerte(P, [P, M1, M2, M3])).toEqual({ start: '2026-12-14', ende: '2026-12-18', fortschrittBp: 3333 });
  });
});

describe('Nummern N2, Sortierung, Board N5', () => {
  it('Nummernvorschläge', () => {
    const P1 = a('ph1', { art: 'phase', nr: '1' });
    const P2 = a('ph2', { art: 'phase', nr: '2' });
    const alle = [P1, P2, vg('x', '2026-12-14', '2026-12-18', { nr: '1.1', parentId: 'ph1' }), ms('y', '2026-12-18', { nr: '1.3', parentId: 'ph1' }), a('p', { nr: 'P-09' })];
    expect(nummernVorschlag(alle, 'pendenz')).toBe('P-10');
    expect(nummernVorschlag([], 'pendenz')).toBe('P-01');
    expect(nummernVorschlag(alle, 'vorgang', 'ph1')).toBe('1.4');
    expect(nummernVorschlag(alle, 'meilenstein', 'ph2')).toBe('2.1');
    expect(nummernVorschlag(alle, 'phase')).toBe('3');
    expect(nummernVorschlag(alle, 'vorgang', null)).toBe('3');
  });
  it('Sortierung: Fälligkeit, ohne Datum zuletzt, dann Nr. numerisch', () => {
    const l = [a('1', { nr: 'P-10' }), a('2', { nr: 'P-2', faelligAm: '2026-12-14' }), vg('3', '2026-12-01', '2026-12-14', { nr: '1.10' }), vg('4', '2026-12-01', '2026-12-14', { nr: '1.9' }), ms('5', '2026-12-04', { nr: '2.1' }), a('6', { nr: 'P-9' })];
    expect(sortiereAufgaben(l).map((x) => x.nr)).toEqual(['2.1', '1.9', '1.10', 'P-2', 'P-9', 'P-10']);
  });
  it('Board: Spalten, Erledigte nur letzte 30 Tage, Phasen nie', () => {
    const l = [
      a('o', { faelligAm: '2026-12-20' }),
      a('i', { status: 'inArbeit' }),
      a('w', { status: 'wartet', wartetAuf: 'X' }),
      a('e1', { status: 'erledigt', erledigtAm: '2026-11-11' }), // genau 30 Tage
      a('e2', { status: 'erledigt', erledigtAm: '2026-12-10' }),
      a('e3', { status: 'erledigt', erledigtAm: '2026-11-10' }), // 31 Tage
      a('e4', { status: 'erledigt' }),
      a('ph', { art: 'phase' }),
    ];
    const b = boardSpalten(l, HEUTE);
    expect(b.offen.map((x) => x.id)).toEqual(['o']);
    expect(b.inArbeit.map((x) => x.id)).toEqual(['i']);
    expect(b.wartet.map((x) => x.id)).toEqual(['w']);
    expect(b.erledigt.map((x) => x.id)).toEqual(['e2', 'e1']);
    expect(b.aeltereErledigte).toBe(2);
  });
});

describe('Löschen T13, Bezug Kostenelement', () => {
  it('Phase nur leer; Verweise werden entfernt', () => {
    const P = a('P', { art: 'phase' });
    const A = vg('A', '2026-12-14', '2026-12-18', { parentId: 'P' });
    const B = vg('B', '2026-12-21', '2026-12-22', { vorgaenger: ['A'] });
    const X = a('X', { bezugAufgabeId: 'A' });
    expect(loeschFolgen('P', [P, A, B, X]).sperre).toMatch(/Phase enthält/);
    expect(loeschFolgen('A', [P, A, B, X]).betroffene.map((x) => x.id)).toEqual(['B', 'X']);
    const r = aufgabeEntfernen('A', [P, A, B, X], 'T');
    expect(r.map((x) => x.id)).toEqual(['P', 'B', 'X']);
    expect(r[1]!.vorgaenger).toEqual([]);
    expect('bezugAufgabeId' in r[2]!).toBe(false);
    expect(r[0]).toBe(P);
  });
  it('Kostenelement-Bezug finden und entfernen', () => {
    const l = [a('1', { elementId: 'e1' }), a('2', { elementId: 'e2' }), a('3')];
    expect(aufgabenAufElementen(['e1', 'e9'], l).map((x) => x.id)).toEqual(['1']);
    const r = elementBezugEntfernen(['e1'], l, 'T');
    expect('elementId' in r[0]!).toBe(false);
    expect(r[1]).toBe(l[1]);
  });
  it('bereinige entfernt artfremde Felder', () => {
    const x = bereinige(a('1', { art: 'pendenz', start: '2026-12-14', datum: '2026-12-14', vorgaenger: ['z'], quelle: '  ', notiz: ' n ', faelligAm: '2026-12-14', wartetAuf: 'y' }));
    expect(x).not.toHaveProperty('start');
    expect(x).not.toHaveProperty('datum');
    expect(x).not.toHaveProperty('vorgaenger');
    expect(x).not.toHaveProperty('quelle');
    expect(x).not.toHaveProperty('wartetAuf');
    expect(x.notiz).toBe('n');
    expect(x.faelligAm).toBe('2026-12-14');
  });
});

describe('Testdaten Planung', () => {
  // O2: relativ zum Anlagetag – an jedem Wochentag (auch Sa/So) fehlerfrei und mit Verzug/gefährdet/heute
  it.each([
    ['2026-12-11T09:00:00', false], ['2026-12-12T09:00:00', false], ['2026-12-14T09:00:00', false], ['2027-03-01T09:00:00', false],
    ['2026-12-28T09:00:00', true], ['2027-03-30T09:00:00', true], ['2026-12-25T09:00:00', true],
  ] as const)('fiktive Planung ist fehlerfrei (%s, Feiertage %s)', async (d, mitFeiertagen) => {
    const { erstelleTestdaten } = await import('../seed/testprojekt');
    const fe = await import('./feiertage');
    fe.setzeFeiertage(mitFeiertagen ? fe.STANDARD_FEIERTAG_EINSTELLUNG : null);
    const { gefaehrdetDurch } = await import('./planung');
    const jetzt = new Date(d);
    const heute = d.slice(0, 10);
    const t = erstelleTestdaten(jetzt);
    const alle = t.planung.aufgaben;
    expect(alle.length).toBeGreaterThan(10);
    for (const x of alle) {
      expect(x.testdaten).toBe(true);
      const p = pruefeAufgabe(x, { alle, personen: t.personen.personen, elemente: t.projekt.elemente });
      expect(p.fehler, x.nr).toEqual([]);
      expect(p.warnungen, x.nr).toEqual([]);
    }
    const nr = (n: string) => alle.find((x) => x.nr === n)!;
    expect(istImVerzug(nr('1.3'), heute)).toBe(true);
    expect(gefaehrdetDurch(nr('1.4'), alle, heute)?.nr).toBe('1.3');
    expect(nr('P-05').faelligAm).toBe(heute);
    expect(istImVerzug(nr('P-02'), heute)).toBe(true);
    expect(istImVerzug(nr('P-06'), heute)).toBe(false);
    fe.setzeFeiertage(null);
  });
});

describe('Artwechsel (QA P2 B3)', () => {
  it('Phase mit Kindern gesperrt, Nachfolger verlieren Verweis', async () => {
    const { artwechselFolgen, vorgaengerVerweiseEntfernen } = await import('./planung');
    const P = a('P', { art: 'phase' });
    const A = vg('A', '2026-12-14', '2026-12-18', { parentId: 'P' });
    const B = vg('B', '2026-12-21', '2026-12-22', { vorgaenger: ['A'] });
    expect(artwechselFolgen(P, 'pendenz', [P, A, B]).sperre).toMatch(/Phase enthält/);
    const f = artwechselFolgen(A, 'pendenz', [P, A, B]);
    expect(f.nachfolger.map((x) => x.id)).toEqual(['B']);
    expect(f.entfaellt).toEqual(['Start, Ende und % erledigt']);
    expect(artwechselFolgen(A, 'meilenstein', [P, A, B]).nachfolger).toEqual([]);
    expect(artwechselFolgen(A, 'vorgang', [P, A, B])).toEqual({ sperre: null, nachfolger: [], entfaellt: [] });
    const r = vorgaengerVerweiseEntfernen('A', [P, A, B], 'T');
    expect(r[2]!.vorgaenger).toEqual([]);
    expect(r[0]).toBe(P);
  });
});

describe('Verschieben T8/T8a, N4', () => {
  const kurz = (v: { aufgabe: Aufgabe; neuStart?: string; neuEnde?: string; neuDatum?: string; art: string }[]) =>
    v.map((x) => [x.aufgabe.id, x.art, x.neuStart ?? x.neuDatum ?? '', x.neuEnde ?? '']);
  it('plusAT', async () => {
    const { plusAT } = await import('./planung');
    expect(plusAT('2026-12-18', 1)).toBe('2026-12-21');
    expect(plusAT('2026-12-21', -1)).toBe('2026-12-18');
    expect(plusAT('2026-12-12', 0)).toBe('2026-12-14');
    expect(plusAT('2026-12-14', 5)).toBe('2026-12-21');
  });
  it('PL-10 Kette', async () => {
    const { verschiebeVorschlag } = await import('./planung');
    const A = vg('A', '2026-12-14', '2026-12-18');
    const B = vg('B', '2026-12-21', '2026-12-22', { vorgaenger: ['A'] });
    const C = vg('C', '2026-12-23', '2026-12-24', { vorgaenger: ['B'] });
    expect(kurz(verschiebeVorschlag([A, B, C], { ...A, ende: '2026-12-23' }))).toEqual([
      ['B', 'verschieben', '2026-12-24', '2026-12-25'],
      ['C', 'verschieben', '2026-12-28', '2026-12-29'],
    ]);
  });
  it('PL-11 Puffer, PL-12 vorgezogen → kein Vorschlag', async () => {
    const { verschiebeVorschlag } = await import('./planung');
    const A = vg('A', '2026-12-14', '2026-12-18');
    const B = vg('B', '2027-01-05', '2027-01-06', { vorgaenger: ['A'] });
    expect(verschiebeVorschlag([A, B], { ...A, ende: '2026-12-21' })).toEqual([]);
    const B2 = vg('B', '2026-12-21', '2026-12-22', { vorgaenger: ['A'] });
    expect(verschiebeVorschlag([A, B2], { ...A, ende: '2026-12-16' })).toEqual([]);
  });
  it('PL-22 Raute (korrigiert: D frühestens Fr 25.12.)', async () => {
    const { verschiebeVorschlag } = await import('./planung');
    const A = vg('A', '2026-12-14', '2026-12-18');
    const B = vg('B', '2026-12-21', '2026-12-22', { vorgaenger: ['A'] });
    const C = vg('C', '2026-12-21', '2026-12-21', { vorgaenger: ['A'] });
    const D = vg('D', '2026-12-23', '2026-12-24', { vorgaenger: ['B', 'C'] });
    const v = verschiebeVorschlag([A, B, C, D], { ...A, ende: '2026-12-22' });
    expect(kurz(v)).toEqual([
      ['B', 'verschieben', '2026-12-23', '2026-12-24'],
      ['C', 'verschieben', '2026-12-23', '2026-12-23'],
      ['D', 'verschieben', '2026-12-25', '2026-12-28'],
    ]);
  });
  it('PL-23 D mit Puffer bleibt', async () => {
    const { verschiebeVorschlag } = await import('./planung');
    const A = vg('A', '2026-12-14', '2026-12-18');
    const B = vg('B', '2026-12-21', '2026-12-22', { vorgaenger: ['A'] });
    const C = vg('C', '2026-12-21', '2026-12-21', { vorgaenger: ['A'] });
    const D = vg('D', '2027-01-04', '2027-01-05', { vorgaenger: ['B', 'C'] });
    expect(kurz(verschiebeVorschlag([A, B, C, D], { ...A, ende: '2026-12-22' })).map((x) => x[0])).toEqual(['B', 'C']);
  });
  it('PL-24 erledigter Nachfolger bleibt, Hinweis', async () => {
    const { verschiebeVorschlag } = await import('./planung');
    const A = vg('A', '2026-12-14', '2026-12-18');
    const B = vg('B', '2026-12-21', '2026-12-22', { vorgaenger: ['A'], status: 'erledigt', erledigtAm: '2026-12-22', nr: 'B' });
    const v = verschiebeVorschlag([A, B], { ...A, ende: '2026-12-23' });
    expect(v).toHaveLength(1);
    expect(v[0]!.art).toBe('erledigt');
    expect(v[0]!.hinweis).toBe('Nachfolger B bereits erledigt');
  });
  it('T8a in Arbeit: Start bleibt, Ende verschoben', async () => {
    const { verschiebeVorschlag } = await import('./planung');
    const A = vg('A', '2026-12-14', '2026-12-18');
    const B = vg('B', '2026-12-21', '2026-12-22', { vorgaenger: ['A'], status: 'inArbeit' });
    // A endet neu Mi 23.12. → B frühestens Do 24.12. = 3 AT später als 21.12. → Ende 22.12. + 3 AT = 25.12.
    expect(kurz(verschiebeVorschlag([A, B], { ...A, ende: '2026-12-23' }))).toEqual([['B', 'nurEnde', '2026-12-21', '2026-12-25']]);
  });
  it('Meilenstein T5a/PL-32: Wochenende → nächster AT', async () => {
    const { verschiebeVorschlag } = await import('./planung');
    const A = vg('A', '2026-12-14', '2026-12-18');
    const M = ms('M', '2026-12-18', { vorgaenger: ['A'] });
    expect(kurz(verschiebeVorschlag([A, M], { ...A, ende: '2026-12-19' }))).toEqual([['M', 'verschieben', '2026-12-21', '']]);
    expect(kurz(verschiebeVorschlag([A, M], { ...A, ende: '2026-12-22' }))).toEqual([['M', 'verschieben', '2026-12-22', '']]);
  });
  it('N4 abgewählter Nachfolger bleibt, seine Nachfolger rechnen mit alten Daten', async () => {
    const { verschiebeVorschlag, verschiebungenAnwenden } = await import('./planung');
    const A = vg('A', '2026-12-14', '2026-12-18');
    const B = vg('B', '2026-12-21', '2026-12-22', { vorgaenger: ['A'] });
    const C = vg('C', '2026-12-23', '2026-12-24', { vorgaenger: ['B'] });
    expect(verschiebeVorschlag([A, B, C], { ...A, ende: '2026-12-23' }, new Set(['B']))).toEqual([]);
    const v = verschiebeVorschlag([A, B, C], { ...A, ende: '2026-12-23' });
    const r = verschiebungenAnwenden([A, B, C], v, 'T');
    expect(r.map((x) => [x.start, x.ende])).toEqual([['2026-12-14', '2026-12-18'], ['2026-12-24', '2026-12-25'], ['2026-12-28', '2026-12-29']]);
  });
});

describe('Verschieben – QA P3', () => {
  it('B5 Zyklus aus Altdaten → Hinweis statt stillschweigend', async () => {
    const { verschiebeVorschlag, verschiebt } = await import('./planung');
    const A = vg('A', '2026-12-14', '2026-12-18');
    const B = vg('B', '2026-12-21', '2026-12-22', { vorgaenger: ['A', 'C'] });
    const C = vg('C', '2026-12-23', '2026-12-24', { vorgaenger: ['B'] });
    const v = verschiebeVorschlag([A, B, C], { ...A, ende: '2026-12-23' });
    expect(v.map((x) => [x.aufgabe.id, x.art])).toEqual([['B', 'zyklus'], ['C', 'zyklus']]);
    expect(v.some(verschiebt)).toBe(false);
  });
});
