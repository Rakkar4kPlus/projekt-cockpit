# CLAUDE.md – Projekt-Cockpit

Persönliches, modulares Projektmanagement-Tool (Arbeitstitel «Projekt-Cockpit» [ANNAHME]).
Modul 1: Budget, Kostenstruktur (PSP-artig), Belegerfassung.
Weitere Module: Planung (2), Dokumente (3), Risiken (4), Übersicht über alle Projekte (5); als Nächstes Sitzungsprotokolle (Jour fixe) und Punchliste (T4).

## Kommunikation
- Deutsch (Schweiz, «ss» statt «ß»), kurz, strukturiert.
- Annahmen immer als **[ANNAHME]** kennzeichnen. Nichts erfinden.
- Vor jeder Phase: kurzer Plan. Nach jeder Phase: Bericht «erledigt / offen / Entscheide nötig».
- Am Ende jeder Phase **STOPP** und auf Freigabe warten.

## Phasen
| Phase | Inhalt | Abschluss |
|---|---|---|
| 0 | Setup & Klärung: CLAUDE.md, Subagents, max. 5 offene Fragen | STOPP |
| 1 | Konzept: JSON-Schema, Ordnerstruktur, Screen-Entwürfe (5 Ansichten), Testfälle Buchungslogik | STOPP |
| 2 | Grundgerüst: Ordnerwahl, Datenhaltung, Projekte, Strukturbaum mit Budgets, Vorlage | qa-reviewer → STOPP |
| 3a | Belege: Upload, PDF-Ansicht, pdf.js-Vorschläge, Schnellerfassung, Buchen, Splitten, Duplikate, Änderungsprotokoll | qa-reviewer → STOPP |
| 3b | Personen, Stundensätze, Personalkosten je Monat (Ist) | qa-reviewer → STOPP |
| 4 | Cockpit, Export, Deployment GitHub Pages, Kurzanleitung, offene Punkte | Abschlussbericht |

## Harte Regeln (nicht verhandelbar)
1. **Reine Frontend-App**, statisch auf GitHub Pages. Kein Server, keine DB, keine kostenpflichtigen Dienste.
2. **Keine Telemetrie, keine externen Aufrufe mit Belegdaten.** Keine CDNs zur Laufzeit – alle Abhängigkeiten (inkl. pdf.js-Worker) werden gebündelt.
3. **Daten nur im lokalen Datenordner** (File System Access API). Nichts im Repo, nichts online. Keine echten Firmendaten im Repo – Seed-Daten sind fiktiv und als `"testdaten": true` gekennzeichnet.
4. **Geldbeträge intern als Rappen (Integer)**. Nie Float für Geld. Umrechnung/Rundung nur in `src/domain/money.ts`.
5. **Buchungen nur auf Blattelemente.** Budgets auf Blattebene; obere Ebenen = Summe (eigener Wert oben nur zur Abweichungsprüfung).
6. **Löschen von Elementen nur ohne Buchungen.**
7. **Schreiben atomar**: temporäre Datei → ersetzen; externe Änderung (mtime/Hash) erkennen und warnen.
8. **Nutzer bestätigt immer** automatisch erkannte Belegwerte (pdf.js-Vorschläge sind nur Vorschläge).
9. Browser: Chrome/Edge Desktop. Andere Browser: klare Meldung, kein Absturz. ZIP-Export/-Import als Backup.

## Fachliche Konventionen
- Zahlenformat CH: `197'450.00` (Apostroph als Tausendertrenner, Punkt als Dezimalzeichen), Währung nachgestellt «CHF».
- Datum: `TT.MM.JJJJ` in der UI; ISO `YYYY-MM-DD` in JSON.
- Budgetvergleich standardmässig **netto** (exkl. MWST) [ANNAHME], umschaltbar in `config.json`.
- MWST-Sätze CH (Stand 2024 ff.): 8.1 % / 3.8 % / 2.6 % / 0 % – als Konfiguration, nicht hart codiert.
- Ampel: grün < 80 %, orange 80–100 %, rot > 100 % (konfigurierbar).
- Offerte = Info («offeriert»), keine Kosten. Bestellung = Obligo, wird durch verknüpfte Rechnungen abgebaut. Rechnung = Ist-Kosten (Split möglich, Summe muss aufgehen).
- Rest = Budget − Obligo − Ist. Budget aktuell = Originalbudget + Σ Nachträge (je Blattelement).
- Duplikat: gleicher Lieferant + gleiche Beleg-Nr. → Warnung (nicht Blockade).
- Jede Änderung an Buchungen → Änderungsprotokoll mit Zeitstempel je Projekt.

