/**
 * Zentraler App-Zustand (Svelte 5 Runes).
 * Datenfluss: Aktion → reine Domain-Funktion → speichern (Datei) → Zustand ersetzen.
 * Schlägt das Speichern fehl, bleibt der Zustand unverändert.
 */
import { Datenordner, KonfliktFehler } from '../storage/datenordner';
import { berechtigung, browserUnterstuetzt, gespeicherterOrdner, ordnerMerken, ordnerVergessen } from '../storage/handles';
import { Repository, type Gesamtstand, type ProjektDaten } from '../storage/repository';
import type { ProjektZipPruefung, ZipPruefung } from '../storage/zipcore';
import { berechneKennzahlen, type Kennzahlen } from '../domain/kennzahlen';
import { projektAusVorlage, STANDARD_VORLAGE } from '../domain/vorlage';
import type { Aufgabe, Beleg, Config, CqDokumente, Element, Lieferant, Lieferanten, Person, Personalbuchung, Personen, Projekt, ProtokollEintrag, Risiken, Sitzungen, Vorlage } from '../domain/types';
import { pruefePersonLoeschen } from '../domain/personal';
import { dokumentName, pruefeLoeschen } from '../domain/beleg';
import { heuteIso, zeitstempel } from '../domain/money';
import { setzeFeiertage } from '../domain/feiertage';
import { EINGEBAUTE_PLANUNGSVORLAGEN, type PlanungVorlage } from '../domain/planungVorlage';
import { EINGEBAUTE_DOKVORLAGEN, STANDARD_DOKVORLAGE, VORLAGE_CQ_STANDARD, type DokVorlage } from '../domain/dokumentVorlage';
import { sortierePunch } from '../domain/punch';
import { exportName, tabelleBelege, tabellePersonal, tabelleProtokoll, tabellePunch, tabelleStruktur, zuCsv, type Tabelle } from '../domain/export';
import { parseHash, routeZuHash, type Route } from './routen';

export type ExportArt = 'struktur' | 'belege' | 'personal' | 'punch' | 'protokoll' | 'stammprotokoll' | 'alles';

export const APP_VERSION = '1.6.0';

export type Phase = 'pruefen' | 'nicht-unterstuetzt' | 'start' | 'bestaetigen' | 'init-frage' | 'bereit' | 'fehler';

export { parseHash, routeZuHash, type Route, type EinstellungenTab, type ProjektAnsicht } from './routen';

export interface Meldung {
  id: number;
  art: 'ok' | 'fehler' | 'info';
  text: string;
}

export interface KonfliktAnfrage {
  pfad: string;
  aufloesen: (wahl: 'neu-laden' | 'ueberschreiben' | 'abbrechen') => void;
}

/** Feldweiser Unterschied zweier Objekte (für Stammdaten-Protokoll). */
export function objektDiff<T extends object>(alt: T, neu: T): { alt: Partial<T>; neu: Partial<T> } {
  const a: Record<string, unknown> = {};
  const n: Record<string, unknown> = {};
  const keys = new Set([...Object.keys(alt), ...Object.keys(neu)]);
  for (const k of keys) {
    const x = (alt as Record<string, unknown>)[k];
    const y = (neu as Record<string, unknown>)[k];
    if (JSON.stringify(x) !== JSON.stringify(y)) {
      a[k] = x;
      n[k] = y;
    }
  }
  return { alt: a as Partial<T>, neu: n as Partial<T> };
}

class AppZustand {
  phase = $state<Phase>('pruefen');
  fehlerText = $state('');
  nichtUnterstuetztGrund = $state('');
  ordnerName = $state('');
  repo: Repository | null = null;
  stand = $state<Gesamtstand | null>(null);
  route = $state<Route>(parseHash(typeof location !== 'undefined' ? location.hash : ''));
  zuletztGespeichert = $state<Date | null>(null);
  speichertGerade = $state(false);
  meldungen = $state<Meldung[]>([]);
  konflikt = $state<KonfliktAnfrage | null>(null);
  jetzt = $state(new Date());
  letzterOrdner = $state<string | null>(null);
  /** Belegliste soll beim Öffnen die Schnellerfassung fokussieren */
  fokusSchnell = $state(false);
  /** Aufgabenliste soll beim Öffnen die Schnellerfassung Pendenz fokussieren */
  fokusSchnellPlanung = $state(false);
  /** Aufgaben-Panel hat ungespeicherte Änderungen (Rückfrage vor Verlassen, QA P2 B1/B2) */
  planungUngespeichert = $state(false);
  /** Modul 3: Detail-Panel (Dokument/System) mit ungespeicherten Änderungen */
  dokUngespeichert = $state(false);
  /** Modul 6: Sitzung mit ungespeicherten Änderungen */
  sitzungUngespeichert = $state(false);
  /** Neues Aufgaben-Panel soll den Fokus auf seinen Kopf setzen (QA P2 B7) */
  fokusAufgabeKopf = false;
  private handle: FileSystemDirectoryHandle | null = null;
  private meldungNr = 0;

  // ---------------------------------------------------------- abgeleitet

  get config(): Config | null {
    return this.stand?.config ?? null;
  }

  /** Zuletzt geöffnetes Projekt – Seitenleiste zeigt seinen Block auch auf Stammdaten-Seiten (K2). */
  get letztesProjekt(): ProjektDaten | null {
    if (!this.stand) return null;
    return this.stand.projekte.find((p) => p.ordner === this.letzterOrdner) ?? null;
  }

  get aktivesProjekt(): ProjektDaten | null {
    const r = this.route;
    if (r.seite !== 'projekt' || !this.stand) return null;
    return this.stand.projekte.find((p) => p.ordner === r.ordner) ?? null;
  }

  /**
   * 5d: Kennzahlen je Projekt zwischenspeichern. Änderungen ersetzen die Arrays (unveränderliche Updates),
   * daher genügt der Vergleich der Referenzen.
   */
  private kzCache = new Map<string, { quellen: readonly unknown[]; wert: Map<string, Kennzahlen> }>();

