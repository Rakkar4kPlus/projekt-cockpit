import { describe, expect, it } from 'vitest';
import {
  aufgabeKalenderEintrag,
  aufgabeNachricht,
  icsDateiname,
  icsFalten,
  icsKalender,
  mailtoLink,
  pendenzenListe,
  teamsAdresse,
  teamsChatLink,
} from './benachrichtigung';
import type { Aufgabe, Person } from './types';

const J = new Date('2026-12-11T08:30:00Z');
const oktette = (s: string) => new TextEncoder().encode(s).length;
const zeile = (ics: string, beginn: string) => ics.split('\r\n').find((z) => z.startsWith(beginn));

describe('.ics (T16)', () => {
  it('PL-20 Meilenstein, Maskierung', () => {
    const ics = icsKalender([{ id: 'm1', titel: 'FAT; Abnahme, Teil 1', start: '2026-12-18', ende: '2026-12-18' }], J);
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Projekt-Cockpit//DE\r\n')).toBe(true);
    expect(ics).toContain('\r\nDTSTART;VALUE=DATE:20261218\r\nDTEND;VALUE=DATE:20261219\r\n');
    expect(ics).toContain('\r\nSUMMARY:FAT\\; Abnahme\\, Teil 1\r\n');
    expect(ics).toContain('\r\nUID:m1@projekt-cockpit\r\n');
    expect(ics).toContain('\r\nDTSTAMP:20261211T083000Z\r\n');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics.replace(/\r\n/g, '').includes('\n')).toBe(false);
  });
  it('PL-29 Faltung bei 75 Oktetten', () => {
    const ics = icsKalender([{ id: 'x', titel: 'OQ Rührwerksbehälter B-201; Temperaturmapping, Prüfpunkte 1–12 – Übergabe', start: '2026-12-18', ende: '2026-12-18' }], J);
    const z = ics.split('\r\n');
    const i = z.findIndex((x) => x.startsWith('SUMMARY:'));
    expect(oktette(z[i]!)).toBeLessThanOrEqual(75);
    expect(z[i + 1]!.startsWith(' ')).toBe(true);
    expect(z[i]! + z[i + 1]!.slice(1)).toBe('SUMMARY:OQ Rührwerksbehälter B-201\\; Temperaturmapping\\, Prüfpunkte 1–12 – Übergabe');
    expect(z[i + 1]).toBe(' 12 – Übergabe');
    expect(oktette(z[i]!)).toBe(75);
    for (const x of z) expect(oktette(x)).toBeLessThanOrEqual(75);
  });
  it('PL-30 nie innerhalb eines UTF-8-Zeichens', () => {
    const f = icsFalten('SUMMARY:' + 'A'.repeat(66) + 'äB');
    expect(f).toBe('SUMMARY:' + 'A'.repeat(66) + '\r\n äB');
    expect(oktette(f.split('\r\n')[0]!)).toBe(74);
  });
  it('PL-31 Vorgang mit mehrzeiliger Notiz', () => {
    const ics = icsKalender([{ id: 'v', titel: 'V', start: '2026-12-14', ende: '2026-12-18', text: 'Zeile1\nC:\\Temp' }], J);
    expect(zeile(ics, 'DTSTART')).toBe('DTSTART;VALUE=DATE:20261214');
    expect(zeile(ics, 'DTEND')).toBe('DTEND;VALUE=DATE:20261219');
    expect(zeile(ics, 'DESCRIPTION')).toBe('DESCRIPTION:Zeile1\\nC:\\\\Temp');
    expect(zeile(ics, 'DTSTAMP')).toBeTruthy();
  });
  it('Jahreswechsel DTEND', () => {
    expect(zeile(icsKalender([{ id: 'v', titel: 'V', start: '2026-12-31', ende: '2026-12-31' }], J), 'DTEND')).toBe('DTEND;VALUE=DATE:20270101');
  });
});

const T = 'T';
const a = (f: Partial<Aufgabe> & Pick<Aufgabe, 'id' | 'nr' | 'art'>): Aufgabe => ({ titel: 'Titel ' + f.nr, parentId: null, status: 'offen', erstellt: T, geaendert: T, ...f });
const P: Person[] = [
  { id: 'p1', name: 'Muster Hans', kuerzel: 'HM', email: 'h.muster@example.com', sollstundenMonat: 0, stundensaetze: [], aktiv: true },
  { id: 'p2', name: 'Beispiel Sara', kuerzel: 'SB', email: 's.b@example.com', teamsUpn: 'sara@example.onmicrosoft.com', sollstundenMonat: 0, stundensaetze: [], aktiv: true },
];
const K = { projektNr: 'I.99999', projektBezeichnung: 'Testanlage', personen: P, heute: '2026-12-11', alle: [] as Aufgabe[] };

