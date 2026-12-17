import { describe, expect, it } from 'vitest';
import { parseHash, routeZuHash, type Route } from './routen';

describe('Routing K1', () => {
  it('RT-01 neue Adressen hin und zurück', () => {
    const faelle: [string, Route][] = [
      ['#/projekte', { seite: 'uebersicht' }],
      ['#/p/I.1/cockpit', { seite: 'projekt', ordner: 'I.1', ansicht: 'cockpit' }],
      ['#/p/I.1/kosten', { seite: 'projekt', ordner: 'I.1', ansicht: 'baum' }],
      ['#/p/I.1/kosten/e7', { seite: 'projekt', ordner: 'I.1', ansicht: 'baum', element: 'e7' }],
      ['#/p/I.1/kosten/belege', { seite: 'projekt', ordner: 'I.1', ansicht: 'belege' }],
      ['#/p/I.1/kosten/belege/neu', { seite: 'projekt', ordner: 'I.1', ansicht: 'belege', beleg: 'neu' }],
      ['#/p/I.1/kosten/belege?element=e7', { seite: 'projekt', ordner: 'I.1', ansicht: 'belege', element: 'e7' }],
      ['#/p/I.1/kosten/belege/neu?element=e7&bestellung=b2', { seite: 'projekt', ordner: 'I.1', ansicht: 'belege', beleg: 'neu', element: 'e7', bestellung: 'b2' }],
      ['#/p/I.1/kosten/personal/2026-12', { seite: 'projekt', ordner: 'I.1', ansicht: 'personal', monat: '2026-12' }],
      ['#/p/I.1/planung', { seite: 'projekt', ordner: 'I.1', ansicht: 'planung' }],
      ['#/p/I.1/planung/board', { seite: 'projekt', ordner: 'I.1', ansicht: 'planung', planTab: 'board' }],
      ['#/p/I.1/planung/aufgaben/a-p01', { seite: 'projekt', ordner: 'I.1', ansicht: 'planung', planTab: 'aufgaben', aufgabe: 'a-p01' }],
      ['#/p/I.1/planung/aufgaben/neu', { seite: 'projekt', ordner: 'I.1', ansicht: 'planung', planTab: 'aufgaben', aufgabe: 'neu' }],
      ['#/p/I.1/aenderungen', { seite: 'projekt', ordner: 'I.1', ansicht: 'protokoll' }],
      ['#/p/I.1/sitzungen', { seite: 'projekt', ordner: 'I.1', ansicht: 'sitzungen' }],
      ['#/p/I.1/sitzungen/s1', { seite: 'projekt', ordner: 'I.1', ansicht: 'sitzungen', auswahl: 's1' }],
      ['#/p/I.1/dokumente', { seite: 'projekt', ordner: 'I.1', ansicht: 'dokumente' }],
      ['#/p/I.1/dokumente/liste', { seite: 'projekt', ordner: 'I.1', ansicht: 'dokumente', dokTab: 'liste' }],
      ['#/p/I.1/dokumente/matrix/d1', { seite: 'projekt', ordner: 'I.1', ansicht: 'dokumente', dokTab: 'matrix', auswahl: 'd1' }],
      ['#/p/I.1/dokumente/systeme/s1', { seite: 'projekt', ordner: 'I.1', ansicht: 'dokumente', dokTab: 'systeme', auswahl: 's1' }],
      ['#/p/I.1/dokumente/matrix/neu?system=s1&typ=oq', { seite: 'projekt', ordner: 'I.1', ansicht: 'dokumente', dokTab: 'matrix', auswahl: 'neu', system: 's1', typ: 'oq' }],
      ['#/p/I.1/dokumente/abweichungen/a1', { seite: 'projekt', ordner: 'I.1', ansicht: 'dokumente', dokTab: 'abweichungen', auswahl: 'a1' }],
      ['#/p/I.1/dokumente/abweichungen/neu?dok=d1', { seite: 'projekt', ordner: 'I.1', ansicht: 'dokumente', dokTab: 'abweichungen', auswahl: 'neu', dok: 'd1' }],
      ['#/p/I.1/risiken', { seite: 'projekt', ordner: 'I.1', ansicht: 'risiken' }],
      ['#/p/I.1/risiken/matrix', { seite: 'projekt', ordner: 'I.1', ansicht: 'risiken', risTab: 'matrix' }],
      ['#/p/I.1/risiken/register/r1', { seite: 'projekt', ordner: 'I.1', ansicht: 'risiken', risTab: 'register', auswahl: 'r1' }],
      ['#/p/I.1/risiken/register/neu', { seite: 'projekt', ordner: 'I.1', ansicht: 'risiken', risTab: 'register', auswahl: 'neu' }],
      ['#/einstellungen', { seite: 'einstellungen', tab: 'allgemein' }],
      ['#/einstellungen/vorlagen', { seite: 'einstellungen', tab: 'vorlagen' }],
      ['#/einstellungen/datenordner', { seite: 'einstellungen', tab: 'datenordner' }],
    ];
    for (const [h, r] of faelle) {
      expect(parseHash(h), h).toEqual(r);
      expect(routeZuHash(r), h).toBe(h);
    }
  });

  it('RT-02 alte Adressen werden umgedeutet', () => {
    const alt: [string, string][] = [
      ['', '#/projekte'],
      ['#/uebersicht', '#/projekte'],
      ['#/uebersicht-projekte', '#/projekte'],
      ['#/p/I.1/protokoll', '#/p/I.1/aenderungen'],
      ['#/vorlagen', '#/einstellungen/vorlagen'],
      ['#/p/I.1', '#/p/I.1/cockpit'],
      ['#/p/I.1/baum/e7', '#/p/I.1/kosten/e7'],
      ['#/p/I.1/belege/b3', '#/p/I.1/kosten/belege/b3'],
      ['#/p/I.1/personal/2026-11', '#/p/I.1/kosten/personal/2026-11'],
      ['#/irgendwas', '#/projekte'],
      ['#/p/I.1/planung/xyz/a1', '#/p/I.1/planung'],
      ['#/p/I.1/dokumente/xyz/d1', '#/p/I.1/dokumente'],
      ['#/p/I.1/dokumente/liste/d1?system=s1', '#/p/I.1/dokumente/liste/d1'],
    ];
    for (const [h, ziel] of alt) expect(routeZuHash(parseHash(h)), h).toBe(ziel);
  });

  it('RT-03 Sonderzeichen im Ordner', () => {
    const r: Route = { seite: 'projekt', ordner: 'A B/C', ansicht: 'cockpit' };
    expect(parseHash(routeZuHash(r))).toEqual(r);
  });
});