  kennzahlen(pd: ProjektDaten): Map<string, Kennzahlen> {
    const config = this.stand!.config;
    const quellen = [pd.projekt.elemente, pd.belege.belege, pd.personal.buchungen, config] as const;
    const c = this.kzCache.get(pd.ordner);
    if (c && c.quellen.every((q, i) => q === quellen[i])) return c.wert;
    const wert = berechneKennzahlen(pd.projekt.elemente, pd.belege.belege, config, pd.personal.buchungen);
    this.kzCache.set(pd.ordner, { quellen, wert });
    return wert;
  }

  // ---------------------------------------------------------- Start

  async start(): Promise<void> {
    this.routeUebernehmen();
    window.addEventListener('hashchange', () => this.adresseGeaendert());
    window.addEventListener('beforeunload', (e) => {
      // Browser fragt nach, solange gespeichert wird oder ein Panel ungespeicherte Änderungen hat (QA R2 B6)
      if (this.speichertGerade || this.ungespeichert) e.preventDefault();
    });
    setInterval(() => (this.jetzt = new Date()), 30_000);
    const b = browserUnterstuetzt();
    if (!b.ok) {
      this.nichtUnterstuetztGrund = b.grund ?? '';
      this.phase = 'nicht-unterstuetzt';
      return;
    }
    const h = await gespeicherterOrdner();
    if (!h) {
      this.phase = 'start';
      return;
    }
    this.handle = h;
    this.ordnerName = h.name;
    try {
      const p = await berechtigung(h, false);
      if (p === 'granted') await this.oeffne(h);
      else this.phase = 'bestaetigen';
    } catch {
      this.phase = 'start';
    }
  }

  async ordnerWaehlen(): Promise<void> {
    try {
      const h = await window.showDirectoryPicker({ id: 'projekt-cockpit', mode: 'readwrite' });
      await this.verbinde(h);
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return;
      this.melde('fehler', `Ordner konnte nicht geöffnet werden: ${(e as Error).message}`);
    }
  }

  /** Nur für automatisierte Tests: Origin Private File System als Datenordner. */
  async testOrdnerVerwenden(): Promise<void> {
    const h = await navigator.storage.getDirectory();
    await this.verbinde(h, false);
  }

  private async verbinde(h: FileSystemDirectoryHandle, merken = true): Promise<void> {
    const p = await berechtigung(h, true);
    if (p !== 'granted') {
      this.melde('fehler', 'Ohne Schreibberechtigung kann der Ordner nicht verwendet werden.');
      return;
    }
    if (merken) await ordnerMerken(h);
    this.handle = h;
    this.ordnerName = h.name;
    await this.oeffne(h);
  }

  async ordnerBestaetigen(): Promise<void> {
    if (!this.handle) return;
    try {
      const p = await berechtigung(this.handle, true);
      if (p === 'granted') await this.oeffne(this.handle);
      else this.melde('fehler', 'Zugriff wurde nicht erteilt.');
    } catch (e) {
      this.melde('fehler', `Ordner nicht erreichbar: ${(e as Error).message}`);
      this.phase = 'start';
    }
  }

  async ordnerWechseln(): Promise<void> {
    await ordnerVergessen();
    this.handle = null;
    this.repo = null;
    this.stand = null;
    this.ordnerName = '';
    this.phase = 'start';
  }

  private async oeffne(h: FileSystemDirectoryHandle): Promise<void> {
    this.repo = new Repository(new Datenordner(h));
    const s = await this.repo.status();
    if (s === 'fremd') {
      this.phase = 'init-frage';
      return;
    }
    if (s === 'leer') await this.repo.initialisieren();
    await this.neuLaden();
  }

  async ordnerInitialisieren(): Promise<void> {
    if (!this.repo) return;
    await this.repo.initialisieren();
    await this.neuLaden();
  }

  async neuLaden(): Promise<void> {
    if (!this.repo) return;
    try {
      this.repo.ordner.vergiss();
      this.stand = await this.repo.ladeAlles();
      setzeFeiertage(this.stand.config.feiertage); // Q1
      this.phase = 'bereit';
      for (const w of this.stand.warnungen) this.melde('fehler', w);
    } catch (e) {
      this.fehlerText = (e as Error).message;
      this.phase = 'fehler';
    }
  }

  // ---------------------------------------------------------- Navigation

  /** Irgendein Detail-Panel (Aufgabe, Dokument, System, Abweichung, Risiko) hat ungespeicherte Änderungen. */
  get ungespeichert(): boolean {
    return this.planungUngespeichert || this.dokUngespeichert || this.sitzungUngespeichert;
  }

  /**
   * QA R2 B6 (app-weit): Adresswechsel ohne gehe()/ersetze() – Zurück/Vorwärts im Browser, Link, Eingabe in der Adresszeile.
   * Bei ungespeicherten Änderungen nachfragen; bei «Abbrechen» die bisherige Adresse wiederherstellen.
   */
  private adresseGeaendert(): void {
    const bisher = routeZuHash(this.route);
    if (this.ungespeichert && routeZuHash(parseHash(location.hash)) !== bisher) {
      if (!confirm('Ungespeicherte Änderungen verwerfen?')) {
        history.pushState(history.state, '', bisher); // löst kein hashchange aus
        return;
      }
      this.planungUngespeichert = false;
      this.dokUngespeichert = false;
      this.sitzungUngespeichert = false;
    }
    this.routeUebernehmen();
  }

  /** Hash lesen; alte oder unvollständige Adressen auf die kanonische Form umschreiben (ohne neuen Verlaufseintrag). */
  private routeUebernehmen(): void {
    const r = parseHash(location.hash);
    const h = routeZuHash(r);
    if (location.hash !== h) history.replaceState(history.state, '', h);
    this.route = r;
    if (r.seite === 'projekt') this.letzterOrdner = r.ordner;
  }

  schnellerfassung(ordner: string): void {
    this.fokusSchnell = true;
    this.gehe({ seite: 'projekt', ordner, ansicht: 'belege' });
  }

  /** Adresse ersetzen ohne Verlaufseintrag (z. B. Filter in der URL nachführen). */
  ersetze(r: Route): void {
    const h = routeZuHash(r);
    if (location.hash !== h) history.replaceState(history.state, '', h);
    this.route = r;
  }

