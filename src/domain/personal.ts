/**
 * Personen, Stundensätze und Personalkosten (Phase 3b, Entscheide D2/D3/D5).
 * Personalkosten (Ist) = Pensum × Sollstunden/Monat × Stundensatz, einmal kaufmännisch gerundet.
 * Keine MWST: Betrag zählt in netto- und brutto-Basis gleich. [ANNAHME]
 */
import { BP_100, divRound, formatBetrag, formatProzentBp, summe, type Rp } from './money';
import { baueIndex, effektiverStatus } from './struktur';
import { berechneKennzahlen } from './kennzahlen';
import type { Aufgabe, Beleg, Config, Element, Person, Personalbuchung, Stundensatz } from './types';

/** Obergrenze Sollstunden/Monat bei 100 % (1/100 h): 300 h – Tippfehler-Schutz. */
export const SOLLSTUNDEN_MAX = 30_000;
/** Pensum je Buchung höchstens 100 %. */
export const PENSUM_MAX_BP = BP_100;

const MONAT = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function istMonat(m: string): boolean {
  return MONAT.test(m);
}

/** «2026-11» → «11.2026» (Anzeige). */
export function formatMonat(m: string): string {
  const t = MONAT.exec(m);
  return t ? `${t[2]}.${t[1]}` : m;
}

/** «11.2026» / «11/2026» / «2026-11» / «1.2026» → «2026-11»; sonst null. */
export function parseMonat(s: string): string | null {
  const t = s.trim();
  if (MONAT.test(t)) return t;
  const m = /^(\d{1,2})[./](\d{4})$/.exec(t);
  if (!m) return null;
  const mm = Number(m[1]);
  if (mm < 1 || mm > 12) return null;
  return `${m[2]}-${String(mm).padStart(2, '0')}`;
}

export function monatPlus(m: string, n: number): string {
  const t = MONAT.exec(m);
  if (!t) throw new Error(`Ungültiger Monat «${m}»`);
  const idx = Number(t[1]) * 12 + (Number(t[2]) - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

/** Monat aus ISO-Datum (YYYY-MM-DD). */
export function monatVon(datumIso: string): string {
  return datumIso.slice(0, 7);
}

/** Stunden in 1/100 h formatieren: 18200 → «182.00». */
export function formatStunden(h100: number): string {
  return formatBetrag(h100);
}

/**
 * Betrag = round(pensumBp × sollstunden(1/100 h) × satzRp / (10'000 × 100)), half away from zero.
 * Beispiel: 50 % × 182.00 h × 120.00 = 10'920.00 CHF → 5000 × 18200 × 12000 / 1'000'000 = 1'092'000 Rp.
 */
export function personalBetrag(pensumBp: number, sollstundenMonat: number, satzRp: Rp): Rp {
  for (const [n, v] of [
    ['pensumBp', pensumBp],
    ['sollstundenMonat', sollstundenMonat],
    ['satzRp', satzRp],
  ] as const)
    if (!Number.isSafeInteger(v)) throw new RangeError(`${n} muss eine Ganzzahl sein`);
  const betrag = Number(divRound(BigInt(pensumBp) * BigInt(sollstundenMonat) * BigInt(satzRp), 1_000_000n));
  if (!Number.isSafeInteger(betrag)) throw new RangeError('Betrag ausserhalb des sicheren Ganzzahlbereichs');
  return betrag;
}

/** Gültiger Satz für einen Monat: letzter Eintrag mit abMonat ≤ monat. */
export function satzFuerMonat(p: Pick<Person, 'stundensaetze'>, monat: string): Stundensatz | null {
  let best: Stundensatz | null = null;
  for (const s of p.stundensaetze) if (s.abMonat <= monat && (!best || s.abMonat > best.abMonat)) best = s;
  return best;
}

export function normalisiereKuerzel(s: string): string {
  return s.trim().toUpperCase();
}

// ------------------------------------------------------------------ Person prüfen

export interface PersonPruefung {
  fehler: string[];
  warnungen: string[];
}

export function pruefePerson(p: Person, alle: readonly Person[]): PersonPruefung {
  const fehler: string[] = [];
  const warnungen: string[] = [];
  const andere = alle.filter((x) => x.id !== p.id);
  if (!p.name.trim()) fehler.push('Name fehlt');
  if (!p.kuerzel.trim()) fehler.push('Kürzel fehlt');
  else if (andere.some((x) => normalisiereKuerzel(x.kuerzel) === normalisiereKuerzel(p.kuerzel)))
    fehler.push(`Kürzel «${p.kuerzel.trim()}» ist bereits vergeben`);
  if (!Number.isSafeInteger(p.sollstundenMonat) || p.sollstundenMonat <= 0 || p.sollstundenMonat > SOLLSTUNDEN_MAX)
    fehler.push(`Sollstunden/Monat müssen zwischen 0.01 und ${formatStunden(SOLLSTUNDEN_MAX)} h liegen`);
  const gesehen = new Set<string>();
  for (const s of p.stundensaetze) {
    if (!istMonat(s.abMonat)) fehler.push(`Stundensatz: Monat «${s.abMonat}» ungültig`);
    else if (gesehen.has(s.abMonat)) fehler.push(`Stundensatz ab ${formatMonat(s.abMonat)} doppelt`);
    gesehen.add(s.abMonat);
    if (!Number.isSafeInteger(s.satzRp) || s.satzRp <= 0) fehler.push(`Stundensatz ab ${formatMonat(s.abMonat)} muss > 0 sein`);
  }
  if (p.stundensaetze.length === 0) warnungen.push('Kein Stundensatz erfasst – Personalkosten können noch nicht gebucht werden');
  if (p.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email.trim())) fehler.push('E-Mail-Adresse ungültig');
  if (p.teamsUpn && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.teamsUpn.trim())) fehler.push('Teams-Adresse (UPN) ungültig');
  if (andere.some((x) => x.name.trim().toLowerCase() === p.name.trim().toLowerCase()))
    warnungen.push(`Eine Person «${p.name.trim()}» existiert bereits`);
  return { fehler, warnungen };
}

