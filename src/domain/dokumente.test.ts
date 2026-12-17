import { describe, expect, it } from 'vitest';
import { VORLAGE_CQ_STANDARD as V, bereinigeDokVorlage } from './dokumentVorlage';
import {
  aufgabeBezugEntfernen,
  dokFaelligkeit,
  dokVerzugTage,
  dokumentLoeschbar,
  erstelleMatrix,
  ladeCqDatei,
  fehlendeVoraussetzungen,
  naechsteRevision,
  naechsterStatus,
  neueRevision,
  neuesDokument,
  neuesSystem,
  pruefeDokument,
  pruefeSystem,
  sollTypen,
  statusSetzen,
  statusText,
  systemLoeschbar,
  uebersprungeneStufen,
  verwaisteSystemIds,
} from './dokumente';
import type { Abweichung, Aufgabe, CqDokument, CqDokumente, CqSystem, DokStatus } from './types';

const J = '2027-01-01T08:00:00';
const H = '2027-03-10';

function sys(id: string, nr: string, komplexitaet: CqSystem['komplexitaet'], impact: CqSystem['impact']): CqSystem {
  return neuesSystem({ id, nr, name: nr, komplexitaet, impact }, J);
}
function dok(id: string, systemId: string | null, typ: string, status: DokStatus = 'entwurf', extra: Partial<CqDokument> = {}): CqDokument {
  return neuesDokument({ id, systemId, typ, status, ...extra }, '2027-01-01', J);
}
function daten(systeme: CqSystem[], dokumente: CqDokument[] = [], abweichungen: Abweichung[] = []): CqDokumente {
  return { schemaVersion: 1, systeme, dokumente, abweichungen, punch: [] };
}
function abw(id: string, dokumentId: string, klasse: Abweichung['klasse'], status: Abweichung['status'] = 'offen'): Abweichung {
  return { id, nr: id, dokumentId, titel: 't', klasse, status, retest: klasse === 'major', erfasstAm: '2027-03-01', erstellt: J, geaendert: J };
}

const R201 = sys('s1', 'R-201', 'komplex', 'direkt');
const P301 = sys('s2', 'P-301', 'einfach', 'direkt');

describe('Soll-Dokumente und Matrix (§4)', () => {
  it('DK-01 komplex·direkt ohne Dokumente: 11 Zellen «fehlt», Fortschritt 0/11', () => {
    const m = erstelleMatrix(V, daten([R201]), [], H);
    const z = m.zeilen.find((x) => x.system?.id === 's1')!;
    expect(z.total).toBe(11);
    expect(z.erledigt).toBe(0);
    expect([...z.zellen.values()].every((c) => c.soll && c.status === null)).toBe(true);
    // Projektzeile: Plan, SIA, QSR
    expect(m.zeilen[0]!.system).toBeNull();
    expect(m.zeilen[0]!.total).toBe(3);
  });

  it('DK-02 einfach·direkt: COTS URS/RA/DQ, COTS Testprotokoll, PQ, COTS Report; keine URS/IQ/OQ', () => {
    expect(sollTypen(V, P301)).toEqual(['pq', 'cotsUrs', 'cotsTest', 'cotsReport']);
    const s = sollTypen(V, P301);
    for (const t of ['urs', 'iq', 'oq']) expect(s).not.toContain(t);
  });

  it('T3 einfach·nicht direkt: COTS URS/RA/DQ, Testprotokoll, COTS Report', () => {
    expect(sollTypen(V, sys('x', 'X', 'einfach', 'nichtDirekt'))).toEqual(['cotsUrs', 'cotsTest', 'cotsReport']);
  });

  it('DK-04 PQ entfällt mit Begründung: Zelle n/a, zählt als erledigt (Nenner 11)', () => {
    const pq = dok('d1', 's1', 'pq', 'entfaellt', { entfaelltGrund: 'OQ deckt Routinebetrieb ab' });
    const m = erstelleMatrix(V, daten([R201], [pq]), [], H);
    const z = m.zeilen.find((x) => x.system?.id === 's1')!;
    expect(z.total).toBe(11);
    expect(z.erledigt).toBe(1);
    expect(z.zellen.get('pq')!.status).toBe('entfaellt');
  });

  it('zusätzliches Dokument ohne Soll erhöht den Nenner und erscheint als Spalte', () => {
    const fat = dok('d1', 's2', 'fat');
    const m = erstelleMatrix(V, daten([P301], [fat]), [], H);
    const z = m.zeilen.find((x) => x.system?.id === 's2')!;
    expect(z.total).toBe(5);
    expect(z.zellen.get('fat')!.soll).toBe(false);
    expect(m.spalten.map((s) => s.key)).toContain('fat');
  });

  it('mehrere Dokumente gleichen Typs: schlechtester Status massgebend, erledigt nur wenn alle', () => {
    const a = dok('d1', 's1', 'oq', 'abgeschlossen', { nr: 'OQ-1' });
    const b = dok('d2', 's1', 'oq', 'inAusfuehrung', { nr: 'OQ-2' });
    const m = erstelleMatrix(V, daten([R201], [a, b]), [], H);
    const c = m.zeilen.find((x) => x.system?.id === 's1')!.zellen.get('oq')!;
    expect(c.status).toBe('inAusfuehrung');
    expect(c.erledigt).toBe(false);
    expect(c.dokumente.map((d) => d.nr)).toEqual(['OQ-1', 'OQ-2']);
  });

  it('offene Abweichungen werden je Zelle gezählt (schwere separat)', () => {
    const oq = dok('d1', 's1', 'oq', 'inAusfuehrung');
    const m = erstelleMatrix(V, daten([R201], [oq], [abw('a1', 'd1', 'major'), abw('a2', 'd1', 'minor'), abw('a3', 'd1', 'kritisch', 'geschlossen')]), [], H);
    const c = m.zeilen[1]!.zellen.get('oq')!;
    expect(c.offeneAbw).toBe(2);
    expect(c.offeneAbwSchwer).toBe(1);
  });
});

