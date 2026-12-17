/**
 * TESTDATEN – fiktiv. Keine echten Firmen, Lieferanten oder Beträge.
 * Testprojekt nach der Beispielstruktur (fiktive Nr. T.00001; I.12578 ist ein echtes Projekt, W1) mit 10 Belegen.
 */
import { inChf, mwstAusNetto, verteileNachAnteilen, verteileProportional, zeitstempel, heuteIso } from '../domain/money';
import { elementAendern } from '../domain/struktur';
import { STANDARD_VORLAGE, projektAusVorlage } from '../domain/vorlage';
import { buchungFuer } from '../domain/personal';
import { plusAT, plusTage } from '../domain/planung';
import { bereinigePunch } from '../domain/punch';
import type { Abweichung, Aufgabe, Beleg, BelegTyp, Belege, CqDokument, CqDokumente, CqSystem, DokStatus, Lieferant, Risiken, Risiko, Sitzung, Sitzungen, PunchPunkt, Lieferanten, Person, Personalkosten, Personen, Planung, Projekt, Waehrung } from '../domain/types';

export const TEST_PROJEKT_NR = 'T.00001';

const BUDGETS: Record<string, number> = {
  '.01.699.01': 14_500_000,
  '.01.788.10': 1_800_000,
  '.01.789.10': 300_000,
  '.01.789.11': 600_000,
  '.01.789.12': 600_000,
  '.01.789.13': 150_000,
  '.01.999.99': 1_795_000,
};

const LIEFERANTEN: Lieferant[] = [
  { id: 'l-muster', name: 'Muster Apparatebau AG', uid: 'CHE-000.000.001', ibans: ['CH00 0000 0000 0000 0000 1'], stichworte: ['Muster Apparatebau'] },
  { id: 'l-pumpen', name: 'Beispiel Pumpen GmbH', uid: 'CHE-000.000.002', ibans: ['CH00 0000 0000 0000 0000 2'], stichworte: ['Beispiel Pumpen'] },
  { id: 'l-ing', name: 'Fiktiv Engineering AG', uid: 'CHE-000.000.003', ibans: ['CH00 0000 0000 0000 0000 3'], stichworte: ['Fiktiv Engineering'] },
  { id: 'l-haustechnik', name: 'Haustechnik Beispiel AG', uid: 'CHE-000.000.004', ibans: ['CH00 0000 0000 0000 0000 4'], stichworte: ['Haustechnik Beispiel'] },
  { id: 'l-eu', name: 'Demo Anlagenbau GmbH (DE)', ibans: ['DE00 0000 0000 0000 0000 00'], stichworte: ['Demo Anlagenbau'] },
].map((l) => ({ ...l, testdaten: true }));

/** Fiktive Personen (example.com ist für Beispiele reserviert). */
const PERSONEN: Person[] = [
  { id: 'p-muster', name: 'Muster Hans', kuerzel: 'HM', rolle: 'Engineering', email: 'h.muster@example.com', sollstundenMonat: 18_200, stundensaetze: [{ abMonat: '2026-01', satzRp: 12_500 }], aktiv: true },
  { id: 'p-beispiel', name: 'Beispiel Sara', kuerzel: 'SB', rolle: 'QE', email: 's.beispiel@example.com', sollstundenMonat: 16_800, stundensaetze: [{ abMonat: '2026-01', satzRp: 10_500 }, { abMonat: '2026-11', satzRp: 11_000 }], aktiv: true },
  { id: 'p-test', name: 'Test Lukas', kuerzel: 'LT', rolle: 'Projektleitung', email: 'l.test@example.com', sollstundenMonat: 18_200, stundensaetze: [{ abMonat: '2026-01', satzRp: 14_000 }], aktiv: false },
].map((p) => ({ ...p, testdaten: true }));

