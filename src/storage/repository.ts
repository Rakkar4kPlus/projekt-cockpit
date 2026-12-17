/**
 * Fachliches Lesen/Schreiben im Datenordner (Ordnerstruktur gemäss 01-datenmodell.md §2).
 */
import { Datenordner, BACKUP_ORDNER, protokollJson } from './datenordner';
import type { ZipPruefung } from './zipcore';

/** Zwischenablage für den ZIP-Import (wird nach dem Import entfernt, nie exportiert). */
export const IMPORT_STAGING = '.import-staging';
import { migriereStatus, validiereStruktur } from '../domain/struktur';
import { STANDARD_VORLAGE, ordnerName } from '../domain/vorlage';
import { zeitstempel } from '../domain/money';
import { bereinigeFeiertage } from '../domain/feiertage';
import { istPlanungVorlage, pruefePlanungVorlage, type PlanungVorlage } from '../domain/planungVorlage';
import { bereinigeDokVorlage, istDokVorlage, type DokVorlage } from '../domain/dokumentVorlage';
import { ladeCqDatei } from '../domain/dokumente';
import { ladeRisikoDatei } from '../domain/risiken';
import { ladeSitzungDatei, pruefeArten } from '../domain/sitzungen';
import {
  STANDARD_CONFIG,
  type Belege,
  type Config,
  type CqDokumente,
  type Lieferanten,
  type Personalkosten,
  type Personen,
  type Planung,
  type Projekt,
  type Protokoll,
  type Risiken,
  type Sitzungen,
  type ProtokollEintrag,
  type Vorlage,
} from '../domain/types';

export const PFAD = {
  config: 'config.json',
  lieferanten: 'lieferanten.json',
  personen: 'personen.json',
  stammProtokoll: 'protokoll-stammdaten.json',
  vorlagen: 'vorlagen',
  projekte: 'projekte',
  projekt: (o: string) => `projekte/${o}/projekt.json`,
  belege: (o: string) => `projekte/${o}/belege.json`,
  protokoll: (o: string) => `projekte/${o}/protokoll.json`,
  personal: (o: string) => `projekte/${o}/personalkosten.json`,
  planung: (o: string) => `projekte/${o}/planung.json`,
  /** Modul 3: C&Q-Dokumente (nicht zu verwechseln mit dem PDF-Ordner dokumente/) */
  cq: (o: string) => `projekte/${o}/dokumente.json`,
  dokumente: (o: string) => `projekte/${o}/dokumente`,
  /** Modul 4: Risikoregister */
  risiken: (o: string) => `projekte/${o}/risiken.json`,
  /** Modul 6: Sitzungen */
  sitzungen: (o: string) => `projekte/${o}/sitzungen.json`,
} as const;

export interface ProjektDaten {
  /** Ordnername unter projekte/ */
  ordner: string;
  projekt: Projekt;
  belege: Belege;
  /** Personalkosten (Phase 3b); leer, wenn Datei fehlt */
  personal: Personalkosten;
  /** Planung (Modul 2); leer, wenn Datei fehlt */
  planung: Planung;
  /** C&Q-Dokumente (Modul 3); leer, wenn Datei fehlt */
  cq: CqDokumente;
  /** Strukturfehler in dokumente.json: Modul 3 ist dann schreibgeschützt (QA B3) */
  cqFehler?: string;
  /** Risikoregister (Modul 4); leer, wenn Datei fehlt */
  risiken: Risiken;
  /** Strukturfehler in risiken.json: Modul 4 schreibgeschützt */
  risikenFehler?: string;
  /** Sitzungen (Modul 6); leer, wenn Datei fehlt */
  sitzungen: Sitzungen;
  /** Strukturfehler in sitzungen.json: Modul 6 schreibgeschützt */
  sitzungenFehler?: string;
}

export interface Gesamtstand {
  config: Config;
  lieferanten: Lieferanten;
  personen: Personen;
  vorlagen: Vorlage[];
  /** eigene Planungsvorlagen (vorlagen/planung-*.json, typ = planung) */
  planungVorlagen: PlanungVorlage[];
  /** eigene Dokumentvorlagen (vorlagen/dokumente-*.json, typ = dokumente; nur lokal, T1) */
  dokVorlagen: DokVorlage[];
  projekte: ProjektDaten[];
  warnungen: string[];
}

export type OrdnerStatus = 'leer' | 'initialisiert' | 'fremd';

