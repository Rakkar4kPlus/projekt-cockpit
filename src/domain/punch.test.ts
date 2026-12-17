import { describe, expect, it } from 'vitest';
import { bereinigePunch, naechstePunchNr, neuerPunch, pruefePunch, punchAnSystem, punchOffen, punchUeberfaellig, punchVerzugTage, punchZaehler, sortierePunch } from './punch';
import { ladeCqDatei, LEERE_DOKUMENTE, systemLoeschbar } from './dokumente';
import type { CqDokumente, PunchPunkt } from './types';

const J = '2027-01-01T08:00:00';
const H = '2027-01-10';
const p = (id: string, f: Partial<PunchPunkt> = {}): PunchPunkt => ({ id, nr: id, art: 'aktion', titel: `Punkt ${id}`, status: 'offen', erfasstAm: '2027-01-01', erstellt: J, geaendert: J, ...f });
const cq = (punch: PunchPunkt[]): CqDokumente => ({ ...LEERE_DOKUMENTE, systeme: [{ id: 's1', nr: 'R-1', name: 'R', impact: 'direkt', komplexitaet: 'komplex', erstellt: J, geaendert: J } as never], punch });

describe('Punchliste', () => {
  it('PL-00 neuerPunch: Status offen, erfasstAm = heute', () => {
    const n = neuerPunch({ id: 'n', nr: 'PL-001', art: 'aktion', titel: ' T ' }, H, J);
    expect([n.status, n.erfasstAm, n.titel]).toEqual(['offen', H, 'T']);
  });
  it('PL-01 Nummernvorschlag PL-001 fortlaufend, fremde Nummern ignoriert', () => {
    expect(naechstePunchNr([])).toBe('PL-001');
    expect(naechstePunchNr([p('a', { nr: 'PL-009' }), p('b', { nr: 'X-50' })])).toBe('PL-010');
  });
  it('PL-02 E3: Information ohne Termin/Status; Frage mit Antwort = erledigt, ohne Antwort nie erledigt; Aktion ohne Antwort', () => {
    const i = bereinigePunch(p('i', { art: 'information', faelligAm: '2027-01-05', status: 'erledigt', antwort: 'x' }), H);
    expect([i.faelligAm, i.antwort, i.status, i.erledigtAm]).toEqual([undefined, undefined, 'offen', undefined]);
    const f = bereinigePunch(p('f', { art: 'frage', antwort: ' Ja ' }), H);
    expect([f.status, f.antwort, f.erledigtAm]).toEqual(['erledigt', 'Ja', H]);
    expect(bereinigePunch(p('g', { art: 'frage', status: 'erledigt' }), H).status).toBe('offen');
    expect(bereinigePunch(p('a', { antwort: 'x' }), H).antwort).toBeUndefined();
  });
  it('PL-03 erledigtAm folgt dem Status und bleibt beim erneuten Speichern erhalten', () => {
    const e = bereinigePunch(p('a', { status: 'erledigt' }), H);
    expect(e.erledigtAm).toBe(H);
    expect(bereinigePunch(e, '2027-02-01').erledigtAm).toBe(H);
    expect(bereinigePunch({ ...e, status: 'inArbeit' }, H).erledigtAm).toBeUndefined();
  });
  it('PL-04 offen/überfällig: Information und Erledigte zählen nie; Verzug in Kalendertagen', () => {
    const l = [p('a', { faelligAm: '2027-01-07' }), p('b', { faelligAm: '2027-01-07', status: 'erledigt' }), p('i', { art: 'information' }), p('f', { art: 'frage', faelligAm: '2027-01-09', status: 'inArbeit' }), p('c', { faelligAm: H })];
    expect(l.map(punchOffen)).toEqual([true, false, false, true, true]);
    expect(punchVerzugTage(l[0]!, H)).toBe(3);
    expect(punchVerzugTage(l[4]!, H)).toBe(0);
    expect(punchUeberfaellig(l, H).map((x) => x.id)).toEqual(['a', 'f']);
    expect(punchZaehler(l, H)).toEqual({ offen: 3, inArbeit: 1, ueberfaellig: 2, fragenOffen: 1, erledigt: 1, information: 1 });
  });
  it('PL-05 Sortierung: offene nach Termin (ohne zuletzt), dann Information, dann Erledigte', () => {
    const l = [p('e', { status: 'erledigt' }), p('i', { art: 'information' }), p('o'), p('t2', { faelligAm: '2027-01-20' }), p('t1', { faelligAm: '2027-01-05' })];
    expect(sortierePunch(l).map((x) => x.id)).toEqual(['t1', 't2', 'o', 'i', 'e']);
  });
  it('PL-06 Prüfung: Pflichtfelder Fehler, doppelte Nummer und Termin in der Vergangenheit Warnung, System muss existieren', () => {
    const d = cq([p('a', { nr: 'PL-001' })]);
    expect(pruefePunch(p('x', { nr: ' ', titel: '' }), d, H).fehler).toEqual(['Nummer fehlt', 'Beschreibung fehlt']);
    expect(pruefePunch(p('y', { nr: 'pl-001', faelligAm: '2027-01-02' }), d, H).warnungen).toHaveLength(2);
    expect(pruefePunch(p('z', { systemId: 's9' }), d, H).fehler).toEqual(['System nicht gefunden']);
    expect(pruefePunch(p('z', { systemId: 's1' }), d, H).fehler).toEqual([]);
  });
  it('PL-07 Löschschutz System: Punchpunkte blockieren das Löschen', () => {
    const d = cq([p('a', { systemId: 's1' })]);
    expect(punchAnSystem('s1', d)).toHaveLength(1);
    expect(systemLoeschbar('s1', d).ok).toBe(false);
    expect(systemLoeschbar('s1', cq([])).ok).toBe(true);
  });
  it('PL-08 Laden: fehlende Liste → leer; unbekannte Art oder falscher Typ → Fehler (schreibgeschützt)', () => {
    expect(ladeCqDatei({ schemaVersion: 1 }).cq.punch).toEqual([]);
    expect(ladeCqDatei({ schemaVersion: 1, punch: [{ id: 'a', nr: 'PL-1', art: 'aktion', titel: 't', status: 'offen' }] }).fehler).toEqual([]);
    expect(ladeCqDatei({ schemaVersion: 1, punch: [{ id: 'a', art: 'mangel' }] }).fehler[0]).toContain('Art');
    expect(ladeCqDatei({ schemaVersion: 1, punch: [{ id: 'a', art: 'frage', antwort: 5 }] }).fehler[0]).toContain('antwort');
    expect(ladeCqDatei({ schemaVersion: 1, punch: {} }).fehler[0]).toContain('punch');
  });
});