export function erstelleTestdaten(jetzt = new Date()): { projekt: Projekt; belege: Belege; lieferanten: Lieferanten; personen: Personen; personal: Personalkosten; planung: Planung; cq: CqDokumente; risiken: Risiken; sitzungen: Sitzungen } {
  let n = 0;
  const idGen = () => `test-${(++n).toString().padStart(4, '0')}`;
  let projekt = projektAusVorlage(
    STANDARD_VORLAGE,
    { projektNr: TEST_PROJEKT_NR, bezeichnung: 'Kapazitätserweiterung (Testdaten)', testdaten: true },
    idGen,
    jetzt,
  );
  const id = (suffix: string) => projekt.elemente.find((e) => e.nummer === TEST_PROJEKT_NR + suffix)!.id;
  for (const [suffix, rp] of Object.entries(BUDGETS)) projekt.elemente = elementAendern(projekt.elemente, id(suffix), { budgetOriginalRp: rp });
  projekt.elemente = elementAendern(projekt.elemente, id(''), { budgetVorgabeRp: 19_745_000 });
  projekt.elemente = elementAendern(projekt.elemente, id('.01.789'), { budgetVorgabeRp: 1_500_000 }); // bewusste Abweichung
  projekt.elemente = projekt.elemente.map((e) => ({ ...e, status: 'freigegeben' as const }));
  projekt.status = 'freigegeben';

  const ts = zeitstempel(jetzt);
  const beleg = (
    bid: string,
    typ: BelegTyp,
    lieferantId: string,
    belegNr: string,
    datum: string,
    waehrung: Waehrung,
    nettoRp: number,
    mwstSatzBp: number,
    aufteilung: [string, number][], // [Suffix, Anteil Bp]
    extra: Partial<Beleg> = {},
    kursMikro?: number,
  ): Beleg => {
    const mwstRp = mwstAusNetto(nettoRp, mwstSatzBp);
    const bruttoRp = nettoRp + mwstRp;
    const anteile = aufteilung.map(([, bp]) => bp);
    const nettoBw = verteileNachAnteilen(nettoRp, anteile);
    const nettoChf = verteileNachAnteilen(inChf(nettoRp, kursMikro), anteile);
    const bruttoChf = verteileProportional(inChf(bruttoRp, kursMikro), nettoChf);
    const b: Beleg = {
      id: bid, typ, lieferantId, belegNr, datum, waehrung, nettoRp, mwstSatzBp, mwstRp, bruttoRp,
      positionen: aufteilung.map(([suffix], i) => ({
        elementId: id(suffix), nettoBwRp: nettoBw[i]!, nettoChfRp: nettoChf[i]!, bruttoChfRp: bruttoChf[i]!,
      })),
      offerteId: null, bestellungId: null, bestellungErledigt: false, bemerkung: 'Testdaten', dokument: null,
      erfasst: ts, geaendert: ts, testdaten: true, ...extra,
    };
    if (kursMikro !== undefined) b.kursMikro = kursMikro;
    return b;
  };

  const belege: Beleg[] = [
    beleg('b-of-1', 'offerte', 'l-muster', 'OF-2026-311', '2026-05-12', 'CHF', 12_185_000, 810, [['.01.699.01', 10000]]),
    beleg('b-of-2', 'offerte', 'l-pumpen', 'AN-5521', '2026-05-20', 'CHF', 935_000, 810, [['.01.699.01', 10000]]),
    beleg('b-of-3', 'offerte', 'l-haustechnik', 'OF-88', '2026-06-02', 'CHF', 720_000, 810, [['.01.789.11', 6667], ['.01.789.12', 3333]]),
    beleg('b-be-1', 'bestellung', 'l-muster', 'BE-12578-01', '2026-07-01', 'CHF', 12_000_000, 810, [['.01.699.01', 10000]], { offerteId: 'b-of-1' }),
    beleg('b-be-2', 'bestellung', 'l-ing', 'BE-12578-02', '2026-07-15', 'CHF', 1_200_000, 810, [['.01.788.10', 10000]]),
    beleg('b-re-1', 'rechnung', 'l-muster', 'RE-26-0815', '2026-08-14', 'CHF', 4_800_000, 810, [['.01.699.01', 10000]], { bestellungId: 'b-be-1', faelligAm: '2026-09-13', bezahltAm: '2026-09-10' }),
    beleg('b-re-2', 'rechnung', 'l-ing', 'R-2026-104', '2026-10-31', 'CHF', 750_000, 810, [['.01.788.10', 10000]], { bestellungId: 'b-be-2', faelligAm: '2026-11-30', bezahltAm: '2026-11-25' }),
    beleg('b-re-3', 'rechnung', 'l-haustechnik', '2026-118', '2026-11-28', 'CHF', 339_050, 810, [['.01.789.10', 3657], ['.01.789.12', 6343]], { faelligAm: '2026-12-28' }),
    beleg('b-re-4', 'rechnung', 'l-pumpen', 'R-4711', '2026-11-14', 'CHF', 935_000, 810, [['.01.699.01', 10000]], { offerteId: 'b-of-2', faelligAm: '2026-12-14' }),
    beleg('b-re-5', 'rechnung', 'l-eu', 'DE-2026-0042', '2026-11-20', 'EUR', 1_000_000, 0, [['.01.789.11', 10000]], { faelligAm: '2026-12-20', bemerkung: 'Testdaten · Reverse Charge, Kurs manuell' }, 952_300),
  ];

  // Personalkosten (Ist): 5 % Pensum; Sara mit Satzwechsel ab 11.2026
  const person = (pid: string) => PERSONEN.find((p) => p.id === pid)!;
  const pk = (pid: string, monat: string, suffix: string, pensumBp: number, nr: number) => ({
    ...buchungFuer(person(pid), monat, id(suffix), pensumBp, { id: `pk-${nr}`, jetzt: ts }),
    testdaten: true,
  });
  const buchungen = [
    pk('p-muster', '2026-10', '.01.789.10', 500, 1), // 0.05 × 182 h × 125.00 = 1'137.50
    pk('p-muster', '2026-11', '.01.789.10', 500, 2),
    pk('p-beispiel', '2026-10', '.01.789.11', 500, 3), // 0.05 × 168 h × 105.00 = 882.00
    pk('p-beispiel', '2026-11', '.01.789.11', 500, 4), // 0.05 × 168 h × 110.00 = 924.00
  ];

  return {
    projekt,
    belege: { schemaVersion: 1, belege },
    lieferanten: { schemaVersion: 1, lieferanten: LIEFERANTEN },
    personen: { schemaVersion: 1, personen: PERSONEN },
    personal: { schemaVersion: 1, buchungen },
    planung: { schemaVersion: 1, aufgaben: testPlanung(ts, heuteIso(jetzt), id) },
    cq: testDokumente(ts, heuteIso(jetzt), id),
    risiken: testRisiken(ts, heuteIso(jetzt)),
    sitzungen: testSitzungen(ts, heuteIso(jetzt)),
  };
}