function pruefeVersion(d: { schemaVersion?: unknown }, pfad: string): void {
  if (d.schemaVersion !== 1)
    throw new Error(`«${pfad}»: Schema-Version ${String(d.schemaVersion)} wird nicht unterstützt`);
}

export class Repository {
  constructor(public readonly ordner: Datenordner) {}

  async status(): Promise<OrdnerStatus> {
    if (await this.ordner.existiert(PFAD.config)) return 'initialisiert';
    return (await this.ordner.istLeer()) ? 'leer' : 'fremd';
  }

  /** Legt fehlende Grunddateien an (bestehende werden nie überschrieben). */
  async initialisieren(): Promise<void> {
    if (!(await this.ordner.existiert(PFAD.config))) await this.ordner.schreibeJson(PFAD.config, STANDARD_CONFIG);
    if (!(await this.ordner.existiert(PFAD.lieferanten)))
      await this.ordner.schreibeJson(PFAD.lieferanten, { schemaVersion: 1, lieferanten: [] } satisfies Lieferanten);
    const vPfad = `${PFAD.vorlagen}/${STANDARD_VORLAGE.name}.json`;
    if (!(await this.ordner.existiert(vPfad))) await this.ordner.schreibeJson(vPfad, STANDARD_VORLAGE);
    await this.ordner.ordner(PFAD.projekte, true);
  }

  async ladeAlles(): Promise<Gesamtstand> {
    const warnungen: string[] = [];
    const config = { ...STANDARD_CONFIG, ...(await this.ordner.liesJson<Config>(PFAD.config)) };
    pruefeVersion(config, PFAD.config);
    const ff = bereinigeFeiertage(config.feiertage);
    if (ff.fehler.length) warnungen.push(`config.json: ${ff.fehler.join('; ')} – ungültige Einträge ignoriert`);
    config.feiertage = ff.einstellung;
    if (config.sitzungsArten !== undefined) {
      const sa = config.sitzungsArten;
      const ok = Array.isArray(sa) && sa.every((x) => x && typeof x.key === 'string' && x.key && typeof x.name === 'string' && typeof x.kurz === 'string') && !pruefeArten(sa).length;
      if (!ok) {
        warnungen.push('config.json: Sitzungsarten ungültig – Standardarten verwendet');
        delete config.sitzungsArten;
      }
    }

    let lieferanten: Lieferanten = { schemaVersion: 1, lieferanten: [] };
    if (await this.ordner.existiert(PFAD.lieferanten)) {
      lieferanten = await this.ordner.liesJson<Lieferanten>(PFAD.lieferanten);
      pruefeVersion(lieferanten, PFAD.lieferanten);
    }

    const vorlagen: Vorlage[] = [];
    const planungVorlagen: PlanungVorlage[] = [];
    const dokVorlagen: DokVorlage[] = [];
    for (const name of await this.ordner.dateien(PFAD.vorlagen)) {
      if (!name.endsWith('.json')) continue;
      try {
        const v = await this.ordner.liesJson<Vorlage | PlanungVorlage>(`${PFAD.vorlagen}/${name}`);
        if (istDokVorlage(v)) {
          const r = bereinigeDokVorlage(v);
          if (r.fehler.length) warnungen.push(`Dokumentvorlage «${name}»: ${r.fehler.join('; ')}${r.fatal ? '' : ' – Rest geladen'}`);
          if (r.vorlage && !r.fatal) dokVorlagen.push(r.vorlage);
          continue;
        }
        pruefeVersion(v, name);
        if (istPlanungVorlage(v)) {
          const f = pruefePlanungVorlage(v);
          if (f.length) throw new Error(`Planungsvorlage «${name}»: ${f.join('; ')}`);
          planungVorlagen.push(v);
          continue;
        }
        if (!Array.isArray((v as Vorlage).elemente)) throw new Error(`Vorlage «${name}»: unbekanntes Format`);
        for (const e of v.elemente) e.status = migriereStatus(e.status); // K5 (nur im Speicher; geschrieben beim nächsten Speichern)
        vorlagen.push(v);
      } catch (e) {
        warnungen.push((e as Error).message);
      }
    }

    const projekte: ProjektDaten[] = [];
    for (const o of await this.ordner.unterordner(PFAD.projekte)) {
      try {
        projekte.push(await this.ladeProjekt(o));
      } catch (e) {
        warnungen.push(`Projekt «${o}» nicht geladen: ${(e as Error).message}`);
      }
    }
    projekte.sort((a, b) => a.projekt.projektNr.localeCompare(b.projekt.projektNr, 'de-CH', { numeric: true }));
    for (const p of projekte) {
      if (p.cqFehler) warnungen.push(`Projekt «${p.projekt.projektNr}»: dokumente.json fehlerhaft (${p.cqFehler}) – Dokumente nur lesbar, Rest geladen`);
      if (p.sitzungenFehler) warnungen.push(`Projekt «${p.projekt.projektNr}»: sitzungen.json fehlerhaft (${p.sitzungenFehler}) – Sitzungen nur lesbar, Rest geladen`);
      if (p.risikenFehler) warnungen.push(`Projekt «${p.projekt.projektNr}»: risiken.json fehlerhaft (${p.risikenFehler}) – Risiken nur lesbar, Rest geladen`);
      const f = validiereStruktur(p.projekt.elemente);
      if (f.length) warnungen.push(`Projekt «${p.projekt.projektNr}»: ${f.join('; ')}`);
      const blaetter = new Set(p.projekt.elemente.filter((e) => !p.projekt.elemente.some((x) => x.parentId === e.id)).map((e) => e.id));
      const falsch = p.belege.belege.filter((b) => b.positionen.some((pos) => !blaetter.has(pos.elementId)));
      if (falsch.length)
        warnungen.push(`Projekt «${p.projekt.projektNr}»: ${falsch.length} Beleg(e) auf Summen- oder unbekannten Elementen (${falsch.map((b) => b.belegNr).join(', ')}) – werden nicht gezählt`);
    }
    let personen: Personen = { schemaVersion: 1, personen: [] };
    if (await this.ordner.existiert(PFAD.personen)) {
      personen = await this.ordner.liesJson<Personen>(PFAD.personen);
      pruefeVersion(personen, PFAD.personen);
    }
    for (const p of projekte) {
      const blaetter = new Set(p.projekt.elemente.filter((e) => !p.projekt.elemente.some((x) => x.parentId === e.id)).map((e) => e.id));
      const falsch = p.personal.buchungen.filter((b) => !blaetter.has(b.elementId));
      if (falsch.length) warnungen.push(`Projekt «${p.projekt.projektNr}»: ${falsch.length} Personalkosten-Buchung(en) auf Summen- oder unbekannten Elementen – werden nicht gezählt`);
    }
    return { config, lieferanten, personen, vorlagen, planungVorlagen, dokVorlagen, projekte, warnungen };
  }