  gehe(r: Route): void {
    const h = routeZuHash(r);
    if (location.hash !== h) location.hash = h;
    this.route = r;
    if (r.seite === 'projekt') this.letzterOrdner = r.ordner;
  }

  // ---------------------------------------------------------- Meldungen

  melde(art: Meldung['art'], text: string): void {
    const id = ++this.meldungNr;
    this.meldungen = [...this.meldungen, { id, art, text }].slice(-2); // höchstens 2 gleichzeitig
    if (art !== 'fehler') setTimeout(() => this.schliesseMeldung(id), 4000);
  }

  schliesseMeldung(id: number): void {
    this.meldungen = this.meldungen.filter((m) => m.id !== id);
  }

  // ---------------------------------------------------------- Speichern

  /**
   * Führt einen Schreibvorgang aus. Bei externem Konflikt wird der Nutzer gefragt:
   * neu laden (Änderung verwerfen) / überschreiben / abbrechen.
   */
  private async mitKonfliktschutz(schreibe: (erzwingen: boolean) => Promise<void>): Promise<boolean> {
    this.speichertGerade = true;
    try {
      try {
        await schreibe(false);
      } catch (e) {
        if (!(e instanceof KonfliktFehler)) throw e;
        const wahl = await new Promise<'neu-laden' | 'ueberschreiben' | 'abbrechen'>((resolve) => {
          this.konflikt = { pfad: e.pfad, aufloesen: resolve };
        });
        this.konflikt = null;
        if (wahl === 'neu-laden') {
          await this.neuLaden();
          this.melde('info', 'Daten neu geladen. Ihre letzte Änderung wurde nicht gespeichert.');
          return false;
        }
        if (wahl === 'abbrechen') return false;
        await schreibe(true);
      }
      this.zuletztGespeichert = new Date();
      return true;
    } catch (e) {
      this.melde('fehler', `Speichern fehlgeschlagen: ${(e as Error).message}`);
      return false;
    } finally {
      this.speichertGerade = false;
    }
  }

  private ersetzeProjekt(pd: ProjektDaten): void {
    if (!this.stand) return;
    this.stand = { ...this.stand, projekte: this.stand.projekte.map((p) => (p.ordner === pd.ordner ? pd : p)) };
  }

  /**
   * Ändert die Struktur eines Projekts über eine reine Funktion.
   * Fachliche Fehler (StrukturFehler) werden als Meldung angezeigt; nichts wird gespeichert.
   */
  async aendereProjekt(
    ordner: string,
    aenderung: (p: Projekt) => Projekt,
    protokoll: Omit<ProtokollEintrag, 'ts' | 'benutzer'>[] | (() => Omit<ProtokollEintrag, 'ts' | 'benutzer'>[]) = [],
    erfolg?: string,
  ): Promise<boolean> {
    const pd = this.stand?.projekte.find((p) => p.ordner === ordner);
    if (!pd || !this.repo) return false;
    let neu: Projekt;
    try {
      neu = aenderung(structuredClone($state.snapshot(pd.projekt)) as Projekt);
    } catch (e) {
      this.melde('fehler', (e as Error).message);
      return false;
    }
    const neuPd: ProjektDaten = { ...pd, projekt: neu };
    const ok = await this.mitKonfliktschutz((erzwingen) => this.repo!.speichereProjekt(neuPd, { erzwingen }));
    if (!ok) return false;
    // Protokoll vor der Anzeige schreiben: sichtbare Änderung ⇒ vollständig gespeichert
    this.speichertGerade = true;
    try {
      await this.protokolliere(ordner, typeof protokoll === 'function' ? protokoll() : protokoll);
    } finally {
      this.speichertGerade = false;
    }
    this.ersetzeProjekt(neuPd);
    if (erfolg) this.melde('ok', erfolg);
    return true;
  }

  async protokolliere(ordner: string, eintraege: Omit<ProtokollEintrag, 'ts' | 'benutzer'>[]): Promise<void> {
    if (!eintraege.length || !this.repo) return;
    const benutzer = this.stand?.config.benutzerKuerzel || '–';
    try {
      await this.repo.protokolliere(ordner, eintraege.map((e) => ({ ...e, benutzer })));
    } catch (e) {
      this.melde('fehler', `Protokoll konnte nicht geschrieben werden: ${(e as Error).message}`);
    }
  }

  /** Anzahl Buchungen je Element: Belegpositionen + Personalkosten (Regel 6: Löschen nur ohne Buchungen). */
  belegeAuf(pd: ProjektDaten): (elementId: string) => number {
    const z = new Map<string, number>();
    for (const b of pd.belege.belege) for (const p of b.positionen) z.set(p.elementId, (z.get(p.elementId) ?? 0) + 1);
    for (const b of pd.personal.buchungen) z.set(b.elementId, (z.get(b.elementId) ?? 0) + 1);
    return (id) => z.get(id) ?? 0;
  }

  // ---------------------------------------------------------- Personen & Personalkosten (Phase 3b)

  alleAufgaben(): { projektNr: string; aufgabe: Aufgabe }[] {
    return (this.stand?.projekte ?? []).flatMap((p) => p.planung.aufgaben.map((aufgabe) => ({ projektNr: p.projekt.projektNr, aufgabe })));
  }

  /** Dokumente, Abweichungen, Punchpunkte und Risiken aller Projekte (Löschschutz Personen, QA D3 B9, QA S3 B1). */
  alleCqVerweise(): { projektNr: string; nr: string; verantwortlich?: string }[] {
    return (this.stand?.projekte ?? []).flatMap((p) => [
      ...p.cq.dokumente.map((d) => ({ projektNr: p.projekt.projektNr, nr: d.nr || d.typ, verantwortlich: d.verantwortlich })),
      ...p.cq.abweichungen.map((a) => ({ projektNr: p.projekt.projektNr, nr: a.nr, verantwortlich: a.verantwortlich })),
      ...p.cq.punch.map((q) => ({ projektNr: p.projekt.projektNr, nr: q.nr, verantwortlich: q.verantwortlich })), // QA S3 B1
      ...p.risiken.risiken.flatMap((r) => [
        { projektNr: p.projekt.projektNr, nr: r.nr, verantwortlich: r.verantwortlich },
        ...r.massnahmen.map((m) => ({ projektNr: p.projekt.projektNr, nr: `${r.nr} (Massnahme)`, verantwortlich: m.verantwortlich })),
      ]),
    ]);
  }

