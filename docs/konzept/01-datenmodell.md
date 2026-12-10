# Phase 1 – Datenmodell und Ordnerstruktur

Stand: 10.12.2026 · Status: Entwurf zur Freigabe

## 1. Grundsätze

| # | Grundsatz | Begründung |
|---|---|---|
| G1 | Alle Geldbeträge als **Integer in Rappen** (bzw. Cent bei EUR), Feldnamen enden auf `Rp` | Keine Float-Rundungsfehler |
| G2 | Prozentsätze als **Basispunkte** (8.1 % = `810`), Feldnamen enden auf `Bp` | exakt, ganzzahlig |
| G3 | EUR→CHF-Kurs als **Integer × 1'000'000** = CHF je 1 EUR (0.952300 = `952300`), Feld `kursMikro`. Eingaben mit mehr als 6 Nachkommastellen werden abgelehnt, nicht gerundet | 6 Nachkommastellen reichen für Bankkurse |
| G4 | Rundung: kaufmännisch (half away from zero), **einmal je Position**, nur in `src/domain/money.ts`; Zwischenprodukte (z. B. Betrag × kursMikro) mit **BigInt** | nachvollziehbar, testbar, kein Überlauf über 2^53 |
| G5 | Interne IDs = UUID (`crypto.randomUUID()`); die PSP-Nummer ist ein **änderbares Attribut** | Umbenennen/Verschieben ohne Brüche in Belegen |
| G6 | Strukturelemente als **flache Liste mit `parentId`** | Verschieben = 1 Feld ändern; einfache Aggregation |
| G7 | Jede Datei hat `schemaVersion`; Migrationen beim Laden | spätere Module ohne Datenverlust |
| G8 | Datum in JSON ISO `YYYY-MM-DD`, Zeitstempel ISO 8601 mit Zeitzone | eindeutig, sortierbar |
| G9 | Gespeicherte Belegwerte gelten; abgeleitete Werte (Summen, Rest, %) werden **nie gespeichert**, immer berechnet | keine Inkonsistenz |

## 2. Ordnerstruktur Datenordner

```
<Datenordner>/
  config.json                               Einstellungen (global)
  lieferanten.json                          Lieferantenstamm (global)       [ANNAHME: global statt je Projekt]
  vorlagen/
    kostenstruktur-standard.json            Vorlage «Standard»
  projekte/
    I.12578/
      projekt.json                          Stammdaten, Struktur, Budgets, Nachträge
      belege.json                           Offerten, Bestellungen, Rechnungen
      protokoll.json                        Änderungsprotokoll (nur anhängen)  [ANNAHME: eigene Datei]
      dokumente/
        2026-11-14_Rechnung_Muster-AG_R-4711.pdf
  .backup/                                  letzte Version je Datei vor dem Überschreiben [ANNAHME]
```

- Ordnername Projekt = Projektnummer, für Dateisysteme bereinigt (`/ \ : * ? " < > |` → `-`).
- PDF-Name: `<JJJJ-MM-TT>_<Typ>_<Lieferant>_<Beleg-Nr>.pdf`, Lieferant/Nr. bereinigt, Leerzeichen → `-`, max. 120 Zeichen. Kollision → Suffix `_2`, `_3`.
  [ANNAHME] ISO-Datum im Dateinamen (statt TT.MM.JJJJ), damit der Explorer chronologisch sortiert.

### Schreiben und Konflikte
1. Vor dem Schreiben: `lastModified` der Datei mit dem Wert beim Laden vergleichen. Abweichend → Dialog «Datei wurde extern geändert: neu laden / trotzdem überschreiben / abbrechen».
2. Bisherige Datei nach `.backup/<pfad>.bak` kopieren.
3. Schreiben mit `createWritable()`: Chrome/Edge schreibt in eine temporäre `.crswap`-Datei und ersetzt das Original erst bei `close()` → atomar. Bei Fehler `abort()`, Original bleibt unverändert.
4. Neues `lastModified` merken.

