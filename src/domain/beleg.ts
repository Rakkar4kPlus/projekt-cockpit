/**
 * Belege: Beträge, Split, Validierung, Duplikate, Löschregeln, Dateiname.
 * Regeln: 01-datenmodell.md §3.4, 03-testfaelle-buchungslogik.md §0, Entscheid E1 (SAP-Logik).
 */
import { formatBetrag, inChf, mulDivRound, mwstAusNetto, verteileNachAnteilen, verteileProportional, summe, type Rp } from './money';
import { baueIndex, effektiverStatus } from './struktur';
import { berechneKennzahlen, obligoJeElement } from './kennzahlen';
import type { Beleg, BelegTyp, Config, Element, Lieferant, Position } from './types';

export const TYP_TEXT: Record<BelegTyp, string> = { offerte: 'Offerte', bestellung: 'Bestellung', rechnung: 'Rechnung' };

/** Belegtotal in CHF (netto und brutto je separat gerundet). */
export function belegChf(b: Pick<Beleg, 'nettoRp' | 'bruttoRp' | 'waehrung' | 'kursMikro'>): { nettoChfRp: Rp; bruttoChfRp: Rp } {
  const kurs = b.waehrung === 'EUR' ? b.kursMikro : undefined;
  return { nettoChfRp: inChf(b.nettoRp, kurs), bruttoChfRp: inChf(b.bruttoRp, kurs) };
}

type Totale = Pick<Beleg, 'nettoRp' | 'bruttoRp' | 'waehrung' | 'kursMikro'>;

/** Split nach Anteilen in Bp (Σ = 10'000). Netto BW, Netto CHF, Brutto CHF je separat; Rest an grössten Anteil. */
export function positionenNachAnteilen(t: Totale, zeilen: readonly { elementId: string; anteilBp: number }[]): Position[] {
  const anteile = zeilen.map((z) => z.anteilBp);
  const chf = belegChf(t);
  const nBw = verteileNachAnteilen(t.nettoRp, anteile);
  const nChf = verteileNachAnteilen(chf.nettoChfRp, anteile);
  const bChf = verteileNachAnteilen(chf.bruttoChfRp, anteile);
  return zeilen.map((z, i) => ({ elementId: z.elementId, nettoBwRp: nBw[i]!, nettoChfRp: nChf[i]!, bruttoChfRp: bChf[i]! }));
}

/**
 * Split nach Netto-Beträgen in Belegwährung (Σ muss = nettoRp sein).
 * Netto CHF und Brutto CHF proportional; Rest an betragsmässig grösste Position.
 */
export function positionenNachNetto(t: Totale, zeilen: readonly { elementId: string; nettoBwRp: Rp }[]): Position[] {
  const gewichte = zeilen.map((z) => z.nettoBwRp);
  if (summe(gewichte) !== t.nettoRp) throw new RangeError('Summe der Positionen ≠ Netto-Betrag des Belegs');
  const chf = belegChf(t);
  if (zeilen.length === 1)
    return [{ elementId: zeilen[0]!.elementId, nettoBwRp: t.nettoRp, nettoChfRp: chf.nettoChfRp, bruttoChfRp: chf.bruttoChfRp }];
  if (t.nettoRp === 0) throw new RangeError('Netto 0: Split nur nach Anteilen möglich');
  const nChf = t.waehrung === 'CHF' ? [...gewichte] : verteileProportional(chf.nettoChfRp, gewichte);
  const bChf = verteileProportional(chf.bruttoChfRp, gewichte);
  return zeilen.map((z, i) => ({ elementId: z.elementId, nettoBwRp: z.nettoBwRp, nettoChfRp: nChf[i]!, bruttoChfRp: bChf[i]! }));
}

/** Aus Brutto und Satz: netto = round(brutto × 10'000 / (10'000 + Satz)), MWST = brutto − netto. */
export function betraegeAusBrutto(bruttoRp: Rp, satzBp: number): { nettoRp: Rp; mwstRp: Rp; bruttoRp: Rp } {
  const nettoRp = mulDivRound(bruttoRp, 10_000, 10_000 + satzBp);
  return { nettoRp, mwstRp: bruttoRp - nettoRp, bruttoRp };
}