describe('Status und Ablauf (§3)', () => {
  it('Protokoll nennt «In Prüfung» «Vorgenehmigung»', () => {
    expect(statusText('inPruefung', 'protokoll')).toBe('Vorgenehmigung');
    expect(statusText('inPruefung', 'dokument')).toBe('In Prüfung');
  });

  it('nächster Status und Ende des Ablaufs', () => {
    expect(naechsterStatus('freigegeben', 'protokoll')).toBe('inAusfuehrung');
    expect(naechsterStatus('freigegeben', 'dokument')).toBeNull();
  });

  it('DK-03 Entfällt ohne Begründung → Fehler', () => {
    const d = dok('d1', 's1', 'pq', 'entfaellt');
    expect(pruefeDokument(d, { vorlage: V, daten: daten([R201], [d]) }).fehler).toContain('Begründung nötig, wenn das Dokument entfällt');
  });

  it('DK-06 Entwurf → Abgeschlossen: Warnung «überspringt 4 Stufen», Verlauf 1 Eintrag mehr', () => {
    const alt = dok('d1', 's1', 'oq');
    const neu = statusSetzen(alt, 'abgeschlossen', H, J);
    expect(uebersprungeneStufen('entwurf', 'abgeschlossen', 'protokoll')).toBe(4);
    const p = pruefeDokument(neu, { vorlage: V, daten: daten([R201], [alt]), alt });
    expect(p.fehler).toEqual([]);
    expect(p.warnungen.some((w) => w.startsWith('Statuswechsel überspringt 4 Stufen'))).toBe(true);
    expect(neu.verlauf).toHaveLength(alt.verlauf.length + 1);
    expect(neu.verlauf.at(-1)).toEqual({ status: 'abgeschlossen', datum: H, revision: '01' });
  });

  it('kein Sprung: Freigegeben → In Ausführung ohne R1-Warnung; rückwärts ohne Warnung', () => {
    expect(uebersprungeneStufen('freigegeben', 'inAusfuehrung', 'protokoll')).toBe(0);
    expect(uebersprungeneStufen('abgeschlossen', 'entwurf', 'protokoll')).toBe(0);
  });

  it('DK-07 R2: Abschluss mit offener Major-Abweichung → Warnung mit Anzahl', () => {
    const alt = dok('d1', 's1', 'oq', 'nachgenehmigung');
    const neu = statusSetzen(alt, 'abgeschlossen', H, J);
    const p = pruefeDokument(neu, { vorlage: V, daten: daten([R201], [alt], [abw('a1', 'd1', 'major')]), alt });
    expect(p.warnungen).toContain('1 offene Abweichung am Dokument');
  });

  it('DK-15 neue Revision: Rev. 02, Entwurf, Verlauf behält Rev. 01', () => {
    const alt = statusSetzen(dok('d1', 's1', 'oq', 'entwurf'), 'freigegeben', '2027-02-01', J);
    const n = neueRevision(alt, H, J);
    expect(n.revision).toBe('02');
    expect(n.status).toBe('entwurf');
    expect(n.verlauf.some((v) => v.revision === '01' && v.status === 'freigegeben')).toBe(true);
    expect(n.verlauf.at(-1)).toEqual({ status: 'entwurf', datum: H, revision: '02' });
  });

  it('Revisionsfolge', () => {
    expect(naechsteRevision('01')).toBe('02');
    expect(naechsteRevision('9')).toBe('10');
    expect(naechsteRevision('09')).toBe('10');
    expect(naechsteRevision('A')).toBe('B');
    expect(naechsteRevision('1.0')).toBe('1.0');
  });

  it('doppelte Dokumentnummer → Warnung', () => {
    const a = dok('d1', 's1', 'iq', 'entwurf', { nr: 'IQ-001' });
    const b = dok('d2', 's1', 'oq', 'entwurf', { nr: 'iq-001' });
    expect(pruefeDokument(b, { vorlage: V, daten: daten([R201], [a, b]) }).warnungen).toContain('Dokumentnummer «iq-001» kommt im Projekt bereits vor');
  });
});