/** Fiktive Sitzungen (Modul 6), relativ zum Anlagetag: zwei abgeschlossene Jour fixe mit Pendenzen, ein Entwurf. */
function testSitzungen(ts: string, heute: string): Sitzungen {
  const K = (n: number) => plusTage(heute, n);
  const z = (id: string, f: Omit<Sitzung, 'id' | 'erstellt' | 'geaendert' | 'art' | 'teilnehmer'> & Partial<Pick<Sitzung, 'art' | 'teilnehmer'>>): Sitzung => ({
    id: `s-${id}`,
    art: 'jourfixe',
    teilnehmer: ['p-muster', 'p-beispiel'],
    erstellt: ts,
    geaendert: ts,
    testdaten: true,
    ...f,
  });
  return {
    schemaVersion: 1,
    sitzungen: [
      z('1', {
        nr: 'JF-01',
        datum: K(-15),
        zeit: '10:00',
        ort: 'Teams',
        extern: [{ name: 'Muster Peter', firma: 'Muster Apparatebau AG (fiktiv)' }],
        punkte: [
          { id: 'k1', titel: 'Lieferstatus Rührwerk', notiz: 'Lieferant meldet Verzug beim Guss (fiktiv).', typ: 'info' },
          { id: 'k2', titel: 'Revidierte Offerte Rührwerk einholen', typ: 'pendenz', pendenzId: 'a-p01' },
        ],
        status: 'abgeschlossen',
        abgeschlossenAm: K(-15),
      }),
      z('2', {
        nr: 'JF-02',
        datum: K(-8),
        zeit: '10:00',
        ort: 'Teams',
        entschuldigt: ['p-test'],
        punkte: [
          { id: 'k1', titel: 'FAT findet wie geplant statt', typ: 'beschluss' },
          { id: 'k2', titel: 'Zutritt Reinraum für Monteure klären', typ: 'pendenz', pendenzId: 'a-p02' },
          { id: 'k3', titel: 'FAT-Termin mit Lieferant bestätigen', typ: 'pendenz', pendenzId: 'a-p03' },
          { id: 'k4', titel: 'Schulung Bedienpersonal planen', typ: 'pendenz', pendenzId: 'a-p06' },
        ],
        pendenzenStand: [{ aufgabeId: 'a-p01', stand: 'Offerte angefragt, Antwort ausstehend (fiktiv)' }],
        status: 'abgeschlossen',
        abgeschlossenAm: K(-8),
      }),
      z('3', {
        nr: 'JF-03',
        datum: K(-1),
        zeit: '10:00',
        ort: 'Teams',
        punkte: [{ id: 'k1', titel: 'Stand FAT-Vorbereitung', notiz: 'Prüfpunkte mit Lieferant abgestimmt (fiktiv).', typ: 'info' }],
        status: 'entwurf',
      }),
    ],
  };
}

