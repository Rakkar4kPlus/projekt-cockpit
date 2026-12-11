import { describe, expect, it } from 'vitest';
import {
  VORLAGE_CQ_BASIS,
  VORLAGE_CQ_ERWEITERT,
  planAlsVorlage,
  pruefePlanungVorlage,
  vorlageAnwenden,
  vorlageAnwendbar,
  vorlageEnde,
  vorlagenName,
  type PlanungVorlage,
} from './planungVorlage';
import type { Aufgabe } from './types';

const ids = () => {
  let n = 0;
  return () => `id${++n}`;
};
const termine = (a: Aufgabe[]) =>
  Object.fromEntries(a.filter((x) => x.art !== 'phase').map((x) => [x.nr, x.art === 'meilenstein' ? x.datum : `${x.start}/${x.ende}`]));

describe('Planungsvorlagen', () => {
  it('eingebaute Vorlagen sind gültig', () => {
    expect(pruefePlanungVorlage(VORLAGE_CQ_BASIS)).toEqual([]);
    expect(pruefePlanungVorlage(VORLAGE_CQ_ERWEITERT)).toEqual([]);
  });
  it('PL-21 Basis ab Mo 04.01.2027', () => {
    const a = vorlageAnwenden(VORLAGE_CQ_BASIS, '2027-01-04', ids(), 'T');
    expect(termine(a)).toEqual({
      '1.1': '2027-01-04/2027-01-15',
      '1.2': '2027-01-18/2027-01-29',
      '1.3': '2027-01-29',
      '2.1': '2027-02-01/2027-03-26',
      '2.2': '2027-03-26',
      '2.3': '2027-03-29/2027-04-09',
      '3.1': '2027-04-12/2027-04-16',
      '3.2': '2027-04-16',
      '4.1': '2027-04-19/2027-04-30',
      '4.2': '2027-04-30',
      '5.1': '2027-05-03/2027-05-21',
      '5.2': '2027-05-24/2027-05-28',
      '6.1': '2027-05-28',
    });
    const ph = a.find((x) => x.nr === '2')!;
    expect(a.find((x) => x.nr === '2.3')!.parentId).toBe(ph.id);
    expect(a.find((x) => x.nr === '2.3')!.vorgaenger).toEqual([a.find((x) => x.nr === '2.2')!.id]);
    expect(a.every((x) => x.status === 'offen')).toBe(true);
  });
  it('N1 erweitert ab Mo 04.01.2027 → Übergabe Mo 21.06.2027', () => {
    const t = termine(vorlageAnwenden(VORLAGE_CQ_ERWEITERT, '2027-01-04', ids(), 'T'));
    expect(t).toMatchObject({
      '1.3': '2027-01-29',
      '2.1': '2027-02-01/2027-03-26',
      '2.2': '2027-03-29/2027-03-31',
      '2.3': '2027-03-31',
      '2.4': '2027-04-01/2027-04-14',
      '3.1': '2027-04-15/2027-04-28',
      '3.2': '2027-04-29/2027-05-03',
      '4.1': '2027-02-01/2027-02-05',
      '4.2': '2027-05-04/2027-05-10',
      '4.3': '2027-05-10',
      '5.1': '2027-02-08/2027-02-12',
      '5.2': '2027-05-11/2027-05-24',
      '5.3': '2027-05-24',
      '6.2': '2027-05-25/2027-06-14',
      '6.3': '2027-06-15/2027-06-21',
      '7.1': '2027-06-21',
    });
    expect(vorlageEnde(VORLAGE_CQ_ERWEITERT, '2027-01-04')).toBe('2027-06-21');
  });
  it('Start am Wochenende → nächster AT', () => {
    const t = termine(vorlageAnwenden(VORLAGE_CQ_BASIS, '2027-01-02', ids(), 'T'));
    expect(t['1.1']).toBe('2027-01-04/2027-01-15');
  });
  it('Prüfung erkennt Fehler', () => {
    const v: PlanungVorlage = {
      schemaVersion: 1,
      typ: 'planung',
      name: 'planung-x',
      bezeichnung: 'X',
      zeilen: [
        { nr: '1', titel: 'P', art: 'phase' },
        { nr: '1.1', titel: 'A', art: 'vorgang', dauerAT: 2, vorgaenger: ['1.2'] },
        { nr: '1.2', titel: 'B', art: 'vorgang', dauerAT: 2, vorgaenger: ['1.1'] },
      ],
    };
    expect(pruefePlanungVorlage(v)).toEqual(['Vorgänger bilden einen Zyklus']);
    v.zeilen.push({ nr: '1.3', titel: 'C', art: 'vorgang', dauerAT: 0, vorgaenger: ['9'] }, { nr: '2.1', titel: 'D', art: 'meilenstein' });
    const f = pruefePlanungVorlage(v);
    expect(f).toContain('1.3: Dauer muss mindestens 1 AT sein');
    expect(f).toContain('1.3: Vorgänger 9 fehlt');
    expect(f).toContain('2.1: Phase 2 fehlt');
    expect(() => vorlageAnwenden(v, '2027-01-04', ids(), 'T')).toThrow(/ungültig/);
  });
  it('Plan als Vorlage → wieder anwenden ergibt gleiche Struktur', () => {
    const a = vorlageAnwenden(VORLAGE_CQ_ERWEITERT, '2027-01-04', ids(), 'T');
    a.push({ id: 'p1', nr: 'P-01', titel: 'Pendenz', art: 'pendenz', parentId: null, status: 'offen', erstellt: 'T', geaendert: 'T' });
    const v = planAlsVorlage(a, 'planung-eigen', ' Eigen ');
    expect(v.bezeichnung).toBe('Eigen');
    expect(v.zeilen.some((z) => z.nr === 'P-01')).toBe(false);
    expect(pruefePlanungVorlage(v)).toEqual([]);
    expect(termine(vorlageAnwenden(v, '2027-01-04', ids(), 'T'))).toEqual(termine(a.filter((x) => x.art !== 'pendenz')));
  });
  it('Name und Anwendbarkeit', () => {
    expect(vorlagenName('Mein Plan – Grösse ÄÖÜ')).toBe('planung-mein-plan-groesse-aeoeue');
    expect(vorlageAnwendbar([])).toBe(true);
    expect(vorlageAnwendbar([{ id: 'p', nr: 'P-01', titel: 'x', art: 'pendenz', parentId: null, status: 'offen', erstellt: 'T', geaendert: 'T' }])).toBe(true);
    expect(vorlageAnwendbar(vorlageAnwenden(VORLAGE_CQ_BASIS, '2027-01-04', ids(), 'T'))).toBe(false);
  });
});