  alleBuchungen(): { projektNr: string; buchung: Personalbuchung }[] {
    return (this.stand?.projekte ?? []).flatMap((p) => p.personal.buchungen.map((buchung) => ({ projektNr: p.projekt.projektNr, buchung })));
  }

  /** Person anlegen/ändern (global, personen.json). Personenstamm wird nicht projektweise protokolliert. [ANNAHME] */
  /** Stammdaten-Protokoll (H1); Fehler beim Protokollieren werden gemeldet, Daten bleiben gespeichert. */
  async protokolliereStamm(eintraege: Omit<ProtokollEintrag, 'ts' | 'benutzer'>[]): Promise<void> {
    if (!eintraege.length || !this.repo) return;
    const benutzer = this.stand?.config.benutzerKuerzel || '–';
    try {
      await this.repo.protokolliereStammdaten(eintraege.map((e) => ({ ...e, benutzer })));
    } catch (e) {
      this.melde('fehler', `Stammdaten-Protokoll konnte nicht geschrieben werden: ${(e as Error).message}`);
    }
  }

  async personSpeichern(person: Person): Promise<boolean> {
    if (!this.repo || !this.stand) return false;
    const vorher = this.stand.personen.personen.find((p) => p.id === person.id);
    const alt = !!vorher;
    const personen: Personen = {
      ...this.stand.personen,
      personen: alt ? this.stand.personen.personen.map((p) => (p.id === person.id ? person : p)) : [...this.stand.personen.personen, person],
    };
    const ok = await this.mitKonfliktschutz((erzwingen) => this.repo!.speicherePersonen(personen, { erzwingen }));
    if (!ok) return false;
    this.speichertGerade = true;
    try {
      await this.protokolliereStamm([
        vorher
          ? { objekt: 'person', objektId: person.id, aktion: 'geaendert', ...objektDiff(vorher, person) }
          : { objekt: 'person', objektId: person.id, aktion: 'erstellt', neu: person },
      ]);
    } finally {
      this.speichertGerade = false;
    }
    this.stand = { ...this.stand, personen };
    this.melde('ok', `${alt ? 'Person geändert' : 'Person angelegt'}: ${person.name}`);
    return true;
  }

  async personLoeschen(id: string): Promise<boolean> {
    if (!this.repo || !this.stand) return false;
    const p = this.stand.personen.personen.find((x) => x.id === id);
    if (!p) return false;
    // QA 3b B4: nicht geladene Projekte könnten Buchungen der Person enthalten
    const nichtGeladen = this.stand.warnungen.filter((w) => w.includes('nicht geladen'));
    const sperre = nichtGeladen.length
      ? `Löschen gesperrt: ${nichtGeladen.length} Projekt(e) konnten nicht geladen werden – Buchungen nicht prüfbar. Person stattdessen deaktivieren.`
      : pruefePersonLoeschen(id, this.alleBuchungen(), this.alleAufgaben(), this.alleCqVerweise());
    if (sperre) {
      this.melde('fehler', sperre);
      return false;
    }
    const personen: Personen = { ...this.stand.personen, personen: this.stand.personen.personen.filter((x) => x.id !== id) };
    const ok = await this.mitKonfliktschutz((erzwingen) => this.repo!.speicherePersonen(personen, { erzwingen }));
    if (!ok) return false;
    await this.protokolliereStamm([{ objekt: 'person', objektId: id, aktion: 'geloescht', alt: p }]);
    this.stand = { ...this.stand, personen };
    this.melde('ok', `Person gelöscht: ${p.name}`);
    return true;
  }

  /**
   * Personalkosten eines Projekts schreiben: neu = vollständige Liste nachher.
   * Reihenfolge wie Belege: Datei → Protokoll → UI-Zustand.
   */
  async personalSchreiben(
    ordner: string,
    buchungen: Personalbuchung[],
    eintraege: Omit<ProtokollEintrag, 'ts' | 'benutzer'>[],
    erfolg: string,
  ): Promise<boolean> {
    const pd = this.stand?.projekte.find((p) => p.ordner === ordner);
    if (!pd || !this.repo || !this.stand) return false;
    const neuPd = { ...pd, personal: { ...pd.personal, buchungen } };
    const ok = await this.mitKonfliktschutz((erzwingen) => this.repo!.speicherePersonal(neuPd, { erzwingen }));
    if (!ok) return false;
    this.speichertGerade = true;
    try {
      await this.protokolliere(ordner, eintraege);
    } finally {
      this.speichertGerade = false;
    }
    this.stand = { ...this.stand, projekte: this.stand.projekte.map((p) => (p.ordner === ordner ? neuPd : p)) };
    this.melde('ok', erfolg);
    return true;
  }

  // ---------------------------------------------------------- Planung (Modul 2)

  /**
   * Aufgaben eines Projekts schreiben: aufgaben = vollständige Liste nachher.
   * Reihenfolge: planung.json → Protokoll (T15) → UI-Zustand.
   */
  async planungSchreiben(
    ordner: string,
    aufgaben: Aufgabe[],
    eintraege: Omit<ProtokollEintrag, 'ts' | 'benutzer'>[],
    erfolg?: string,
  ): Promise<boolean> {
    const pd = this.stand?.projekte.find((p) => p.ordner === ordner);
    if (!pd || !this.repo || !this.stand) return false;
    const neuPd: ProjektDaten = { ...pd, planung: { ...pd.planung, aufgaben } };
    const ok = await this.mitKonfliktschutz((erzwingen) => this.repo!.speicherePlanung(neuPd, { erzwingen }));
    if (!ok) return false;
    this.speichertGerade = true;
    try {
      await this.protokolliere(ordner, eintraege);
    } finally {
      this.speichertGerade = false;
    }
    this.ersetzeProjekt(neuPd);
    if (erfolg) this.melde('ok', erfolg);
    return true;
  }

