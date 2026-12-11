# Kurzanleitung Projekt-Cockpit

Persönliches Werkzeug für Budget, Kostenstruktur, Belege und Personalkosten von Projekten.
Die App läuft im Browser; **alle Daten bleiben in einem Ordner auf Ihrem Gerät**. Es wird nichts hochgeladen.

## 1. Voraussetzungen

- **Chrome oder Edge** auf dem Desktop (andere Browser zeigen eine Meldung, weil der Ordnerzugriff fehlt).
- Ein **Datenordner**, z. B. `Dokumente/Projekt-Cockpit`. Ideal ist ein Ordner, der regelmässig gesichert wird (z. B. OneDrive).
- Arbeiten Sie mit **einem Gerät** gleichzeitig. Ändert ein anderes Programm eine Datei, warnt die App vor dem Überschreiben.

## 2. Aufbau der App

Links in der Seitenleiste:

- **Projekte → Alle Projekte**: Liste aller Projekte mit Budget, Obligo, Ist, Rest und Ausschöpfung, ab zwei Projekten mit Totalzeile. Ein Klick auf ein Projekt öffnet sein **Cockpit**.
- Unter dem gewählten Projekt:
  - **Cockpit**: Kennzahlen, Kostenverlauf, Lieferanten, offene Rechnungen, Export.
  - **Kosten**: drei Register, **Struktur** (Kostenstruktur mit Budgets), **Belege** und **Personalkosten**, mit gemeinsamer Kennzahlenzeile.
  - **Planung** (geplant) und **Protokoll**.
- **Stammdaten**: Personen und Lieferanten (für alle Projekte).
- Unten: **Einstellungen** (Register Allgemein, Vorlagen, Datenordner & Sicherung) und diese **Kurzanleitung**.

Die Suche oben findet Projekte, Elemente (auch Kurznummern wie `699.01`), Belege und Lieferanten. Ein Beleg-Treffer öffnet den Beleg direkt.

**Tastenkürzel** (ausserhalb von Eingabefeldern):

| Taste | Wirkung |
|---|---|
| `/` | Suche |
| `B` | Beleg erfassen (aktuelles Projekt) |
| `S` | Schnellerfassung |
| `C` / `K` | Cockpit / Kosten |
| `?` | Kurzanleitung |

## 3. Erster Start und Neustart

1. **Datenordner wählen …** und den Zugriff erlauben.
2. Ist der Ordner leer, wird er eingerichtet (`config.json`, `vorlagen/`, `projekte/`). Ein bestehender Datenordner wird geöffnet.
3. Nach einem Browser-Neustart: **Ordner «…» öffnen** klicken und den Zugriff bestätigen. Danach sind alle Daten wieder da.

Zum Kennenlernen: **Alle Projekte → Testprojekt laden** (fiktive Daten, als «Testdaten» markiert).

## 4. Projekt und Kostenstruktur

- **Alle Projekte → Neues Projekt**: Projektnummer, Bezeichnung und Vorlage wählen. Die Elementnummern werden vorgeschlagen und sind danach frei änderbar.
- **Kosten → Struktur**: Element anklicken öffnet rechts das Detail-Panel.
  - **Budget schnell erfassen**: Klick auf den Betrag eines Blatts (oder **F2**), Originalbudget eingeben, **Enter** oder **Tab** speichert und springt zum nächsten Blatt, **Esc** bricht ab. Blätter mit Nachträgen öffnen stattdessen das Detail-Panel (die Zelle zeigt dort Original + Nachträge).
  - **Suchfeld** über der Tabelle: findet Elemente nach Nummer (auch Kurznummer wie `789.10`) oder Bezeichnung.
  - **Budgets nur auf Blattelementen** (unterste Ebene). Obere Ebenen zeigen die Summe; ein eigener Wert oben dient nur als Vorgabe zur Abweichungsprüfung.
  - **Budget & Nachträge**: Originalbudget plus Nachträge mit Datum und Begründung. Budget aktuell = Original + Summe Nachträge.
  - Elemente lassen sich nur löschen, wenn keine Buchungen darauf liegen.
  - **«n× rot»** neben der Ampel einer oberen Ebene: so viele Elemente darunter liegen über Budget, auch wenn die Summe noch grün ist.
- Die Vorlagen für neue Projekte stehen unter **Einstellungen → Vorlagen**. Dort lässt sich auch ein bestehendes Projekt als Vorlage speichern.

**Status** eines Elements (wie SAP). Ein Statuswechsel auf einer oberen Ebene setzt alle Elemente darunter mit (z. B. Wurzel freigeben = ganzes Projekt freigeben):

| Status | Wirkung |
|---|---|
| Eröffnet | in Planung; Rechnungen lösen eine Warnung aus |
| Freigegeben | normal buchbar (wird in der Struktur nicht extra angezeigt) |
| Techn. abgeschlossen | nur noch Rechnungen zu bestehenden Bestellungen; sonst Warnung |
| Abgeschlossen | keine neuen Buchungen |

## 5. Belege

| Typ | Bedeutung |
|---|---|
| Offerte | nur Information («offeriert»), keine Kosten |
| Bestellung | **Obligo**; wird durch verknüpfte Rechnungen abgebaut |
| Rechnung | **Ist-Kosten**; Gutschrift = negativer Betrag |