### Ordner-Berechtigung
`FileSystemDirectoryHandle` in IndexedDB (`projekt-cockpit` / `handles`). Beim Start: `queryPermission` → bei `prompt` Schaltfläche «Ordner <Name> wieder öffnen» (`requestPermission` braucht eine Nutzeraktion).

## 3. Dateien im Detail

### 3.1 `config.json`
| Feld | Typ | Beispiel | Bemerkung |
|---|---|---|---|
| schemaVersion | int | 1 | |
| benutzerKuerzel | string | "NF" | Kopfzeile, Protokoll |
| vergleichsbasis | "netto" \| "brutto" | "netto" | [ANNAHME] Standard netto |
| ampel.orangeAbBp | int | 8000 | 80.00 % |
| ampel.rotUeberBp | int | 10000 | > 100.00 % |
| mwstSaetze[] | {code, bezeichnung, satzBp, standard} | {"code":"N","bezeichnung":"Normalsatz","satzBp":810} | 810 / 260 / 380 / 0 |
| standardVorlage | string | "kostenstruktur-standard" | |

### 3.2 `vorlagen/<name>.json`
Gleicher Aufbau wie `projekt.json → elemente[]`, jedoch mit **relativen Nummern-Suffixen** (`.01`, `.699`, `.699.01`) und Budget 0. Beim Anlegen eines Projekts: Kopie, Präfix = Projektnummer, neue UUIDs.

### 3.3 `projekt.json`
```jsonc
{
  "schemaVersion": 1,
  "projektNr": "I.12578",
  "bezeichnung": "Kapazitätserweiterung (Testdaten)",
  "status": "freigegeben",            // geplant | freigegeben | abgeschlossen
  "beschreibung": "",
  "erstellt": "2026-12-10T09:00:00+01:00",
  "vorlage": "kostenstruktur-standard",
  "testdaten": true,
  "elemente": [
    { "id": "e-root", "parentId": null, "nummer": "I.12578", "bezeichnung": "Kapazitätserweiterung",
      "status": "freigegeben", "sort": 0, "budgetVorgabeRp": 19745000 },
    { "id": "e-01",  "parentId": "e-root", "nummer": "I.12578.01",     "bezeichnung": "Kapazitätserweiterung", "status": "freigegeben", "sort": 0 },
    { "id": "e-699", "parentId": "e-01",   "nummer": "I.12578.01.699", "bezeichnung": "Apparate & Maschinen",  "status": "freigegeben", "sort": 0 },
    { "id": "e-699-01", "parentId": "e-699", "nummer": "I.12578.01.699.01", "bezeichnung": "Apparate & Maschinen",
      "status": "freigegeben", "sort": 0,
      "budgetOriginalRp": 14500000,
      "nachtraege": [ { "id": "n-1", "datum": "2026-12-01", "betragRp": 500000, "begruendung": "Zusatzpumpe" } ] }
  ]
}
```
Regeln:
- **Blatt** = Element ohne Kinder. Nur Blätter haben `budgetOriginalRp` und `nachtraege` (Nachtrag darf negativ sein).
- **Budget aktuell (Blatt)** = `budgetOriginalRp + Σ nachtraege.betragRp`.
- **Budget (oberes Element)** = Σ Budget aktuell der Blätter darunter.
- **Budget aktuell < 0** (durch negativen Nachtrag) → Fehler, Speichern gesperrt.
- `budgetVorgabeRp` (optional, nur obere Ebenen) = Vergleichswert, z. B. Projektgenehmigung. ≠ Summe → Markierung «Abweichung»; **Abweichung = Summe − Vorgabe** (positiv = Summe über Vorgabe).
- Wird ein Blatt durch ein neues Kind zum oberen Element: nur zulässig, wenn es **keine Belege** hat; Budget/Nachträge werden auf das neue Kind übertragen (Dialog).
- Wird ein oberes Element durch Löschen aller Kinder wieder Blatt: `budgetOriginalRp = 0` mit Hinweis. [ANNAHME]
- Löschen: nur ohne Belege (Offerten, Bestellungen, Rechnungen) und ohne Kinder (Teilbaum: nur wenn kein Blatt darunter Belege hat).
- Verschieben: kein Zyklus (nicht unter eigene Nachkommen); Ziel darf kein Blatt mit Belegen sein (es würde zum oberen Element); ein Blatt mit Belegen bleibt beim Verschieben Blatt → zulässig.
- Status je Element manuell; `abgeschlossen` → neue Rechnungen nur mit Warnung. [ANNAHME]