/** Aus Netto und Satz: MWST = round(netto × Satz), brutto = netto + MWST. */
export function betraegeAusNetto(nettoRp: Rp, satzBp: number): { nettoRp: Rp; mwstRp: Rp; bruttoRp: Rp } {
  const mwstRp = mwstAusNetto(nettoRp, satzBp);
  return { nettoRp, mwstRp, bruttoRp: nettoRp + mwstRp };
}

/** Normalisierung für Duplikatprüfung: trim, Kleinschreibung, Mehrfach-Leerzeichen. */
export function normalisiere(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Beleg-Nr. zusätzlich ohne Leerzeichen/Trennzeichen-Varianten (R-4711 = R 4711 = r4711). */
export function normalisiereNr(s: string): string {
  return normalisiere(s).replace(/[\s\-_/.]/g, '');
}

export interface Pruefergebnis {
  /** sperren das Speichern */
  fehler: string[];
  /** Speichern nach Bestätigung */
  warnungen: string[];
  /** nur Anzeige, keine Bestätigung (z. B. MWST-Rundungsdifferenz 0.01) */
  hinweise: string[];
}

export interface BelegKontext {
  elemente: readonly Element[];
  /** Belege des Projekts (inkl. des zu prüfenden, falls bereits gespeichert – wird über id ausgeschlossen) */
  belege: readonly Beleg[];
  /** Belege aller Projekte für die projektübergreifende Duplikatprüfung */
  alleBelege: readonly { projektNr: string; beleg: Beleg }[];
  lieferanten: readonly Lieferant[];
  /** Für die Budgetprüfung (K4); ohne config keine Budgetwarnung */
  config?: Pick<Config, 'vergleichsbasis' | 'ampel'>;
  /** Personalkosten des Projekts (zählen ins Ist) */
  personal?: readonly { elementId: string; betragRp: Rp }[];
}

/** Fachliche Prüfung eines Belegs vor dem Speichern. Fehler sperren das Speichern, Warnungen nicht. */
export function pruefeBeleg(b: Beleg, k: BelegKontext): Pruefergebnis {
  const fehler: string[] = [];
  const warnungen: string[] = [];
  const hinweise: string[] = [];
  const idx = baueIndex(k.elemente);
  const andere = k.belege.filter((x) => x.id !== b.id);
  const alt = k.belege.find((x) => x.id === b.id);
  // Status-, Budget- und Bestellhinweise nur, wenn sich die Kontierung ändert (nicht z. B. beim Setzen von «bezahlt»)
  const kontierungNeu =
    !alt || alt.typ !== b.typ || alt.bestellungId !== b.bestellungId || JSON.stringify(alt.positionen) !== JSON.stringify(b.positionen);

  // Pflichtfelder
  if (!b.lieferantId || !k.lieferanten.some((l) => l.id === b.lieferantId)) fehler.push('Lieferant fehlt');
  if (!b.belegNr.trim()) fehler.push('Beleg-Nr. fehlt');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.datum)) fehler.push('Belegdatum fehlt oder ungültig');
  if (b.faelligAm && b.faelligAm < b.datum) warnungen.push('Fälligkeit liegt vor dem Belegdatum');
  const kursOk = b.waehrung !== 'EUR' || (Number.isSafeInteger(b.kursMikro) && b.kursMikro! > 0);
  if (!kursOk) fehler.push('Bei EUR ist ein Kurs EUR→CHF Pflicht');
  if (b.waehrung === 'CHF' && b.kursMikro !== undefined) fehler.push('Kurs nur bei EUR zulässig');

  // Beträge
  const diffBrutto = b.bruttoRp - (b.nettoRp + b.mwstRp);
  if (diffBrutto !== 0) fehler.push(`Brutto ≠ Netto + MWST (Differenz ${formatBetrag(Math.abs(diffBrutto))})`);
  // Belegwerte gelten; Differenz ≤ 0.01 nur Hinweis, > 0.01 Warnung (Pflichtbestätigung)
  const mwstRechnerisch = mwstAusNetto(b.nettoRp, b.mwstSatzBp);
  const diffMwst = Math.abs(b.mwstRp - mwstRechnerisch);
  const mwstText = `MWST weicht ${formatBetrag(diffMwst)} vom Rechenwert ab (gerechnet ${formatBetrag(mwstRechnerisch)})`;
  if (diffMwst > 1) warnungen.push(mwstText);
  else if (diffMwst === 1) hinweise.push(mwstText);
  if (b.typ !== 'rechnung' && b.nettoRp < 0) fehler.push('Negative Beträge nur bei Rechnungen (Gutschrift)');
  else if (b.typ !== 'rechnung' && b.positionen.some((p) => p.nettoBwRp < 0))
    fehler.push('Negative Positionen nur bei Rechnungen – Rabatt auf derselben Position netto erfassen'); // A4

  // Positionen
  if (b.positionen.length === 0) fehler.push('Mindestens eine Kontierung (Element) nötig');
  // ungültiger Kurs: keine CHF-Prüfungen (Fehler ist bereits gemeldet, kein Absturz in inChf)
  const chf = kursOk ? belegChf(b) : null;
  const summenFehler = (was: string, ist: Rp, soll: Rp) => {
    if (ist !== soll)
      fehler.push(`Summe Positionen ${was} ${formatBetrag(ist)} ≠ Beleg ${formatBetrag(soll)} (Differenz ${formatBetrag(Math.abs(ist - soll))})`);
  };
  if (b.positionen.length > 0) {
    summenFehler('netto', summe(b.positionen.map((p) => p.nettoBwRp)), b.nettoRp);
    if (chf) {
      summenFehler('netto CHF', summe(b.positionen.map((p) => p.nettoChfRp)), chf.nettoChfRp);
      summenFehler('brutto CHF', summe(b.positionen.map((p) => p.bruttoChfRp)), chf.bruttoChfRp);
    }
  }
  const gesehen = new Set<string>();
  for (const p of b.positionen) {
    const e = idx.byId.get(p.elementId);
    if (!e) {
      fehler.push('Kontierung auf unbekanntes Element');
      continue;
    }
    if (!idx.istBlatt(p.elementId)) fehler.push(`«${e.nummer}» ist kein Blattelement – Buchung nicht möglich`);
    if (kontierungNeu && !gesehen.has(p.elementId)) {
      // K5: wirksamer Status inkl. Vererbung
      const st = effektiverStatus(idx, p.elementId);
      if (st === 'abgeschlossen') (alt ? warnungen : fehler).push(`Element «${e.nummer}» ist abgeschlossen – keine neuen Buchungen`);
      else if (st === 'teco' && !(b.typ === 'rechnung' && b.bestellungId))
        warnungen.push(`Element «${e.nummer}» ist technisch abgeschlossen – nur noch Rechnungen zu bestehenden Bestellungen`);
      else if (st === 'eroeffnet' && b.typ === 'rechnung') warnungen.push(`Element «${e.nummer}» ist noch nicht freigegeben`);
    }
    if (gesehen.has(p.elementId)) warnungen.push(`Element «${e.nummer}» kommt mehrfach vor`);
    gesehen.add(p.elementId);
  }

  // Verknüpfungen
  if (b.bestellungId) {
    if (b.typ !== 'rechnung') fehler.push('Nur Rechnungen können mit einer Bestellung verknüpft werden');
    const best = andere.find((x) => x.id === b.bestellungId);
    if (!best || best.typ !== 'bestellung') fehler.push('Verknüpfte Bestellung nicht gefunden');
    else {
      if (best.lieferantId !== b.lieferantId) fehler.push('Bestellung gehört zu einem anderen Lieferanten');
      // E1: Rechnung zu Bestellung nur auf Elemente der Bestellung
      const erlaubt = new Set(best.positionen.map((p) => p.elementId));
      for (const p of b.positionen)
        if (!erlaubt.has(p.elementId)) {
          const nr = idx.byId.get(p.elementId)?.nummer ?? '?';
          fehler.push(`«${nr}» ist nicht in Bestellung ${best.belegNr} kontiert. Bestellung anpassen oder ohne Bestellbezug buchen.`);
        }
      if (best.bestellungErledigt) warnungen.push(`Bestellung ${best.belegNr} ist als erledigt markiert`);
      // Überschreitung netto: in Belegwährung, wenn Bestellung und alle Rechnungen dieselbe Währung haben
      // (wie Obligo-Abbau, F2 – Kursdifferenzen sind keine Überschreitung), sonst in CHF.
      const rechnungen = [...andere.filter((x) => x.typ === 'rechnung' && x.bestellungId === best.id), b];
      const inBw = rechnungen.every((r) => r.waehrung === best.waehrung);
      const netto = (x: Beleg) => summe(x.positionen.map((p) => (inBw ? p.nettoBwRp : p.nettoChfRp)));
      const bestSumme = netto(best);
      const verrechnet = summe(rechnungen.map(netto));
      if (verrechnet > bestSumme)
        warnungen.push(
          `Rechnungen übersteigen Bestellung ${best.belegNr} um ${formatBetrag(verrechnet - bestSumme)} ${inBw ? best.waehrung : 'CHF'}`,
        );
    }
  }
  if (b.offerteId) {
    const off = andere.find((x) => x.id === b.offerteId);
    if (!off || off.typ !== 'offerte') fehler.push('Verknüpfte Offerte nicht gefunden');
    else if (b.typ === 'offerte') fehler.push('Eine Offerte kann nicht mit einer Offerte verknüpft werden');
  }
  if (b.typ !== 'bestellung' && b.bestellungErledigt) fehler.push('«erledigt» nur bei Bestellungen');

  // Rückverweise: andere Belege, die auf diesen Beleg zeigen, dürfen nicht ungültig werden (E1, Obligo)
  const rechnungenZu = andere.filter((x) => x.bestellungId === b.id);
  if (rechnungenZu.length) {
    const nrn = rechnungenZu.map((r) => r.belegNr).join(', ');
    if (b.typ !== 'bestellung') fehler.push(`Typ nicht änderbar: Rechnung(en) ${nrn} sind mit dieser Bestellung verknüpft`);
    if (rechnungenZu.some((r) => r.lieferantId !== b.lieferantId))
      fehler.push(`Lieferant nicht änderbar: Rechnung(en) ${nrn} sind mit dieser Bestellung verknüpft`);
    const behalten = new Set(b.positionen.map((p) => p.elementId));
    const fehlend = new Set<string>();
    for (const r of rechnungenZu) for (const p of r.positionen) if (!behalten.has(p.elementId)) fehlend.add(p.elementId);
    for (const id of fehlend) {
      const betroffen = rechnungenZu.filter((r) => r.positionen.some((p) => p.elementId === id)).map((r) => r.belegNr);
      fehler.push(`«${idx.byId.get(id)?.nummer ?? '?'}» muss in der Bestellung bleiben: Rechnung(en) ${betroffen.join(', ')} sind darauf gebucht (E1)`);
    }
    if (rechnungenZu.some((r) => r.waehrung !== b.waehrung))
      warnungen.push(`Währung weicht von verknüpften Rechnungen ab (${nrn}) – Obligo-Abbau kann abweichen`);
  }
  const verweiseAufOfferte = andere.filter((x) => x.offerteId === b.id);
  if (verweiseAufOfferte.length && b.typ !== 'offerte')
    fehler.push(`Typ nicht änderbar: Beleg(e) ${verweiseAufOfferte.map((x) => x.belegNr).join(', ')} verweisen auf diese Offerte`);

  // A1: Rechnung ohne Bestellbezug, obwohl eine offene Bestellung desselben Lieferanten auf dem Element liegt
  if (kontierungNeu && b.typ === 'rechnung' && !b.bestellungId && b.nettoRp > 0) {
    const meineEl = new Set(b.positionen.map((p) => p.elementId));
    for (const best of andere) {
      if (best.typ !== 'bestellung' || best.bestellungErledigt || best.lieferantId !== b.lieferantId) continue;
      const gemeinsam = best.positionen.filter((p) => meineEl.has(p.elementId)).map((p) => p.elementId);
      if (!gemeinsam.length) continue;
      const ob = obligoJeElement([best, ...andere.filter((r) => r.typ === 'rechnung' && r.bestellungId === best.id)], 'netto');
      const offen = summe(gemeinsam.filter((id, i, a) => a.indexOf(id) === i).map((id) => ob.get(id) ?? 0));
      if (offen > 0)
        warnungen.push(
          `Offene Bestellung ${best.belegNr} desselben Lieferanten (Rest-Obligo ${formatBetrag(offen)} CHF netto) – Rechnung mit der Bestellung verknüpfen, sonst wird doppelt gezählt`,
        );
    }
  }

  // K4: Budgetprüfung je Blatt (Warnung, keine Sperre) – nur wenn die Buchung den Verbrauch erhöht
  if (k.config && kontierungNeu && b.typ !== 'offerte' && fehler.length === 0) {
    // QA B5: «vorher» inkl. bisheriger Fassung des Belegs – Senkungen warnen nicht
    const vor = berechneKennzahlen(k.elemente, alt ? [...andere, alt] : andere, k.config, k.personal ?? []);
    const nach = berechneKennzahlen(k.elemente, [...andere, b], k.config, k.personal ?? []);
    for (const id of new Set(b.positionen.map((p) => p.elementId))) {
      const kv = vor.get(id);
      const kn = nach.get(id);
      if (!kv || !kn) continue;
      const vv = kv.obligo + kv.ist;
      const vn = kn.obligo + kn.ist;
      if (vn > kn.budget && vn > vv)
        warnungen.push(
          `Budget «${idx.byId.get(id)?.nummer ?? '?'}» überschritten: Obligo + Ist ${formatBetrag(vn)} von Budget ${formatBetrag(kn.budget)} CHF ${k.config.vergleichsbasis} (+${formatBetrag(vn - kn.budget)})`,
        );
    }
  }

  // Duplikate (Warnung): gleicher Lieferant (normalisiert) + gleiche Nr. + gleicher Typ, projektübergreifend
  const dup = findeDuplikate(b, k.alleBelege, k.lieferanten);
  for (const d of dup) warnungen.push(duplikatText(d));

  return { fehler, warnungen, hinweise };
}