describe('Voraussetzungen (R3)', () => {
  it('DK-05 IQ → In Ausführung, IOC erst In Ausführung: Hinweis, Speichern möglich', () => {
    const ioc = dok('d1', 's1', 'ioc', 'inAusfuehrung');
    const alt = dok('d2', 's1', 'iq', 'freigegeben');
    const neu = statusSetzen(alt, 'inAusfuehrung', H, J);
    const d = daten([R201], [ioc, alt]);
    expect(fehlendeVoraussetzungen(neu, d, V)).toEqual([{ typ: 'ioc', status: 'nachgenehmigung', ist: 'inAusfuehrung' }]);
    const p = pruefeDokument(neu, { vorlage: V, daten: d, alt });
    expect(p.fehler).toEqual([]);
    expect(p.warnungen).toContain('Voraussetzung: IOC «Nachgenehmigung» fehlt (ist: In Ausführung)');
  });

  it('vor «In Ausführung» keine Prüfung bei Protokollen', () => {
    expect(fehlendeVoraussetzungen(dok('d2', 's1', 'iq', 'freigegeben'), daten([R201]), V)).toEqual([]);
  });

  it('Soll-Voraussetzung nicht angelegt → «nicht angelegt»', () => {
    const iq = dok('d2', 's1', 'iq', 'inAusfuehrung');
    expect(fehlendeVoraussetzungen(iq, daten([R201], [iq]), V)).toEqual([{ typ: 'ioc', status: 'nachgenehmigung', ist: null }]);
  });

  it('Voraussetzung «Entfällt» gilt als erfüllt; nicht Soll und nicht vorhanden wird ignoriert', () => {
    const fat = dok('d1', 's1', 'fat', 'entfaellt', { entfaelltGrund: 'kein FAT' });
    const dq = dok('d0', 's1', 'dq', 'freigegeben');
    const urs = dok('d4', 's1', 'urs', 'freigegeben');
    const sat = dok('d2', 's1', 'sat', 'inAusfuehrung');
    expect(fehlendeVoraussetzungen(sat, daten([R201], [urs, dq, fat, sat]), V)).toEqual([]);
    // PQ bei COTS: OQ nicht Soll → ignoriert
    const pq = dok('d3', 's2', 'pq', 'inAusfuehrung');
    expect(fehlendeVoraussetzungen(pq, daten([P301], [pq]), V)).toEqual([]);
  });

  it('SAT bei komplex·nicht direkt: URS nicht freigegeben → fehlt; DQ/FAT nicht Soll → ignoriert', () => {
    const k = sys('s5', 'K-401', 'komplex', 'nichtDirekt');
    const urs = dok('d1', 's5', 'urs', 'inPruefung');
    const sat = dok('d2', 's5', 'sat', 'inAusfuehrung');
    expect(fehlendeVoraussetzungen(sat, daten([k], [urs, sat]), V)).toEqual([{ typ: 'urs', status: 'freigegeben', ist: 'inPruefung' }]);
  });

  it('Voraussetzungen gelten nur in derselben Zeile (System)', () => {
    const r202 = sys('s3', 'R-202', 'komplex', 'direkt');
    const ioc = dok('d1', 's3', 'ioc', 'abgeschlossen');
    const iq = dok('d2', 's1', 'iq', 'inAusfuehrung');
    expect(fehlendeVoraussetzungen(iq, daten([R201, r202], [ioc, iq]), V)).toHaveLength(1);
  });
});