### 3.4 `belege.json`
```jsonc
{
  "schemaVersion": 1,
  "belege": [
    {
      "id": "uuid",
      "typ": "rechnung",                 // offerte | bestellung | rechnung
      "lieferantId": "uuid",
      "belegNr": "R-4711",
      "datum": "2026-11-14",
      "faelligAm": "2026-12-14",         // optional
      "bezahltAm": null,                 // optional, nur Rechnung; für «fällige Rechnungen» [ANNAHME]
      "waehrung": "EUR",                 // CHF | EUR
      "kursMikro": 952300,               // nur bei EUR, Pflicht
      "nettoRp": 1000000,                // Belegwährung
      "mwstSatzBp": 810,                 // frei wählbar (z. B. ausländische MWST bei EUR)
      "mwstRp": 81000,                   // Belegwert; brutto = netto + mwst zwingend
      "bruttoRp": 1081000,
      "positionen": [                    // ≥ 1; Summe = Belegtotal in CHF (exakt)
        { "elementId": "e-699-01", "nettoBwRp": 1000000, "nettoChfRp": 952300, "bruttoChfRp": 1029436 }
      ],
      "offerteId": null,                 // optional, Verknüpfung zu Offerte
      "bestellungId": null,              // nur Rechnung: baut Obligo dieser Bestellung ab (gleicher Lieferant)
      "bestellungErledigt": false,       // nur Bestellung: manuell «erledigt» → Rest-Obligo 0
      "bemerkung": "",
      "dokument": "dokumente/2026-11-14_Rechnung_Muster-AG_R-4711.pdf",
      "erfasst": "2026-12-10T09:12:00+01:00",
      "geaendert": "2026-12-10T09:12:00+01:00",
      "testdaten": true
    }
  ]
}
```
Abgeleitete Werte (nicht gespeichert, berechnet in `src/domain`):
- `nettoChfRp` gesamt = round(nettoRp × kursMikro / 1'000'000); bei CHF = nettoRp. Analog brutto (eigene Rundung aus `bruttoRp`).
- Positionen: Σ `nettoChfRp` = Netto CHF gesamt **und** Σ `bruttoChfRp` = Brutto CHF gesamt, sonst Speichern gesperrt.
- Prüfungen beim Speichern: `bruttoRp = nettoRp + mwstRp` (sonst **Fehler**); Abweichung |mwstRp − round(nettoRp × satzBp / 10'000)| = 0 → ok, = 1 Rp → **Hinweis**, > 1 Rp → **Warnung** (Speichern nach einmaliger Bestätigung, Entscheid G1), jeweils mit Differenz im Text (RND-06).
- `nettoBwRp` je Position = Anteil in Belegwährung (bei CHF = nettoChfRp); Σ = nettoRp. Dient dem Obligo-Abbau bei EUR.
- Split: Regeln gemäss `03-testfaelle-buchungslogik.md` Abschnitt 0 (Anteile in Bp, Σ = 10'000; Rest an grössten Anteil; netto und brutto je separat).
- Ändern sich Kurs oder Beträge nach einem Split, werden die Positionen nach derselben Regel neu verteilt und müssen bestätigt werden.
- Gutschrift = Rechnung mit negativen Beträgen. [ANNAHME]
- Ein MWST-Satz je Beleg. [ANNAHME] Gemischte Sätze (8.1 % / 2.6 %) → Beleg aufteilen bzw. später MWST je Position (offener Punkt).
- Löschen von Belegen: Bestellung mit verknüpften Rechnungen und Offerte mit Verknüpfungen erst nach Lösen der Verknüpfung.
- Duplikatprüfung: Lieferantenname normalisiert (trim, Gross/Klein, Mehrfach-Leerzeichen) + Beleg-Nr. normalisiert (zusätzlich Trennzeichen `- _ / .` und Leerzeichen ignoriert), **je Belegtyp, projektübergreifend** → Warnung mit einmaliger Bestätigung, im Protokoll als `bestaetigteWarnungen` (G1) (Frühwarnung im Formular, sobald Lieferant + Nr. erfasst).

### 3.5 Kennzahlen je Element (Vergleichsbasis netto oder brutto gemäss config)
Das Budget gilt in der gewählten Vergleichsbasis; beim Umschalten ändern sich nur Offeriert/Obligo/Ist, das Budget nicht. Die UI zeigt die aktive Basis sichtbar an («Werte netto»).

| Kennzahl | Formel (Blatt) | Obere Ebene |
|---|---|---|
| Budget | Original + Σ Nachträge | Σ Kinder |
| Offeriert | Σ Positionen typ=offerte | Σ Kinder |
| Obligo | Σ über Bestellungen: je (Bestellung, Element) max(0, Σ Bestellpos − Σ Rechnungspos mit dieser `bestellungId` auf **diesem** Element); 0 wenn `bestellungErledigt`. Rechnung auf ein Element, das nicht in der Bestellung vorkommt → **Fehler, Speichern gesperrt** (Entscheid E1, SAP-Logik). Bei EUR: Abbau in Belegwährung (`nettoBwRp`), Rest-Obligo × Bestellkurs | Σ Kinder |
| Ist | Σ Positionen typ=rechnung | Σ Kinder |
| Rest | Budget − Obligo − Ist (darf negativ sein) | gleich |
| Ausschöpfung % | (Obligo + Ist) / Budget, Anzeige 1 Nachkommastelle; Budget 0 und (O+I) > 0 → «n/a», rot; 0/0 → «–», neutral | gleich |
| Ist-Quote % | Ist / Budget (Zusatzspalte) | gleich |
| Ampel | exakter Integer-Vergleich (nicht auf gerundetem Anzeigewert): < orange → grün; orange … rot → orange; > rot → rot | gleich |

[ANNAHME / F3] Die Ausschöpfung zählt Obligo mit (Verpflichtung = verbraucht); Ist-Quote separat.

### 3.6 `lieferanten.json`
```jsonc
{ "schemaVersion": 1,
  "lieferanten": [
    { "id": "uuid", "name": "Muster Apparatebau AG", "uid": "CHE-000.000.000", "ibans": ["CH00 0000 0000 0000 0000 0"],
      "stichworte": ["Muster Apparatebau"],     // für Texterkennung
      "letztesElement": { "I.12578": "e-699-01" },
      "testdaten": true } ] }
```
Lieferant wird beim ersten Beleg automatisch angelegt; Erkennung im PDF über IBAN → UID → Stichworte.

### 3.7 `protokoll.json` (nur anhängen)
```jsonc
{ "schemaVersion": 1,
  "eintraege": [
    { "ts": "2026-12-10T09:12:00+01:00", "benutzer": "NF", "objekt": "beleg", "objektId": "uuid",
      "aktion": "erstellt", "alt": null, "neu": { /* Beleg-Snapshot */ } } ] }
```
Aktionen: `erstellt`, `geaendert` (nur geänderte Felder in alt/neu), `geloescht`, `budget-nachtrag`, `budget-geaendert`, `element-*`.
[ANNAHME] Auch Budget- und Strukturänderungen werden protokolliert (nicht nur Buchungen).
Objekte: `beleg`, `element`, `budget`, `projekt`, `personalkosten` (Phase 3b; alt/neu gemäss `buchungDiff`).

### 3.8 `personen.json` und `projekte/<Projektnr>/personalkosten.json` (Phase 3b, D2/D3/D5)
Schemas: `schema/personen.schema.json`, `schema/personalkosten.schema.json`. Logik: `src/domain/personal.ts`.

**`personen.json`** (global im Datenordner, gemeinsam für Personalkosten und später Aufgaben, D5)

| Feld | Typ | Regel |
|---|---|---|
| `id`, `name` | string | Pflicht; gleicher Name → Warnung |
| `kuerzel` | string | Pflicht, **eindeutig** (getrimmt, case-insensitive) → sonst Fehler |
| `rolle`, `email`, `teamsUpn` | string, optional | E-Mail/UPN-Format geprüft; `teamsUpn` nur falls ≠ E-Mail |
| `sollstundenMonat` | int, 1/100 h | 1 … 30'000 (0.01 … 300.00 h) bei 100 % |
| `stundensaetze[]` | `{ abMonat: "YYYY-MM", satzRp }` | Satz gilt ab Monat (inkl.) bis zum nächsten Eintrag; `abMonat` eindeutig; Reihenfolge egal; `satzRp` > 0 |
| `aktiv` | bool | Löschen nur ohne Buchungen in allen Projekten, sonst deaktivieren |

**`personalkosten.json`** (je Projekt; nur Ist, D3)

| Feld | Typ | Regel |
|---|---|---|
| `personId`, `monat` (`YYYY-MM`), `elementId` | | Nur Blattelemente. Kombination Person + Monat + Element eindeutig → sonst Fehler |
| `pensumBp` | int | 1 … 10'000 (0.01 … 100 %); Σ je Person und Monat über alle Projekte > 100 % → Warnung |
| `sollstundenMonat`, `satzRp` | int | **Momentaufnahme** beim Buchen [ANNAHME]: spätere Änderungen an der Person ändern gebuchte Ist-Kosten nicht. Satz ≠ gültiger Satz des Monats → Warnung |
| `betragRp` | int | `round(pensumBp × sollstundenMonat × satzRp / 1'000'000)`, half away from zero, **einmal** gerundet, Zwischenprodukt BigInt. Abweichung → Fehler |
| `bemerkung`, `erfasst`, `geaendert`, `testdaten` | | wie Belege |

Beispiel: 50 % × 182.00 h × 120.00 CHF → `5000 × 18200 × 12000 / 1'000'000 = 1'092'000` Rp = 10'920.00 CHF.
Kennzahlen: Personalkosten zählen als **Ist** (ohne MWST), in netto- und brutto-Basis gleich; kein Obligo, keine Offerte.
Weitere Warnungen: Person inaktiv, Element abgeschlossen, Monat in der Zukunft. «Vormonat übernehmen» übernimmt Pensum und Element, bestimmt Satz und Sollstunden neu aus der Person; ausgelassen: bereits vorhandene Kombination, inaktive Personen, kein gültiger Satz [ANNAHME].

## 4. Extractor-Schnittstelle (Stufe 2 vorbereitet)
```ts
interface BelegVorschlag { feld: BelegFeld; wert: string | number; quelle: 'muster' | 'lieferant' | 'ki'; sicherheit: 0..1; }
interface Extractor {
  id: string;                                  // 'pdfjs-regex' | später 'ki-api'
  kannVerarbeiten(pdf: ArrayBuffer): Promise<boolean>;
  extrahiere(pdf: ArrayBuffer, kontext: { lieferanten: Lieferant[] }): Promise<BelegVorschlag[]>;
}
```
Stufe 1: `PdfJsRegexExtractor`. Kein Text (Scan) → leere Liste + Hinweis «manuelle Erfassung».

## 5. ZIP-Export/-Import
- Export: gesamter Datenordner (ohne `.backup/`) + `manifest.json` (Exportzeit, App-Version, Datei-Liste mit SHA-256).
- Import: Manifest + Hashes prüfen → Vorschau (Projekte, Anzahl Belege) → nur in **leeren** Ordner oder nach Bestätigung «bestehende Daten ersetzen» (vorher automatisches Sicherungs-ZIP).
- Bibliothek: `fflate` (MIT, klein, lokal gebündelt).
