import { describe, expect, it } from 'vitest';
import {
  anzahlRisikoHinweise,
  bereinigeRisiko,
  erledigtVorschlag,
  kennzahl,
  ladeRisikoDatei,
  massnahmeVerzugTage,
  matrixZaehlung,
  naechsteRisikoNr,
  neuesRisiko,
  pendenzAusMassnahme,
  pruefeRisiko,
  pruefungFaellig,
  risikenAn,
  risikoBezugEntfernen,
  risikoNachricht,
  sortiereRisiken,
  stufe,
  stufeVon,
  topRisiken,
} from './risiken';
import type { Aufgabe, Massnahme, Risiko } from './types';

const J = '2027-01-01T08:00:00';
const H = '2027-03-10';
const r = (id: string, f: Partial<Risiko> = {}) => neuesRisiko({ id, nr: id, titel: 'Liefertermin', ...f }, H, J);
const m = (id: string, f: Partial<Massnahme> = {}): Massnahme => ({ id, text: 'Zweitlieferant', ...f });

describe('Risiken (RK-01 … RK-12)', () => {
  it('RK-01/02 Kennzahl und Stufe', () => {
    expect(kennzahl(r('a', { w: 2, a: 3 }))).toBe(6);
    expect(stufe(r('a', { w: 2, a: 3 }))).toBe('hoch');
    expect(kennzahl(r('a', { w: 1, a: 2 }))).toBe(2);
    expect(stufe(r('a', { w: 1, a: 2 }))).toBe('niedrig');
    expect([1, 2, 3, 4, 6, 9].map(stufeVon)).toEqual(['niedrig', 'niedrig', 'mittel', 'mittel', 'hoch', 'hoch']);
  });

  it('RK-03/04 «hoch» ohne Massnahme → Warnung RR1, ausser Strategie akzeptieren', () => {
    const x = r('a', { w: 3, a: 3, strategie: 'vermindern' });
    expect(pruefeRisiko(x, [x]).warnungen).toEqual(['Risiko «hoch» ohne Massnahme (RR1)']);
    expect(pruefeRisiko({ ...x, strategie: 'akzeptieren' }, [x]).warnungen).toEqual([]);
    expect(pruefeRisiko({ ...x, massnahmen: [m('m1')] }, [x]).warnungen).toEqual([]);
    expect(pruefeRisiko({ ...x, massnahmen: [m('m1', { text: '  ' })] }, [x]).warnungen).toHaveLength(1);
  });

  it('RK-05 Geschlossen mit offener Massnahme → Warnung RR2', () => {
    const x = r('a', { w: 1, a: 1, status: 'geschlossen', massnahmen: [m('m1'), m('m2', { erledigtAm: H })] });
    expect(pruefeRisiko(x, [x]).warnungen).toEqual(['Geschlossen mit 1 offener Massnahme (RR2)']);
    expect(x.geschlossenAm).toBe(H);
  });

  it('RK-06 Titel leer → Fehler; doppelte Nummer → Warnung', () => {
    expect(pruefeRisiko({ ...r('a'), titel: ' ' }, []).fehler).toEqual(['Titel fehlt']);
    expect(pruefeRisiko({ ...r('a'), nr: '' }, []).fehler).toEqual(['Nummer fehlt']);
    expect(pruefeRisiko(r('b', { nr: 'r-01' }), [r('a', { nr: 'R-01' })]).warnungen).toEqual(['Nummer «r-01» kommt im Projekt bereits vor']);
  });

  it('RK-07 Überprüfung fällig, Zähler Seitenleiste', () => {
    const f = r('a', { w: 1, a: 2, naechstePruefung: '2027-03-09' });
    expect(pruefungFaellig(f, H)).toBe(true);
    expect(pruefungFaellig({ ...f, naechstePruefung: H }, H)).toBe(true);
    expect(pruefungFaellig({ ...f, naechstePruefung: '2027-03-11' }, H)).toBe(false);
    expect(pruefungFaellig({ ...f, status: 'geschlossen' }, H)).toBe(false);
    const hoch = r('b', { w: 3, a: 2 });
    const zu = r('c', { w: 3, a: 3, status: 'geschlossen' });
    expect(anzahlRisikoHinweise([f, hoch, zu, r('d', { w: 1, a: 1 })], H)).toBe(2);
  });

  it('RK-08 Pendenz aus Massnahme', () => {
    const x = r('R-01', { verantwortlich: 'p1', massnahmen: [m('m1', { faelligAm: '2027-03-20' }), m('m2', { verantwortlich: 'p2' })] });
    const vorhanden: Aufgabe[] = [{ id: 'x', nr: 'P-04', titel: 't', art: 'pendenz', parentId: null, status: 'offen', erstellt: J, geaendert: J }];
    const e = pendenzAusMassnahme(x, 'm1', { aufgaben: vorhanden, id: 'pz', jetzt: J });
    expect(e.pendenz).toMatchObject({ id: 'pz', art: 'pendenz', nr: 'P-05', titel: 'R-01: Zweitlieferant', quelle: 'Risiko R-01', verantwortlich: 'p1', faelligAm: '2027-03-20' });
    expect(e.risiko.massnahmen[0]!.pendenzId).toBe('pz');
    expect(e.risiko.massnahmen[1]!.pendenzId).toBeUndefined();
    expect(pendenzAusMassnahme(x, 'm2', { aufgaben: [], id: 'q', jetzt: J }).pendenz.verantwortlich).toBe('p2');
    expect(() => pendenzAusMassnahme(x, 'weg', { aufgaben: [], id: 'q', jetzt: J })).toThrow();
  });

  it('RK-09 Pendenz erledigt → Vorschlag', () => {
    const p: Aufgabe = { id: 'pz', nr: 'P-01', titel: 't', art: 'pendenz', parentId: null, status: 'erledigt', erledigtAm: '2027-03-08', erstellt: J, geaendert: J };
    expect(erledigtVorschlag(m('m1', { pendenzId: 'pz' }), [p])).toBe('2027-03-08');
    expect(erledigtVorschlag(m('m1', { pendenzId: 'pz' }), [{ ...p, status: 'offen' }])).toBeNull();
    expect(erledigtVorschlag(m('m1', { pendenzId: 'pz', erledigtAm: H }), [p])).toBeNull();
    expect(erledigtVorschlag(m('m1'), [p])).toBeNull();
  });

  it('RK-10 Löschschutz: Bezug und Pendenz-Verweis entfernen', () => {
    const a = r('a', { bezug: { art: 'aufgabe', id: 'v1' } });
    const b = r('b', { massnahmen: [m('m1', { pendenzId: 'v1' })] });
    const c = r('c', { bezug: { art: 'system', id: 'v1' } });
    const d = { schemaVersion: 1 as const, risiken: [a, b, c] };
    expect(risikenAn('aufgabe', 'v1', d).map((x) => x.id)).toEqual(['a', 'b']);
    expect(risikenAn('system', 'v1', d).map((x) => x.id)).toEqual(['c']);
    const n = risikoBezugEntfernen('aufgabe', 'v1', d, 'T');
    expect(n.risiken[0]!.bezug).toBeUndefined();
    expect(n.risiken[1]!.massnahmen[0]!.pendenzId).toBeUndefined();
    expect(n.risiken[2]).toBe(c);
  });

  it('RK-11 Top-Risiken: 9, 6, 4; geschlossene nicht', () => {
    const l = [r('a', { w: 3, a: 2 }), r('b', { w: 2, a: 2 }), r('c', { w: 3, a: 3 }), r('d', { w: 3, a: 3, status: 'geschlossen' })];
    expect(topRisiken(l).map((x) => x.id)).toEqual(['c', 'a', 'b']);
    expect(topRisiken(l, 1).map((x) => x.id)).toEqual(['c']);
  });

  it('RK-12 Laden nachsichtig; Feld keine Liste → Fehler', () => {
    expect(ladeRisikoDatei({ risiken: 'x' }).fehler).toEqual(['Feld «risiken» ist keine Liste']);
    expect(ladeRisikoDatei({}).daten.risiken).toEqual([]);
    expect(ladeRisikoDatei(null).fehler).toEqual(['kein Objekt']);
    const ok = ladeRisikoDatei({ risiken: [{ id: 'a', nr: 'R-01', w: 1, a: 3, naechstePruefung: '2027-01-15', massnahmen: [{ id: 'm', faelligAm: '2027-01-10' }] }] });
    expect(ok.fehler).toEqual([]);
    expect(ok.daten.risiken[0]).toMatchObject({ nr: 'R-01', titel: '', w: 1, a: 3, kategorie: 'sonstiges', status: 'offen', strategie: 'vermindern', naechstePruefung: '2027-01-15' });
    expect(ok.daten.risiken[0]!.massnahmen).toEqual([{ id: 'm', text: '', faelligAm: '2027-01-10' }]);
    const l = ladeRisikoDatei({ risiken: [{ id: 'a', w: 7, a: 2, kategorie: 'xy', massnahmen: [{ id: 'm' }, 5] }, { nr: 'ohne' }] });
    expect(l.fehler).toEqual(['«risiken»: 1 Eintrag/Einträge ohne ID', 'Risiko «?»: 1 Massnahme(n) ohne ID', 'Risiko «?»: Kategorie «xy» unbekannt', 'Risiko «?»: Wahrscheinlichkeit ungültig (1–3)']);
  });

  it('QA R2 B1/B2: ungültige Datumswerte und Massnahmen melden, kein Absturz bei Sortierung', () => {
    const l = ladeRisikoDatei({ risiken: [{ id: 'a', nr: 'R-01', w: 2, a: 2, naechstePruefung: 20270115, massnahmen: [{ id: 'm', text: 'x', faelligAm: 5 }] }, { id: 'b', nr: 'R-02', w: 2, a: 2, massnahmen: {} }] });
    expect(l.fehler).toEqual(['Risiko «R-01», Massnahme: Datum ungültig', 'Risiko «R-01»: Datum ungültig', 'Risiko «R-02»: «massnahmen» ist keine Liste']);
    expect(l.daten.risiken[0]!.naechstePruefung).toBeUndefined();
    expect(() => sortiereRisiken(l.daten.risiken)).not.toThrow();
    expect(massnahmeVerzugTage(l.daten.risiken[0]!.massnahmen[0]!, H)).toBe(0);
  });

  it('QA R2 B3: Massnahme mit Pendenz ohne Text → Warnung', () => {
    const x = { ...r('a', { w: 1, a: 1 }), massnahmen: [m('m1', { text: ' ', pendenzId: 'p' })] };
    expect(pruefeRisiko(x, [x]).warnungen).toEqual(['1 Massnahme mit Pendenz ohne Text – wird entfernt, die Pendenz in der Planung bleibt bestehen']);
  });

  it('Nummernvorschlag, Bereinigung, Matrix, Verzug, Nachricht', () => {
    expect(naechsteRisikoNr([])).toBe('R-01');
    expect(naechsteRisikoNr([r('x', { nr: 'R-09' }), r('y', { nr: 'frei' })])).toBe('R-10');
    const b = bereinigeRisiko({ ...r('a'), ursache: '  ', notiz: ' n ', massnahmen: [m('1', { text: ' ' }), m('2', { verantwortlich: '' })], bezug: { art: 'system', id: '' } }, H);
    expect(b.ursache).toBeUndefined();
    expect(b.notiz).toBe('n');
    expect(b.massnahmen).toEqual([{ id: '2', text: 'Zweitlieferant' }]);
    expect(b.bezug).toBeUndefined();
    expect(bereinigeRisiko({ ...r('a', { status: 'geschlossen' }), status: 'offen' }, H).geschlossenAm).toBeUndefined();
    const mx = matrixZaehlung([r('a', { w: 3, a: 1 }), r('b', { w: 3, a: 1 }), r('c', { w: 1, a: 3, status: 'geschlossen' })]);
    expect(mx[2]![0]).toBe(2);
    expect(mx[0]![2]).toBe(0);
    expect(massnahmeVerzugTage(m('1', { faelligAm: '2027-03-07' }), H)).toBe(3);
    expect(massnahmeVerzugTage(m('1', { faelligAm: '2027-03-07', erledigtAm: H }), H)).toBe(0);
    const n = risikoNachricht(r('R-01', { w: 2, a: 3, verantwortlich: 'p1', massnahmen: [m('1', { faelligAm: '2027-03-20' })] }), {
      projektNr: 'P-1',
      projektBezeichnung: 'Test',
      personen: [{ id: 'p1', name: 'Hans Muster' } as never],
    });
    expect(n.betreff).toBe('P-1 · R-01 Liefertermin');
    expect(n.text).toContain('Risiko R-01 (hoch, 2×3 = 6): Liefertermin');
    expect(n.text).toContain('Verantwortlich: Hans Muster');
    expect(n.text).toContain('- Zweitlieferant, fällig 20.03.2027');
  });
});
