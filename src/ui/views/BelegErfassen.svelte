<script lang="ts">
  // Belegerfassung/-bearbeitung: links PDF-Vorschau, rechts Formular.
  // Vorschläge aus dem PDF sind gelb markiert («bitte prüfen») und müssen bestätigt werden (einzeln oder «Alle geprüft»).
  import { projektPfad } from '../navigation';
  import Seitenkopf from '../components/Seitenkopf.svelte';
  import PdfVorschau from '../components/PdfVorschau.svelte';
  import Icon from '../components/Icon.svelte';
  import { app, routeZuHash } from '../app.svelte';
  import type { ProjektDaten } from '../../storage/repository';
  import type { Beleg, BelegTyp, Lieferant, Waehrung } from '../../domain/types';
  import type { BelegFeld, BelegVorschlag } from '../../extract/types';
  import { baueIndex, neueId } from '../../domain/struktur';
  import {
    belegChf,
    betraegeAusBrutto,
    betraegeAusNetto,
    duplikatText,
    normalisiere,
    findeDuplikate,
    positionenNachAnteilen,
    positionenNachNetto,
    pruefeBeleg,
    TYP_TEXT,
  } from '../../domain/beleg';
  import {
    formatBetrag,
    formatDatum,
    formatKurs,
    formatProzentBp,
    heuteIso,
    parseBetrag,
    parseDatum,
    parseKurs,
    parseProzentBp,
    zeitstempel,
    summe,
  } from '../../domain/money';

  let {
    pd,
    belegId,
    bestellungVorgabe,
    elementVorgabe,
  }: { pd: ProjektDaten; belegId?: string; bestellungVorgabe?: string; elementVorgabe?: string } = $props();
  const pp = $derived({ ordner: pd.ordner, projektNr: pd.projekt.projektNr });

  const bestehend = $derived(belegId && belegId !== 'neu' ? pd.belege.belege.find((b) => b.id === belegId) : undefined);
  const idx = $derived(baueIndex(pd.projekt.elemente));
  const blaetter = $derived(idx.reihenfolge.filter((e) => idx.istBlatt(e.id)));
  const lieferanten = $derived(app.stand?.lieferanten.lieferanten ?? []);
  const saetze = $derived(app.config?.mwstSaetze ?? []);

  // ------------------------------------------------------------------ Formularzustand (Texte)
  let typ = $state<BelegTyp>('rechnung');
  let lieferantText = $state('');
  let belegNr = $state('');
  let datum = $state('');
  let faellig = $state('');
  let bezahlt = $state('');
  let waehrung = $state<Waehrung>('CHF');
  let kurs = $state('');
  let netto = $state('');
  let satzWahl = $state(''); // code oder 'frei'
  let satzFrei = $state('');
  let mwst = $state('');
  let brutto = $state('');
  let bemerkung = $state('');
  let offerteId = $state('');
  let bestellungId = $state('');
  let erledigt = $state(false);
  let splitModus = $state<'betrag' | 'anteil'>('betrag');
  /** QA 3a B5: Betrag/Kurs zum Zeitpunkt der letzten Split-Bearbeitung (null = nie bearbeitet). */
  let splitBasis = $state<string | null>(null);
  let zeilen = $state<{ elementId: string; wert: string }[]>([{ elementId: '', wert: '' }]);
  let letzteQuelle: 'netto' | 'brutto' = 'netto';
  let neuerLieferantId = neueId();
  let entwurfId = neueId();

  // PDF + Vorschläge
  let pdfDaten = $state<Uint8Array | null>(null);
  let pdfNeu = $state(false);
  let dateiname = $state('');
  let pruefen = $state(new Set<string>());
  let fundstellen = $state<Record<string, string>>({});
  let erkennung = $state<'' | 'laeuft' | 'ohneText' | 'ok' | 'fehler'>('');
  let neueIban = $state('');
  let neueUid = $state('');
  let gespeichert = $state(false);
  let fehlerAnzeigen = $state(false);
  let laeuft = $state(false);

  // ------------------------------------------------------------------ Initialisierung
  let initFuer = '';
  $effect(() => {
    const key = `${pd.ordner}|${belegId ?? 'neu'}`;
    if (key === initFuer) return;
    initFuer = key;
    leeren();
    const b = bestehend;
    if (b) fuellen(b);
    else vorbelegen();
  });

  /** 5b: neue Rechnung zu einer Bestellung bzw. auf ein Element (aus Strukturbaum/Bestellung aufgerufen). */
  function vorbelegen() {
    const best = bestellungVorgabe ? pd.belege.belege.find((x) => x.id === bestellungVorgabe && x.typ === 'bestellung') : undefined;
    if (best) {
      typ = 'rechnung';
      lieferantText = lieferanten.find((l) => l.id === best.lieferantId)?.name ?? '';
      waehrung = best.waehrung;
      if (best.kursMikro) kurs = formatKurs(best.kursMikro);
      setzeSatz(best.mwstSatzBp);
      bestellungId = best.id;
      zeilen = best.positionen.map((p) => ({ elementId: p.elementId, wert: '' }));
      if (best.offerteId) offerteId = best.offerteId;
    } else if (elementVorgabe && pd.projekt.elemente.some((e) => e.id === elementVorgabe)) {
      zeilen = [{ elementId: elementVorgabe, wert: '' }];
    }
  }

  function standardSatz(): string {
    return (saetze.find((s) => s.standard) ?? saetze[0])?.code ?? 'frei';
  }

  function leeren() {
    typ = 'rechnung';
    lieferantText = belegNr = faellig = bezahlt = kurs = netto = mwst = brutto = bemerkung = offerteId = bestellungId = satzFrei = '';
    datum = formatDatum(heuteIso());
    waehrung = 'CHF';
    satzWahl = standardSatz();
    erledigt = false;
    splitModus = 'betrag';
    splitBasis = null;
    zeilen = [{ elementId: '', wert: '' }];
    pdfDaten = null;
    pdfNeu = false;
    dateiname = '';
    pruefen = new Set();
    fundstellen = {};
    erkennung = '';
    neueIban = neueUid = '';
    gespeichert = false;
    fehlerAnzeigen = false;
    letzteQuelle = 'netto';
  }

  function satzText(bp: number) {
    return formatProzentBp(bp, 2).replace(/\s*%$/, '').replace(' ', '');
  }

  function setzeSatz(bp: number) {
    const s = saetze.find((x) => x.satzBp === bp);
    if (s) satzWahl = s.code;
    else {
      satzWahl = 'frei';
      satzFrei = satzText(bp);
    }
  }

  function fuellen(b: Beleg) {
    typ = b.typ;
    lieferantText = lieferanten.find((l) => l.id === b.lieferantId)?.name ?? '';
    belegNr = b.belegNr;
    datum = formatDatum(b.datum);
    faellig = formatDatum(b.faelligAm);
    bezahlt = formatDatum(b.bezahltAm);
    waehrung = b.waehrung;
    kurs = b.kursMikro ? formatKurs(b.kursMikro) : '';
    netto = formatBetrag(b.nettoRp);
    setzeSatz(b.mwstSatzBp);
    mwst = formatBetrag(b.mwstRp);
    brutto = formatBetrag(b.bruttoRp);
    bemerkung = b.bemerkung ?? '';
    offerteId = b.offerteId ?? '';
    bestellungId = b.bestellungId ?? '';
    erledigt = !!b.bestellungErledigt;
    splitModus = 'betrag';
    splitBasis = null;
    zeilen = b.positionen.map((p) => ({ elementId: p.elementId, wert: formatBetrag(p.nettoBwRp) }));
    if (b.dokument) {
      dateiname = b.dokument.replace(/^dokumente\//, '');
      app
        .liesDokument(pd.ordner, b.dokument)
        .then((d) => (pdfDaten = d))
        .catch(() => app.melde('fehler', `PDF «${b.dokument}» nicht gefunden`));
    }
  }

  // ------------------------------------------------------------------ abgeleitete Werte
  const satzBp = $derived(satzWahl === 'frei' ? parseProzentBp(satzFrei) : (saetze.find((s) => s.code === satzWahl)?.satzBp ?? null));
  const nettoRp = $derived(parseBetrag(netto));
  const mwstRp = $derived(parseBetrag(mwst));
  const bruttoRp = $derived(parseBetrag(brutto));
  const kursMikro = $derived(waehrung === 'EUR' ? parseKurs(kurs) : undefined);
  const lieferantTreffer = $derived(lieferanten.find((l) => normalisiere(l.name) === normalisiere(lieferantText)));
  const lieferantNeu = $derived(!lieferantTreffer && lieferantText.trim() !== '');

  const bestellungen = $derived(pd.belege.belege.filter((b) => b.typ === 'bestellung' && b.id !== belegId && (!lieferantTreffer || b.lieferantId === lieferantTreffer.id)));
  const offerten = $derived(pd.belege.belege.filter((b) => b.typ === 'offerte' && b.id !== belegId && (!lieferantTreffer || b.lieferantId === lieferantTreffer.id)));
  const bestellung = $derived(bestellungen.find((b) => b.id === bestellungId));
  /** E1: Rechnung mit Bestellung → nur Elemente der Bestellung wählbar */
  const waehlbar = $derived(bestellung ? blaetter.filter((e) => bestellung.positionen.some((p) => p.elementId === e.id)) : blaetter);

  // Beträge automatisch: Netto/Satz → MWST/Brutto bzw. Brutto/Satz → Netto/MWST
  function nettoGeaendert() {
    letzteQuelle = 'netto';
    rechne();
  }
  function bruttoGeaendert() {
    letzteQuelle = 'brutto';
    rechne();
  }
  function rechne() {
    if (satzBp === null) return;
    if (letzteQuelle === 'netto' && nettoRp !== null) {
      const r = betraegeAusNetto(nettoRp, satzBp);
      mwst = formatBetrag(r.mwstRp);
      brutto = formatBetrag(r.bruttoRp);
    } else if (letzteQuelle === 'brutto' && bruttoRp !== null) {
      const r = betraegeAusBrutto(bruttoRp, satzBp);
      netto = formatBetrag(r.nettoRp);
      mwst = formatBetrag(r.mwstRp);
    }
    if (zeilen.length === 1 && splitModus === 'betrag' && nettoRp !== null) zeilen[0]!.wert = formatBetrag(parseBetrag(netto) ?? 0);
  }
  function mwstGeaendert() {
    if (nettoRp !== null && mwstRp !== null) brutto = formatBetrag(nettoRp + mwstRp);
  }

  // Positionen
  const positionen = $derived.by(() => {
    if (nettoRp === null || bruttoRp === null || mwstRp === null) return { fehler: 'Beträge unvollständig', pos: [] as Beleg['positionen'] };
    if (waehrung === 'EUR' && !kursMikro) return { fehler: 'Kurs fehlt', pos: [] };
    if (zeilen.some((z) => !z.elementId)) return { fehler: 'Element wählen', pos: [] };
    const t = { nettoRp, bruttoRp, waehrung, kursMikro: kursMikro ?? undefined };
    try {
      if (zeilen.length === 1) return { fehler: '', pos: positionenNachNetto(t, [{ elementId: zeilen[0]!.elementId, nettoBwRp: nettoRp }]) };
      if (splitModus === 'anteil') {
        const bp = zeilen.map((z) => parseProzentBp(z.wert));
        if (bp.some((x) => x === null)) return { fehler: 'Anteil ungültig', pos: [] };
        return { fehler: '', pos: positionenNachAnteilen(t, zeilen.map((z, i) => ({ elementId: z.elementId, anteilBp: bp[i]! }))) };
      }
      const rp = zeilen.map((z) => parseBetrag(z.wert));
      if (rp.some((x) => x === null)) return { fehler: 'Betrag ungültig', pos: [] };
      return { fehler: '', pos: positionenNachNetto(t, zeilen.map((z, i) => ({ elementId: z.elementId, nettoBwRp: rp[i]! }))) };
    } catch (e) {
      return { fehler: (e as Error).message, pos: [] };
    }
  });

  const splitSumme = $derived.by(() => {
    if (zeilen.length === 1) return null;
    if (splitModus === 'anteil') return { ist: summe(zeilen.map((z) => parseProzentBp(z.wert) ?? 0)), soll: 10_000, art: 'anteil' as const };
    return { ist: summe(zeilen.map((z) => parseBetrag(z.wert) ?? 0)), soll: nettoRp ?? 0, art: 'betrag' as const };
  });

  const betragsSchluessel = $derived(`${nettoRp}|${kursMikro ?? ''}`);
  function splitBearbeitet() {
    splitBasis = betragsSchluessel;
  }
  const splitWarnung = $derived(
    zeilen.length > 1 && splitModus === 'anteil' && splitBasis !== null && splitBasis !== betragsSchluessel
      ? ['Betrag oder Kurs nach der Aufteilung geändert: Positionen nach Anteil wurden neu verteilt – bitte prüfen']
      : [],
  );

  function restZuweisen(i: number) {
    if (!splitSumme) return;
    splitBearbeitet();
    const andere = splitSumme.ist - (splitModus === 'anteil' ? (parseProzentBp(zeilen[i]!.wert) ?? 0) : (parseBetrag(zeilen[i]!.wert) ?? 0));
    const rest = splitSumme.soll - andere;
    zeilen[i]!.wert = splitModus === 'anteil' ? satzText(rest) : formatBetrag(rest);
  }

  function zeileHinzu() {
    zeilen = [...zeilen, { elementId: '', wert: '' }];
    splitBearbeitet();
    if (zeilen.length === 2 && splitModus === 'betrag' && !zeilen[0]!.wert && nettoRp !== null) zeilen[0]!.wert = formatBetrag(nettoRp);
  }

  // ------------------------------------------------------------------ Beleg zusammensetzen + prüfen
  const neuerLieferant = $derived<Lieferant | undefined>(
    lieferantNeu
      ? {
          id: neuerLieferantId,
          name: lieferantText.trim(),
          ...(neueUid ? { uid: neueUid } : {}),
          ...(neueIban ? { ibans: [neueIban] } : {}),
          stichworte: [lieferantText.trim()],
        }
      : undefined,
  );
  const eingabeFehler = $derived.by(() => {
    const f: string[] = [];
    if (!lieferantText.trim()) f.push('Lieferant fehlt');
    if (!parseDatum(datum)) f.push('Belegdatum ungültig (TT.MM.JJJJ)');
    if (faellig.trim() && !parseDatum(faellig)) f.push('Fälligkeitsdatum ungültig');
    if (bezahlt.trim() && !parseDatum(bezahlt)) f.push('Bezahlt-Datum ungültig');
    if (nettoRp === null) f.push('Netto ungültig');
    if (mwstRp === null) f.push('MWST-Betrag ungültig');
    if (bruttoRp === null) f.push('Brutto ungültig');
    if (satzBp === null) f.push('MWST-Satz ungültig');
    if (waehrung === 'EUR' && !kursMikro) f.push('Kurs EUR→CHF ungültig (max. 6 Nachkommastellen)');
    if (positionen.fehler && !f.length) f.push(`Kontierung: ${positionen.fehler}`);
    return f;
  });

  const entwurf = $derived.by((): Beleg | null => {
    if (eingabeFehler.length) return null;
    const jetzt = zeitstempel();
    const b: Beleg = {
      id: bestehend?.id ?? entwurfId,
      typ,
      lieferantId: lieferantTreffer?.id ?? neuerLieferantId,
      belegNr: belegNr.trim(),
      datum: parseDatum(datum)!,
      waehrung,
      nettoRp: nettoRp!,
      mwstSatzBp: satzBp!,
      mwstRp: mwstRp!,
      bruttoRp: bruttoRp!,
      positionen: positionen.pos,
      offerteId: offerteId || null,
      bestellungId: typ === 'rechnung' && bestellungId ? bestellungId : null,
      bestellungErledigt: typ === 'bestellung' ? erledigt : false,
      bemerkung: bemerkung.trim(),
      dokument: bestehend?.dokument ?? null,
      erfasst: bestehend?.erfasst ?? jetzt,
      geaendert: jetzt,
    };
    if (faellig.trim()) b.faelligAm = parseDatum(faellig)!;
    if (typ === 'rechnung' && bezahlt.trim()) b.bezahltAm = parseDatum(bezahlt)!;
    if (waehrung === 'EUR') b.kursMikro = kursMikro!;
    if (bestehend?.testdaten) b.testdaten = true;
    return b;
  });
  const pruefung = $derived.by(() => {
    if (!entwurf) return { fehler: [], warnungen: [], hinweise: [] };
    return pruefeBeleg(entwurf, {
      elemente: pd.projekt.elemente,
      belege: pd.belege.belege,
      alleBelege: app.alleBelege(),
      lieferanten: neuerLieferant ? [...lieferanten, neuerLieferant] : lieferanten,
      config: app.config ?? undefined,
      personal: pd.personal.buchungen,
    });
  });
  // Frühwarnung: sobald Lieferant + Nr. bekannt sind, nicht erst mit vollständigem Entwurf
  const duplikat = $derived(
    lieferantText.trim() && belegNr.trim()
      ? findeDuplikate(
          { id: bestehend?.id ?? entwurfId, typ, lieferantId: lieferantTreffer?.id ?? neuerLieferantId, belegNr },
          app.alleBelege(),
          neuerLieferant ? [...lieferanten, neuerLieferant] : lieferanten,
        ).map(duplikatText)
      : [],
  );
  const andereWarnungen = $derived(pruefung.warnungen.filter((w) => !w.startsWith('Möglicher Duplikat')));
  let warnHinweis = $state(false);
  const speicherbar = $derived(!!entwurf && pruefung.fehler.length === 0 && pruefen.size === 0);

  // ------------------------------------------------------------------ PDF + Erkennung
  async function pdfGewaehlt(f: File) {
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') return app.melde('fehler', 'Bitte eine PDF-Datei wählen');
    const d = new Uint8Array(await f.arrayBuffer());
    pdfDaten = d;
    pdfNeu = true;
    dateiname = f.name;
    if (bestehend) return; // bei bestehenden Belegen nur anhängen, keine Vorschläge
    erkennung = 'laeuft';
    try {
      const { PdfJsRegexExtractor } = await import('../../extract/pdfjs-extractor');
      const r = await new PdfJsRegexExtractor().extrahiere(d.slice().buffer, { lieferanten, mwstSaetzeBp: (app.config?.mwstSaetze ?? []).map((x) => x.satzBp) });
      if (r.ohneText) {
        erkennung = 'ohneText';
        return;
      }
      uebernimm(r.vorschlaege);
      erkennung = 'ok';
    } catch (e) {
      erkennung = 'fehler';
      app.melde('fehler', `Texterkennung nicht möglich: ${(e as Error).message}`);
    }
  }

  function markiere(feld: string, v: BelegVorschlag) {
    pruefen.add(feld);
    pruefen = new Set(pruefen);
    if (v.fundstelle) fundstellen = { ...fundstellen, [feld]: `${v.quelle === 'lieferant' ? 'bekannter Lieferant' : 'gefunden'}: «${v.fundstelle}»` };
  }

  function uebernimm(vs: BelegVorschlag[]) {
    const get = (f: BelegFeld) => vs.find((v) => v.feld === f);
    let v: BelegVorschlag | undefined;
    if ((v = get('typ'))) {
      typ = v.wert as BelegTyp;
      markiere('typ', v);
    }
    if ((v = get('lieferantId'))) {
      const l = lieferanten.find((x) => x.id === v!.wert);
      if (l) {
        lieferantText = l.name;
        markiere('lieferant', v);
      }
    } else if ((v = get('lieferantName'))) {
      lieferantText = String(v.wert);
      markiere('lieferant', v);
    }
    if ((v = get('iban'))) neueIban = String(v.wert);
    if ((v = get('uid'))) neueUid = String(v.wert);
    if ((v = get('belegNr'))) {
      belegNr = String(v.wert);
      markiere('belegNr', v);
    }
    if ((v = get('datum'))) {
      datum = formatDatum(String(v.wert));
      markiere('datum', v);
    }
    if ((v = get('faelligAm'))) {
      faellig = formatDatum(String(v.wert));
      markiere('faellig', v);
    }
    if ((v = get('waehrung'))) {
      waehrung = v.wert as Waehrung;
      markiere('waehrung', v);
    }
    if ((v = get('mwstSatzBp'))) {
      setzeSatz(Number(v.wert));
      markiere('satz', v);
    }
    if ((v = get('nettoRp'))) {
      netto = formatBetrag(Number(v.wert));
      markiere('netto', v);
    }
    if ((v = get('mwstRp'))) {
      mwst = formatBetrag(Number(v.wert));
      markiere('mwst', v);
    }
    if ((v = get('bruttoRp'))) {
      brutto = formatBetrag(Number(v.wert));
      markiere('brutto', v);
    }
    if (nettoRp !== null && zeilen.length === 1) zeilen[0]!.wert = formatBetrag(nettoRp);
    lieferantGewaehlt();
  }

  /** Zuletzt verwendetes Element des Lieferanten vorschlagen */
  function lieferantGewaehlt() {
    const l = lieferantTreffer;
    const eid = l?.letztesElement?.[pd.projekt.projektNr];
    if (eid && zeilen.length === 1 && !zeilen[0]!.elementId && idx.byId.has(eid) && idx.istBlatt(eid)) {
      zeilen[0]!.elementId = eid;
      pruefen.add('element');
      pruefen = new Set(pruefen);
      fundstellen = { ...fundstellen, element: `zuletzt verwendet für ${l!.name}` };
    }
  }

  function bestaetige(feld: string) {
    pruefen.delete(feld);
    pruefen = new Set(pruefen);
  }

  function bestellungGewaehlt() {
    const b = bestellung;
    if (!b) return;
    // E1: Kontierung aus der Bestellung übernehmen
    if (b.positionen.length === 1) zeilen = [{ elementId: b.positionen[0]!.elementId, wert: nettoRp !== null ? formatBetrag(nettoRp) : '' }];
    else if (!zeilen.every((z) => b.positionen.some((p) => p.elementId === z.elementId)))
      zeilen = b.positionen.map((p) => ({ elementId: p.elementId, wert: '' }));
    if (b.offerteId && !offerteId) offerteId = b.offerteId;
  }

  // ------------------------------------------------------------------ Speichern / Löschen
  // Entscheid G1: Warnungen müssen einmal bestätigt werden (zweiter Klick); Protokoll hält sie fest
  const alleWarnungen = $derived([...duplikat, ...andereWarnungen, ...splitWarnung]);
  let warnBestaetigt = $state('');
  const warnOffen = $derived(alleWarnungen.length > 0 && JSON.stringify(alleWarnungen) !== warnBestaetigt);

  async function speichern(weiter: boolean) {
    fehlerAnzeigen = true;
    if (!speicherbar || !entwurf) return;
    if (warnOffen) {
      warnBestaetigt = JSON.stringify(alleWarnungen);
      warnHinweis = true;
      return;
    }
    warnHinweis = false;
    laeuft = true;
    const r = await app.belegSpeichern(pd.ordner, entwurf, {
      ...(pdfNeu && pdfDaten ? { pdf: pdfDaten } : {}),
      ...(neuerLieferant ? { neuerLieferant } : {}),
      ...(alleWarnungen.length ? { bestaetigteWarnungen: alleWarnungen } : {}),
    });
    laeuft = false;
    if (!r) return;
    gespeichert = true;
    neuerLieferantId = neueId();
    entwurfId = neueId();
    if (weiter) {
      initFuer = '';
      app.gehe({ seite: 'projekt', ordner: pd.ordner, ansicht: 'belege', beleg: 'neu' });
      leeren();
    } else app.gehe({ seite: 'projekt', ordner: pd.ordner, ansicht: 'belege' });
  }

  async function loeschen() {
    if (!bestehend || !confirm(
          `${TYP_TEXT[bestehend.typ]} ${bestehend.belegNr} löschen? Der Vorgang wird im Änderungsprotokoll festgehalten.` +
            (bestehend.dokument ? `\n\nDas PDF (${bestehend.dokument}) bleibt im Datenordner erhalten und kann dort bei Bedarf manuell gelöscht werden.` : ''),
        )) return;
    if (await app.belegLoeschen(pd.ordner, bestehend.id)) app.gehe({ seite: 'projekt', ordner: pd.ordner, ansicht: 'belege' });
  }

  function tasten(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      void speichern(!bestehend);
    }
  }

  const chf = $derived(entwurf ? belegChf(entwurf) : null);
  /** QA B7: sprechende Namen für die Bestätigungsknöpfe (Screenreader) */
  const FELD_NAME: Record<string, string> = {
    typ: 'Belegtyp', lieferantId: 'Lieferant', lieferantName: 'Lieferant', belegNr: 'Beleg-Nr.', datum: 'Belegdatum', faelligAm: 'Fällig am',
    waehrung: 'Währung', mwstSatzBp: 'MWST-Satz', nettoRp: 'Netto', mwstRp: 'MWST', bruttoRp: 'Brutto', element: 'Element', iban: 'IBAN', uid: 'UID',
  };
  const TYPEN = ['offerte', 'bestellung', 'rechnung'] as const;
  function typTaste(e: KeyboardEvent) {
    const i = TYPEN.indexOf(typ);
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    typ = TYPEN[(i + d + TYPEN.length) % TYPEN.length]!;
    (e.currentTarget as HTMLElement).querySelector<HTMLElement>(`[data-typ="${typ}"]`)?.focus();
  }
  const vergleich = $derived(app.config?.vergleichsbasis ?? 'netto');
