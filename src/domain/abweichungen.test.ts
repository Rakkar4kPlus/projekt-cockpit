import { describe, expect, it } from 'vitest';
import { VORLAGE_CQ_STANDARD as V } from './dokumentVorlage';
import { neuesDokument, neuesSystem } from './dokumente';
import {
  abwNachricht,
  abwVerzugTage,
  abweichungenAnPendenz,
  bereinigeAbweichung,
  naechsteAbwNr,
  neueAbweichung,
  offeneNachSchwere,
  pendenzAusAbweichung,
  pendenzBezugEntfernen,
  pruefeAbweichung,
  sortiereAbweichungen,
} from './abweichungen';
import type { Abweichung, Aufgabe, CqDokumente } from './types';

const J = '2027-01-01T08:00:00';
const H = '2027-03-10';
const sys = neuesSystem({ id: 's1', nr: 'R201', name: 'Reaktor', komplexitaet: 'komplex', impact: 'direkt' }, J);
const oq = neuesDokument({ id: 'd-oq', systemId: 's1', typ: 'oq', nr: 'OQ-R201-001', status: 'inAusfuehrung' }, H, J);
const daten = (abweichungen: Abweichung[] = []): CqDokumente => ({ schemaVersion: 1, systeme: [sys], dokumente: [oq], abweichungen, punch: [] });
const abw = (id: string, f: Partial<Abweichung> = {}) => neueAbweichung({ id, nr: id, dokumentId: 'd-oq', titel: 'Alarm fehlt', klasse: 'minor', ...f }, H, J);

describe('Abweichungen (DK-10 … DK-13)', () => {
  it('DK-10 Major → retest vorbelegt; Minor nicht', () => {
    expect(abw('a', { klasse: 'major' }).retest).toBe(true);
    expect(abw('a', { klasse: 'kritisch' }).retest).toBe(false);
    expect(abw('a').retest).toBe(false);
    expect(abw('a').status).toBe('offen');
    expect(abw('a').erfasstAm).toBe(H);
  });

  it('DK-11 Major, Retest nicht erledigt → Geschlossen gibt Warnung A1', () => {
    const a = { ...abw('a', { klasse: 'major' }), status: 'geschlossen' as const };
    expect(pruefeAbweichung(a, daten()).warnungen).toEqual(['Geschlossen ohne erledigten Retest (A1)']);
    expect(pruefeAbweichung({ ...a, retestErledigtAm: H }, daten()).warnungen).toEqual([]);
  });

  it('DK-12 Kritisch ohne Qualitätsdatensatz → Warnung A2', () => {
    const a = abw('a', { klasse: 'kritisch' });
    expect(pruefeAbweichung(a, daten()).warnungen).toEqual(['Kritisch ohne Nummer des Qualitätsdatensatzes (A2)']);
    expect(pruefeAbweichung({ ...a, qualityRecord: 'QR-1' }, daten()).warnungen).toEqual([]);
  });

  it('DK-13 Pendenz erzeugen: Quelle mit Dokumentnr. + Prüfpunkt, pendenzId gesetzt', () => {
    const a = abw('ABW-001', { pruefpunkt: '5.3.2', verantwortlich: 'p1', faelligAm: '2027-03-20' });
    const vorhanden: Aufgabe[] = [{ id: 'x', nr: 'P-04', titel: 't', art: 'pendenz', parentId: null, status: 'offen', erstellt: J, geaendert: J }];
    const r = pendenzAusAbweichung(a, { daten: daten([a]), vorlage: V, aufgaben: vorhanden, id: 'pz', jetzt: J });
    expect(r.pendenz).toMatchObject({ id: 'pz', art: 'pendenz', nr: 'P-05', titel: 'ABW-001: Alarm fehlt', quelle: 'OQ-R201-001 · PP 5.3.2', verantwortlich: 'p1', faelligAm: '2027-03-20', status: 'offen' });
    expect(r.abweichung.pendenzId).toBe('pz');
    expect(abweichungenAnPendenz('pz', daten([r.abweichung])).map((x) => x.id)).toEqual(['ABW-001']);
    expect(pendenzBezugEntfernen('pz', daten([r.abweichung]), J).abweichungen[0]!.pendenzId).toBeUndefined();
  });

  it('Fehler: Beschreibung, Dokument; Warnung doppelte Nummer', () => {
    const p = pruefeAbweichung({ ...abw('b'), titel: ' ', dokumentId: 'weg' }, daten([abw('a', { nr: 'X' })]));
    expect(p.fehler).toEqual(['Beschreibung fehlt', 'Dokument nicht gefunden']);
    expect(pruefeAbweichung(abw('b', { nr: 'x' }), daten([abw('a', { nr: 'X' })])).warnungen).toEqual(['Nummer «x» kommt im Projekt bereits vor']);
  });

  it('Nummernvorschlag, geschlossenAm, Verzug, Sortierung', () => {
    expect(naechsteAbwNr([])).toBe('ABW-001');
    expect(naechsteAbwNr([abw('a', { nr: 'ABW-009' }), abw('b', { nr: 'frei' })])).toBe('ABW-010');
    const g = bereinigeAbweichung({ ...abw('a'), status: 'geschlossen' }, H);
    expect(g.geschlossenAm).toBe(H);
    expect(bereinigeAbweichung({ ...g, status: 'offen' }, H).geschlossenAm).toBeUndefined();
    expect(abwVerzugTage(abw('a', { faelligAm: '2027-03-07' }), H)).toBe(3);
    expect(abwVerzugTage(g, H)).toBe(0);
    const l = [abw('m', { klasse: 'minor', faelligAm: '2027-03-01' }), abw('k', { klasse: 'kritisch' }), { ...abw('g'), status: 'geschlossen' as const }, abw('j', { klasse: 'major', faelligAm: '2027-04-01' })];
    expect(sortiereAbweichungen(l).map((x) => x.id)).toEqual(['m', 'j', 'k', 'g']);
    expect(offeneNachSchwere(l).map((x) => x.id)).toEqual(['k', 'j', 'm']);
  });

  it('A5 Nachricht ohne Belegdaten', () => {
    const a = abw('ABW-002', { klasse: 'major', pruefpunkt: '4.1', faelligAm: '2027-03-08', verantwortlich: 'p1' });
    const n = abwNachricht(a, { projektNr: 'I.1', projektBezeichnung: 'Test', personen: [{ id: 'p1', name: 'Anna Muster' } as never], daten: daten([a]), vorlage: V, heute: H });
    expect(n.betreff).toBe('I.1 · ABW-002 Alarm fehlt');
    expect(n.text).toContain('Dokument: OQ-R201-001 · PP 4.1');
    expect(n.text).toContain('Retest nötig');
    expect(n.text).toContain('Fällig: 08.03.2027 (2 Tage überfällig)');
    expect(n.text).toContain('Verantwortlich: Anna Muster');
  });
});