  async ladeProjekt(o: string): Promise<ProjektDaten> {
    const projekt = await this.ordner.liesJson<Projekt>(PFAD.projekt(o));
    pruefeVersion(projekt, PFAD.projekt(o));
    projekt.status = migriereStatus(projekt.status); // K5: «geplant» → «eroeffnet»
    for (const e of projekt.elemente) e.status = migriereStatus(e.status);
    let belege: Belege = { schemaVersion: 1, belege: [] };
    if (await this.ordner.existiert(PFAD.belege(o))) {
      belege = await this.ordner.liesJson<Belege>(PFAD.belege(o));
      pruefeVersion(belege, PFAD.belege(o));
    }
    let personal: Personalkosten = { schemaVersion: 1, buchungen: [] };
    if (await this.ordner.existiert(PFAD.personal(o))) {
      personal = await this.ordner.liesJson<Personalkosten>(PFAD.personal(o));
      pruefeVersion(personal, PFAD.personal(o));
    }
    let planung: Planung = { schemaVersion: 1, aufgaben: [] };
    if (await this.ordner.existiert(PFAD.planung(o))) {
      planung = await this.ordner.liesJson<Planung>(PFAD.planung(o));
      pruefeVersion(planung, PFAD.planung(o));
      if (!Array.isArray(planung.aufgaben)) throw new Error(`«${PFAD.planung(o)}»: Feld «aufgaben» fehlt`);
    }
    let cq: CqDokumente = { schemaVersion: 1, systeme: [], dokumente: [], abweichungen: [], punch: [] };
    let cqFehler: string | undefined;
    if (await this.ordner.existiert(PFAD.cq(o))) {
      // QA B3: Fehler in dokumente.json sperren nur Modul 3 (schreibgeschützt), nicht das ganze Projekt
      try {
        const roh = await this.ordner.liesJson<unknown>(PFAD.cq(o));
        pruefeVersion(roh as { schemaVersion?: number }, PFAD.cq(o));
        const r = ladeCqDatei(roh);
        cq = r.cq;
        if (r.fehler.length) cqFehler = r.fehler.join('; ');
      } catch (e) {
        cqFehler = (e as Error).message;
      }
    }
    let risiken: Risiken = { schemaVersion: 1, risiken: [] };
    let risikenFehler: string | undefined;
    if (await this.ordner.existiert(PFAD.risiken(o))) {
      // wie QA B3: Fehler sperren nur Modul 4
      try {
        const roh = await this.ordner.liesJson<unknown>(PFAD.risiken(o));
        pruefeVersion(roh as { schemaVersion?: number }, PFAD.risiken(o));
        const r = ladeRisikoDatei(roh);
        risiken = r.daten;
        if (r.fehler.length) risikenFehler = r.fehler.join('; ');
      } catch (e) {
        risikenFehler = (e as Error).message;
      }
    }
    let sitzungen: Sitzungen = { schemaVersion: 1, sitzungen: [] };
    let sitzungenFehler: string | undefined;
    if (await this.ordner.existiert(PFAD.sitzungen(o))) {
      try {
        const roh = await this.ordner.liesJson<unknown>(PFAD.sitzungen(o));
        pruefeVersion(roh as { schemaVersion?: number }, PFAD.sitzungen(o));
        const r = ladeSitzungDatei(roh);
        sitzungen = r.daten;
        if (r.fehler.length) sitzungenFehler = r.fehler.join('; ');
      } catch (e) {
        sitzungenFehler = (e as Error).message;
      }
    }
    return {
      ordner: o,
      projekt,
      belege,
      personal,
      planung,
      cq,
      risiken,
      sitzungen,
      ...(cqFehler ? { cqFehler } : {}),
      ...(risikenFehler ? { risikenFehler } : {}),
      ...(sitzungenFehler ? { sitzungenFehler } : {}),
    };
  }

