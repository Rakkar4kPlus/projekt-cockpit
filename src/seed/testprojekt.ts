/**
 * TESTDATEN – fiktiv. Keine echten Firmen, Lieferanten oder Beträge.
 * Testprojekt nach der Beispielstruktur (I.12578) mit 10 Belegen.
 */
import { inChf, mwstAusNetto, verteileNachAnteilen, verteileProportional, zeitstempel } from '../domain/money';
import { elementAendern } from '../domain/struktur';
import { STANDARD_VORLAGE, projektAusVorlage } from '../domain/vorlage';
import { buchungFuer } from '../domain/personal';
import type { Beleg, BelegTyp, Belege, Lieferant, Lieferanten, Person, Personalkosten, Personen, Projekt, Waehrung } from '../domain/types';

export const TEST_PROJEKT_NR = 'I.12578';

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

export function erstelleTestdaten(jetzt = new Date()): { projekt: Projekt; belege: Belege; lieferanten: Lieferanten; personen: Personen; personal: Personalkosten } {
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
  };
}
