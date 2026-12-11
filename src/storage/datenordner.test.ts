import { describe, expect, it } from 'vitest';
import { backupPfad, protokollJson, veralteteBackups } from './datenordner';

describe('K7 Tageskopien', () => {
  it('BK-01 Pfad enthält lokales Datum', () => {
    expect(backupPfad('projekte/I.1/belege.json', new Date(2026, 11, 11, 23, 59))).toBe('.backup/projekte/I.1/belege.json.2026-12-11.bak');
  });
  it('BK-02 nur Kopien derselben Datei, älteste zuerst über dem Limit', () => {
    const namen = ['belege.json.2026-12-09.bak', 'belege.json.2026-12-11.bak', 'belege.json.2026-12-10.bak', 'projekt.json.2026-12-01.bak', 'belege.json.bak'];
    expect(veralteteBackups('belege.json', namen, 2)).toEqual(['belege.json.2026-12-09.bak']);
    expect(veralteteBackups('belege.json', namen, 5)).toEqual([]);
  });
  it('BK-03 Sonderzeichen im Dateinamen', () => {
    expect(veralteteBackups('a+b.json', ['a+b.json.2026-01-01.bak', 'aab.json.2026-01-01.bak'], 0)).toEqual(['a+b.json.2026-01-01.bak']);
  });
});

describe('Protokoll kompakt', () => {
  it('PJ-01 ein Eintrag je Zeile, gültiges JSON', () => {
    const p = { schemaVersion: 1, eintraege: [{ ts: 'x', a: 1 }, { ts: 'y', b: [1, 2] }] };
    const s = protokollJson(p);
    expect(JSON.parse(s)).toEqual(p);
    expect(s.split('\n')).toHaveLength(5);
    expect(JSON.parse(protokollJson({ schemaVersion: 1, eintraege: [] }))).toEqual({ schemaVersion: 1, eintraege: [] });
  });
});