/** Person löschen nur ohne Buchungen und ohne Aufgaben (in allen Projekten); sonst deaktivieren (QA P2 B4). */
export function pruefePersonLoeschen(
  personId: string,
  alle: readonly { projektNr: string; buchung: Personalbuchung }[],
  aufgaben: readonly { projektNr: string; aufgabe: Pick<Aufgabe, 'nr' | 'verantwortlich'> }[] = [],
  /** Modul 3: Dokumente und Abweichungen mit Verantwortlichen (QA D3 B9) */
  cqVerweise: readonly { projektNr: string; nr: string; verantwortlich?: string }[] = [],
): string | null {
  const b = alle.filter((x) => x.buchung.personId === personId);
  if (b.length) {
    const projekte = [...new Set(b.map((x) => x.projektNr))].join(', ');
    return `Person hat ${b.length} Personalkosten-Buchung(en) (Projekt ${projekte}) – nicht löschbar, stattdessen deaktivieren`;
  }
  const a = aufgaben.filter((x) => x.aufgabe.verantwortlich === personId);
  if (a.length) {
    const liste = a.slice(0, 5).map((x) => `${x.projektNr} ${x.aufgabe.nr}`).join(', ') + (a.length > 5 ? ' …' : '');
    return `Person ist für ${a.length} Aufgabe(n) verantwortlich (${liste}) – nicht löschbar, stattdessen deaktivieren`;
  }
  const c = cqVerweise.filter((x) => x.verantwortlich === personId);
  if (c.length) {
    const liste = c.slice(0, 5).map((x) => `${x.projektNr} ${x.nr}`).join(', ') + (c.length > 5 ? ' …' : '');
    return `Person ist für ${c.length} Dokument(e)/Abweichung(en)/Punchpunkt(e)/Risiken verantwortlich (${liste}) – nicht löschbar, stattdessen deaktivieren`;
  }
  return null;
}

// ------------------------------------------------------------------ Buchung bilden und prüfen

/** Neue Buchung aus Person + Monat: Satz und Sollstunden aus der Person (Momentaufnahme). */
export function buchungFuer(
  person: Person,
  monat: string,
  elementId: string,
  pensumBp: number,
  meta: { id: string; jetzt: string; sollstundenMonat?: number; satzRp?: Rp; bemerkung?: string },
): Personalbuchung {
  const satz = meta.satzRp ?? satzFuerMonat(person, monat)?.satzRp;
  if (satz === undefined) throw new Error(`Für ${person.name} gibt es keinen Stundensatz für ${formatMonat(monat)}`);
  const soll = meta.sollstundenMonat ?? person.sollstundenMonat;
  const b: Personalbuchung = {
    id: meta.id,
    personId: person.id,
    monat,
    elementId,
    pensumBp,
    sollstundenMonat: soll,
    satzRp: satz,
    betragRp: personalBetrag(pensumBp, soll, satz),
    erfasst: meta.jetzt,
    geaendert: meta.jetzt,
  };
  if (meta.bemerkung?.trim()) b.bemerkung = meta.bemerkung.trim();
  return b;
}