describe('Punchliste – QA S3', () => {
  it('PL-11 Artwechsel: Antwort wandert in die Notiz; Warnungen kündigen Folgen an', () => {
    const f = p('f', { art: 'frage', antwort: '12 kg', status: 'erledigt', notiz: 'alt' });
    const a = bereinigePunch({ ...f, art: 'aktion' }, H);
    expect([a.antwort, a.notiz]).toEqual([undefined, 'alt\nAntwort: 12 kg']);
    const w = pruefePunch({ ...f, art: 'aktion' }, cq([f]), H).warnungen;
    expect(w).toContain('Die Antwort wird in die Notiz übernommen');
    const x = p('x', { faelligAm: '2027-02-01', status: 'inArbeit' });
    expect(pruefePunch({ ...x, art: 'information' }, cq([x]), H).warnungen).toContain('Art «Information»: Termin und Status werden entfernt');
  });
  it('PL-12 Laden: ungültige Kalenderdaten → Fehler', () => {
    expect(ladeCqDatei({ schemaVersion: 1, punch: [{ id: 'a', nr: 'PL-1', art: 'aktion', titel: 't', faelligAm: '2026-13-45' }] }).fehler[0]).toContain('faelligAm');
    expect(ladeCqDatei({ schemaVersion: 1, punch: [{ id: 'a', nr: 'PL-1', art: 'aktion', titel: 't', erfasstAm: 5 }] }).fehler.length).toBeGreaterThan(0);
  });
});

describe('Punchliste – Export und Übersicht', () => {
  it('PL-09 Export: Datum CH, Information ohne Status, Namen aufgelöst', async () => {
    const { tabellePunch } = await import('./export');
    const t = tabellePunch(
      [p('a', { nr: 'PL-001', systemId: 's1', faelligAm: '2027-01-05', lieferantId: 'l1' }), p('i', { nr: 'PL-002', art: 'information' })],
      cq([]).systeme,
      [],
      [{ id: 'l1', name: 'Muster AG' }],
    );
    expect(t.zeilen[0]!.slice(0, 9).map((z) => (z && 'v' in z ? z.v : null))).toEqual(['PL-001', 'Aktion', 'Punkt a', 'R-1', null, null, 'Muster AG', 'Offen', '05.01.2027']);
    expect(t.zeilen[1]![7]).toBeNull();
  });
  it('PL-10 Übersicht: überfällige Aktion/Frage → Dokumente orange (nie rot) und in «Überfällig»; Information zählt nicht', async () => {
    const { lageProjekt, ueberfaelliges } = await import('./uebersicht');
    const { VORLAGE_CQ_STANDARD } = await import('./dokumentVorlage');
    const { LEERE_RISIKEN } = await import('./risiken');
    const d = cq([p('a', { nr: 'PL-001', faelligAm: '2027-01-05' }), p('i', { art: 'information' })]);
    const kosten = { budget: 0, offeriert: 0, obligo: 0, ist: 0, rest: 0, ausschoepfungBp: null, istQuoteBp: null, ampel: 'neutral', roteBlaetter: 0 } as const;
    const l = lageProjekt({ ordner: 'P', projektNr: 'P', bezeichnung: 'x', status: 'freigegeben', kosten, aufgaben: [], cq: d, vorlage: VORLAGE_CQ_STANDARD, risiken: LEERE_RISIKEN }, H);
    expect(l.dokumente).toMatchObject({ ampel: 'orange', punchUeberfaellig: 1, gruende: ['1 Punchpunkt überfällig'] });
    expect(l.imSoll).toBe(true);
    const u = ueberfaelliges([{ ordner: 'P', projektNr: 'P', aufgaben: [], cq: d, vorlage: VORLAGE_CQ_STANDARD } as never], H);
    expect(u.map((z) => [z.art, z.nr, z.tage])).toEqual([['punch', 'PL-001', 5]]);
    const nurInfo = lageProjekt({ ordner: 'P', projektNr: 'P', bezeichnung: 'x', status: 'freigegeben', kosten, aufgaben: [], cq: cq([p('i', { art: 'information' })]), vorlage: VORLAGE_CQ_STANDARD, risiken: LEERE_RISIKEN }, H);
    expect(nurInfo.dokumente.ampel).toBe('neutral');
  });
});
