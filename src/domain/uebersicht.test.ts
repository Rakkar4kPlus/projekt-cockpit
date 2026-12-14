import { describe, expect, it } from 'vitest';
import { VORLAGE_CQ_STANDARD as V } from './dokumentVorlage';
import { LEERE_DOKUMENTE, neuesDokument } from './dokumente';
import type { Kennzahlen } from './kennzahlen';
import { LEERE_RISIKEN, neuesRisiko } from './risiken';
import type { Abweichung, Aufgabe, CqDokumente, Risiken } from './types';
import {
  filtereLagen,
  kopfzahlen,
  lageProjekt,
  naechsteMeilensteine,
  risikenHoch,
  ueberfaelliges,
  type LageEingabe,
  type ListenProjekt,
} from './uebersicht';

const H = '2027-03-10';
const TS = '2027-01-01T08:00:00';

function k(budget: number, verbrauch: number, f: Partial<Kennzahlen> = {}): Kennzahlen {
  const bp = budget ? Math.round((verbrauch * 10000) / budget) : null;
  const ampel = budget === 0 ? (verbrauch > 0 ? 'rot' : 'neutral') : bp! > 10000 ? 'rot' : bp! >= 8000 ? 'orange' : 'gruen';
  return { budget, offeriert: 0, obligo: 0, ist: verbrauch, rest: budget - verbrauch, ausschoepfungBp: bp, istQuoteBp: bp, ampel, roteBlaetter: ampel === 'rot' ? 1 : 0, ...f };
}
function a(id: string, f: Partial<Aufgabe> = {}): Aufgabe {
  return { id, nr: id, titel: `Aufgabe ${id}`, art: 'pendenz', parentId: null, status: 'offen', erstellt: TS, geaendert: TS, ...f };
}
const vg = (id: string, start: string, ende: string, f: Partial<Aufgabe> = {}) => a(id, { art: 'vorgang', start, ende, ...f });
const ms = (id: string, datum: string, f: Partial<Aufgabe> = {}) => a(id, { art: 'meilenstein', datum, ...f });
function abw(id: string, klasse: Abweichung['klasse'], f: Partial<Abweichung> = {}): Abweichung {
  return { id, nr: id, dokumentId: 'd1', titel: 't', klasse, status: 'offen', retest: false, erfasstAm: '2027-03-01', erstellt: TS, geaendert: TS, ...f };
}
const cq = (f: Partial<CqDokumente>): CqDokumente => ({ ...LEERE_DOKUMENTE, ...f });
const ris = (...r: { w: 1 | 2 | 3; a: 1 | 2 | 3; f?: object }[]): Risiken => ({
  schemaVersion: 1,
  risiken: r.map((x, i) => neuesRisiko({ id: `r${i}`, nr: `R-0${i + 1}`, titel: `Risiko ${i}`, w: x.w, a: x.a, ...x.f }, '2027-01-01', TS)),
});

function e(f: Partial<LageEingabe> = {}): LageEingabe {
  return { ordner: 'P1', projektNr: 'P1', bezeichnung: 'Projekt', status: 'freigegeben', kosten: k(10000, 0), aufgaben: [], cq: LEERE_DOKUMENTE, vorlage: V, risiken: LEERE_RISIKEN, ...f };
}