</script>

<svelte:window onkeydown={tasten} />

{#snippet marke(feld: string)}
  {#if pruefen.has(feld)}
    <button type="button" class="ok-knopf" onclick={() => bestaetige(feld)} aria-label="Vorschlag {FELD_NAME[feld] ?? feld} bestätigen" title="Vorschlag bestätigen">
      <Icon name="check" size={14} />
    </button>
  {/if}
{/snippet}
{#snippet info(feld: string)}
  {#if pruefen.has(feld)}<span class="pruef-text" title={fundstellen[feld] ?? ''}><Icon name="alert" size={11} /> bitte prüfen{fundstellen[feld] ? ` · ${fundstellen[feld]}` : ''}</span>{/if}
{/snippet}

<Seitenkopf
  pfad={projektPfad(pp, 'kosten', { text: 'Belege', href: routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'belege' }) })}
  titel={bestehend ? `${TYP_TEXT[bestehend.typ]} ${bestehend.belegNr}` : 'Beleg erfassen'}
  testdaten={bestehend?.testdaten}
>
  {#snippet aktionen()}
    <button class="btn" onclick={() => app.gehe({ seite: 'projekt', ordner: pd.ordner, ansicht: 'belege' })}>Zur Liste</button>
    {#if bestehend?.typ === 'bestellung' && !bestehend.bestellungErledigt}
      <a class="btn btn-primary" href={routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'belege', beleg: 'neu', bestellung: bestehend.id })}>
        <Icon name="plus" /> Rechnung zu dieser Bestellung
      </a>
    {/if}
    {#if bestehend}<button class="btn btn-danger" onclick={loeschen}><Icon name="trash" /> Löschen</button>{/if}
  {/snippet}
</Seitenkopf>

{#if duplikat.length}
  <div class="banner banner-warn duplikat" role="alert">
    <Icon name="alert" size={20} />
    <div>{#each duplikat as d}<div><strong>{d}</strong></div>{/each}<div class="hinweis">Speichern ist trotzdem möglich.</div></div>
  </div>
{/if}

<div class="geteilt">
  <div class="links">
    <PdfVorschau
      daten={pdfDaten}
      {dateiname}
      ondatei={pdfGewaehlt}
      hinweis={bestehend ? 'PDF an diesen Beleg anhängen' : 'Text wird lokal ausgelesen und als Vorschlag eingetragen. Ohne PDF: Formular direkt ausfüllen.'}
    />
  </div>

  <form class="karte formular" onsubmit={(e) => (e.preventDefault(), speichern(!bestehend))}>
    <div class="kopfzeile">
      <div class="typwahl" role="radiogroup" aria-label="Belegtyp" tabindex="-1" onkeydown={typTaste}>
        {#each TYPEN as t (t)}
          <button type="button" role="radio" data-typ={t} aria-checked={typ === t} tabindex={typ === t ? 0 : -1} class:aktiv={typ === t} onclick={() => (typ = t)}>{TYP_TEXT[t]}</button>
        {/each}
      </div>
      {@render marke('typ')}
      <span class="flex"></span>
      {#if erkennung === 'laeuft'}<span class="hinweis">Text wird ausgelesen …</span>{/if}
      {#if erkennung === 'ohneText'}<span class="pille pille-warn">Kein Text im PDF (Scan) – bitte manuell erfassen</span>{/if}
      {#if pruefen.size}
        <span class="pille pille-test">{pruefen.size} Vorschläge zu prüfen</span>
        <button type="button" class="btn btn-sm" onclick={() => (pruefen = new Set())}><Icon name="check" size={14} /> Alle geprüft</button>
      {/if}
    </div>

    <div class="raster">
      <div class="feld breit2" class:pruefen={pruefen.has('lieferant')}>
        <label for="bf-lief">Lieferant *</label>
        <div class="mit-knopf">
          <input id="bf-lief" list="bf-lieferanten" bind:value={lieferantText} onchange={() => lieferantGewaehlt()} autocomplete="off" />
          {@render marke('lieferant')}
        </div>
        <datalist id="bf-lieferanten">{#each lieferanten as l (l.id)}<option value={l.name}></option>{/each}</datalist>
        {@render info('lieferant')}
        {#if lieferantNeu}<span class="hinweis"><span class="pille pille-freigegeben">neu</span> wird beim Speichern angelegt{neueIban ? ` (IBAN ${neueIban})` : ''}</span>{/if}
      </div>
      <div class="feld" class:pruefen={pruefen.has('belegNr')}>
        <label for="bf-nr">Beleg-Nr. *</label>
        <div class="mit-knopf"><input id="bf-nr" bind:value={belegNr} />{@render marke('belegNr')}</div>
        {@render info('belegNr')}
      </div>

      <div class="feld" class:pruefen={pruefen.has('datum')}>
        <label for="bf-datum">Belegdatum *</label>
        <div class="mit-knopf"><input id="bf-datum" bind:value={datum} placeholder="TT.MM.JJJJ" aria-invalid={fehlerAnzeigen && !parseDatum(datum)} />{@render marke('datum')}</div>
        {@render info('datum')}
      </div>
      <div class="feld" class:pruefen={pruefen.has('faellig')}>
        <label for="bf-faellig">Fällig am</label>
        <div class="mit-knopf"><input id="bf-faellig" bind:value={faellig} placeholder="TT.MM.JJJJ" />{@render marke('faellig')}</div>
        {@render info('faellig')}
      </div>
      {#if typ === 'rechnung'}
        <div class="feld">
          <label for="bf-bezahlt">Bezahlt am</label>
          <input id="bf-bezahlt" bind:value={bezahlt} placeholder="TT.MM.JJJJ" />
        </div>
      {:else}
        <div></div>
      {/if}

      <div class="feld" class:pruefen={pruefen.has('waehrung')}>
        <label for="bf-wae">Währung</label>
        <div class="mit-knopf">
          <select id="bf-wae" bind:value={waehrung}><option>CHF</option><option>EUR</option></select>
          {@render marke('waehrung')}
        </div>
      </div>
      {#if waehrung === 'EUR'}
        <div class="feld">
          <label for="bf-kurs">Kurs EUR→CHF *</label>
          <input id="bf-kurs" class="num" bind:value={kurs} placeholder="0.952300" aria-invalid={fehlerAnzeigen && !kursMikro} />
          <span class="hinweis">CHF je 1 EUR, manuell</span>
        </div>
      {:else}
        <div></div>
      {/if}
      <div class="feld" class:pruefen={pruefen.has('satz')}>
        <label for="bf-satz">MWST-Satz</label>
        <div class="mit-knopf">
          <select id="bf-satz" bind:value={satzWahl} onchange={rechne}>
            {#each saetze as s (s.code)}<option value={s.code}>{satzText(s.satzBp)} % {s.bezeichnung}</option>{/each}
            <option value="frei">anderer Satz …</option>
          </select>
          {@render marke('satz')}
        </div>
        {#if satzWahl === 'frei'}<input class="num" bind:value={satzFrei} oninput={rechne} placeholder="z. B. 19.00" aria-label="MWST-Satz in Prozent" />{/if}
      </div>

      <div class="feld" class:pruefen={pruefen.has('netto')}>
        <label for="bf-netto">Netto {waehrung} *</label>
        <div class="mit-knopf"><input id="bf-netto" class="num" bind:value={netto} oninput={nettoGeaendert} inputmode="decimal" aria-invalid={fehlerAnzeigen && nettoRp === null} />{@render marke('netto')}</div>
        {@render info('netto')}
      </div>
      <div class="feld" class:pruefen={pruefen.has('mwst')}>
        <label for="bf-mwst">MWST {waehrung}</label>
        <div class="mit-knopf"><input id="bf-mwst" class="num" bind:value={mwst} oninput={mwstGeaendert} inputmode="decimal" />{@render marke('mwst')}</div>
        {@render info('mwst')}
      </div>
      <div class="feld" class:pruefen={pruefen.has('brutto')}>
        <label for="bf-brutto">Brutto {waehrung} *</label>
        <div class="mit-knopf"><input id="bf-brutto" class="num" bind:value={brutto} oninput={bruttoGeaendert} inputmode="decimal" />{@render marke('brutto')}</div>
        {@render info('brutto')}
      </div>

      {#if typ === 'rechnung'}
        <div class="feld">
          <label for="bf-best">Bestellung verknüpfen</label>
          <select id="bf-best" bind:value={bestellungId} onchange={bestellungGewaehlt}>
            <option value="">– keine –</option>
            {#each bestellungen as b (b.id)}<option value={b.id}>{b.belegNr} · {formatBetrag(b.nettoRp)} {b.waehrung}{b.bestellungErledigt ? ' (erledigt)' : ''}</option>{/each}
          </select>
        </div>
      {/if}
      {#if typ !== 'offerte'}
        <div class="feld">
          <label for="bf-off">Offerte verknüpfen</label>
          <select id="bf-off" bind:value={offerteId}>
            <option value="">– keine –</option>
            {#each offerten as b (b.id)}<option value={b.id}>{b.belegNr} · {formatBetrag(b.nettoRp)} {b.waehrung}</option>{/each}
          </select>
        </div>
      {/if}
      {#if typ === 'bestellung'}
        <label class="check feld"><span class="label">Bestellung</span><span><input type="checkbox" bind:checked={erledigt} /> erledigt (Rest-Obligo = 0)</span></label>
      {/if}
    </div>

    <section class="split">
      <div class="split-kopf">
        <h3>Kontierung{zeilen.length > 1 ? ' / Split' : ''}</h3>
        {#if bestellung}<span class="hinweis">nur Elemente der Bestellung {bestellung.belegNr} wählbar</span>{/if}
        <span class="flex"></span>
        {#if zeilen.length > 1}
          <select bind:value={splitModus} onchange={splitBearbeitet} aria-label="Split-Art" class="klein">
            <option value="betrag">nach Netto-Betrag</option>
            <option value="anteil">nach Anteil %</option>
          </select>
        {/if}
        <button type="button" class="btn btn-sm" onclick={zeileHinzu}><Icon name="plus" size={14} /> Position</button>
      </div>
      <table class="daten">
        <thead>
          <tr>
            <th>Element</th>
            {#if zeilen.length > 1}<th class="num">{splitModus === 'anteil' ? 'Anteil %' : `Netto ${waehrung}`}</th>{/if}
            <th class="num">Netto CHF</th>
            <th class="num">Brutto CHF</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {#each zeilen as z, i (i)}
            {@const p = positionen.pos[i]}
            <tr class:pruefen={i === 0 && pruefen.has('element')}>
              <td>
                <div class="mit-knopf">
                  <select bind:value={z.elementId} aria-label="Element Position {i + 1}" class="element">
                    <option value="">– Blattelement wählen –</option>
                    {#each waehlbar as e (e.id)}<option value={e.id}>{e.nummer} · {e.bezeichnung}</option>{/each}
                  </select>
                  {#if i === 0}{@render marke('element')}{/if}
                </div>
                {#if i === 0}{@render info('element')}{/if}
              </td>
              {#if zeilen.length > 1}
                <td class="num">
                  <div class="mit-knopf">
                    <input class="num wert" bind:value={z.wert} oninput={splitBearbeitet} aria-label="Wert Position {i + 1}" inputmode="decimal" />
                    <button type="button" class="btn btn-sm" onclick={() => restZuweisen(i)} title="Rest dieser Position zuweisen">Rest</button>
                  </div>
                </td>
              {/if}
              <td class="num">{p ? formatBetrag(p.nettoChfRp) : '–'}</td>
              <td class="num">{p ? formatBetrag(p.bruttoChfRp) : '–'}</td>
              <td>
                {#if zeilen.length > 1}
                  <button type="button" class="btn btn-sm" onclick={() => (zeilen = zeilen.filter((_, j) => j !== i))} aria-label="Position {i + 1} entfernen"><Icon name="x" size={12} /></button>
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
        <tfoot>
          <tr>
            <td>Summe {#if splitSumme}<span class="hinweis">{splitModus === 'anteil' ? `${satzText(splitSumme.ist)} % von 100.00 %` : `${formatBetrag(splitSumme.ist)} von ${formatBetrag(splitSumme.soll)} ${waehrung}`}</span>{/if}</td>
            {#if zeilen.length > 1}<td></td>{/if}
            <td class="num">{chf ? formatBetrag(chf.nettoChfRp) : '–'}</td>
            <td class="num">{chf ? formatBetrag(chf.bruttoChfRp) : '–'}</td>
            <td></td>
          </tr>
        </tfoot>
      </table>
      {#if !positionen.fehler && positionen.pos.length}
        <p class="ok-text"><Icon name="check" size={14} /> Summe Positionen = Beleg (netto und brutto CHF). Budgetvergleich: {vergleich}.</p>
      {/if}
    </section>

    <div class="feld">
      <label for="bf-bem">Bemerkung</label>
      <input id="bf-bem" bind:value={bemerkung} placeholder="optional" />
    </div>

    {#if (fehlerAnzeigen && (eingabeFehler.length || pruefung.fehler.length)) || pruefung.fehler.length || andereWarnungen.length || splitWarnung.length || pruefung.hinweise.length}
      <div class="meldungen">
        {#each fehlerAnzeigen ? eingabeFehler : [] as f}<p class="fehlertext" role="alert">✕ {f}</p>{/each}
        {#each pruefung.fehler as f}<p class="fehlertext" role="alert">✕ {f}</p>{/each}
        {#each [...andereWarnungen, ...splitWarnung] as w}<p class="warntext">⚠ {w}</p>{/each}
        {#each pruefung.hinweise as h}<p class="hinweis">ℹ {h}</p>{/each}
      </div>
    {/if}
    {#if fehlerAnzeigen && pruefen.size}<p class="fehlertext" role="alert">✕ {pruefen.size} Vorschlag/Vorschläge noch nicht bestätigt</p>{/if}
    {#if warnHinweis && !warnOffen && alleWarnungen.length}
      <p class="warntext bestaetigen" role="alert">
        ⚠ {alleWarnungen.length} Warnung(en) oben prüfen. Nochmals «Speichern» bestätigt sie; die Bestätigung wird im Änderungsprotokoll festgehalten.
      </p>
    {/if}

    <div class="fuss">
      <span class="hinweis">Ctrl+Enter = speichern</span>
      <span class="flex"></span>
      {#if !bestehend}
        <button type="button" class="btn" disabled={laeuft} onclick={() => speichern(false)}>Speichern</button>
        <button type="submit" class="btn btn-primary" disabled={laeuft}>Speichern & nächster Beleg</button>
      {:else}
        <button type="submit" class="btn btn-primary" disabled={laeuft || gespeichert}>Änderungen speichern</button>
      {/if}
    </div>
  </form>
</div>

<style>
  .duplikat {
    margin-bottom: var(--sp-4);
  }
  .geteilt {
    display: grid;
    grid-template-columns: minmax(380px, 5fr) minmax(0, 6fr);
    gap: var(--sp-4);
    align-items: start;
  }
  .links {
    position: sticky;
    top: 0;
    height: calc(100vh - var(--h-header) - 130px);
    min-height: 480px;
  }
  .formular {
    min-width: 0;
    padding: var(--sp-4);
    display: flex;
    flex-direction: column;
    gap: var(--sp-4);
  }
  .kopfzeile {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
    flex-wrap: wrap;
  }
  .flex {
    flex: 1;
  }
  .typwahl {
    display: inline-flex;
    border: 1px solid var(--c-border-strong);
    border-radius: var(--r-md);
    overflow: hidden;
  }
  .typwahl button {
    border: 0;
    background: #fff;
    padding: 6px 14px;
    font: inherit;
    cursor: pointer;
    border-right: 1px solid var(--c-border);
  }
  .typwahl button:last-child {
    border-right: 0;
  }
  .typwahl button.aktiv {
    background: var(--c-primary);
    color: #fff;
    font-weight: 600;
  }
  .raster {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--sp-3);
  }
  .breit2 {
    grid-column: span 2;
  }
  .feld.pruefen {
    background: var(--c-check-bg);
    border-radius: var(--r-md);
    padding: 6px;
    margin: -6px;
    outline: 1px solid var(--c-check-border);
  }
  .mit-knopf {
    display: flex;
    gap: 4px;
    align-items: center;
  }
  .mit-knopf > input,
  .mit-knopf > select {
    flex: 1;
    min-width: 0;
  }
  .ok-knopf {
    width: 30px;
    height: 30px;
    flex: none;
    border: 1px solid var(--c-check-border);
    background: #fff;
    color: var(--c-check-border);
    border-radius: var(--r-md);
    cursor: pointer;
    display: grid;
    place-items: center;
  }
  .ok-knopf:hover {
    background: var(--c-check-border);
    color: #fff;
  }
  .pruef-text {
    font-size: var(--fs-xs);
    color: var(--c-check-text);
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .check {
    justify-content: flex-end;
  }
  .label {
    font-size: var(--fs-sm);
    color: var(--c-text-muted);
    font-weight: 600;
  }
  .split {
    border-top: 1px solid var(--c-border);
    padding-top: var(--sp-3);
  }
  .split-kopf {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
    margin-bottom: var(--sp-2);
  }
  h3 {
    font-size: var(--fs-md);
  }
  .klein {
    height: 28px;
    font-size: var(--fs-sm);
  }
  .element {
    width: 100%;
    height: 30px;
  }
  .wert {
    width: 110px;
    height: 30px;
  }
  tr.pruefen td {
    background: var(--c-check-bg);
  }
  tfoot td {
    font-weight: 700;
    padding: var(--sp-2);
  }
  .ok-text {
    color: var(--c-ok-text);
    font-size: var(--fs-sm);
    display: flex;
    gap: 4px;
    align-items: center;
    margin: var(--sp-2) 0 0;
  }
  .meldungen p {
    margin: 2px 0;
  }
  .warntext {
    color: var(--c-warn-text);
    font-size: var(--fs-sm);
  }
  .fuss {
    display: flex;
    gap: var(--sp-2);
    align-items: center;
    border-top: 1px solid var(--c-border);
    padding-top: var(--sp-3);
  }
</style>