  // ---------------------------------------------------------- Dokumente (Modul 3)

  /**
   * C&Q-Dokumente eines Projekts schreiben: cq = vollständiger Stand nachher.
   * Reihenfolge: dokumente.json → Protokoll → UI-Zustand.
   */
  async cqSchreiben(
    ordner: string,
    cq: CqDokumente,
    eintraege: Omit<ProtokollEintrag, 'ts' | 'benutzer'>[],
    erfolg?: string,
  ): Promise<boolean> {
    const pd = this.stand?.projekte.find((p) => p.ordner === ordner);
    if (!pd || !this.repo || !this.stand) return false;
    if (pd.cqFehler) {
      this.melde('fehler', 'dokumente.json ist fehlerhaft – Dokumente sind schreibgeschützt. Datei korrigieren und neu laden.');
      return false;
    }
    const neuPd: ProjektDaten = { ...pd, cq };
    const ok = await this.mitKonfliktschutz((erzwingen) => this.repo!.speichereCq(neuPd, { erzwingen }));
    if (!ok) return false;
    this.speichertGerade = true;
    try {
      await this.protokolliere(ordner, eintraege);
    } finally {
      this.speichertGerade = false;
    }
    this.ersetzeProjekt(neuPd);
    if (erfolg) this.melde('ok', erfolg);
    return true;
  }

  // ---------------------------------------------------------- Risiken (Modul 4)

  /** Modul 6: sitzungen.json schreiben (Konfliktschutz) → Protokoll → Anzeige. */
  async sitzungenSchreiben(
    ordner: string,
    daten: Sitzungen,
    eintraege: Omit<ProtokollEintrag, 'ts' | 'benutzer'>[],
    erfolg?: string,
  ): Promise<boolean> {
    const pd = this.stand?.projekte.find((p) => p.ordner === ordner);
    if (!pd || !this.repo || !this.stand) return false;
    if (pd.sitzungenFehler) {
      this.melde('fehler', 'sitzungen.json ist fehlerhaft – Sitzungen sind schreibgeschützt. Datei korrigieren und neu laden.');
      return false;
    }
    const neuPd: ProjektDaten = { ...pd, sitzungen: daten };
    const ok = await this.mitKonfliktschutz((erzwingen) => this.repo!.speichereSitzungen(neuPd, { erzwingen }));
    if (!ok) return false;
    this.speichertGerade = true;
    try {
      await this.protokolliere(ordner, eintraege);
    } finally {
      this.speichertGerade = false;
    }
    this.ersetzeProjekt(neuPd);
    if (erfolg) this.melde('ok', erfolg);
    return true;
  }

  /**
   * Risikoregister eines Projekts schreiben: daten = vollständiger Stand nachher.
   * Reihenfolge: risiken.json → Protokoll → UI-Zustand.
   */
  async risikenSchreiben(
    ordner: string,
    daten: Risiken,
    eintraege: Omit<ProtokollEintrag, 'ts' | 'benutzer'>[],
    erfolg?: string,
  ): Promise<boolean> {
    const pd = this.stand?.projekte.find((p) => p.ordner === ordner);
    if (!pd || !this.repo || !this.stand) return false;
    if (pd.risikenFehler) {
      this.melde('fehler', 'risiken.json ist fehlerhaft – Risiken sind schreibgeschützt. Datei korrigieren und neu laden.');
      return false;
    }
    const neuPd: ProjektDaten = { ...pd, risiken: daten };
    const ok = await this.mitKonfliktschutz((erzwingen) => this.repo!.speichereRisiken(neuPd, { erzwingen }));
    if (!ok) return false;
    this.speichertGerade = true;
    try {
      await this.protokolliere(ordner, eintraege);
    } finally {
      this.speichertGerade = false;
    }
    this.ersetzeProjekt(neuPd);
    if (erfolg) this.melde('ok', erfolg);
    return true;
  }

  /** Dokumentvorlagen: eingebaute + eigene aus vorlagen/ (gleicher Name ersetzt die eingebaute). */
  dokVorlagen(): DokVorlage[] {
    const eigene = this.stand?.dokVorlagen ?? [];
    const namen = new Set(eigene.map((v) => v.name));
    return [...EINGEBAUTE_DOKVORLAGEN.filter((v) => !namen.has(v.name)), ...eigene];
  }

  /** Vorlage eines Projekts (fehlt die gewählte, gilt die Standardvorlage). */
  dokVorlageFuer(pd: ProjektDaten): DokVorlage {
    const name = pd.cq.vorlage ?? STANDARD_DOKVORLAGE;
    return this.dokVorlagen().find((v) => v.name === name) ?? VORLAGE_CQ_STANDARD;
  }

  // ---------------------------------------------------------- Belege

  /** Alle Belege aller Projekte (für die projektübergreifende Duplikatprüfung). */
  alleBelege(): { projektNr: string; beleg: Beleg }[] {
    return (this.stand?.projekte ?? []).flatMap((pd) => pd.belege.belege.map((beleg) => ({ projektNr: pd.projekt.projektNr, beleg })));
  }