describe('Übersicht – Ampeln je Projekt (08-uebersicht.md §3)', () => {
  it('UE-01 Budget 100, Verbrauch 79 → Kosten grün', () => {
    const l = lageProjekt(e({ kosten: k(10000, 7900) }), H);
    expect(l.kosten.ampel).toBe('gruen');
    expect(l.kosten.text).toBe('79 %');
    expect(l.imSoll).toBe(true);
  });
  it('UE-02 Verbrauch 85 → Kosten orange, im Soll ja', () => {
    const l = lageProjekt(e({ kosten: k(10000, 8500) }), H);
    expect(l.kosten.ampel).toBe('orange');
    expect(l.kosten.gruende).toEqual(['Ausschöpfung 85 %']);
    expect(l.imSoll).toBe(true);
  });
  it('UE-03 60 %, ein Blatt über Budget → rot, «1 Element über Budget», im Soll nein', () => {
    const l = lageProjekt(e({ kosten: k(10000, 6000, { roteBlaetter: 1 }) }), H);
    expect(l.kosten.ampel).toBe('rot');
    expect(l.kosten.gruende).toEqual(['1 Element über Budget']);
    expect(l.kosten.text).toBe('60 % · 1 über Budget');
    expect(l.imSoll).toBe(false);
    expect(l.gruendeRot).toEqual(['1 Element über Budget']);
  });
  it('Ausschöpfung > 100 % → rot mit Prozent', () => {
    const l = lageProjekt(e({ kosten: k(10000, 10400, { roteBlaetter: 0 }) }), H);
    expect(l.kosten.ampel).toBe('rot');
    expect(l.kosten.gruende).toEqual(['Ausschöpfung 104 %']);
  });
  it('UE-04 Budget 0 ohne Verbrauch → «kein Budget», im Soll ja; ohne Struktur ebenso neutral', () => {
    const l = lageProjekt(e({ kosten: k(0, 0) }), H);
    expect(l.kosten).toMatchObject({ ampel: 'neutral', text: 'kein Budget' });
    expect(l.imSoll).toBe(true);
    const ohne = lageProjekt(e({ kosten: undefined }), H);
    expect(ohne.kosten).toMatchObject({ ampel: 'neutral', text: 'keine Struktur' });
  });
  it('QA B5a: Budget 0, Blatt über Budget, Wurzel 0/0 (Gutschrift) → rot, nicht «kein Budget»', () => {
    const l = lageProjekt(e({ kosten: k(0, 0, { roteBlaetter: 1 }) }), H);
    expect(l.kosten.ampel).toBe('rot');
    expect(l.kosten.gruende).toEqual(['1 Element über Budget']);
    expect(l.imSoll).toBe(false);
  });
  it('QA B5d: Kopfzahl Meilensteine in Gefahr zählt auch überfällige Meilensteine', () => {
    const l = lageProjekt(e({ aufgaben: [ms('m0', '2027-03-01'), vg('v1', '2027-03-01', '2027-03-05'), ms('m1', '2027-03-20', { vorgaenger: ['v1'] })] }), H);
    expect(kopfzahlen([l], new Map()).meilensteineGefaehrdet).toBe(2);
  });
  it('Budget 0 mit Kosten → rot «Kosten ohne Budget»', () => {
    const l = lageProjekt(e({ kosten: k(0, 500, { roteBlaetter: 0 }) }), H);
    expect(l.kosten.ampel).toBe('rot');
    expect(l.kosten.gruende).toEqual(['Kosten ohne Budget']);
  });
  it('UE-05 Vorgang Ende gestern, nicht erledigt → Termine rot, «1 Vorgang im Verzug»', () => {
    const l = lageProjekt(e({ aufgaben: [vg('v1', '2027-03-01', '2027-03-09', { status: 'inArbeit' })] }), H);
    expect(l.termine.ampel).toBe('rot');
    expect(l.termine.gruende).toEqual(['1 Vorgang im Verzug']);
    expect(l.termine.text).toBe('1 Vorgang im Verzug');
    expect(l.imSoll).toBe(false);
  });
  it('UE-06 nur Pendenz überfällig → orange, im Soll ja', () => {
    const l = lageProjekt(e({ aufgaben: [a('p1', { faelligAm: '2027-03-08' }), a('p2', { faelligAm: '2027-03-20' })] }), H);
    expect(l.termine.ampel).toBe('orange');
    expect(l.termine.gruende).toEqual(['1 Pendenz überfällig']);
    expect(l.imSoll).toBe(true);
  });
  it('UE-07 Meilenstein gefährdet durch Vorgänger im Verzug → rot und Grund «gefährdet»', () => {
    const l = lageProjekt(e({ aufgaben: [vg('v1', '2027-03-01', '2027-03-05'), ms('m1', '2027-03-20', { vorgaenger: ['v1'] })] }), H);
    expect(l.termine.ampel).toBe('rot');
    expect(l.termine.gruende).toEqual(['1 Vorgang im Verzug', '1 Meilenstein gefährdet']);
    expect(l.termine.meilensteineGefaehrdet).toBe(1);
    expect(l.gruendeRot).toEqual(['1 Vorgang im Verzug']);
    expect(l.termine.naechsterMeilenstein?.id).toBe('m1');
    expect(l.termine.naechsterGefaehrdet).toBe(true);
  });
  it('Meilenstein überfällig zählt als «Meilenstein im Verzug»; erledigte zählen nicht; keine Planung = neutral', () => {
    const l = lageProjekt(e({ aufgaben: [ms('m1', '2027-03-01'), ms('m2', '2027-03-02', { status: 'erledigt' })] }), H);
    expect(l.termine.gruende).toEqual(['1 Meilenstein im Verzug']);
    expect(lageProjekt(e(), H).termine).toMatchObject({ ampel: 'neutral', text: 'keine Planung' });
    expect(lageProjekt(e({ aufgaben: [vg('v1', '2027-03-11', '2027-03-20')] }), H).termine).toMatchObject({ ampel: 'gruen', text: 'im Plan' });
  });
  it('UE-08 Abweichung Kritisch offen → Dokumente rot, im Soll nein (F3)', () => {
    const l = lageProjekt(e({ cq: cq({ abweichungen: [abw('A-01', 'kritisch')] }) }), H);
    expect(l.dokumente.ampel).toBe('rot');
    expect(l.dokumente.gruende).toEqual(['1 kritische Abweichung offen']);
    expect(l.imSoll).toBe(false);
  });
  it('Dokumente orange: Dokument überfällig oder Major überfällig; Minor überfällig und geschlossene zählen nicht', () => {
    const d = neuesDokument({ id: 'd1', systemId: null, typ: V.typen[0]!.key, status: 'entwurf', faelligAm: '2027-03-01' }, '2027-01-01', TS);
    const l = lageProjekt(e({ cq: cq({ dokumente: [d] }) }), H);
    expect(l.dokumente).toMatchObject({ ampel: 'orange', ueberfaellig: 1, gruende: ['1 Dokument überfällig'] });
    const m = lageProjekt(e({ cq: cq({ abweichungen: [abw('A-01', 'major', { faelligAm: '2027-03-01' }), abw('A-02', 'minor', { faelligAm: '2027-03-01' }), abw('A-03', 'kritisch', { status: 'geschlossen' })] }) }), H);
    expect(m.dokumente).toMatchObject({ ampel: 'orange', abwMajorUeberfaellig: 1, abwKritisch: 0, abwOffen: 2 });
    expect(m.imSoll).toBe(true);
    expect(lageProjekt(e(), H).dokumente.ampel).toBe('neutral');
  });
  it('UE-09 Risiko 3×3 offen → Risiken rot «1 hoch», im Soll nein; geschlossenes zählt nicht', () => {
    const l = lageProjekt(e({ risiken: ris({ w: 3, a: 3 }, { w: 3, a: 3, f: { status: 'geschlossen' } }, { w: 1, a: 2 }) }), H);
    expect(l.risiken).toMatchObject({ ampel: 'rot', text: '1 Risiko «hoch»', hoch: 1 });
    expect(l.risiken.gruende).toEqual(['1 Risiko «hoch»']);
    expect(lageProjekt(e({ risiken: ris({ w: 3, a: 3 }, { w: 1, a: 1, f: { naechstePruefung: '2027-03-01' } }) }), H).gruendeRot).toEqual(['1 Risiko «hoch»']);
    expect(l.imSoll).toBe(false);
  });
  it('Risiko Überprüfung fällig → orange; keine Risiken → neutral', () => {
    const l = lageProjekt(e({ risiken: ris({ w: 1, a: 2, f: { naechstePruefung: '2027-03-01' } }) }), H);
    expect(l.risiken).toMatchObject({ ampel: 'orange', pruefungFaellig: 1 });
    expect(lageProjekt(e(), H).risiken.ampel).toBe('neutral');
  });
  it('UE-12 fehlerhafte dokumente.json → Dokumente «Datei fehlerhaft», Rest normal', () => {
    const l = lageProjekt(e({ cqFehler: 'kaputt', kosten: k(10000, 8500), risikenFehler: undefined }), H);
    expect(l.dokumente).toMatchObject({ ampel: 'fehler', text: 'Datei fehlerhaft' });
    expect(l.kosten.ampel).toBe('orange');
    expect(l.imSoll).toBe(true);
    expect(lageProjekt(e({ risikenFehler: 'x' }), H).risiken.ampel).toBe('fehler');
  });
});

