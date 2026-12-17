import { describe, expect, it } from 'vitest';
import {
  STANDARD_SITZUNGSARTEN as ARTEN,
  anzahlOffenePendenzen,
  artInGebrauch,
  bereinigeSitzung,
  folgeSitzung,
  ladeSitzungDatei,
  naechsteSitzungNr,
  neueSitzung,
  neuerArtKey,
  offenePendenzen,
  pendenzAenderungen,
  pendenzAusPunkt,
  pendenzVerweisEntfernen,
  pruefeArten,
  pruefeSitzung,
  sitzungenAnPendenz,
  sortiereSitzungen,
  vorschlagTitel,
} from './sitzungen';
import type { Aufgabe, Sitzung } from './types';

const J = '2027-01-01T08:00:00';
const JF = ARTEN[0]!;
const s = (id: string, nr: string, datum: string, f: Partial<Sitzung> = {}): Sitzung => neueSitzung({ id, nr, art: 'jourfixe', datum, ...f }, J);
const p = (id: string, f: Partial<Aufgabe> = {}): Aufgabe => ({ id, nr: id, titel: `Pendenz ${id}`, art: 'pendenz', parentId: null, status: 'offen', erstellt: J, geaendert: J, ...f });

describe('Sitzungen – Nummer, Titel, Folgesitzung', () => {
  it('SZ-01 Nummer je Kürzel fortlaufend, andere Präfixe zählen nicht', () => {
    const l = [s('a', 'JF-01', '2027-01-05'), s('b', 'JF-07', '2027-01-12'), s('c', 'KO-01', '2027-01-02')];
    expect(naechsteSitzungNr(l, JF)).toBe('JF-08');
    expect(naechsteSitzungNr(l, ARTEN[2]!)).toBe('BG-01');
    expect(naechsteSitzungNr([], JF)).toBe('JF-01');
  });
  it('SZ-02 Titelvorschlag Jour fixe mit KW; andere Arten ohne', () => {
    expect(vorschlagTitel(JF, '2026-12-14')).toBe('Jour fixe KW 51');
    expect(vorschlagTitel(ARTEN[3]!, '2026-12-14')).toBe('');
  });
  it('SZ-03 Folgesitzung: Art, Teilnehmer (inkl. Entschuldigte), Externe, Ort, Zeit; Datum + 7; neue Nummer; keine Punkte', () => {
    const v = s('a', 'JF-03', '2026-12-14', { zeit: '10:00', ort: 'Teams', teilnehmer: ['p1', 'p2'], entschuldigt: ['p3'], extern: [{ name: 'Müller', firma: 'A' }], punkte: [{ id: 'x', titel: 'T', typ: 'info' }] });
    const n = folgeSitzung(v, { id: 'b', liste: [v], arten: ARTEN, jetzt: J });
    expect(n).toMatchObject({ nr: 'JF-04', art: 'jourfixe', datum: '2026-12-21', zeit: '10:00', ort: 'Teams', teilnehmer: ['p1', 'p2', 'p3'], extern: [{ name: 'Müller', firma: 'A' }], punkte: [], status: 'entwurf', titel: 'Jour fixe KW 52' });
    expect(n.entschuldigt).toBeUndefined();
  });
});