/**
 * Fiktive Planung (Modul 2), relativ zum Anlagetag datiert (O2): so zeigt sie immer Verzug, «gefährdet»,
 * «heute fällig» und Erledigte. T(n) = n Arbeitstage ab heute, K(n) = n Kalendertage ab heute.
 */
function testPlanung(ts: string, heute: string, el: (suffix: string) => string): Aufgabe[] {
  const T = (n: number) => plusAT(heute, n);
  const K = (n: number) => plusTage(heute, n);
  const ch = (iso: string) => iso.split('-').reverse().join('.');
  const x = (id: string, f: Partial<Aufgabe> & Pick<Aufgabe, 'nr' | 'titel' | 'art'>): Aufgabe => ({
    id: `a-${id}`,
    parentId: null,
    status: 'offen',
    erledigtAm: null,
    erstellt: ts,
    geaendert: ts,
    testdaten: true,
    ...f,
  });
  const sitzung1 = `JF-01 vom ${ch(K(-15))}`;
  const sitzung2 = `JF-02 vom ${ch(K(-8))}`;
  return [
    x('ph1', { nr: '1', titel: 'Engineering', art: 'phase' }),
    x('11', { nr: '1.1', titel: 'URS finalisieren', art: 'vorgang', parentId: 'a-ph1', start: T(-28), ende: T(-19), status: 'erledigt', erledigtAm: T(-19), fortschrittBp: 10000, verantwortlich: 'p-muster', elementId: el('.01.789.10') }),
    x('12', { nr: '1.2', titel: 'Detail-Engineering & DQ', art: 'vorgang', parentId: 'a-ph1', start: T(-18), ende: T(-5), vorgaenger: ['a-11'], status: 'erledigt', erledigtAm: T(-5), fortschrittBp: 10000, verantwortlich: 'p-beispiel', elementId: el('.01.789.10') }),
    x('13', { nr: '1.3', titel: 'FAT-Protokoll vorbereiten', art: 'vorgang', parentId: 'a-ph1', start: T(-4), ende: T(-1), vorgaenger: ['a-12'], status: 'inArbeit', fortschrittBp: 5000, verantwortlich: 'p-muster', elementId: el('.01.789.10'), notiz: 'Vorlage vom Lieferanten erhalten, Prüfpunkte ergänzen.' }),
    x('14', { nr: '1.4', titel: 'FAT bestanden', art: 'meilenstein', parentId: 'a-ph1', datum: T(3), vorgaenger: ['a-13'], verantwortlich: 'p-muster' }),
    x('ph2', { nr: '2', titel: 'Lieferung', art: 'phase' }),
    x('21', { nr: '2.1', titel: 'Transport und Aufstellung', art: 'vorgang', parentId: 'a-ph2', start: T(20), ende: T(24), vorgaenger: ['a-14'], fortschrittBp: 0, verantwortlich: 'p-muster', elementId: el('.01.699.01') }),
    x('ph3', { nr: '3', titel: 'Qualifizierung', art: 'phase' }),
    x('31', { nr: '3.1', titel: 'IQ-Plan erstellen und freigeben', art: 'vorgang', parentId: 'a-ph3', start: T(-2), ende: T(2), status: 'inArbeit', fortschrittBp: 4000, verantwortlich: 'p-beispiel', elementId: el('.01.789.11') }),
    x('32', { nr: '3.2', titel: 'OQ-Plan erstellen', art: 'vorgang', parentId: 'a-ph3', start: T(20), ende: T(24), vorgaenger: ['a-31'], fortschrittBp: 0, verantwortlich: 'p-beispiel', elementId: el('.01.789.11') }),
    x('p01', { nr: 'P-01', titel: 'Revidierte Offerte Rührwerk einholen', art: 'pendenz', faelligAm: K(-7), status: 'wartet', wartetAuf: 'Muster Apparatebau AG', verantwortlich: 'p-muster', elementId: el('.01.699.01'), quelle: sitzung1 }),
    x('p02', { nr: 'P-02', titel: 'Zutritt Reinraum für Monteure klären', art: 'pendenz', faelligAm: K(-2), verantwortlich: 'p-beispiel', quelle: sitzung2 }),
    x('p03', { nr: 'P-03', titel: 'FAT-Termin mit Lieferant bestätigen', art: 'pendenz', faelligAm: K(3), status: 'inArbeit', verantwortlich: 'p-muster', elementId: el('.01.699.01'), quelle: sitzung2, bezugAufgabeId: 'a-14' }),
    x('p04', { nr: 'P-04', titel: 'Kalibrierzertifikate Messmittel anfordern', art: 'pendenz', faelligAm: K(7), status: 'wartet', wartetAuf: 'Muster Apparatebau AG', verantwortlich: 'p-beispiel', elementId: el('.01.789.11'), quelle: `E-Mail ${ch(K(-3))}` }),
    x('p05', { nr: 'P-05', titel: 'Zahlung R-4711 freigeben', art: 'pendenz', faelligAm: K(0), verantwortlich: 'p-muster', elementId: el('.01.699.01'), quelle: 'Beleg R-4711' }),
    x('p06', { nr: 'P-06', titel: 'Schulung Bedienpersonal planen', art: 'pendenz', faelligAm: K(35), verantwortlich: 'p-beispiel', elementId: el('.01.789.12'), quelle: sitzung2 }),
    x('p07', { nr: 'P-07', titel: 'Risikoanalyse aktualisieren', art: 'pendenz', faelligAm: K(-14), status: 'erledigt', erledigtAm: K(-14), verantwortlich: 'p-beispiel', quelle: `Sitzung ${ch(K(-22))}` }),
    x('p08', { nr: 'P-08', titel: 'ABW-001: Förderrate ausserhalb Toleranz (fiktiv)', art: 'pendenz', faelligAm: K(3), status: 'inArbeit', verantwortlich: 'p-muster', quelle: 'CT-P301 · PP 4.2' }),
    x('p09', { nr: 'P-09', titel: 'R-01: Zweitlieferant für Gussteile anfragen (fiktiv)', art: 'pendenz', faelligAm: K(-2), status: 'erledigt', erledigtAm: K(-1), verantwortlich: 'p-muster', quelle: 'Risiko R-01' }),
  ];
}