describe('Übersicht – Filter und Kopfzahlen', () => {
  it('UE-10 drei Projekte, eines abgeschlossen → Standard 2 Zeilen, Total über 2; «abgeschlossene zeigen» → 3', () => {
    const kos = new Map([
      ['A', k(10000, 1000)],
      ['B', k(20000, 25000)],
      ['C', k(50000, 0)],
    ]);
    const lagen = [
      lageProjekt(e({ ordner: 'A', kosten: kos.get('A') }), H),
      lageProjekt(e({ ordner: 'B', kosten: kos.get('B') }), H),
      lageProjekt(e({ ordner: 'C', status: 'abgeschlossen', kosten: kos.get('C') }), H),
    ];
    const sichtbar = filtereLagen(lagen, { abgeschlossene: false, nurNichtImSoll: false });
    expect(sichtbar.map((x) => x.ordner)).toEqual(['A', 'B']);
    expect(kopfzahlen(sichtbar, kos)).toMatchObject({ projekte: 2, imSoll: 1, budget: 30000, ist: 26000, rest: 4000 });
    expect(filtereLagen(lagen, { abgeschlossene: true, nurNichtImSoll: false })).toHaveLength(3);
    expect(filtereLagen(lagen, { abgeschlossene: true, nurNichtImSoll: true }).map((x) => x.ordner)).toEqual(['B']);
  });
});

