import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { erstelleZip, pruefeProjektZip } from './zipcore';

const j = (o: unknown) => strToU8(JSON.stringify(o));
const projekt = (nr: string) => j({ schemaVersion: 1, projektNr: nr, bezeichnung: `Projekt ${nr}`, elemente: [] });

describe('AB2: Projekte aus ZIP hinzufügen', () => {
  it('ZI-01 Projektordner (auch mit vorangestelltem Ordner) werden erkannt, bestehende nie überschrieben', async () => {
    const zip = zipSync({
      'ordner/projekte/I.1/projekt.json': projekt('I.1'),
      'ordner/projekte/I.1/belege.json': j({ schemaVersion: 1, belege: [] }),
      'ordner/projekte/I.1/dokumente/2026-12-01_Rechnung_A_1.pdf': strToU8('%PDF'),
      'ordner/projekte/I.2/projekt.json': projekt('I.2'),
      'ordner/config.json': j({ schemaVersion: 1 }),
    });
    const r = await pruefeProjektZip(zip, ['i.2', 'T.00001']);
    expect(r.fehler).toEqual([]);
    expect(r.projekte.map((p) => [p.ordner, p.projektNr, p.hinderungsgrund ?? 'ok'])).toEqual([
      ['I.1', 'I.1', 'ok'],
      ['I.2', 'I.2', 'Ordner «I.2» existiert bereits – wird nicht überschrieben'],
    ]);
    expect([...r.projekte[0]!.dateien.keys()].sort()).toEqual(['projekte/I.1/belege.json', 'projekte/I.1/dokumente/2026-12-01_Rechnung_A_1.pdf', 'projekte/I.1/projekt.json']);
  });
  it('ZI-02 fehlerhafte Projekte werden mit Grund abgelehnt; unbekannte Dateien und unzulässige Pfade gemeldet', async () => {
    const zip = zipSync({
      'projekte/A/belege.json': j({ schemaVersion: 1, belege: [] }),
      'projekte/B/projekt.json': strToU8('{kaputt'),
      'projekte/C/projekt.json': j({ schemaVersion: 2, projektNr: 'C', elemente: [] }),
      'projekte/D/projekt.json': projekt('D'),
      'projekte/D/risiken.json': j({ schemaVersion: 9 }),
      'projekte/E/projekt.json': projekt('E'),
      'projekte/E/notizen.txt': strToU8('x'),
    });
    const r = await pruefeProjektZip(zip, []);
    const g = Object.fromEntries(r.projekte.map((p) => [p.ordner, p.hinderungsgrund ?? 'ok']));
    expect(g).toEqual({
      A: 'projekt.json fehlt',
      B: 'projekt.json ist kein gültiges JSON',
      C: 'projekt.json: Schema-Version 2 nicht unterstützt',
      D: 'risiken.json: Schema-Version 9 nicht unterstützt',
      E: 'ok',
    });
    expect(r.fehler).toEqual(['Unbekannte Datei übersprungen: projekte/E/notizen.txt']);
  });
  it('ZI-03 ZIP ohne Projektordner → Hinweis; kein ZIP → Fehler', async () => {
    expect((await pruefeProjektZip(zipSync({ 'config.json': j({}) }), [])).fehler).toEqual(['Keine Projektordner gefunden (erwartet: projekte/<Nummer>/projekt.json)']);
    await expect(pruefeProjektZip(strToU8('kein zip'), [])).rejects.toThrow('kein gültiges ZIP');
  });
  it('ZI-04 Sicherung beim Entfernen (Format Vollexport mit Manifest) lässt sich wieder hinzufügen', async () => {
    const zip = await erstelleZip(new Map([['projekte/I.9/projekt.json', projekt('I.9')]]), { exportiert: '2026-12-17T09:00:00', appVersion: 'x' });
    const r = await pruefeProjektZip(zip, []);
    expect(r.fehler).toEqual([]);
    expect(r.projekte.map((p) => [p.ordner, p.hinderungsgrund ?? 'ok'])).toEqual([['I.9', 'ok']]);
  });
});