/**
 * Fiktive C&Q-Dokumente (Modul 3), relativ zum Anlagetag datiert: drei Systeme (komplex·direkt, einfach·direkt,
 * komplex·nicht direkt), Dokumente in allen Stufen, ein überfälliges, eine fehlende Voraussetzung, Abweichungen.
 */
function testDokumente(ts: string, heute: string, el: (suffix: string) => string): CqDokumente {
  const K = (n: number) => plusTage(heute, n);
  const s = (id: string, f: Omit<CqSystem, 'id' | 'erstellt' | 'geaendert'>): CqSystem => ({ id: `s-${id}`, ...f, erstellt: ts, geaendert: ts, testdaten: true });
  const systeme: CqSystem[] = [
    s('r201', { nr: 'R-201', name: 'Reaktor 200 L (fiktiv)', impact: 'direkt', komplexitaet: 'komplex', gamp: '4', part11: true, elementId: el('.01.699.01'), sort: 10 }),
    s('p301', { nr: 'P-301', name: 'Dosierpumpe (fiktiv)', impact: 'direkt', komplexitaet: 'einfach', gamp: '3', sort: 20 }),
    s('k401', { nr: 'K-401', name: 'Kältemaschine (fiktiv)', impact: 'nichtDirekt', komplexitaet: 'komplex', sort: 30 }),
  ];
  const d = (
    id: string,
    systemId: string | null,
    typ: string,
    nr: string,
    stufen: [DokStatus, number][],
    f: Partial<CqDokument> = {},
  ): CqDokument => {
    const verlauf = stufen.map(([status, tag]) => ({ status, datum: K(tag), revision: f.revision ?? '01' }));
    return {
      id: `d-${id}`,
      systemId: systemId ? `s-${systemId}` : null,
      typ,
      nr,
      revision: '01',
      status: stufen[stufen.length - 1]![0],
      verlauf,
      erstellt: ts,
      geaendert: ts,
      testdaten: true,
      ...f,
    };
  };
  const dokumente: CqDokument[] = [
    d('plan', null, 'plan', 'CQP-0001', [['entwurf', -60], ['inPruefung', -50], ['freigegeben', -45]], { verantwortlich: 'p-beispiel', ablage: 'https://dms.example.invalid/CQP-0001' }),
    d('sia', null, 'sia', 'SIA-0001', [['entwurf', -55], ['inPruefung', -40], ['freigegeben', -38]], { verantwortlich: 'p-beispiel' }),
    d('urs', 'r201', 'urs', 'URS-R201', [['entwurf', -50], ['inPruefung', -35], ['freigegeben', -30]], { revision: '02', verantwortlich: 'p-muster' }),
    d('qra', 'r201', 'qra', 'QRA-R201', [['entwurf', -30], ['inPruefung', -22], ['freigegeben', -20]], { verantwortlich: 'p-beispiel' }),
    d('dq', 'r201', 'dq', 'DQ-R201', [['entwurf', -20], ['inPruefung', -10], ['freigegeben', -6]], { verantwortlich: 'p-muster' }),
    d('fat', 'r201', 'fat', 'FAT-R201', [['entwurf', -8], ['inPruefung', -3]], { verantwortlich: 'p-muster', aufgabeId: 'a-13', notiz: 'Vorgenehmigung durch Lieferant ausstehend.' }),
    d('iq', 'r201', 'iq', 'IQ-R201', [['entwurf', -2]], { verantwortlich: 'p-beispiel', aufgabeId: 'a-31' }),
    d('pq', 'r201', 'pq', '', [['entfaellt', -20]], { entfaelltGrund: 'OQ deckt den Routinebetrieb ab (fiktive Begründung)', verantwortlich: 'p-beispiel' }),
    d('curs', 'p301', 'cotsUrs', 'COTS-P301', [['entwurf', -25], ['inPruefung', -18], ['freigegeben', -15]], { verantwortlich: 'p-beispiel' }),
    d('ctest', 'p301', 'cotsTest', 'CT-P301', [['entwurf', -12], ['inPruefung', -9], ['freigegeben', -7], ['inAusfuehrung', -4]], { verantwortlich: 'p-muster', faelligAm: K(5) }),
    d('kurs', 'k401', 'urs', 'URS-K401', [['entwurf', -15], ['inPruefung', -5]], { verantwortlich: 'p-muster', faelligAm: K(-4) }),
    d('ksat', 'k401', 'sat', 'SAT-K401', [['entwurf', -6], ['inPruefung', -4], ['freigegeben', -2], ['inAusfuehrung', -1]], { verantwortlich: 'p-muster', faelligAm: K(10), notiz: 'Start ohne freigegebene URS (fiktiv) – Voraussetzung prüfen.' }),
  ];
  const a = (id: string, f: Omit<Abweichung, 'id' | 'erstellt' | 'geaendert' | 'retest'> & { retest?: boolean }): Abweichung => ({
    id: `abw-${id}`,
    retest: f.klasse === 'major',
    erstellt: ts,
    geaendert: ts,
    testdaten: true,
    ...f,
  });
  const abweichungen: Abweichung[] = [
    a('1', { nr: 'ABW-001', dokumentId: 'd-ctest', pruefpunkt: '4.2', titel: 'Förderrate ausserhalb Toleranz (fiktiv)', klasse: 'major', status: 'inBearbeitung', verantwortlich: 'p-muster', faelligAm: K(3), erfasstAm: K(-3), retestErledigtAm: null, pendenzId: 'a-p08' }),
    a('2', { nr: 'ABW-002', dokumentId: 'd-ctest', pruefpunkt: '2.1', titel: 'Zertifikat mit falscher Instrumentennummer referenziert (fiktiv)', klasse: 'minor', status: 'offen', verantwortlich: 'p-beispiel', faelligAm: K(-1), erfasstAm: K(-4) }),
    a('4', { nr: 'ABW-004', dokumentId: 'd-ksat', pruefpunkt: '3.1', titel: 'Not-Aus-Kreis ohne Rückmeldung an Leitsystem (fiktiv)', klasse: 'kritisch', retest: true, status: 'offen', verantwortlich: 'p-beispiel', faelligAm: K(5), erfasstAm: K(-1) }),
    a('3', { nr: 'ABW-003', dokumentId: 'd-dq', titel: 'Werkstoffnachweis nachgereicht (fiktiv)', klasse: 'minor', status: 'geschlossen', verantwortlich: 'p-muster', erfasstAm: K(-12), geschlossenAm: K(-7) }),
  ];
  const pp = (id: string, f: Omit<PunchPunkt, 'id' | 'erstellt' | 'geaendert' | 'status' | 'erfasstAm'> & Partial<Pick<PunchPunkt, 'status' | 'erfasstAm'>>): PunchPunkt => ({
    id: `pl-${id}`,
    status: 'offen',
    erfasstAm: K(-6),
    ...f,
    erstellt: ts,
    geaendert: ts,
    testdaten: true,
  });
  const punch: PunchPunkt[] = [
    pp('1', { nr: 'PL-001', art: 'aktion', titel: 'Isolation Kühlwasserleitung fehlt (fiktiv)', systemId: 's-r201', ort: 'R-201 Ebene 2', lieferantId: 'l-muster', verantwortlich: 'p-muster', faelligAm: K(-2), quelle: 'Begehung', verweis: 'Fotos/Begehung/PL-001.jpg', status: 'inArbeit' }),
    pp('2', { nr: 'PL-002', art: 'aktion', titel: 'Typenschild Dosierpumpe nicht lesbar (fiktiv)', systemId: 's-p301', lieferantId: 'l-pumpen', verantwortlich: 'p-beispiel', faelligAm: K(6), quelle: 'Begehung' }),
    pp('3', { nr: 'PL-003', art: 'frage', titel: 'Ist die Erdung der Bühne abgenommen? (fiktiv)', systemId: 's-r201', verantwortlich: 'p-muster', faelligAm: K(3), quelle: 'FAT' }),
    pp('4', { nr: 'PL-004', art: 'frage', titel: 'Welche Kältemittelmenge ist eingefüllt? (fiktiv)', systemId: 's-k401', lieferantId: 'l-haustechnik', quelle: 'Begehung', antwort: '12 kg gemäss Lieferschein (fiktiv)', erfasstAm: K(-9) }),
    pp('5', { nr: 'PL-005', art: 'information', titel: 'Montagegerüst wird am Freitag abgebaut (fiktiv)', quelle: 'JF-02' }),
    pp('6', { nr: 'PL-006', art: 'aktion', titel: 'Schutzkappe Probenahmeventil ersetzt (fiktiv)', systemId: 's-r201', lieferantId: 'l-muster', faelligAm: K(-5), quelle: 'FAT', status: 'erledigt', erfasstAm: K(-12) }),
  ].map((x) => bereinigePunch(x, heute));
  return { schemaVersion: 1, vorlage: 'cq-standard', systeme, dokumente, abweichungen, punch };
}