Eine Gutschrift zu einer Bestellung gilt als Preisnachlass: Sie senkt das Ist, öffnet aber kein Obligo wieder.
Negative Positionen sind nur bei Rechnungen erlaubt; ein Rabatt in Offerte oder Bestellung wird netto auf derselben Position erfasst.

- **Beleg erfassen (PDF)**: PDF ziehen oder wählen. Erkannte Werte sind nur **Vorschläge** (gelb markiert) und müssen einzeln bestätigt werden, oder gesammelt mit **Alle geprüft**. Gespeichert wird erst, wenn alle Vorschläge geprüft sind.
- Im Detail-Panel eines Elements öffnet **Beleg erfassen** das Formular mit diesem Element; **In Belegliste** zeigt die Belege des Elements (der Filter steht in der Adresse und lässt sich als Link speichern).
- **Schnellerfassung** (oben in der Belegliste, oder im Cockpit **Schnellerfassung**): Rechnung ohne PDF, z. B. Spesen. Element, Text, Betrag eingeben und **Enter** drücken.
- **Split**: mit **+ Position** auf mehrere Elemente verteilen, nach Netto-Betrag oder nach Anteil %. Die Summe muss auf den Rappen aufgehen; **Rest** füllt die Differenz.
- **EUR-Belege**: Kurs von Hand eingeben; die Umrechnung in CHF erfolgt auf den Rappen genau.
- **Rechnung zu Bestellung**: in der Bestellung **Rechnung zu dieser Bestellung** wählen (Lieferant, Währung, MWST und Elemente sind vorbelegt) oder im Formular die Bestellung verknüpfen. Gebucht werden darf nur auf Elemente der Bestellung (wie in SAP). Bei der Bestellung setzt **erledigt** das Rest-Obligo auf 0.
- **Warnungen** blockieren nicht. Beispiele: möglicher Duplikat (gleicher Lieferant + gleiche Beleg-Nr.), **Budget überschritten** auf einem Element, Rechnung ohne Verknüpfung, obwohl beim selben Lieferanten eine offene Bestellung besteht. Ein zweiter Klick auf **Speichern** bestätigt sie; die Bestätigung steht im Änderungsprotokoll.
- PDFs werden als `dokumente/<Datum>_<Typ>_<Lieferant>_<Nr>.pdf` abgelegt und bleiben erhalten, auch wenn der Beleg gelöscht wird.

## 6. Personen und Personalkosten

- **Personen** (Stammdaten): Kürzel, Name, E-Mail/Teams, Sollstunden pro Monat und **Stundensätze ab Monat**. Die Liste gilt für alle Projekte.
- **Kosten → Personalkosten** (im Projekt): Monat wählen, Person, Element und Pensum % erfassen.
  Betrag = Pensum % × Sollstunden/Monat × Stundensatz des Monats. Satz und Sollstunden werden beim Buchen festgehalten.
- **Vormonat übernehmen** kopiert die Buchungen des Vormonats (Sollstunden aus der Person).

## 7. Cockpit, Auswertung und Export

- **Cockpit**: Kennzahlen des Projekts, Kostenverlauf je Monat (Rechnungen nach Belegdatum, Personalkosten nach Monat), kumuliertes Ist gegen Budget, Top-Lieferanten und offene/überfällige Rechnungen.
  Liegen Elemente über Budget, weist ein Hinweis oben darauf hin.
  Im Diagramm zeigt die Maus oder die Pfeiltasten die Werte eines Monats. **Tabelle** zeigt dieselben Werte als Tabelle.
- **Export**: Kostenstruktur, Belege, Personalkosten und Protokoll als **CSV** (Semikolon, UTF-8) oder **Excel**; **Alles als Excel** erzeugt eine Datei mit allen Blättern.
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

Beträge werden standardmässig **netto** (exkl. MWST) verglichen; umschaltbar unter **Einstellungen → Allgemein**.
Offene Rechnungen sind immer brutto (Zahlungssicht).

## 8. Sicherung

- **Einstellungen → Datenordner & Sicherung**: **Export** speichert den ganzen Datenordner als ZIP-Datei.
- **Import** stellt einen ZIP-Stand vollständig wieder her. Vorher legt die App eine Sicherung des aktuellen Stands in `.backup/` ab.
  Scheitert das Schreiben, wird der vorherige Stand automatisch wiederhergestellt.
- Zusätzlich legt die App **einmal pro Tag und Datei** vor der ersten Änderung eine Kopie in `.backup/` ab (`<Datei>.<Datum>.bak`). Die letzten 30 Tageskopien bleiben erhalten.
- Lange Listen (Belege, Protokoll) zeigen zuerst 200 Zeilen; **Weitere anzeigen** oder **Alle anzeigen** lädt den Rest.

## 9. Wenn etwas nicht klappt

| Meldung | Vorgehen |
|---|---|
| «Datei wurde extern geändert» | **Neu laden** übernimmt den Stand auf der Festplatte; **Überschreiben** speichert Ihre Änderung trotzdem. |
| Browser nicht unterstützt | Chrome oder Edge auf dem Desktop verwenden. |
| Daten konnten nicht geladen werden | Meldung lesen (betroffene Datei), **Erneut versuchen** oder einen ZIP-Stand importieren. |

## Datenschutz

Keine Anmeldung, kein Server, keine Telemetrie. Die App lädt keine Inhalte aus dem Internet nach; PDF-Erkennung und Export laufen vollständig im Browser.