  async neuesProjekt(projekt: Projekt, belege?: Belege, personal?: Personalkosten, planung?: Planung, cq?: CqDokumente, risiken?: Risiken, sitzungen?: Sitzungen): Promise<ProjektDaten> {
    const o = ordnerName(projekt.projektNr);
    if (await this.ordner.ordnerExistiert(`${PFAD.projekte}/${o}`))
      throw new Error(`Ein Projekt mit der Nummer «${projekt.projektNr}» existiert bereits`);
    await this.ordner.ordner(PFAD.dokumente(o), true);
    const b = belege ?? { schemaVersion: 1, belege: [] };
    await this.ordner.schreibeJson(PFAD.projekt(o), projekt);
    await this.ordner.schreibeJson(PFAD.belege(o), b);
    const pk = personal ?? { schemaVersion: 1, buchungen: [] };
    await this.ordner.schreibeJson(PFAD.personal(o), pk);
    const pl = planung ?? { schemaVersion: 1, aufgaben: [] };
    if (planung) await this.ordner.schreibeJson(PFAD.planung(o), pl);
    const dk = cq ?? { schemaVersion: 1, systeme: [], dokumente: [], abweichungen: [], punch: [] };
    if (cq) await this.ordner.schreibeJson(PFAD.cq(o), dk);
    const rk = risiken ?? { schemaVersion: 1, risiken: [] };
    if (risiken) await this.ordner.schreibeJson(PFAD.risiken(o), rk);
    const sz = sitzungen ?? { schemaVersion: 1, sitzungen: [] };
    if (sitzungen) await this.ordner.schreibeJson(PFAD.sitzungen(o), sz);
    await this.ordner.schreibeJson(PFAD.protokoll(o), { schemaVersion: 1, eintraege: [] } satisfies Protokoll);
    return { ordner: o, projekt, belege: b, personal: pk, planung: pl, cq: dk, risiken: rk, sitzungen: sz };
  }

  async speichereProjekt(pd: ProjektDaten, opts: { erzwingen?: boolean } = {}): Promise<void> {
    await this.ordner.schreibeJson(PFAD.projekt(pd.ordner), pd.projekt, opts);
  }

  async speichereBelege(pd: ProjektDaten, opts: { erzwingen?: boolean } = {}): Promise<void> {
    await this.ordner.schreibeJson(PFAD.belege(pd.ordner), pd.belege, opts);
  }