## Datenordner (Zielstruktur)
```
<Datenordner>/
  config.json
  vorlagen/kostenstruktur-standard.json
  projekte/<Projektnr>/projekt.json      Struktur, Budgets
  projekte/<Projektnr>/belege.json       Buchungen, Offerten
  personen.json                          Personen, Stundensätze (global, D5)
  protokoll-stammdaten.json              Änderungen an Personen/Lieferanten (H1)
  projekte/<Projektnr>/protokoll.json    Änderungsprotokoll [ANNAHME: eigene Datei]
  projekte/<Projektnr>/personalkosten.json  Personalkosten je Monat (Ist)
  projekte/<Projektnr>/planung.json       Zeitplan, Aufgaben, Pendenzen (Modul 2)
  projekte/<Projektnr>/dokumente.json     C&Q-Systeme, Dokumente, Abweichungen, Punchliste (Modul 3)
  projekte/<Projektnr>/risiken.json       Risikoregister (Modul 4)
  projekte/<Projektnr>/sitzungen.json     Sitzungsprotokolle (Jour fixe)
  projekte/<Projektnr>/dokumente/        <Datum>_<Typ>_<Lieferant>_<Nr>.pdf
```

## Technik
- Vite + TypeScript (strict) + **Svelte 5** (Entscheid Phase 0).
- Tests: Vitest. Pflicht: Unit-Tests für Aggregation, Rundung, Währung, MWST, Splits, Duplikate.
- Deployment: GitHub Actions → GitHub Pages.
- Belegerkennung hinter einem `Extractor`-Interface (Stufe 1: pdf.js + Regex; Stufe 2 KI später, **nicht bauen**).
- Schichten: `src/domain` (reine Logik, ohne Browser-APIs, voll getestet) · `src/storage` (FS Access, IndexedDB, ZIP) · `src/ui`.

## Befehle (ab Phase 2)
```bash
npm run dev        # Entwicklungsserver
npm run test       # Vitest
npm run build      # Produktionsbuild
npm run lint
```

## Subagents (`.claude/agents/`)
- **design-expert** – Designsystem, Layout, WCAG 2.1 AA.
- **controlling-expert** – Datenmodell, Buchungslogik, Testfälle mit erwarteten Ergebnissen.
- **qa-reviewer** – Prüfung nach jeder Umsetzungsphase gegen Akzeptanzkriterien.

## Akzeptanzkriterien (gesamt)
- Läuft auf GitHub Pages; Daten ausschliesslich im gewählten lokalen Ordner.
- Summen im Strukturbaum stimmen auf den Rappen (Unit-Tests grün).
- Beleg in < 1 Minute erfasst und verbucht.
- Nach Browser-Neustart: Ordner bestätigen → alle Daten wieder da.
- ZIP-Export und -Import stellen den Stand vollständig wieder her.