/** Warntext für einen gefundenen Duplikat-Beleg (auch für die Frühwarnung im Formular). */
export function duplikatText(d: { projektNr: string; beleg: Beleg }): string {
  return `Möglicher Duplikat-Beleg: ${TYP_TEXT[d.beleg.typ]} ${d.beleg.belegNr} vom ${d.beleg.datum.split('-').reverse().join('.')} existiert bereits (Projekt ${d.projektNr})`;
}

export function findeDuplikate(
  b: Pick<Beleg, 'id' | 'typ' | 'lieferantId' | 'belegNr'>,
  alle: readonly { projektNr: string; beleg: Beleg }[],
  lieferanten: readonly Lieferant[],
): { projektNr: string; beleg: Beleg }[] {
  if (!b.belegNr.trim()) return [];
  const name = (id: string) => normalisiere(lieferanten.find((l) => l.id === id)?.name ?? id);
  const ln = name(b.lieferantId);
  const nr = normalisiereNr(b.belegNr);
  return alle.filter(
    (x) => x.beleg.id !== b.id && x.beleg.typ === b.typ && normalisiereNr(x.beleg.belegNr) === nr && name(x.beleg.lieferantId) === ln,
  );
}

/** Löschregeln: Bestellung mit Rechnungen bzw. verknüpfte Offerte erst nach Lösen der Verknüpfung. */
export function pruefeLoeschen(b: Beleg, belege: readonly Beleg[]): string | null {
  const rechnungen = belege.filter((x) => x.bestellungId === b.id);
  if (rechnungen.length) return `Bestellung hat verknüpfte Rechnungen (${rechnungen.length}) – zuerst Verknüpfung lösen`;
  const verweise = belege.filter((x) => x.offerteId === b.id);
  if (verweise.length) return `Offerte ist mit ${verweise.length} Beleg(en) verknüpft – zuerst Verknüpfung lösen`;
  return null;
}

/** Dateiname <JJJJ-MM-TT>_<Typ>_<Lieferant>_<Nr>.pdf, bereinigt, max. 120 Zeichen, Kollision → _2, _3 … */
export function dokumentName(datum: string, typ: BelegTyp, lieferant: string, nr: string, vorhanden: readonly string[] = []): string {
  const sauber = (s: string) =>
    s
      .normalize('NFC')
      .replace(/[/\\:*?"<>|]/g, '-')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^[-.]+|[-.]+$/g, '');
  let basis = `${datum}_${TYP_TEXT[typ]}_${sauber(lieferant) || 'Lieferant'}_${sauber(nr) || 'ohne-Nr'}`;
  if (basis.length > 116) basis = basis.slice(0, 116);
  const klein = new Set(vorhanden.map((v) => v.toLowerCase()));
  let name = `${basis}.pdf`;
  for (let i = 2; klein.has(name.toLowerCase()); i++) name = `${basis}_${i}.pdf`;
  return name;
}
