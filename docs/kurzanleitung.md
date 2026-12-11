# Kurzanleitung Projekt-Cockpit

Persönliches Werkzeug für Budget, Kostenstruktur, Belege und Personalkosten von Projekten.
Die App läuft im Browser; **alle Daten bleiben in einem Ordner auf Ihrem Gerät**. Es wird nichts hochgeladen.

## 1. Voraussetzungen

- **Chrome oder Edge** auf dem Desktop (andere Browser zeigen eine Meldung, weil der Ordnerzugriff fehlt).
- Ein **Datenordner**, z. B. `Dokumente/Projekt-Cockpit`. Ideal ist ein Ordner, der regelmässig gesichert wird (z. B. OneDrive).
- Arbeiten Sie mit **einem Gerät** gleichzeitig. Ändert ein anderes Programm eine Datei, warnt die App vor dem Überschreiben.

## 2. Erster Start und Neustart

1. **Datenordner wählen …** und den Zugriff erlauben.
2. Ist der Ordner leer, wird er eingerichtet (`config.json`, `vorlagen/`, `projekte/`). Ein bestehender Datenordner wird geöffnet.
3. Nach einem Browser-Neustart: **Ordner «…» öffnen** klicken und den Zugriff bestätigen. Danach sind alle Daten wieder da.

Zum Kennenlernen: **Übersicht → Testprojekt laden** (fiktive Daten, als «Testdaten» markiert).

## 3. Projekt und Kostenstruktur

- **Übersicht → Neues Projekt**: Projektnummer, Bezeichnung und Vorlage wählen. Die Elementnummern werden vorgeschlagen und sind danach frei änderbar.
- **Strukturbaum**: Element anklicken öffnet rechts das Detail-Panel.
  - **Budgets nur auf Blattelementen** (unterste Ebene). Obere Ebenen zeigen die Summe; ein eigener Wert oben dient nur als Vorgabe zur Abweichungsprüfung.
  - **Budget & Nachträge**: Originalbudget plus Nachträge mit Datum und Begründung. Budget aktuell = Original + Summe Nachträge.
  - Elemente lassen sich nur löschen, wenn keine Buchungen darauf liegen.

## 4. Belege

| Typ | Bedeutung |
|---|---|
| Offerte | nur Information («offeriert»), keine Kosten |
| Bestellung | **Obligo**; wird durch verknüpfte Rechnungen abgebaut |
| Rechnung | **Ist-Kosten**; Gutschrift = negativer Betrag |

- **Beleg erfassen (PDF)**: PDF ziehen oder wählen. Erkannte Werte sind nur **Vorschläge** (gelb markiert) und müssen einzeln bestätigt werden, oder gesammelt mit **Alle geprüft**. Gespeichert wird erst, wenn alle Vorschläge geprüft sind.
- **Schnellerfassung** (oben in der Belegliste): Rechnung ohne PDF, z. B. Spesen. Element, Text, Betrag eingeben und **Enter** drücken.
- **Split**: mit **+ Position** auf mehrere Elemente verteilen, nach Netto-Betrag oder nach Anteil %. Die Summe muss auf den Rappen aufgehen; **Rest** füllt die Differenz.
- **EUR-Belege**: Kurs von Hand eingeben; die Umrechnung in CHF erfolgt auf den Rappen genau.
- **Rechnung zu Bestellung**: Bestellung verknüpfen. Gebucht werden darf nur auf Elemente der Bestellung (wie in SAP). Bei der Bestellung setzt **erledigt** das Rest-Obligo auf 0.
- **Warnungen** (z. B. möglicher Duplikat: gleicher Lieferant + gleiche Beleg-Nr.) blockieren nicht. Ein zweiter Klick auf **Speichern** bestätigt sie; die Bestätigung steht im Änderungsprotokoll.
- PDFs werden als `dokumente/<Datum>_<Typ>_<Lieferant>_<Nr>.pdf` abgelegt und bleiben erhalten, auch wenn der Beleg gelöscht wird.

## 5. Personen und Personalkosten

- **Personen** (Verwaltung): Kürzel, Name, E-Mail/Teams, Sollstunden pro Monat und **Stundensätze ab Monat**. Die Liste gilt für alle Projekte.
- **Personalkosten** (im Projekt): Monat wählen, Person, Element und Pensum % erfassen.
  Betrag = Pensum % × Sollstunden/Monat × Stundensatz des Monats. Satz und Sollstunden werden beim Buchen festgehalten.
- **Vormonat übernehmen** kopiert die Buchungen des Vormonats (Sollstunden aus der Person).

## 6. Cockpit, Auswertung und Export

- **Cockpit**: Kennzahlen des Projekts, Kostenverlauf je Monat (Rechnungen nach Belegdatum, Personalkosten nach Monat), kumuliertes Ist gegen Budget, Top-Lieferanten und offene/überfällige Rechnungen.
  Im Diagramm zeigt die Maus oder die Pfeiltasten die Werte eines Monats. **Tabelle** zeigt dieselben Werte als Tabelle.
- **Export**: Strukturbaum, Belege, Personalkosten und Protokoll als **CSV** (Semikolon, UTF-8) oder **Excel**; **Alles als Excel** erzeugt eine Datei mit allen Blättern.
- **Protokoll**: alle Änderungen an Buchungen dieses Projekts, und unter «Stammdaten» die Änderungen an Personen und Lieferanten. Nur lesen.

### Kennzahlen

| Kennzahl | Definition |
|---|---|
| Budget | Originalbudget + Nachträge (Blattelemente; oben = Summe) |
| Obligo | offene Bestellungen abzüglich verknüpfter Rechnungen |
| Ist | Rechnungen + Personalkosten |
| Rest | Budget − Obligo − Ist |
| Ausschöpfung | (Obligo + Ist) / Budget; zusätzlich Ist-Quote = Ist / Budget |
| Ampel | grün < 80 %, orange 80–100 %, rot > 100 % (in den Einstellungen anpassbar) |

Beträge werden standardmässig **netto** (exkl. MWST) verglichen; umschaltbar unter **Einstellungen → Berechnung & Anzeige**.
Offene Rechnungen sind immer brutto (Zahlungssicht).

## 7. Sicherung

- **Einstellungen → Sicherung (ZIP)**: **Export** speichert den ganzen Datenordner als ZIP-Datei.
- **Import** stellt einen ZIP-Stand vollständig wieder her. Vorher legt die App eine Sicherung des aktuellen Stands in `.backup/` ab.
  Scheitert das Schreiben, wird der vorherige Stand automatisch wiederhergestellt.
- Jede Datei wird vor dem Überschreiben zusätzlich in `.backup/` kopiert.

## 8. Wenn etwas nicht klappt

| Meldung | Vorgehen |
|---|---|
| «Datei wurde extern geändert» | **Neu laden** übernimmt den Stand auf der Festplatte; **Überschreiben** speichert Ihre Änderung trotzdem. |
| Browser nicht unterstützt | Chrome oder Edge auf dem Desktop verwenden. |
| Daten konnten nicht geladen werden | Meldung lesen (betroffene Datei), **Erneut versuchen** oder einen ZIP-Stand importieren. |

## Datenschutz

Keine Anmeldung, kein Server, keine Telemetrie. Die App lädt keine Inhalte aus dem Internet nach; PDF-Erkennung und Export laufen vollständig im Browser.