  async speicherePersonal(pd: ProjektDaten, opts: { erzwingen?: boolean } = {}): Promise<void> {
    await this.ordner.schreibeJson(PFAD.personal(pd.ordner), pd.personal, opts);
  }

  async speicherePlanung(pd: ProjektDaten, opts: { erzwingen?: boolean } = {}): Promise<void> {
    await this.ordner.schreibeJson(PFAD.planung(pd.ordner), pd.planung, opts);
  }

  async speichereCq(pd: ProjektDaten, opts: { erzwingen?: boolean } = {}): Promise<void> {
    await this.ordner.schreibeJson(PFAD.cq(pd.ordner), pd.cq, opts);
  }

  async speichereRisiken(pd: ProjektDaten, opts: { erzwingen?: boolean } = {}): Promise<void> {
    await this.ordner.schreibeJson(PFAD.risiken(pd.ordner), pd.risiken, opts);
  }

  async speichereSitzungen(pd: ProjektDaten, opts: { erzwingen?: boolean } = {}): Promise<void> {
    await this.ordner.schreibeJson(PFAD.sitzungen(pd.ordner), pd.sitzungen, opts);
  }

  async speicherePersonen(personen: Personen, opts: { erzwingen?: boolean } = {}): Promise<void> {
    await this.ordner.schreibeJson(PFAD.personen, personen, opts);
  }

  /** Legt ein PDF in dokumente/ ab. Liefert den relativen Pfad (dokumente/<name>). Bestehende Dateien werden nie überschrieben. */
  async speicherePdf(ordner: string, name: string, daten: Uint8Array): Promise<string> {
    const pfad = `${PFAD.dokumente(ordner)}/${name}`;
    if (await this.ordner.existiert(pfad)) throw new Error(`Dokument «${name}» existiert bereits`);
    await this.ordner.schreibe(pfad, daten, { backup: false });
    return `dokumente/${name}`;
  }