  /**
   * Speichert einen Beleg (neu oder geändert).
   * Reihenfolge: PDF → Lieferanten → belege.json → Protokoll → Anzeige.
   * neuerLieferant wird angelegt; letztesElement des Lieferanten wird nachgeführt.
   */
  async belegSpeichern(
    ordner: string,
    beleg: Beleg,
    opts: { pdf?: Uint8Array; neuerLieferant?: Lieferant; bestaetigteWarnungen?: string[] } = {},
  ): Promise<Beleg | null> {
    const pd = this.stand?.projekte.find((p) => p.ordner === ordner);
    if (!pd || !this.repo || !this.stand) return null;
    const alt = pd.belege.belege.find((b) => b.id === beleg.id);
    let b: Beleg = { ...beleg };
    let neuesPdf: string | null = null;
    this.speichertGerade = true;
    try {
      // Lieferanten
      let liste = [...this.stand.lieferanten.lieferanten];
      if (opts.neuerLieferant) liste.push(opts.neuerLieferant);
      const lief = liste.find((l) => l.id === b.lieferantId);
      if (!lief) throw new Error('Lieferant fehlt');
      const erstesElement = b.positionen[0]?.elementId;
      if (erstesElement && lief.letztesElement?.[pd.projekt.projektNr] !== erstesElement) {
        liste = liste.map((l) =>
          l.id === lief.id ? { ...l, letztesElement: { ...(l.letztesElement ?? {}), [pd.projekt.projektNr]: erstesElement } } : l,
        );
      }
      // PDF
      if (opts.pdf) {
        const name = dokumentName(b.datum, b.typ, lief.name, b.belegNr, await this.repo.dokumentNamen(ordner));
        b.dokument = neuesPdf = await this.repo.speicherePdf(ordner, name, opts.pdf);
      }
      const lieferanten: Lieferanten = { ...this.stand.lieferanten, lieferanten: liste };
      const lieferantenGeaendert = JSON.stringify(lieferanten) !== JSON.stringify($state.snapshot(this.stand.lieferanten));
      const belege = { ...pd.belege, belege: alt ? pd.belege.belege.map((x) => (x.id === b.id ? b : x)) : [...pd.belege.belege, b] };
      const neuPd = { ...pd, belege };
      const ok = await this.mitKonfliktschutz(async (erzwingen) => {
        if (lieferantenGeaendert) await this.repo!.speichereLieferanten(lieferanten, { erzwingen });
        await this.repo!.speichereBelege(neuPd, { erzwingen });
      });
      if (!ok) {
        await this.pdfVerwerfen(ordner, neuesPdf);
        return null;
      }
      neuesPdf = null;
      this.speichertGerade = true;
      if (opts.neuerLieferant) await this.protokolliereStamm([{ objekt: 'lieferant', objektId: opts.neuerLieferant.id, aktion: 'erstellt', neu: opts.neuerLieferant }]);
      const bestaetigt = opts.bestaetigteWarnungen?.length ? { bestaetigteWarnungen: opts.bestaetigteWarnungen } : {};
      await this.protokolliere(ordner, [
        alt
          ? { objekt: 'beleg', objektId: b.id, aktion: 'geaendert', ...belegDiff(alt, b), ...bestaetigt }
          : { objekt: 'beleg', objektId: b.id, aktion: 'erstellt', neu: b, ...bestaetigt },
      ]);
      this.stand = { ...this.stand, lieferanten, projekte: this.stand.projekte.map((p) => (p.ordner === ordner ? neuPd : p)) };
      this.melde('ok', `${alt ? 'Beleg geändert' : 'Beleg erfasst'}: ${b.belegNr}`);
      return b;
    } catch (e) {
      await this.pdfVerwerfen(ordner, neuesPdf);
      this.melde('fehler', `Beleg nicht gespeichert: ${(e as Error).message}`);
      return null;
    } finally {
      this.speichertGerade = false;
    }
  }

  /** QA B4: kein verwaistes PDF, wenn belege.json nicht geschrieben wurde (Abbruch/Konflikt/Fehler). */
  private async pdfVerwerfen(ordner: string, dokument: string | null): Promise<void> {
    if (!dokument || !this.repo) return;
    try {
      await this.repo.verwerfePdf(ordner, dokument);
    } catch {
      /* Aufräumen ist best effort */
    }
  }

  async belegLoeschen(ordner: string, id: string): Promise<boolean> {
    const pd = this.stand?.projekte.find((p) => p.ordner === ordner);
    const b = pd?.belege.belege.find((x) => x.id === id);
    if (!pd || !b || !this.repo || !this.stand) return false;
    const sperre = pruefeLoeschen(b, pd.belege.belege);
    if (sperre) {
      this.melde('fehler', sperre);
      return false;
    }
    const neuPd = { ...pd, belege: { ...pd.belege, belege: pd.belege.belege.filter((x) => x.id !== id) } };
    const ok = await this.mitKonfliktschutz((erzwingen) => this.repo!.speichereBelege(neuPd, { erzwingen }));
    if (!ok) return false;
    this.speichertGerade = true;
    try {
      await this.protokolliere(ordner, [{ objekt: 'beleg', objektId: id, aktion: 'geloescht', alt: b }]);
    } finally {
      this.speichertGerade = false;
    }
    this.stand = { ...this.stand, projekte: this.stand.projekte.map((p) => (p.ordner === ordner ? neuPd : p)) };
    this.melde('ok', `Beleg ${b.belegNr} gelöscht${b.dokument ? ' (PDF bleibt im Ordner dokumente/)' : ''}`);
    return true;
  }

  async liesDokument(ordner: string, relativ: string): Promise<Uint8Array> {
    if (!this.repo) throw new Error('Kein Datenordner');
    return this.repo.liesDokument(ordner, relativ);
  }

  // ---------------------------------------------------------- Projekte

  async projektAnlegen(daten: { projektNr: string; bezeichnung: string; beschreibung?: string }, vorlage: Vorlage): Promise<boolean> {
    if (!this.repo || !this.stand) return false;
    try {
      const p = projektAusVorlage(vorlage, daten);
      const pd = await this.repo.neuesProjekt(p);
      this.stand = { ...this.stand, projekte: [...this.stand.projekte, pd] };
      this.zuletztGespeichert = new Date();
      await this.protokolliere(pd.ordner, [
        { objekt: 'projekt', objektId: p.projektNr, aktion: 'erstellt', neu: { vorlage: vorlage.name } },
      ]);
      this.melde('ok', `Projekt ${p.projektNr} angelegt`);
      this.gehe({ seite: 'projekt', ordner: pd.ordner, ansicht: 'baum' });
      return true;
    } catch (e) {
      this.melde('fehler', (e as Error).message);
      return false;
    }
  }