describe('Sitzungen – Bereinigen und Prüfen', () => {
  it('SZ-04 leere Punkte und Texte entfallen, Entschuldigte nicht doppelt als Teilnehmer, abgeschlossenAm folgt Status', () => {
    const b = bereinigeSitzung(
      s('a', ' JF-01 ', '2027-01-05', {
        titel: '  ',
        teilnehmer: ['p1', 'p1', 'p2'],
        entschuldigt: ['p2', 'p3'],
        extern: [{ name: ' ', firma: 'X' }, { name: 'Huber ', firma: ' ' }],
        punkte: [{ id: '1', titel: ' ', typ: 'info' }, { id: '2', titel: 'Beschluss A', typ: 'beschluss', pendenzId: 'alt' }, { id: '3', titel: '', typ: 'pendenz', pendenzId: 'p9' }],
        pendenzenStand: [{ aufgabeId: 'x', stand: ' ' }, { aufgabeId: 'y', stand: 'zugesagt' }],
        status: 'abgeschlossen',
      }),
      '2027-01-06',
    );
    expect(b.nr).toBe('JF-01');
    expect(b.titel).toBeUndefined();
    expect(b.teilnehmer).toEqual(['p1', 'p2']);
    expect(b.entschuldigt).toEqual(['p3']);
    expect(b.extern).toEqual([{ name: 'Huber' }]);
    // eine einmal erzeugte Pendenz bleibt verknüpft (die Art lässt sich danach in der UI nicht mehr ändern)
    expect(b.punkte.map((x) => [x.id, x.pendenzId])).toEqual([
      ['2', 'alt'],
      ['3', 'p9'],
    ]);
    expect(b.pendenzenStand).toEqual([{ aufgabeId: 'y', stand: 'zugesagt' }]);
    expect(b.abgeschlossenAm).toBe('2027-01-06');
    expect(bereinigeSitzung({ ...b, status: 'entwurf' }).abgeschlossenAm).toBeUndefined();
  });
  it('SZ-05 Fehler: Nummer, Datum, Zeit, Punkt ohne Titel; Warnungen: Nummer doppelt, Art unbekannt', () => {
    const a = s('a', 'JF-01', '2027-01-05');
    const r = pruefeSitzung({ ...a, id: 'b', nr: '', datum: '2027-02-30', zeit: '25:00', art: 'weg', punkte: [{ id: '1', titel: '', typ: 'pendenz' }] }, [a], ARTEN);
    expect(r.fehler).toEqual(['Nummer fehlt', 'Datum fehlt oder ungültig', 'Zeit ungültig (HH:MM)', 'Punkt ohne Titel']);
    expect(pruefeSitzung({ ...a, id: 'b', nr: 'jf-01', art: 'weg' }, [a], ARTEN).warnungen).toEqual(['Nummer «jf-01» gibt es schon', 'Art «weg» ist in den Einstellungen nicht (mehr) vorhanden']);
    expect(pruefeSitzung(a, [a], ARTEN)).toEqual({ fehler: [], warnungen: [] });
  });
  it('SZ-06 Sortierung neueste zuerst', () => {
    const l = sortiereSitzungen([s('a', 'JF-01', '2027-01-05'), s('b', 'JF-02', '2027-01-12', { zeit: '09:00' }), s('c', 'KO-01', '2027-01-12', { zeit: '14:00' })]);
    expect(l.map((x) => x.nr)).toEqual(['KO-01', 'JF-02', 'JF-01']);
  });
});

describe('Sitzungen – Pendenzen (F2)', () => {
  it('SZ-07 Pendenz aus Punkt: nächste P-Nr., Quelle «JF-03 vom 12.12.2026», Verantwortlich, fällig', () => {
    const a = pendenzAusPunkt({ nr: 'JF-03', datum: '2026-12-12' }, { id: 'x', titel: ' Zutritt klären ', notiz: 'Reinraum', typ: 'pendenz' }, { verantwortlich: 'p2', faelligAm: '2026-12-19' }, { aufgaben: [p('a', { nr: 'P-06' })], id: 'n1', jetzt: J });
    expect(a).toMatchObject({ id: 'n1', nr: 'P-07', art: 'pendenz', titel: 'Zutritt klären', notiz: 'Reinraum', verantwortlich: 'p2', faelligAm: '2026-12-19', quelle: 'JF-03 vom 12.12.2026', status: 'offen' });
  });
  it('SZ-08 offene Pendenzen: nur offene Pendenzen, ohne die eigenen der Sitzung, nach Fälligkeit (ohne Datum zuletzt)', () => {
    const auf = [p('a', { faelligAm: '2027-01-20' }), p('b'), p('c', { faelligAm: '2027-01-10' }), p('d', { status: 'erledigt' }), p('e', { faelligAm: '2027-01-01' }), { ...p('v'), art: 'vorgang' as const }];
    expect(offenePendenzen(auf, { punkte: [{ id: '1', titel: 'x', typ: 'pendenz', pendenzId: 'e' }] }).map((x) => x.id)).toEqual(['c', 'a', 'b']);
  });
  it('SZ-09 Änderungen aus der Sitzung: erledigt setzt erledigtAm, Termin verschieben; Unverändertes bleibt identisch', () => {
    const auf = [p('a', { faelligAm: '2027-01-10' }), p('b', { faelligAm: '2027-01-10' }), p('c')];
    const r = pendenzAenderungen(
      auf,
      new Map([
        ['a', { erledigt: true }],
        ['b', { faelligAm: '2027-01-17' }],
        ['c', { faelligAm: '' }],
      ]),
      '2027-01-08',
      'T',
    );
    expect(r.liste[0]).toMatchObject({ status: 'erledigt', erledigtAm: '2027-01-08', geaendert: 'T' });
    expect(r.liste[1]).toMatchObject({ status: 'offen', faelligAm: '2027-01-17' });
    expect(r.liste[2]).toBe(auf[2]);
    expect(r.geaendert.map((x) => x.neu.id)).toEqual(['a', 'b']);
  });
  it('SZ-10 Zähler offene Pendenzen je Sitzung; Löschschutz: Verweise finden und entfernen', () => {
    const sz = s('a', 'JF-01', '2027-01-05', { punkte: [{ id: '1', titel: 'x', typ: 'pendenz', pendenzId: 'p1' }, { id: '2', titel: 'y', typ: 'pendenz', pendenzId: 'p2' }], pendenzenStand: [{ aufgabeId: 'p1', stand: 'läuft' }] });
    expect(anzahlOffenePendenzen(sz, [p('p1'), p('p2', { status: 'erledigt' })])).toBe(1);
    const d = { schemaVersion: 1 as const, sitzungen: [sz, s('b', 'JF-02', '2027-01-12')] };
    expect(sitzungenAnPendenz('p1', d).map((x) => x.nr)).toEqual(['JF-01']);
    const n = pendenzVerweisEntfernen('p1', d, 'T');
    expect(n.sitzungen[0]!.punkte[0]!.pendenzId).toBeUndefined();
    expect(n.sitzungen[0]!.punkte[0]!.titel).toBe('x');
    expect(n.sitzungen[0]!.pendenzenStand).toBeUndefined();
    expect(n.sitzungen[1]).toBe(d.sitzungen[1]);
  });
});