export interface BuchungKontext {
  elemente: readonly Element[];
  personen: readonly Person[];
  /** Buchungen dieses Projekts (der zu prüfende Eintrag wird über id ausgeschlossen) */
  buchungen: readonly Personalbuchung[];
  /** Buchungen aller Projekte (für die Pensum-Summe je Person und Monat) */
  alleBuchungen: readonly { projektNr: string; buchung: Personalbuchung }[];
  /** heutiger Monat YYYY-MM (für «Zukunft»-Warnung) */
  heuteMonat: string;
  /** Für die Budgetprüfung (K4) – optional */
  config?: Pick<Config, 'vergleichsbasis' | 'ampel'>;
  belege?: readonly Beleg[];
}

export function pruefeBuchung(b: Personalbuchung, k: BuchungKontext): PersonPruefung {
  const fehler: string[] = [];
  const warnungen: string[] = [];
  const idx = baueIndex(k.elemente);
  const person = k.personen.find((p) => p.id === b.personId);
  if (!person) fehler.push('Person fehlt');
  if (!istMonat(b.monat)) fehler.push('Monat ungültig (MM.JJJJ)');
  const e = idx.byId.get(b.elementId);
  if (!e) fehler.push('Element wählen');
  else {
    if (!idx.istBlatt(b.elementId)) fehler.push(`«${e.nummer}» ist kein Blattelement – Buchung nicht möglich`);
    const alt = k.buchungen.find((x) => x.id === b.id);
    if (!alt || alt.elementId !== b.elementId) {
      const st = effektiverStatus(idx, b.elementId); // K5
      if (st === 'abgeschlossen') (alt ? warnungen : fehler).push(`Element «${e.nummer}» ist abgeschlossen – keine neuen Buchungen`);
      else if (st === 'teco') warnungen.push(`Element «${e.nummer}» ist technisch abgeschlossen`);
      else if (st === 'eroeffnet') warnungen.push(`Element «${e.nummer}» ist noch nicht freigegeben`);
    }
  }
  if (!Number.isSafeInteger(b.pensumBp) || b.pensumBp <= 0 || b.pensumBp > PENSUM_MAX_BP)
    fehler.push('Pensum muss zwischen 0.01 % und 100 % liegen');
  if (!Number.isSafeInteger(b.sollstundenMonat) || b.sollstundenMonat <= 0 || b.sollstundenMonat > SOLLSTUNDEN_MAX)
    fehler.push(`Sollstunden müssen zwischen 0.01 und ${formatStunden(SOLLSTUNDEN_MAX)} h liegen`);
  if (!Number.isSafeInteger(b.satzRp) || b.satzRp <= 0) fehler.push('Stundensatz muss > 0 sein');
  if (fehler.length === 0 && b.betragRp !== personalBetrag(b.pensumBp, b.sollstundenMonat, b.satzRp))
    fehler.push('Betrag stimmt nicht mit Pensum × Sollstunden × Satz überein');

  const andere = k.buchungen.filter((x) => x.id !== b.id);
  if (andere.some((x) => x.personId === b.personId && x.monat === b.monat && x.elementId === b.elementId))
    fehler.push(`${person?.name ?? 'Person'} ist für ${formatMonat(b.monat)} auf «${e?.nummer ?? '?'}» bereits gebucht – bestehende Zeile anpassen`);

  if (person && fehler.length === 0) {
    if (!person.aktiv) warnungen.push(`${person.name} ist inaktiv`);
    const gueltig = satzFuerMonat(person, b.monat);
    if (gueltig && gueltig.satzRp !== b.satzRp)
      warnungen.push(`Satz ${formatBetrag(b.satzRp)} weicht vom gültigen Satz ${formatBetrag(gueltig.satzRp)} (ab ${formatMonat(gueltig.abMonat)}) ab`);
    // Pensum-Summe der Person im Monat über alle Projekte
    const total =
      b.pensumBp +
      summe(k.alleBuchungen.filter((x) => x.buchung.id !== b.id && x.buchung.personId === b.personId && x.buchung.monat === b.monat).map((x) => x.buchung.pensumBp));
    if (total > PENSUM_MAX_BP) warnungen.push(`${person.name} ist im ${formatMonat(b.monat)} insgesamt mit ${formatProzentBp(total, 2)} verbucht (über 100 %)`);
  }
  // K4: Budgetprüfung je Blatt (Warnung), wenn die Buchung den Verbrauch erhöht
  if (k.config && k.belege && fehler.length === 0 && e && idx.istBlatt(b.elementId)) {
    const ohne = k.buchungen.filter((x) => x.id !== b.id);
    // QA B5: «vorher» inkl. bisheriger Fassung der Buchung – Senkungen/reine Textänderungen warnen nicht
    const kv = berechneKennzahlen(k.elemente, k.belege, k.config, k.buchungen).get(b.elementId);
    const kn = berechneKennzahlen(k.elemente, k.belege, k.config, [...ohne, b]).get(b.elementId);
    if (kv && kn && kn.obligo + kn.ist > kn.budget && kn.obligo + kn.ist > kv.obligo + kv.ist)
      warnungen.push(
        `Budget «${e.nummer}» überschritten: Obligo + Ist ${formatBetrag(kn.obligo + kn.ist)} von Budget ${formatBetrag(kn.budget)} (+${formatBetrag(kn.obligo + kn.ist - kn.budget)})`,
      );
  }
  if (istMonat(b.monat) && b.monat > k.heuteMonat) warnungen.push(`${formatMonat(b.monat)} liegt in der Zukunft – Personalkosten sind Ist-Kosten (D3)`);
  return { fehler, warnungen };
}

