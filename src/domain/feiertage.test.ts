import { afterEach, describe, expect, it } from 'vitest';
import { STANDARD_FEIERTAG_EINSTELLUNG, feiertag, feiertageImJahr, ostersonntag, pruefeFeiertage, setzeFeiertage } from './feiertage';
import { dauerAT, endeAusDauer, istArbeitstag, keinArbeitstagGrund, naechsterAT, plusAT, pruefeAufgabe, verschiebeVorschlag } from './planung';
import { VORLAGE_CQ_ERWEITERT, vorlageAnwenden, vorlageEnde } from './planungVorlage';
import type { Aufgabe } from './types';

afterEach(() => setzeFeiertage(null));
const CH = () => setzeFeiertage(STANDARD_FEIERTAG_EINSTELLUNG);
const vg = (id: string, start: string, ende: string, f: Partial<Aufgabe> = {}): Aufgabe => ({
  id, nr: id, titel: id, art: 'vorgang', parentId: null, status: 'offen', erledigtAm: null, fortschrittBp: 0, start, ende, erstellt: 'T', geaendert: 'T', ...f,
});

describe('Feiertage (Q1)', () => {
  it('Ostersonntag', () => {
    expect(ostersonntag(2026)).toBe('2026-04-05');
    expect(ostersonntag(2027)).toBe('2027-03-28');
    expect(ostersonntag(2028)).toBe('2028-04-16');
    expect(ostersonntag(2038)).toBe('2038-04-25');
  });
  it('Standard Basel-Landschaft (R1) 2026 und 2027', () => {
    expect([...feiertageImJahr(2026, STANDARD_FEIERTAG_EINSTELLUNG).keys()].sort()).toEqual([
      '2026-01-01', '2026-04-03', '2026-04-06', '2026-05-01', '2026-05-14', '2026-05-25', '2026-08-01', '2026-12-25', '2026-12-26',
    ]);
    expect([...feiertageImJahr(2027, STANDARD_FEIERTAG_EINSTELLUNG).keys()].sort()).toEqual([
      '2027-01-01', '2027-03-26', '2027-03-29', '2027-05-01', '2027-05-06', '2027-05-17', '2027-08-01', '2027-12-25', '2027-12-26',
    ]);
  });
  it('ohne Einstellung keine Feiertage (Domäne-Standard)', () => {
    expect(feiertag('2026-12-25')).toBeNull();
    expect(istArbeitstag('2026-12-25')).toBe(true);
  });
  it('Arbeitstage mit Feiertagen', () => {
    CH();
    expect(istArbeitstag('2026-12-25')).toBe(false);
    expect(keinArbeitstagGrund('2026-12-25')).toBe('Weihnachten');
    expect(keinArbeitstagGrund('2026-12-26')).toBe('Samstag');
    expect(naechsterAT('2026-12-24')).toBe('2026-12-28');
    expect(dauerAT('2026-12-21', '2027-01-08')).toBe(13); // 21.–24.12. (4) + 28.–31.12. (4) + 04.–08.01. (5); 25.12. und 01.01. Feiertag
  });
  it('Zusatztage (z. B. Betriebsferien) und Prüfung', () => {
    setzeFeiertage({ regeln: [], zusatz: [{ datum: '2026-12-28', text: 'Betriebsferien' }] });
    expect(keinArbeitstagGrund('2026-12-28')).toBe('Betriebsferien');
    expect(endeAusDauer('2026-12-24', 2)).toBe('2026-12-25');
    expect(plusAT('2026-12-25', 1)).toBe('2026-12-29');
    expect(pruefeFeiertage({ regeln: ['xy'], zusatz: [{ datum: '1.1.2027', text: '' }] })).toEqual(['Feiertag «xy» unbekannt', 'Zusätzlicher Feiertag: ungültiges Datum «1.1.2027»']);
    expect(pruefeFeiertage(STANDARD_FEIERTAG_EINSTELLUNG)).toEqual([]);
  });
  it('T3 Warnung nennt den Feiertag', () => {
    CH();
    const p = pruefeAufgabe(vg('A', '2026-12-25', '2026-12-29'), { alle: [], personen: [], elemente: [] });
    expect(p.warnungen).toContain('Start ist kein Arbeitstag (Weihnachten)');
  });
  it('PL-22 mit Feiertagen: D 28.–29.12. (Konzept ursprünglich)', () => {
    CH();
    const A = vg('A', '2026-12-14', '2026-12-18');
    const B = vg('B', '2026-12-21', '2026-12-22', { vorgaenger: ['A'] });
    const C = vg('C', '2026-12-21', '2026-12-21', { vorgaenger: ['A'] });
    const D = vg('D', '2026-12-23', '2026-12-24', { vorgaenger: ['B', 'C'] });
    const v = verschiebeVorschlag([A, B, C, D], { ...A, ende: '2026-12-22' });
    expect(v.map((x) => [x.aufgabe.id, x.neuStart, x.neuEnde])).toEqual([
      ['B', '2026-12-23', '2026-12-24'],
      ['C', '2026-12-23', '2026-12-23'],
      ['D', '2026-12-28', '2026-12-29'],
    ]);
  });
  it('Vorlage C&Q erweitert ab 04.01.2027 mit CH-Feiertagen → Übergabe Fr 25.06.2027', () => {
    CH();
    let n = 0;
    const a = vorlageAnwenden(VORLAGE_CQ_ERWEITERT, '2027-01-04', () => `i${n++}`, 'T');
    const t = Object.fromEntries(a.filter((x) => x.art !== 'phase').map((x) => [x.nr, x.datum ?? `${x.start}/${x.ende}`]));
    expect(t).toMatchObject({
      '2.1': '2027-02-01/2027-03-30',
      '2.2': '2027-03-31/2027-04-02',
      '2.4': '2027-04-05/2027-04-16',
      '3.1': '2027-04-19/2027-04-30',
      '3.2': '2027-05-03/2027-05-05',
      '4.2': '2027-05-07/2027-05-13',
      '5.2': '2027-05-14/2027-05-28',
      '6.2': '2027-05-31/2027-06-18',
      '6.3': '2027-06-21/2027-06-25',
      '7.1': '2027-06-25',
    });
    expect(vorlageEnde(VORLAGE_CQ_ERWEITERT, '2027-01-04')).toBe('2027-06-25');
  });
});

describe('Feiertage – QA P4', () => {
  it('B2/B4 bereinigen: Gültiges bleibt, Ungültiges mit Fehler', async () => {
    const { bereinigeFeiertage } = await import('./feiertage');
    const r = bereinigeFeiertage({ regeln: ['karfreitag', 'xy'], zusatz: [{ datum: '2026-12-28', text: 'Ferien' }, { datum: '2026-02-30', text: 'x' }, { datum: '2026-12-29', text: 5 }, { datum: '2026-12-30' }] });
    expect(r.einstellung).toEqual({ regeln: ['karfreitag'], zusatz: [{ datum: '2026-12-28', text: 'Ferien' }, { datum: '2026-12-30', text: '' }] });
    expect(r.fehler).toEqual(['Feiertag «xy» unbekannt', 'Zusätzlicher Feiertag: ungültiges Datum «2026-02-30»', 'Zusätzlicher Feiertag 2026-12-29: Bezeichnung ist kein Text']);
    expect(bereinigeFeiertage(undefined)).toEqual({ einstellung: STANDARD_FEIERTAG_EINSTELLUNG, fehler: [] });
    expect(bereinigeFeiertage(null).fehler).toEqual(['Feiertage: ungültiges Format']);
  });
});