describe('Sitzungen – Arten (F1) und Laden', () => {
  it('SZ-11 eigene Arten: Schlüssel eindeutig, Prüfung Name/Kürzel, Gebrauch zählen', () => {
    expect(neuerArtKey('Lenkungsausschuss', ARTEN)).toBe('lenkungsausschuss');
    expect(neuerArtKey('FAT', ARTEN)).toBe('fat2');
    expect(neuerArtKey('Übergabe', [])).toBe('ubergabe');
    expect(pruefeArten([...ARTEN, { key: 'x', name: 'jour fixe', kurz: 'JF' }, { key: 'y', name: 'Y', kurz: 'zu-lang' }])).toEqual(['Sitzungsart «jour fixe» doppelt', 'Kürzel «JF» doppelt', 'Kürzel «zu-lang» ungültig (1–5 Buchstaben/Ziffern)']);
    expect(pruefeArten([])).toEqual(['Mindestens eine Sitzungsart nötig']);
    expect(artInGebrauch('jourfixe', [{ schemaVersion: 1, sitzungen: [s('a', 'JF-01', '2027-01-05')] }, { schemaVersion: 1, sitzungen: [s('b', 'JF-01', '2027-01-05'), s('c', 'KO-01', '2027-01-05', { art: 'kickoff' })] }])).toBe(2);
  });
  it('SZ-12 Laden: gültige Datei ohne Fehler; ungültige Werte werden gemeldet (Modul schreibgeschützt)', () => {
    const ok = ladeSitzungDatei({ schemaVersion: 1, sitzungen: [s('a', 'JF-01', '2027-01-05')] });
    expect(ok.fehler).toEqual([]);
    expect(ok.daten.sitzungen).toHaveLength(1);
    const r = ladeSitzungDatei({ schemaVersion: 1, sitzungen: [{ id: 'a', nr: 'JF-01', datum: '05.01.2027', status: 'offen', teilnehmer: 'p1', punkte: [{ id: '1', titel: 'x', typ: 'aufgabe' }, {}] }, { nr: 'ohne' }] });
    expect(r.fehler).toEqual([
      '«sitzungen»: 1 Eintrag/Einträge ohne ID',
      'Sitzung «JF-01»: Datum ungültig',
      'Sitzung «JF-01»: Status «offen» unbekannt',
      'Sitzung «JF-01»: 1 Punkt(e) ohne ID',
      'Sitzung «JF-01»: Punkttyp «aufgabe» unbekannt',
      'Sitzung «JF-01»: Teilnehmer ist keine Liste von IDs',
    ]);
    expect(ladeSitzungDatei(null).fehler).toEqual(['kein Objekt']);
  });
});

describe('QA S2', () => {
  it('SZ-13 Zeit «9:00» wird zu «09:00»; Laden erkennt ungültige Stand-/Extern-Einträge', () => {
    expect(bereinigeSitzung(s('x', 'JF-01', '2027-01-01', { zeit: '9:00' })).zeit).toBe('09:00');
    const roh = { schemaVersion: 1, sitzungen: [{ ...s('x', 'JF-01', '2027-01-01'), pendenzenStand: [{ aufgabeId: 'a', stand: 7 }], extern: [{ name: 3 }] }] };
    const r = ladeSitzungDatei(roh);
    expect(r.fehler.some((f) => f.includes('pendenzenStand'))).toBe(true);
    expect(r.fehler.some((f) => f.includes('extern'))).toBe(true);
  });
});