  /** Entfernt ein soeben gespeichertes PDF wieder (Aufräumen, wenn das Speichern des Belegs scheitert). */
  async verwerfePdf(ordner: string, dokument: string): Promise<void> {
    const name = dokument.replace(/^dokumente\//, '');
    if (!name || name.includes('/')) return;
    await this.ordner.loesche(`${PFAD.dokumente(ordner)}/${name}`);
  }

  async dokumentNamen(ordner: string): Promise<string[]> {
    return this.ordner.dateien(PFAD.dokumente(ordner));
  }

  async liesDokument(ordner: string, relativ: string): Promise<Uint8Array> {
    return this.ordner.liesBytes(`projekte/${ordner}/${relativ}`);
  }

  async speichereConfig(c: Config, opts: { erzwingen?: boolean } = {}): Promise<void> {
    await this.ordner.schreibeJson(PFAD.config, c, opts);
  }

  async speichereLieferanten(l: Lieferanten, opts: { erzwingen?: boolean } = {}): Promise<void> {
    await this.ordner.schreibeJson(PFAD.lieferanten, l, opts);
  }

  async speichereVorlage(v: Vorlage): Promise<void> {
    await this.ordner.schreibeJson(`${PFAD.vorlagen}/${ordnerName(v.name)}.json`, v);
  }

  async speicherePlanungVorlage(v: PlanungVorlage): Promise<void> {
    await this.ordner.schreibeJson(`${PFAD.vorlagen}/${ordnerName(v.name)}.json`, v);
  }

  /** Änderungsprotokoll: nur anhängen. Externe Änderungen am Protokoll werden übernommen (neu lesen). */
  async protokolliere(ordner: string, eintraege: Omit<ProtokollEintrag, 'ts'>[], jetzt = new Date()): Promise<void> {
    if (!eintraege.length) return;
    const pfad = PFAD.protokoll(ordner);
    let p: Protokoll = { schemaVersion: 1, eintraege: [] };
    if (await this.ordner.existiert(pfad)) p = await this.ordner.liesJson<Protokoll>(pfad);
    const ts = zeitstempel(jetzt);
    p.eintraege.push(...eintraege.map((e) => ({ ts, ...e })));
    await this.ordner.schreibe(pfad, protokollJson(p), { erzwingen: true });
  }

  /** Globales Protokoll für Stammdaten (Personen, Lieferanten) – Entscheid H1. Nur anhängen. */
  async protokolliereStammdaten(eintraege: Omit<ProtokollEintrag, 'ts'>[], jetzt = new Date()): Promise<void> {
    if (!eintraege.length) return;
    let p: Protokoll = { schemaVersion: 1, eintraege: [] };
    if (await this.ordner.existiert(PFAD.stammProtokoll)) p = await this.ordner.liesJson<Protokoll>(PFAD.stammProtokoll);
    const ts = zeitstempel(jetzt);
    p.eintraege.push(...eintraege.map((e) => ({ ts, ...e })));
    await this.ordner.schreibe(PFAD.stammProtokoll, protokollJson(p), { erzwingen: true });
  }

  async ladeStammProtokoll(): Promise<Protokoll> {
    if (!(await this.ordner.existiert(PFAD.stammProtokoll))) return { schemaVersion: 1, eintraege: [] };
    return this.ordner.liesJson<Protokoll>(PFAD.stammProtokoll);
  }

  async ladeProtokoll(ordner: string): Promise<Protokoll> {
    const pfad = PFAD.protokoll(ordner);
    if (!(await this.ordner.existiert(pfad))) return { schemaVersion: 1, eintraege: [] };
    return this.ordner.liesJson<Protokoll>(pfad);
  }

  // ------------------------------------------------------------ ZIP

  async exportZip(appVersion: string, jetzt = new Date()): Promise<Uint8Array> {
    const dateien = new Map<string, Uint8Array>();
    for (const p of await this.ordner.alleDateien([BACKUP_ORDNER, IMPORT_STAGING])) dateien.set(p, await this.ordner.liesBytes(p));
    const { erstelleZip } = await import('./zipcore'); // 5d: fflate erst bei Bedarf
    return erstelleZip(dateien, { exportiert: zeitstempel(jetzt), appVersion });
  }

  /**
   * Ersetzt den Ordnerinhalt durch den ZIP-Inhalt – so atomar, wie es das Dateisystem erlaubt (QA A1):
   * 1. Alle Dateien zuerst in einen Staging-Ordner schreiben (prüft Schreibrecht/Platz). Fehler → Abbruch, Bestand unverändert.
   * 2. Sicherungs-ZIP des aktuellen Stands in .backup/.
   * 3. Bestand löschen, ZIP-Inhalt schreiben. Fehler → automatische Wiederherstellung aus der Sicherung.
   * 4. Staging-Ordner entfernen.
   */
  async importZip(pruefung: ZipPruefung, appVersion: string, jetzt = new Date()): Promise<void> {
    if (pruefung.fehler.length) throw new Error(`ZIP fehlerhaft: ${pruefung.fehler.join('; ')}`);
    const root = this.ordner.root;
    // 1. Staging
    await this.entferne(IMPORT_STAGING);
    try {
      try {
        for (const [pfad, daten] of pruefung.dateien) await this.ordner.schreibe(`${IMPORT_STAGING}/${pfad}`, daten, { backup: false });
      } catch (e) {
        throw new Error(`Datenordner unverändert (${(e as Error).message})`);
      }
      // 2. Sicherung
      const vorhanden = await this.ordner.alleDateien([BACKUP_ORDNER, IMPORT_STAGING]);
      let sicherung: Map<string, Uint8Array> | null = null;
      if (vorhanden.length) {
        sicherung = new Map();
        for (const p of vorhanden) sicherung.set(p, await this.ordner.liesBytes(p));
        const { erstelleZip } = await import('./zipcore');
        const zip = await erstelleZip(sicherung, { exportiert: zeitstempel(jetzt), appVersion });
        try {
          await this.ordner.schreibe(`${BACKUP_ORDNER}/vor-import-${zeitstempel(jetzt).replace(/[:+]/g, '-')}.zip`, zip, { backup: false });
        } catch (e) {
          throw new Error(`Datenordner unverändert, Sicherung konnte nicht geschrieben werden (${(e as Error).message})`);
        }
      }
      // 3. Ersetzen
      const ersetzeDurch = async (dateien: Map<string, Uint8Array>) => {
        const namen: string[] = [];
        for await (const name of root.keys()) if (name !== BACKUP_ORDNER && name !== IMPORT_STAGING) namen.push(name);
        for (const name of namen) await root.removeEntry(name, { recursive: true });
        this.ordner.vergiss();
        for (const [pfad, daten] of dateien) await this.ordner.schreibe(pfad, daten, { backup: false });
      };
      try {
        await ersetzeDurch(pruefung.dateien);
      } catch (e) {
        // QA 4 B3: Meldung je nach Ausgangslage
        let zusatz = 'Datenordner war vorher leer; er ist evtl. unvollständig – Import wiederholen.';
        if (sicherung) {
          try {
            await ersetzeDurch(sicherung);
            zusatz = 'vorheriger Stand wurde wiederhergestellt.';
          } catch {
            zusatz = 'Wiederherstellung fehlgeschlagen – Sicherungs-ZIP liegt in .backup/.';
          }
        }
        throw new Error(`Schreibfehler (${(e as Error).message}); ${zusatz}`);
      }
    } finally {
      // QA 4 B2: Staging immer entfernen
      await this.entferne(IMPORT_STAGING);
    }
  }

  /**
   * AB2: Projektordner aus einem ZIP ergänzen (ohne den Datenordner zu ersetzen). Nur Ordner, die es noch nicht gibt;
   * projekt.json zuletzt. Jedes Projekt wird danach probeweise geladen; schlägt das fehl, wird sein Ordner wieder entfernt.
   */
  async projekteHinzufuegen(liste: readonly { ordner: string; dateien: Map<string, Uint8Array> }[]): Promise<{ ok: string[]; fehler: string[] }> {
    const ok: string[] = [];
    const fehler: string[] = [];
    for (const imp of liste) {
      if (await this.ordner.existiert(PFAD.projekt(imp.ordner))) {
        fehler.push(`${imp.ordner}: existiert bereits`);
        continue;
      }
      try {
        const pj = PFAD.projekt(imp.ordner);
        for (const [pfad, d] of imp.dateien) if (pfad !== pj) await this.ordner.schreibe(pfad, d, { backup: false });
        await this.ordner.schreibe(pj, imp.dateien.get(pj)!, { backup: false });
        await this.ladeProjekt(imp.ordner);
        ok.push(imp.ordner);
      } catch (e) {
        await this.entferneProjektordner(imp.ordner);
        fehler.push(`${imp.ordner}: ${(e as Error).message}`);
      }
    }
    return { ok, fehler };
  }

  /**
   * AC1: Projekt entfernen. Zuerst Sicherung des ganzen Projektordners als ZIP in .backup/ (inkl. PDFs);
   * gelingt die Sicherung nicht, bleibt alles unverändert. Gibt den Pfad der Sicherung zurück.
   */
  async projektEntfernen(o: string, appVersion: string, jetzt = new Date()): Promise<string> {
    if (!(await this.ordner.existiert(PFAD.projekt(o)))) throw new Error(`Projekt «${o}» nicht gefunden`);
    const praefix = `${PFAD.projekte}/${o}/`;
    const pfade = (await this.ordner.alleDateien([BACKUP_ORDNER, IMPORT_STAGING])).filter((p) => p.startsWith(praefix));
    const dateien = new Map<string, Uint8Array>();
    for (const p of pfade) dateien.set(p, await this.ordner.liesBytes(p));
    const { erstelleZip } = await import('./zipcore');
    const zip = await erstelleZip(dateien, { exportiert: zeitstempel(jetzt), appVersion });
    const ziel = `${BACKUP_ORDNER}/projekt-entfernt-${o}-${zeitstempel(jetzt).replace(/[:+]/g, '-')}.zip`;
    try {
      await this.ordner.schreibe(ziel, zip, { backup: false });
    } catch (e) {
      throw new Error(`Projekt unverändert, Sicherung konnte nicht geschrieben werden (${(e as Error).message})`);
    }
    const p = await this.ordner.root.getDirectoryHandle(PFAD.projekte);
    await p.removeEntry(o, { recursive: true });
    this.ordner.vergiss();
    return ziel;
  }

  private async entferneProjektordner(o: string): Promise<void> {
    try {
      const p = await this.ordner.root.getDirectoryHandle(PFAD.projekte);
      await p.removeEntry(o, { recursive: true });
    } catch {
      /* existiert nicht */
    }
    this.ordner.vergiss();
  }

  private async entferne(name: string): Promise<void> {
    try {
      await this.ordner.root.removeEntry(name, { recursive: true });
    } catch {
      /* existiert nicht */
    }
  }
}