describe('Fälligkeit und Verzug (R4, R5)', () => {
  const vorgang: Aufgabe = {
    id: 'a1', nr: '4.2', titel: 'OQ Durchführung', art: 'vorgang', parentId: null, start: '2027-03-01', ende: '2027-03-12',
    status: 'offen', erstellt: J, geaendert: J,
  };

  it('DK-08 Fälligkeit folgt der verknüpften Aufgabe, ohne Änderung am Dokument', () => {
    const oq = dok('d1', 's1', 'oq', 'entwurf', { aufgabeId: 'a1' });
    expect(dokFaelligkeit(oq, [vorgang])).toBe('2027-03-12');
    expect(dokFaelligkeit(oq, [{ ...vorgang, ende: '2027-03-19' }])).toBe('2027-03-19');
  });

  it('aufgabeId gesetzt → faelligAm wird beim Bereinigen entfernt; Aufgabe fehlt → null', () => {
    const oq = dok('d1', 's1', 'oq', 'entwurf', { aufgabeId: 'a1', faelligAm: '2027-01-01' });
    expect(oq.faelligAm).toBeUndefined();
    expect(dokFaelligkeit(oq, [])).toBeNull();
  });

  it('DK-09 fällig 05.03., heute 10.03., In Prüfung → überfällig 5 Tage; erledigt → 0', () => {
    const d = dok('d1', 's1', 'urs', 'inPruefung', { faelligAm: '2027-03-05' });
    expect(dokVerzugTage(d, 'dokument', [], H)).toBe(5);
    expect(dokVerzugTage({ ...d, status: 'freigegeben' }, 'dokument', [], H)).toBe(0);
    expect(dokVerzugTage({ ...d, status: 'entfaellt' }, 'dokument', [], H)).toBe(0);
  });

  it('Aufgabe gelöscht: Bezug entfernt, Fälligkeit bleibt als Datum', () => {
    const oq = dok('d1', 's1', 'oq', 'entwurf', { aufgabeId: 'a1' });
    const n = aufgabeBezugEntfernen(vorgang, daten([R201], [oq]), J);
    expect(n.dokumente[0]!.aufgabeId).toBeUndefined();
    expect(n.dokumente[0]!.faelligAm).toBe('2027-03-12');
  });
});

describe('Systeme und Löschschutz', () => {
  it('DK-14 System mit Dokument nicht löschbar; ohne Dokument löschbar', () => {
    const d = daten([R201, P301], [dok('d1', 's1', 'urs')]);
    expect(systemLoeschbar('s1', d)).toEqual({ ok: false, grund: 'System hat 1 Dokument – zuerst die Dokumente löschen' });
    expect(systemLoeschbar('s2', d).ok).toBe(true);
  });

  it('Dokument mit Abweichung nicht löschbar', () => {
    const d = daten([R201], [dok('d1', 's1', 'oq')], [abw('a1', 'd1', 'minor', 'geschlossen')]);
    expect(dokumentLoeschbar('d1', d).ok).toBe(false);
  });

  it('System-ID eindeutig (ohne Gross/Klein), Name Pflicht', () => {
    const neu = { ...sys('s9', 'r-201', 'komplex', 'direkt'), name: ' ' };
    expect(pruefeSystem(neu, [R201]).fehler).toEqual(['System-ID «r-201» existiert bereits', 'Name fehlt']);
  });
});