describe('Texte zu Aufgaben', () => {
  it('Kalendereintrag je Art', () => {
    expect(aufgabeKalenderEintrag(a({ id: 'm', nr: '1.3', art: 'meilenstein', datum: '2026-12-18', titel: 'FAT' }), K)).toMatchObject({ start: '2026-12-18', ende: '2026-12-18', titel: '◆ FAT (I.99999 1.3)' });
    expect(aufgabeKalenderEintrag(a({ id: 'v', nr: '1.1', art: 'vorgang', start: '2026-12-14', ende: '2026-12-18' }), K)).toMatchObject({ start: '2026-12-14', ende: '2026-12-18' });
    expect(aufgabeKalenderEintrag(a({ id: 'p', nr: 'P-01', art: 'pendenz' }), K)).toBeNull();
    expect(aufgabeKalenderEintrag(a({ id: 'ph', nr: '1', art: 'phase' }), K)).toBeNull();
  });
  it('Nachricht mit Verzug, wartet auf, Quelle', () => {
    const n = aufgabeNachricht(a({ id: 'p', nr: 'P-01', art: 'pendenz', titel: 'Offerte', faelligAm: '2026-12-08', status: 'wartet', wartetAuf: 'Lieferant AG', verantwortlich: 'p1', quelle: 'Sitzung 03.12.2026' }), K);
    expect(n.betreff).toBe('I.99999 · P-01 Offerte');
    expect(n.text).toBe(
      'Pendenz P-01: Offerte\nProjekt: I.99999 Testanlage\nTermin: fällig 08.12.2026 (3 Tage überfällig)\nStatus: Wartet auf – wartet auf Lieferant AG\nVerantwortlich: Muster Hans\nQuelle: Sitzung 03.12.2026',
    );
  });
  it('Pendenzenliste einer Person', () => {
    const alle = [
      a({ id: '1', nr: 'P-02', art: 'pendenz', faelligAm: '2026-12-20', verantwortlich: 'p1' }),
      a({ id: '2', nr: 'P-01', art: 'pendenz', faelligAm: '2026-12-09', verantwortlich: 'p1' }),
      a({ id: '3', nr: 'P-03', art: 'pendenz', verantwortlich: 'p1', status: 'erledigt' }),
      a({ id: '4', nr: 'P-04', art: 'pendenz', verantwortlich: 'p2' }),
    ];
    const l = pendenzenListe('p1', { ...K, alle });
    expect(l.anzahl).toBe(2);
    expect(l.betreff).toBe('I.99999 · Offene Pendenzen HM (11.12.2026)');
    expect(l.text).toContain('- P-01 Titel P-01 – fällig 09.12.2026 (2 Tage überfällig)\n- P-02 Titel P-02 – fällig 20.12.2026');
    expect(l.text.startsWith('Hallo Hans')).toBe(true);
  });
});

describe('mailto (T17) und Teams', () => {
  it('Kodierung RFC 6068', () => {
    const { link, gekuerzt } = mailtoLink(['h.muster@example.com', 's.b@example.com'], 'I.1 · P-01 Test & Co', 'Zeile 1\nÄ ü = 100%');
    expect(gekuerzt).toBe(false);
    expect(link).toBe('mailto:h.muster@example.com,s.b@example.com?subject=I.1%20%C2%B7%20P-01%20Test%20%26%20Co&body=Zeile%201%0D%0A%C3%84%20%C3%BC%20%3D%20100%25');
  });
  it('lange Texte werden gekürzt und markiert', () => {
    const { link, gekuerzt } = mailtoLink(['a@example.com'], 'B', 'ä'.repeat(2000));
    expect(gekuerzt).toBe(true);
    expect(link.length).toBeLessThanOrEqual(1800);
    expect(decodeURIComponent(link.split('body=')[1]!).endsWith('\r\n… (gekürzt)')).toBe(true);
    expect(() => decodeURIComponent(link.split('body=')[1]!)).not.toThrow();
  });
  it('Teams-Link und Adresse', () => {
    expect(teamsChatLink(['sara@example.onmicrosoft.com'], 'Hallo, P-01?').link).toBe('https://teams.microsoft.com/l/chat/0/0?users=sara@example.onmicrosoft.com&message=Hallo%2C%20P-01%3F');
    expect(teamsAdresse(P[1])).toBe('sara@example.onmicrosoft.com');
    expect(teamsAdresse(P[0])).toBe('h.muster@example.com');
    expect(teamsAdresse(undefined)).toBeNull();
  });
  it('Dateiname', () => {
    expect(icsDateiname('I.12578', 'Meilensteine')).toBe('I.12578_Meilensteine.ics');
    expect(icsDateiname('A/B C', '1.3 FAT')).toBe('A_B_C_1.3_FAT.ics');
  });
});

describe('mailto – QA P4', () => {
  it('B3 langer Betreff wird begrenzt, Link bleibt unter der Grenze', () => {
    const { link, gekuerzt } = mailtoLink(['a@example.com'], 'B'.repeat(3000), 'Text');
    expect(link.length).toBeLessThanOrEqual(1800);
    expect(gekuerzt).toBe(false);
    expect(decodeURIComponent(link.split('subject=')[1]!.split('&')[0]!)).toBe('B'.repeat(199) + '…');
  });
});