  async testprojektAnlegen(): Promise<void> {
    if (!this.repo || !this.stand) return;
    try {
      const { erstelleTestdaten } = await import('../seed/testprojekt'); // 5d: erst bei Bedarf laden
      const t = erstelleTestdaten();
      // QA 3b B3: Stammdaten nur ergänzen, mit Konfliktschutz (externe Änderung → Nachfrage statt Überschreiben);
      // zuerst Stammdaten, dann Projekt (keine Personalbuchungen auf fehlende Personen).
      const vorhandenePers = new Set(this.stand.personen.personen.map((p) => p.id));
      const personen: Personen = {
        ...this.stand.personen,
        personen: [...this.stand.personen.personen, ...t.personen.personen.filter((p) => !vorhandenePers.has(p.id))],
      };
      const vorhandene = new Set(this.stand.lieferanten.lieferanten.map((l) => l.id));
      const lieferanten = {
        ...this.stand.lieferanten,
        lieferanten: [...this.stand.lieferanten.lieferanten, ...t.lieferanten.lieferanten.filter((l) => !vorhandene.has(l.id))],
      };
      // QA 4 B5: Zustand nach jedem Schreibschritt nachführen und Stammdaten protokollieren (H1)
      const neuePers = t.personen.personen.filter((p) => !vorhandenePers.has(p.id));
      if (neuePers.length) {
        if (!(await this.mitKonfliktschutz((erzwingen) => this.repo!.speicherePersonen(personen, { erzwingen })))) return;
        this.stand = { ...this.stand, personen };
        await this.protokolliereStamm(neuePers.map((p) => ({ objekt: 'person' as const, objektId: p.id, aktion: 'erstellt' as const, neu: { ...p } })));
      }
      const neueLief = t.lieferanten.lieferanten.filter((l) => !vorhandene.has(l.id));
      if (neueLief.length) {
        if (!(await this.mitKonfliktschutz((erzwingen) => this.repo!.speichereLieferanten(lieferanten, { erzwingen })))) return;
        this.stand = { ...this.stand, lieferanten };
        await this.protokolliereStamm(neueLief.map((l) => ({ objekt: 'lieferant' as const, objektId: l.id, aktion: 'erstellt' as const, neu: { ...l } })));
      }
      const pd = await this.repo.neuesProjekt(t.projekt, t.belege, t.personal, t.planung, t.cq, t.risiken, t.sitzungen);
      this.stand = { ...this.stand!, projekte: [...this.stand!.projekte, pd] };
      this.zuletztGespeichert = new Date();
      await this.protokolliere(pd.ordner, [{ objekt: 'projekt', objektId: t.projekt.projektNr, aktion: 'erstellt', neu: { testdaten: true } }]);
      this.melde('ok', `Testprojekt ${t.projekt.projektNr} (fiktive Testdaten) angelegt`);
    } catch (e) {
      this.melde('fehler', (e as Error).message);
    }
  }

  // ---------------------------------------------------------- Einstellungen / Vorlagen

  async speichereConfig(c: Config): Promise<boolean> {
    if (!this.repo || !this.stand) return false;
    const ok = await this.mitKonfliktschutz((erzwingen) => this.repo!.speichereConfig(c, { erzwingen }));
    if (ok) {
      this.stand = { ...this.stand, config: c };
      setzeFeiertage(c.feiertage); // Q1
      this.melde('ok', 'Einstellungen gespeichert');
    }
    return ok;
  }

  async speichereVorlage(v: Vorlage): Promise<void> {
    if (!this.repo || !this.stand) return;
    try {
      await this.repo.speichereVorlage(v);
      const andere = this.stand.vorlagen.filter((x) => x.name !== v.name);
      this.stand = { ...this.stand, vorlagen: [...andere, v] };
      this.zuletztGespeichert = new Date();
      this.melde('ok', `Vorlage «${v.name}» gespeichert`);
    } catch (e) {
      this.melde('fehler', (e as Error).message);
    }
  }

  vorlagen(): Vorlage[] {
    const v = this.stand?.vorlagen ?? [];
    return v.length ? v : [STANDARD_VORLAGE];
  }

  /** Planungsvorlagen: eingebaute (C&Q erweitert = Standard, N1) + eigene aus vorlagen/. */
  planungVorlagen(): PlanungVorlage[] {
    const eigene = this.stand?.planungVorlagen ?? [];
    const namen = new Set(eigene.map((v) => v.name));
    return [...EINGEBAUTE_PLANUNGSVORLAGEN.filter((v) => !namen.has(v.name)), ...eigene];
  }

  async speicherePlanungVorlage(v: PlanungVorlage): Promise<boolean> {
    if (!this.repo || !this.stand) return false;
    try {
      await this.repo.speicherePlanungVorlage(v);
      const andere = this.stand.planungVorlagen.filter((x) => x.name !== v.name);
      this.stand = { ...this.stand, planungVorlagen: [...andere, v] };
      this.zuletztGespeichert = new Date();
      this.melde('ok', `Planungsvorlage «${v.bezeichnung}» gespeichert`);
      return true;
    } catch (e) {
      this.melde('fehler', (e as Error).message);
      return false;
    }
  }

  // ---------------------------------------------------------- ZIP