describe('Übersicht – Listen über alle Projekte (F5)', () => {
  const p = (ordner: string, f: Partial<ListenProjekt>): ListenProjekt => ({ ordner, projektNr: ordner, aufgaben: [], cq: LEERE_DOKUMENTE, vorlage: V, risiken: LEERE_RISIKEN, ...f });

  it('UE-11 Meilensteine in 5, 25, 40 Tagen → Liste zeigt 5 und 25, sortiert nach Datum', () => {
    const l = naechsteMeilensteine(
      [p('B', { aufgaben: [ms('m25', '2027-04-04'), ms('m40', '2027-04-19')] }), p('A', { aufgaben: [ms('m5', '2027-03-15'), ms('mErl', '2027-03-12', { status: 'erledigt' })] })],
      H,
    );
    expect(l.map((x) => [x.projektNr, x.aufgabe.id, x.inTagen])).toEqual([
      ['A', 'm5', 5],
      ['B', 'm25', 25],
    ]);
  });
  it('Überfällig: Aufgaben (inkl. Start verpasst) und Dokumente, am längsten überfällig zuerst; Phasen und «heute» nicht', () => {
    const d = neuesDokument({ id: 'd1', systemId: null, typ: V.typen[0]!.key, nr: 'D-1', status: 'entwurf', faelligAm: '2027-03-05' }, '2027-01-01', TS);
    const l = ueberfaelliges(
      [
        p('A', { aufgaben: [a('p1', { faelligAm: '2027-03-08' }), a('p2', { faelligAm: H }), vg('v1', '2027-03-01', '2027-03-30'), a('ph', { art: 'phase' })] }),
        p('B', { cq: cq({ dokumente: [d] }) }),
      ],
      H,
    );
    expect(l.map((x) => [x.projektNr, x.art, x.id, x.tage])).toEqual([
      ['A', 'aufgabe', 'v1', 9],
      ['B', 'dokument', 'd1', 5],
      ['A', 'aufgabe', 'p1', 2],
    ]);
    expect(l[0]!.text).toBe('Start verpasst (9 Tage)');
    expect(l[1]!.faellig).toBe('2027-03-05');
    expect(l[2]!.text).toBe('2 Tage überfällig');
  });
  it('Risiken «hoch»: nur offene, höchste Kennzahl zuerst', () => {
    const l = risikenHoch([p('A', { risiken: ris({ w: 2, a: 3 }, { w: 1, a: 1 }) }), p('B', { risiken: ris({ w: 3, a: 3 }, { w: 3, a: 3, f: { status: 'geschlossen' } }) })]);
    expect(l.map((x) => [x.projektNr, x.nr, x.kennzahl])).toEqual([
      ['B', 'R-01', 9],
      ['A', 'R-01', 6],
    ]);
  });
});
