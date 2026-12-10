import { describe, expect, it } from 'vitest';
import { strToU8, zipSync, unzipSync, strFromU8 } from 'fflate';
import { erstelleZip, pruefeZip, MANIFEST } from './zipcore';

const dateien = () =>
  new Map<string, Uint8Array>([
    ['config.json', strToU8('{"schemaVersion":1}')],
    ['projekte/I.12578/projekt.json', strToU8('{"projektNr":"I.12578"}')],
    ['projekte/I.12578/dokumente/2026-11-14_Rechnung_Test_R-1.pdf', new Uint8Array([37, 80, 68, 70, 0, 255, 1, 2])],
  ]);

describe('ZIP-Export/-Import', () => {
  it('ZIP-01 Roundtrip stellt alle Dateien bytegenau wieder her', async () => {
    const zip = await erstelleZip(dateien(), { exportiert: '2026-12-10T09:00:00+01:00', appVersion: 't' });
    const p = await pruefeZip(zip);
    expect(p.fehler).toEqual([]);
    expect(p.manifest.dateien).toHaveLength(3);
    for (const [pfad, daten] of dateien()) expect(p.dateien.get(pfad)).toEqual(daten);
  });

  it('ZIP-02 manipulierte Datei wird über Prüfsumme erkannt', async () => {
    const zip = await erstelleZip(dateien(), { exportiert: 'x', appVersion: 't' });
    const roh = unzipSync(zip);
    roh['config.json'] = strToU8('{"schemaVersion":2}');
    const p = await pruefeZip(zipSync(roh));
    expect(p.fehler).toContain('Prüfsumme falsch: config.json');
  });

  it('ZIP-03 fehlende und zusätzliche Dateien werden gemeldet', async () => {
    const zip = await erstelleZip(dateien(), { exportiert: 'x', appVersion: 't' });
    const roh = unzipSync(zip);
    delete roh['config.json'];
    roh['fremd.txt'] = strToU8('x');
    const p = await pruefeZip(zipSync(roh));
    expect(p.fehler).toEqual(expect.arrayContaining(['Fehlt im ZIP: config.json', 'Nicht im Manifest: fremd.txt']));
  });

  it('ZIP-04 ZIP ohne Manifest wird abgelehnt', async () => {
    await expect(pruefeZip(zipSync({ 'a.json': strToU8('{}') }))).rejects.toThrow('manifest.json fehlt');
  });

  it('ZIP-05 Manifest enthält kein manifest.json und ist sortiert', async () => {
    const zip = await erstelleZip(dateien(), { exportiert: 'x', appVersion: 't' });
    const m = JSON.parse(strFromU8(unzipSync(zip)[MANIFEST]!));
    const pfade = m.dateien.map((d: { pfad: string }) => d.pfad);
    expect(pfade).toEqual([...pfade].sort());
    expect(pfade).not.toContain(MANIFEST);
  });
});