describe('Vorlage prüfen (DK-16)', () => {
  it('eingebaute Vorlage ist fehlerfrei', () => {
    const r = bereinigeDokVorlage(structuredClone(V));
    expect(r.fehler).toEqual([]);
    expect(r.vorlage!.typen).toHaveLength(V.typen.length);
  });

  it('unbekannter Voraussetzungs-Typ → Warnung, Eintrag ignoriert, Rest gültig', () => {
    const roh = {
      schemaVersion: 1, typ: 'dokumente', name: 'firma', bezeichnung: 'Firma',
      typen: [
        { key: 'urs', kurz: 'URS', name: 'URS', ablauf: 'dokument' },
        { key: 'oq', kurz: 'OQ', name: 'OQ', ablauf: 'protokoll', vorlageNr: 'V-1', voraussetzungen: [{ typ: 'iq', status: 'abgeschlossen' }, { typ: 'urs', status: 'freigegeben' }] },
        { key: 'oq', kurz: 'OQ', name: 'doppelt', ablauf: 'protokoll' },
        { key: 'x', kurz: 'X', name: 'X', ablauf: 'falsch' },
      ],
      soll: { 'komplex.direkt': ['urs', 'oq', 'iq'], quatsch: ['urs'] },
    };
    const r = bereinigeDokVorlage(roh);
    expect(r.fatal).toBe(false);
    expect(r.vorlage!.typen.map((t) => t.key)).toEqual(['urs', 'oq']);
    expect(r.vorlage!.typen[1]!.voraussetzungen).toEqual([{ typ: 'urs', status: 'freigegeben' }]);
    expect(r.vorlage!.typen[1]!.vorlageNr).toBe('V-1');
    expect(r.vorlage!.soll).toEqual({ 'komplex.direkt': ['urs', 'oq'] });
    expect(r.fehler).toEqual(
      expect.arrayContaining([
        'Typ 3 «oq»: Schlüssel doppelt',
        'Typ 4 «x»: Ablauf muss «dokument» oder «protokoll» sein',
        'Typ «oq»: Voraussetzung «iq» unbekannt – ignoriert',
        'Soll «komplex.direkt»: Typ «iq» unbekannt – ignoriert',
        'Soll «quatsch»: unbekannte Einstufung – ignoriert',
      ]),
    );
  });

  it('ohne gültige Typen → unbrauchbar', () => {
    expect(bereinigeDokVorlage({ schemaVersion: 1, typ: 'dokumente', name: 'x', typen: [] }).fatal).toBe(true);
    expect(bereinigeDokVorlage({ schemaVersion: 1, typ: 'planung', name: 'x' }).fatal).toBe(true);
  });
});

describe('Robustheit Laden (QA B1–B3)', () => {
  it('fehlende Listen und Pflichtfelder werden ergänzt, ohne Fehler', () => {
    const r = ladeCqDatei({ schemaVersion: 1, dokumente: [{ id: 'd1', typ: 'urs', systemId: null }] });
    expect(r.fehler).toEqual([]);
    expect(r.cq.systeme).toEqual([]);
    expect(r.cq.abweichungen).toEqual([]);
    expect(r.cq.dokumente[0]).toMatchObject({ verlauf: [], revision: '01', status: 'entwurf', nr: '' });
  });
  it('Feld keine Liste oder Eintrag ohne ID → Fehler (Modul schreibgeschützt)', () => {
    expect(ladeCqDatei({ schemaVersion: 1, systeme: {} }).fehler).toEqual(['Feld «systeme» ist keine Liste']);
    const r = ladeCqDatei({ schemaVersion: 1, dokumente: [{ id: 'd1', typ: 'urs' }, { typ: 'oq' }, 'x'] });
    expect(r.cq.dokumente).toHaveLength(1);
    expect(r.fehler).toEqual(['«dokumente»: 2 Eintrag/Einträge ohne ID']);
  });
  it('Abweichung mit fehlenden Feldern wird ergänzt (QA D3 B3)', () => {
    const r = ladeCqDatei({ schemaVersion: 1, abweichungen: [{ id: 'k', dokumentId: 'd', klasse: 'gross', status: 'x' }] });
    expect(r.fehler).toEqual([]);
    expect(r.cq.abweichungen[0]).toMatchObject({ nr: '?', titel: '', klasse: 'major', status: 'offen', retest: true, erstellt: '', geaendert: '' });
  });
  it('Dokument mit gelöschtem System → eigene Zeile «System fehlt» ohne Soll', () => {
    const dt = daten([sys('s1', 'R-1', 'komplex', 'direkt')], [dok('d1', 's-weg', 'oq', 'entwurf'), dok('d2', 's1', 'urs')]);
    expect(verwaisteSystemIds(dt)).toEqual(['s-weg']);
    const m = erstelleMatrix(V, dt, [], H);
    const z = m.zeilen.find((x) => x.verwaist)!;
    expect(z.system!.id).toBe('s-weg');
    expect(z.total).toBe(1);
    expect([...z.zellen.values()].every((c) => !c.soll)).toBe(true);
    expect(m.zeilen).toHaveLength(3);
  });
});