## Entscheide (Log)
| Datum | Entscheid | Quelle |
|---|---|---|
| 10.12.2026 | Projekt aufgesetzt, Phase 0 | Nils |
| 10.12.2026 | F1: Svelte 5 + TypeScript | Nils |
| 10.12.2026 | F2: öffentliches GitHub-Repo, Pages kostenlos | Nils |
| 10.12.2026 | F3: Belegtyp Bestellung = Obligo; Rest = Budget − Obligo − Ist | Nils |
| 10.12.2026 | F4: Originalbudget + Nachträge (Datum, Begründung) | Nils |
| 10.12.2026 | F5: ein Gerät; externe Änderung via lastModified erkennen und warnen | Nils |
| 10.12.2026 | E2: Ausschöpfung = (Obligo + Ist) / Budget; Ist-Quote als Zusatzspalte | Nils |
| 10.12.2026 | E3: PDF-Vorschläge einzeln bestätigen + Knopf «Alle geprüft» | Nils |
| 10.12.2026 | E4: volle Nummer (wie SAP); Nummern gibt der Nutzer selbst ein | Nils |
| 10.12.2026 | E5: < 1600 px Detail-Panel schwebt über Tabelle | Nils |
| 10.12.2026 | E1: Rechnung zu Bestellung nur auf Elemente der Bestellung (SAP-Logik) | Nils |
| 10.12.2026 | Annahmen Phase 1 bestätigt (bezahltAm, Gutschrift negativ, 1 MWST-Satz/Beleg, Lieferanten global, ISO-Datum im PDF-Namen) | Nils |
| 10.12.2026 | Phase 2 freigegeben (QA: Freigabe mit Auflagen A1–A5) | Nils |
| 10.12.2026 | GitHub-Pages-Deployment erst in Phase 4 (Variante B) | Nils |
| 10.12.2026 | D1: PDF bei allen Belegtypen freiwillig + Schnellerfassung | Nils |
| 10.12.2026 | D2: Personalkosten = % × Sollstunden/Monat × Stundensatz | Nils |
| 10.12.2026 | D3: Personalkosten jetzt nur Ist; Planung/Prognose mit Modul 2 | Nils |
| 10.12.2026 | D4: Modul 2 «Termine & Aufgaben» (Gantt, Board, Pendenzen) nach Phase 4 | Nils |
| 10.12.2026 | D5: gemeinsame Personenliste (Personalkosten + Aufgaben) mit E-Mail/Teams; MS-Schnittstelle gemäss docs/konzept/04-ms-schnittstelle.md (Stufe 1 Links/ICS, Stufe 2 Graph optional) | Nils |
| 10.12.2026 | G1: Warnungen bei Belegerfassung einmal bestätigen (zweiter Klick); Protokoll hält bestätigte Warnungen fest | Nils |
| 10.12.2026 | G2: PDF bleibt beim Löschen eines Belegs im Ordner dokumente/ | Nils |
| 10.12.2026 | G3: Phase 3a freigegeben (QA B1–B4, B6–B8 behoben), Start Phase 3b | Nils |
| 11.12.2026 | H1: globales Protokoll protokoll-stammdaten.json für Änderungen an Personen und Lieferanten | Nils |
| 11.12.2026 | H2: Satz/Sollstunden als Momentaufnahme beim Buchen; «Vormonat übernehmen» nimmt Sollstunden aus der Person – bestätigt | Nils |
| 11.12.2026 | H3: Phase 3b freigegeben (QA B1, B5–B7 behoben), Start Phase 4 | Nils |
| 11.12.2026 | J1: Phase 4 abgenommen (QA B1–B6 behoben); J2: Version 1.0.0 | Nils |
| 11.12.2026 | K1: Navigation Projekte → Projekt (Cockpit / Kosten [Struktur, Belege, Personalkosten] / Planung geplant / Protokoll); Vorlagen in Einstellungen | Nils |
| 11.12.2026 | K2: Projektauswahl nur in der Seitenleiste (nicht mehr in der Kopfzeile) | Nils |
| 11.12.2026 | K3: Elementnummern bleiben voll (E4); Suche findet auch Kurznummern | Nils |
| 11.12.2026 | K4: Budgetüberschreitung Blatt = Warnung mit Bestätigung (G1), keine Sperre | Nils |
| 11.12.2026 | K5: Status SAP-nah Eröffnet/Freigegeben/Techn. abgeschlossen/Abgeschlossen, vererbt an Kinder | Nils |
| 11.12.2026 | K6: Gutschrift mit Bestellbezug = Preisnachlass, öffnet kein Obligo; Obligo nie > Bestellwert | Nils |
| 11.12.2026 | K7: Sicherungskopie in .backup/ einmal pro Tag und Datei | Nils |
| 11.12.2026 | K8: CN41N (Strukturübersicht) als Import-Quelle Phase 6; keine SAP-Kopie, eigenes auf Nils abgestimmtes Tool | Nils |
| 11.12.2026 | L1: Phase 5 abgenommen (QA B1–B9 behoben), Version 1.1.0; Annahmen bestätigt (Planung im Projekt, 30 Tageskopien, Klick auf Budget = Direkterfassung) | Nils |
| 11.12.2026 | L2: Meldungen unten rechts, max. 2 | Nils |
| 11.12.2026 | L3: Nächste Phase = Modul 2 Planung; CN41N-Bild als Referenz für späteren Import (Phase 6) | Nils |
| 11.12.2026 | M1: Planung = Meilensteine + Vorgänge mit Balken, Abhängigkeit Ende→Start, Nachfolger-Verschieben als Vorschlag | Nils |
| 11.12.2026 | M2: nur «Aufgaben»; ohne Dauer = Pendenz (mit Quelle, z. B. Sitzung) | Nils |
| 11.12.2026 | M3: Board-Spalten fest Offen / In Arbeit / Wartet auf / Erledigt | Nils |
| 11.12.2026 | M4: Planungsvorlage C&Q (Engineering → Lieferung → IQ → OQ → PQ → Übergabe), änderbar, eigene Vorlagen | Nils |
| 11.12.2026 | M5: Zeitachse Wochen (KW), Zoom Monate; Arbeitstage Mo–Fr ohne Feiertage | Nils |
| 11.12.2026 | N1: Vorlage C&Q erweitert (FAT als Vorgang + Meilenstein, Phase Inbetriebnahme mit SAT, Protokoll erstellen/freigeben je IQ/OQ/PQ) | Nils |
| 11.12.2026 | N2: Nummern automatisch vorgeschlagen (Vorgang je Phase, Pendenz P-01), immer änderbar | Nils |
| 11.12.2026 | N3: Meilenstein «gefährdet» bei Vorgänger im Verzug, mit eigener Farbe (orange) + Icon/Text | Nils |
| 11.12.2026 | N4: Nachfolger im Verschiebe-Vorschlag einzeln abwählbar (Standard alle) | Nils |
| 11.12.2026 | N5: Board Erledigte letzte 30 Tage; Verzug in Kalendertagen angezeigt [ANNAHME aus «einfach Tag»], Dauern weiter in AT (M5); «Wartet auf» Pflichtfeld | Nils |
| 11.12.2026 | O1: Planung P2 abgenommen (QA B1–B7 behoben); O3: Taste N = neue Pendenz bestätigt | Nils |
| 11.12.2026 | O2: fiktive Testplanung relativ zum Anlagetag datiert; Start P3 Zeitplan | Nils |
| 11.12.2026 | P1: Planung P3 abgenommen (QA B1–B6 behoben); Vorlage nur auf leeren Zeitplan (Pendenzen bleiben) bestätigt; Start P4 Outlook/Teams Stufe 1 | Nils |
| 11.12.2026 | Q1: Feiertage berücksichtigen (ersetzt «ohne Feiertage» aus M5): wählbar in Einstellungen, Standard CH [ANNAHME], eigene freie Tage; P4 = Feiertage + Outlook/Teams Stufe 1 | Nils |
| 11.12.2026 | R1: Feiertage Basel-Landschaft als Standard [ANNAHME: ohne Berchtoldstag]; bestehende Daten ohne Hinweis; Anrede «Hallo <Vorname>» i.O.; P4 abgenommen, Modul 2 abgeschlossen, Version 1.2.0 | Nils |
| 11.12.2026 | R2: MS Graph Stufe 2 vorerst nicht (IT-Freigabe nötig); SAP/CN41N-Schnittstelle nur vorbereiten, aktuell nicht realistisch | Nils |
| 14.12.2026 | S1: Nächstes Modul = 3 «Dokumente»; S2: Typen/Status nach Firmen-SOP C&Q (SOP selbst nicht im Repo; firmenspezifische Angaben nur als lokale Vorlage); S3: Matrix System × Dokumenttyp; S4: Abweichungen zu Tests/Dokumenten im Modul; S5: Modul «Risiken» später, 3×3, ohne Kostenwirkung | Nils |
| 14.12.2026 | T1: lokale Vorlage nach Firmen-SOP (ausserhalb Repo) i.O.; T2: Warnung statt Sperre – kein GMP-System, Ziel Abweichungen verfolgen; T3: einfach·nicht direkt = COTS URS/RA/DQ, Testprotokoll, COTS Report; T4: Punchliste später (sinnvoll); T5: Textskizzen reichen; Konzept D1 freigegeben | Nils |
| 14.12.2026 | T6 (vorgemerkt): Dashboard über alle Projekte – Kosten, Verzug, im Soll ja/nein | Nils |
| 14.12.2026 | U1: D2 freigegeben (QA B1–B3, B5, B7, B9 behoben; B4, B6, B8, B10 mit D3); Matrix-Filter zeilenweise mit Abblenden i.O.; Werkzeugnamen auch aus Agent-Beschreibungen entfernt; Start D3 | Nils |
| 14.12.2026 | V1: D3 freigegeben (QA B1–B4, B6, B8, B9 behoben), Modul 3 abgeschlossen, Version 1.3.0; Retest nur bei Major vorbelegt (bestätigt); Kostenstruktur-Vorlagen der echten SAP-Projekte nur lokal (nicht im Repo) | Nils |
| 14.12.2026 | W1: echte Projektnummern/-bezeichnungen (I.12577, I.12464, I.12578) im Repo zulässig – mit IT/OT geklärt; Projekte I.12577/I.12464/I.12578 als fertige Projektordner (ausserhalb Repo) geliefert | Nils |
| 14.12.2026 | X1: Annahmen SAP-Projekte bestätigt (Budgets leer 0 CHF, Status Eröffnet); Start Modul 4 «Risiken», Konzept R1 in docs/konzept/07-risiken.md | Nils |
| 14.12.2026 | Y1: Konzept Risiken R1 – F1 Skala/Stufen i.O., F2 Kategorien i.O., F3 kein Restrisiko, F4 Massnahmenliste mit optionaler Pendenz i.O., F5 keine Chancen; Start R2 [ANNAHME: Antworten = Freigabe R1] | Nils |
| 14.12.2026 | Z1: R2 freigegeben (QA B1–B5, B7 behoben), Modul 4 abgeschlossen, Version 1.4.0; Z2: B6 app-weit behoben (Zurück/Vorwärts, Adresswechsel und Neuladen fragen bei ungespeicherten Änderungen nach); Z3: nächstes Modul = Übersicht über alle Projekte (T6) | Nils |
| 14.12.2026 | AA1: Konzept Übersicht Ü1 – F1 kein Kosten/Fortschritt-Vergleich, F2 Termin-Ampel i.O., F3 «im Soll» = kein Bereich rot (inkl. Dokumente, Risiken), F4 eigene Seite «Übersicht», F5 drei Listen (Meilensteine 30 Tage, Überfälliges, Risiken hoch); Start Ü2 [ANNAHME: Antworten = Freigabe Ü1] | Nils |
| 15.12.2026 | AB1: Ü2 freigegeben (QA B1–B5 behoben, Abweichungen zur Skizze i.O.), Modul 5 abgeschlossen, Version 1.5.0 | Nils |
| 15.12.2026 | AB2: echte Projekte I.12577/I.12464/I.12578 per «Projekte hinzufügen (ZIP)» (ergänzt, überschreibt nie); Testprojekt neu fiktive Nr. T.00001 (Kollision I.12578) | Nils |
| 15.12.2026 | AB3: als Nächstes T4 Punchliste und Sitzungsprotokolle (Jour fixe) – Konzept S1 | Nils |
| 17.12.2026 | AC1: Projekt entfernen (Papierkorb in der Projektliste; Sicherung als ZIP in .backup/, wieder einlesbar; Nummer eingeben bei echten Projekten mit Inhalt) | Nils |
| 17.12.2026 | AC2: Konzept S1 – F1 Arten i.O. + eigene Arten, F2 offene Pendenzen je Sitzung, F3 nur in der App, F4 «Änderungen» + «Sitzungen», F5 Punch Aktion/Information/Frage, F6 nur Erledigt, F7 Foto als Verweis, F8 Punch zählt zu Dokumente; Struktur-Entscheide E1–E3 offen | Nils |
| 17.12.2026 | AD1: E1 Übersicht + Alle Projekte = eine Seite «Projekte»; E2 Punchliste als Register in Dokumente, Menü Cockpit · Kosten · Planung · Sitzungen · Dokumente · Risiken · Änderungen (klein); E3 Punch-Frage mit Antwort (beantwortet = erledigt), Information ohne Status/Datum; Start S2 Sitzungen | Nils |
| 17.12.2026 | AE1: S2 freigegeben (QA B1–B7 behoben) [ANNAHME: Freigabe = Annahmen bestätigt: Sitzungen vorerst nicht in Suche/Cockpit, neue Sitzung übernimmt Teilnehmer/Zeit/Ort der letzten gleicher Art]; Start S3 Punchliste | Nils |
| 17.12.2026 | AF1: S3 Punchliste abgenommen (QA B1–B6 behoben), Sitzungen + Punchliste abgeschlossen, Version 1.6.0 [ANNAHME: Abnahme = Annahmen bestätigt: Punchliste in dokumente.json; Frage→Aktion bleibt «Erledigt» mit Warnung] | Nils |