  /** Download lokal über Blob-URL (kein Netzwerk). */
  herunterladen(daten: BlobPart, name: string, typ: string): void {
    const url = URL.createObjectURL(new Blob([daten], { type: typ }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  /** Tabellen-Export (CSV je Tabelle oder XLSX; «alles» = eine XLSX mit allen Blättern). */
  async exportieren(pd: ProjektDaten, art: ExportArt, format: 'csv' | 'xlsx'): Promise<void> {
    if (!this.stand || !this.repo) return;
    try {
      const el = pd.projekt.elemente;
      const t: Record<Exclude<ExportArt, 'alles'>, () => Promise<Tabelle>> = {
        struktur: async () => tabelleStruktur(el, this.kennzahlen(pd)),
        belege: async () => tabelleBelege(pd.belege.belege, el, this.stand!.lieferanten.lieferanten),
        personal: async () => tabellePersonal(pd.personal.buchungen, el, this.stand!.personen.personen),
        punch: async () => tabellePunch(sortierePunch(pd.cq.punch), pd.cq.systeme, this.stand!.personen.personen, this.stand!.lieferanten.lieferanten),
        protokoll: async () => tabelleProtokoll((await this.repo!.ladeProtokoll(pd.ordner)).eintraege),
        stammprotokoll: async () => tabelleProtokoll((await this.repo!.ladeStammProtokoll()).eintraege, 'Stammdaten-Protokoll'),
      };
      const tabellen = art === 'alles' ? await Promise.all([t.struktur(), t.belege(), t.personal(), ...(pd.cq.punch.length ? [t.punch()] : []), t.protokoll()]) : [await t[art]()];
      const name = exportName(pd.projekt.projektNr, art === 'alles' ? 'Gesamt' : tabellen[0]!.name, heuteIso(), format);
      if (format === 'csv') {
        if (tabellen.length !== 1) throw new Error('CSV enthält nur eine Tabelle');
        this.herunterladen(zuCsv(tabellen[0]!), name, 'text/csv;charset=utf-8');
      } else {
        const { erstelleXlsx } = await import('../storage/xlsx');
        this.herunterladen(erstelleXlsx(tabellen) as BlobPart, name, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      }
      this.melde('ok', `Export erstellt: ${name}`);
    } catch (e) {
      this.melde('fehler', `Export fehlgeschlagen: ${(e as Error).message}`);
    }
  }

  async zipExport(): Promise<void> {
    if (!this.repo) return;
    try {
      const zip = await this.repo.exportZip(APP_VERSION);
      const name = `projekt-cockpit_${this.ordnerName}_${zeitstempel().slice(0, 16).replace(/[:T]/g, '-')}.zip`;
      this.herunterladen(zip as BlobPart, name, 'application/zip');
      this.melde('ok', `Export erstellt: ${name}`);
    } catch (e) {
      this.melde('fehler', `Export fehlgeschlagen: ${(e as Error).message}`);
    }
  }

  async zipPruefen(datei: File): Promise<ZipPruefung> {
    const { pruefeZip } = await import('../storage/zipcore');
    return pruefeZip(new Uint8Array(await datei.arrayBuffer()));
  }

  /** AC1: Projekt entfernen (Sicherung als ZIP in .backup/, wieder einlesbar über «Projekte hinzufügen (ZIP)»). */
  async projektEntfernen(ordner: string): Promise<boolean> {
    if (!this.repo || !this.stand) return false;
    const pd = this.stand.projekte.find((p) => p.ordner === ordner);
    if (!pd) return false;
    try {
      const sicherung = await this.repo.projektEntfernen(ordner, APP_VERSION);
      this.stand = { ...this.stand, projekte: this.stand.projekte.filter((p) => p.ordner !== ordner) };
      if (this.letzterOrdner === ordner) this.letzterOrdner = null;
      const r = this.route;
      if (r.seite === 'projekt' && r.ordner === ordner) this.gehe({ seite: 'uebersicht' });
      this.zuletztGespeichert = new Date();
      this.melde('ok', `Projekt ${pd.projekt.projektNr} entfernt – Sicherung: ${sicherung}`);
      return true;
    } catch (e) {
      this.melde('fehler', `Entfernen fehlgeschlagen: ${(e as Error).message}`);
      return false;
    }
  }

  /** AB2: ZIP mit Projektordnern prüfen (bestehende Ordner werden nie überschrieben). */
  async projektZipPruefen(datei: File): Promise<ProjektZipPruefung> {
    const { pruefeProjektZip } = await import('../storage/zipcore');
    return pruefeProjektZip(new Uint8Array(await datei.arrayBuffer()), (this.stand?.projekte ?? []).map((p) => p.ordner));
  }

  /** AB2: Projekte ergänzen, protokollieren, neu laden. */
  async projekteHinzufuegen(p: ProjektZipPruefung): Promise<boolean> {
    if (!this.repo) return false;
    const neu = p.projekte.filter((x) => !x.hinderungsgrund);
    if (!neu.length) return false;
    try {
      const r = await this.repo.projekteHinzufuegen(neu);
      for (const o of r.ok) await this.protokolliere(o, [{ objekt: 'projekt', objektId: o, aktion: 'erstellt', neu: { import: 'ZIP' } }]);
      await this.neuLaden();
      this.zuletztGespeichert = new Date();
      if (r.ok.length) this.melde('ok', `${r.ok.length === 1 ? 'Projekt' : 'Projekte'} hinzugefügt: ${r.ok.join(', ')}`);
      if (r.fehler.length) this.melde('fehler', `Nicht hinzugefügt: ${r.fehler.join('; ')}`);
      return r.ok.length > 0;
    } catch (e) {
      this.melde('fehler', `Hinzufügen fehlgeschlagen: ${(e as Error).message}`);
      return false;
    }
  }

  async zipImport(p: ZipPruefung): Promise<void> {
    if (!this.repo) return;
    try {
      await this.repo.importZip(p, APP_VERSION);
      await this.neuLaden();
      this.zuletztGespeichert = new Date();
      this.melde('ok', `Import abgeschlossen: ${p.dateien.size} Dateien wiederhergestellt`);
      this.gehe({ seite: 'uebersicht' });
    } catch (e) {
      this.melde('fehler', `Import fehlgeschlagen: ${(e as Error).message}`);
      // QA 4 B4: Anzeige an den tatsächlichen Ordnerinhalt angleichen (Konfliktprüfung wieder scharf)
      await this.neuLaden().catch(() => undefined);
    }
  }
}

export const app = new AppZustand();

/** Hilfsfunktion für die Anzeige: Elemente eines Projekts nach ID. */
export function elementById(pd: ProjektDaten, id: string | undefined): Element | undefined {
  return id ? pd.projekt.elemente.find((e) => e.id === id) : undefined;
}

/** Nur geänderte Felder für das Protokoll. */
export function belegDiff(alt: Beleg, neu: Beleg): { alt: Record<string, unknown>; neu: Record<string, unknown> } {
  const a: Record<string, unknown> = {};
  const n: Record<string, unknown> = {};
  const keys = new Set([...Object.keys(alt), ...Object.keys(neu)]) as Set<keyof Beleg>;
  for (const k of keys) {
    if (k === 'geaendert') continue;
    if (JSON.stringify(alt[k]) !== JSON.stringify(neu[k])) {
      a[k] = alt[k];
      n[k] = neu[k];
    }
  }
  return { alt: a, neu: n };
}