/**
 * Fiktives Risikoregister (Modul 4), relativ zum Anlagetag datiert: hoch mit Massnahmen und erledigter Pendenz (RR5),
 * Überprüfung fällig (RR3), hoch ohne Massnahme (RR1), akzeptiert, geschlossen.
 */
function testRisiken(ts: string, heute: string): Risiken {
  const K = (n: number) => plusTage(heute, n);
  const r = (id: string, f: Omit<Risiko, 'id' | 'erstellt' | 'geaendert' | 'massnahmen'> & Partial<Pick<Risiko, 'massnahmen'>>): Risiko => ({
    id: `r-${id}`,
    massnahmen: [],
    erstellt: ts,
    geaendert: ts,
    testdaten: true,
    ...f,
  });
  return {
    schemaVersion: 1,
    risiken: [
      r('1', {
        nr: 'R-01', titel: 'Liefertermin Rührwerk verzögert sich (fiktiv)', kategorie: 'lieferant', w: 2, a: 3, strategie: 'vermindern', status: 'inBehandlung',
        ursache: 'Lieferant meldet Engpass bei Gussteilen', auswirkung: 'FAT und SAT verschieben sich um 4–6 Wochen', verantwortlich: 'p-muster',
        naechstePruefung: K(14), bezug: { art: 'aufgabe', id: 'a-14' }, erfasstAm: K(-20),
        massnahmen: [
          { id: 'm-1a', text: 'Zweitlieferant für Gussteile anfragen (fiktiv)', verantwortlich: 'p-muster', faelligAm: K(-2), pendenzId: 'a-p09' },
          { id: 'm-1b', text: 'Wöchentlicher Liefer-Statuscall mit Lieferant', faelligAm: K(10) },
        ],
      }),
      r('2', {
        nr: 'R-02', titel: 'Reinraum-Zutritt für Monteure nicht rechtzeitig (fiktiv)', kategorie: 'ressourcen', w: 2, a: 2, strategie: 'vermindern', status: 'offen',
        verantwortlich: 'p-beispiel', naechstePruefung: K(-3), erfasstAm: K(-15),
        massnahmen: [{ id: 'm-2a', text: 'Zutrittsschulung vorziehen', verantwortlich: 'p-beispiel', faelligAm: K(-1) }],
      }),
      r('3', {
        nr: 'R-03', titel: 'Not-Aus-Integration ins Leitsystem unklar (fiktiv)', kategorie: 'technik', w: 3, a: 3, strategie: 'vermindern', status: 'offen',
        auswirkung: 'SAT nicht abschliessbar, Übergabe gefährdet', verantwortlich: 'p-muster', naechstePruefung: K(7), bezug: { art: 'system', id: 's-k401' }, erfasstAm: K(-1),
      }),
      r('4', {
        nr: 'R-04', titel: 'Ausfall Schlüsselperson QE während OQ (fiktiv)', kategorie: 'ressourcen', w: 1, a: 3, strategie: 'akzeptieren', status: 'ueberwacht',
        verantwortlich: 'p-beispiel', naechstePruefung: K(30), erfasstAm: K(-25),
      }),
      r('5', {
        nr: 'R-05', titel: 'Werkstoffnachweis fehlt bei Abnahme (fiktiv)', kategorie: 'qualitaet', w: 1, a: 2, strategie: 'vermeiden', status: 'geschlossen',
        verantwortlich: 'p-muster', erfasstAm: K(-30), geschlossenAm: K(-7),
        massnahmen: [{ id: 'm-5a', text: 'Nachweis beim Lieferanten anfordern', erledigtAm: K(-7) }],
      }),
    ],
  };
}