describe('Planungsvorlagen – QA P3', () => {
  const p = (id: string, nr: string, f: Partial<Aufgabe> = {}): Aufgabe => ({ id, nr, titel: nr, art: 'vorgang', parentId: null, status: 'offen', erstellt: 'T', geaendert: 'T', start: '2027-01-04', ende: '2027-01-05', ...f });
  it('B3 doppelte Nr. → Prüfung meldet Fehler (Dialog speichert nicht)', () => {
    const v = planAlsVorlage([p('a', '1.1'), p('b', '1.1')], 'planung-dup', 'Dup');
    expect(pruefePlanungVorlage(v)).toContain('Nr 1.1 doppelt');
  });
  it('B6 Obergrenze Dauer', () => {
    const v = planAlsVorlage([p('a', '1')], 'planung-x', 'X');
    v.zeilen[0]!.dauerAT = 2_000_000;
    expect(pruefePlanungVorlage(v)).toEqual(['1: Dauer höchstens 2000 AT']);
  });
  it('U1 Ende vor Start → Dauer 1 statt Absturz', () => {
    const v = planAlsVorlage([p('a', '1', { start: '2027-01-08', ende: '2027-01-04' })], 'planung-x', 'X');
    expect(v.zeilen[0]!.dauerAT).toBe(1);
  });
});