/**
 * «Vormonat übernehmen»: alle Buchungen aus monatPlus(ziel, −1) für den Zielmonat vorschlagen.
 * Satz aus der Person neu bestimmt (gültig im Zielmonat), Sollstunden aus der Person.
 * Ausgelassen: bereits im Zielmonat vorhandene Kombination Person+Element, inaktive Personen,
 * Personen ohne gültigen Satz. [ANNAHME]
 */
export function vormonatUebernehmen(
  buchungen: readonly Personalbuchung[],
  personen: readonly Person[],
  zielMonat: string,
  neueId: () => string,
  jetzt: string,
): { neu: Personalbuchung[]; ausgelassen: string[] } {
  const vor = monatPlus(zielMonat, -1);
  const neu: Personalbuchung[] = [];
  const ausgelassen: string[] = [];
  for (const b of buchungen.filter((x) => x.monat === vor)) {
    const p = personen.find((x) => x.id === b.personId);
    if (!p) {
      ausgelassen.push(`Unbekannte Person (${b.personId}) – Buchung ${b.id} nicht übernommen`);
      continue;
    }
    const gleich = (x: Personalbuchung) => x.personId === b.personId && x.elementId === b.elementId;
    if (buchungen.some((x) => x.monat === zielMonat && gleich(x)) || neu.some(gleich)) continue;
    if (!p.aktiv) {
      ausgelassen.push(`${p.name}: inaktiv`);
      continue;
    }
    if (!satzFuerMonat(p, zielMonat)) {
      ausgelassen.push(`${p.name}: kein Stundensatz für ${formatMonat(zielMonat)}`);
      continue;
    }
    neu.push(buchungFuer(p, zielMonat, b.elementId, b.pensumBp, { id: neueId(), jetzt, ...(b.bemerkung ? { bemerkung: b.bemerkung } : {}) }));
  }
  return { neu, ausgelassen };
}

/** Personalkosten je Blattelement (für Kennzahlen). */
export function personalJeElement(buchungen: readonly Personalbuchung[]): Map<string, Rp> {
  const m = new Map<string, Rp>();
  for (const b of buchungen) m.set(b.elementId, (m.get(b.elementId) ?? 0) + b.betragRp);
  return m;
}

/** Personalkosten je Monat (für Cockpit «Kosten pro Monat»). */
export function personalJeMonat(buchungen: readonly Personalbuchung[]): Map<string, Rp> {
  const m = new Map<string, Rp>();
  for (const b of buchungen) m.set(b.monat, (m.get(b.monat) ?? 0) + b.betragRp);
  return m;
}

/** Feldweiser Unterschied für das Änderungsprotokoll. */
export function buchungDiff(alt: Personalbuchung, neu: Personalbuchung): { alt: Partial<Personalbuchung>; neu: Partial<Personalbuchung> } {
  const a: Record<string, unknown> = {};
  const n: Record<string, unknown> = {};
  for (const k of ['personId', 'monat', 'elementId', 'pensumBp', 'sollstundenMonat', 'satzRp', 'betragRp', 'bemerkung'] as const) {
    if (alt[k] !== neu[k]) {
      a[k] = alt[k];
      n[k] = neu[k];
    }
  }
  return { alt: a as Partial<Personalbuchung>, neu: n as Partial<Personalbuchung> };
}
