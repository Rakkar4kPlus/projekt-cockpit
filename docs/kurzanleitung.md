# Kurzanleitung Projekt-Cockpit

Persönliches Werkzeug für Budget, Kostenstruktur, Belege und Personalkosten von Projekten.
Die App läuft im Browser; **alle Daten bleiben in einem Ordner auf Ihrem Gerät**. Es wird nichts hochgeladen.

## 1. Voraussetzungen

- **Chrome oder Edge** auf dem Desktop (andere Browser zeigen eine Meldung, weil der Ordnerzugriff fehlt).
- Ein **Datenordner**, z. B. `Dokumente/Projekt-Cockpit`. Ideal ist ein Ordner, der regelmässig gesichert wird (z. B. OneDrive).
- Arbeiten Sie mit **einem Gerät** gleichzeitig. Ändert ein anderes Programm eine Datei, warnt die App vor dem Überschreiben.

## 2. Aufbau der App

Links in der Seitenleiste:

- **Projekte → Übersicht**: alle Projekte auf einer Seite mit Budget, Obligo, Ist, Rest, Ampeln Kosten, Termine, Dokumente, Risiken und «im Soll» ja/nein, dazu Listen über alle Projekte (siehe Kap. 11). Hier legen Sie auch Projekte an, fügen sie per ZIP hinzu oder entfernen sie.
- Unter dem gewählten Projekt:
  - **Cockpit**: Kennzahlen, nächste Meilensteine, überfällige Pendenzen, Kostenverlauf, Lieferanten, offene Rechnungen, Export.
  - **Kosten**: drei Register, **Struktur** (Kostenstruktur mit Budgets), **Belege** und **Personalkosten**, mit gemeinsamer Kennzahlenzeile.
  - **Planung**: Register **Zeitplan**, **Aufgaben** und **Board**. Die Zahl neben «Planung» zeigt Aufgaben im Verzug.
  - **Dokumente**: C&Q-Dokumente je System, Register **Matrix**, **Liste**, **Abweichungen**, **Punchliste** und **Systeme**. Die Zahl neben «Dokumente» zeigt überfällige Dokumente und Punchpunkte.
  - **Risiken**: Risikoregister mit Register **Register** und **Matrix**. Die Zahl neben «Risiken» zeigt offene Risiken «hoch» oder mit fälliger Überprüfung.
  - **Sitzungen**: Jour fixe, Kick-off, Begehungen usw. mit Teilnehmern, Punkten und dem Stand der offenen Pendenzen (Kap. 10).
  - **Änderungen** (klein, ganz unten): das Änderungsprotokoll des Projekts, nur lesen.
- **Stammdaten**: Personen und Lieferanten (für alle Projekte).
- Unten: **Einstellungen** (Register Allgemein, Vorlagen, Datenordner & Sicherung) und diese **Kurzanleitung**.

Die Suche oben findet Projekte, Elemente (auch Kurznummern wie `699.01`), Belege, Aufgaben und Lieferanten. Ein Beleg-Treffer öffnet den Beleg direkt.

**Tastenkürzel** (ausserhalb von Eingabefeldern):

| Taste | Wirkung |
|---|---|
| `/` | Suche |
| `B` | Beleg erfassen (aktuelles Projekt) |
| `S` | Schnellerfassung |
| `C` / `K` / `P` | Cockpit / Kosten / Planung |
| `N` | Neue Pendenz (Schnellerfassung in der Aufgabenliste) |
| `?` | Kurzanleitung |

## 3. Erster Start und Neustart

1. **Datenordner wählen …** und den Zugriff erlauben.
2. Ist der Ordner leer, wird er eingerichtet (`config.json`, `vorlagen/`, `projekte/`). Ein bestehender Datenordner wird geöffnet.
3. Nach einem Browser-Neustart: **Ordner «…» öffnen** klicken und den Zugriff bestätigen. Danach sind alle Daten wieder da.

Zum Kennenlernen: **Übersicht → Testprojekt laden** (fiktive Daten, als «Testdaten» markiert), Nummer T.00001).

**Projekte hinzufügen (ZIP)** in der **Übersicht**: liest ein ZIP mit Projektordnern (`projekte/<Nummer>/projekt.json` …) und ergänzt diese Projekte. Bestehende Projekte und alle übrigen Daten bleiben unverändert; ein Ordner, den es schon gibt, wird nie überschrieben. (Die **Sicherung (ZIP)** in den Einstellungen ersetzt dagegen den ganzen Datenordner.)

**Projekt entfernen**: in der **Übersicht** der kleine Papierkorb beim Projekt. Vorher legt die App eine Sicherung des Projektordners als ZIP in `.backup/` ab; über «Projekte hinzufügen (ZIP)» lässt sich das Projekt wieder einlesen. Bei echten Projekten mit Inhalt muss zur Bestätigung die Projektnummer eingegeben werden.

## 4. Projekt und Kostenstruktur

- **Übersicht → Neues Projekt**: Projektnummer, Bezeichnung und Vorlage wählen. Die Elementnummern werden vorgeschlagen und sind danach frei änderbar.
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

## 7. Planung: Zeitplan, Aufgaben und Pendenzen

Es gibt nur **Aufgaben**, in drei Arten:

| Art | Termin | Wofür |
|---|---|---|
| **Pendenz** | «fällig am» (optional) | To-do ohne Dauer, z. B. aus einer Sitzung (Feld **Quelle**) |
| **Vorgang** | Start und Ende, % erledigt | Arbeit mit Dauer, z. B. «IQ Durchführung» |
| **Meilenstein** | ein Datum | Freigabe, Abnahme, Übergabe |

- **Schnellerfassung** (Register Aufgaben): Titel eintippen, Enter speichert. Der Fokus bleibt im Titel; Person, Fälligkeit, Bezug und Quelle bleiben stehen. So erfassen Sie die Pendenzen einer Sitzung in einem Zug.
- **Nummern** schlägt die App vor (Pendenz `P-01`, `P-02` …; in einer Phase `1.1`, `1.2` …). Sie sind jederzeit änderbar.
- **Board**: feste Spalten **Offen / In Arbeit / Wartet auf / Erledigt**. «Erledigt» zeigt die letzten 30 Tage, ältere stehen in der Liste.
  Status ändern: Karte ziehen oder Menü **…**. Mit der Tastatur: Karte mit Tab wählen, **Umschalt+F10** öffnet das Menü, Pfeiltasten und Enter wählen den Status.
- **Wartet auf** ist Pflicht: Beim Wechsel nach «Wartet auf» fragt die App, auf wen gewartet wird (Person oder Lieferant).
- **Erledigt** setzt «erledigt am» auf heute (änderbar) und einen Vorgang auf 100 %.
- **Verzug**: überfällig = Fälligkeit vor heute und nicht erledigt; angezeigt in Kalendertagen («3 Tage überfällig»). Bei einem offenen Vorgang mit Start vor heute heisst es «Start verpasst». Dauern rechnet die App in Arbeitstagen (Mo–Fr ohne Feiertage, siehe unten).
- **Meilenstein gefährdet** (orange): Ein Vorgänger ist im Verzug.
- **Vorgänger** (Detail-Panel): Ende → Start. Beginnt ein Vorgang vor dem Ende seines Vorgängers, warnt die App (keine Sperre).
- **Bezug Kostenelement**: verbindet eine Aufgabe mit der Kostenstruktur. Löschen Sie ein solches Element, fragt die App nach und entfernt den Bezug.
- Jede Änderung steht unter **Änderungen** des Projekts.

### Zeitplan

- **Planung** öffnet den Zeitplan: links die Tabelle (Nr., Titel, Start, Ende, Dauer in AT, %), rechts die Balken nach Kalenderwochen. **Monate** zeigt einen längeren Zeitraum. Die rote Linie ist **heute**; Wochenenden sind grau hinterlegt.
- Darstellung: Vorgang = Balken (Füllung = % erledigt), Meilenstein = Raute, Phase = dunkler Sammelbalken. Rot umrandet = im Verzug, orange Raute = gefährdet, grün = erledigt. In der Tabelle steht dazu ein Symbol, damit Farbe nie allein entscheidet. Linien mit Pfeil zeigen die Abhängigkeiten (Ende → Start).
- Klick auf Titel oder Balken öffnet die Details. Tastatur: **↑/↓** wechselt die Zeile, **←/→** klappt eine Phase zu bzw. auf, **Enter** öffnet. «Nur Titel» blendet die Datumsspalten aus (mehr Platz für die Balken).
- **Vorlage anwenden** (bei leerem Zeitplan): Vorlage wählen (Standard **C&Q erweitert**, ausserdem **C&Q Basis** und eigene), Projektstart eingeben. Die Vorschau zeigt jede Phase und das Ende. Ein Start am Wochenende rückt auf den Montag. Bestehende Pendenzen bleiben.
- **Als Vorlage speichern**: Die aktuelle Struktur (Phasen, Vorgänge mit Dauer, Meilensteine, Abhängigkeiten) wird als `vorlagen/planung-<name>.json` gespeichert. Daten, Personen, Status und Pendenzen werden nicht übernommen.
- **Nachfolger verschieben**: Ändern Sie das Ende eines Vorgangs (oder das Datum eines Meilensteins) so, dass Nachfolger zu früh beginnen würden, schlägt die App vor, sie zu verschieben: frühestens am Arbeitstag nach dem Vorgänger, Dauer bleibt, nie nach vorne. Jeder Nachfolger ist einzeln abwählbar; standardmässig sind alle gewählt. Ein Vorgang **in Arbeit** behält seinen Start, nur das Ende rückt. **Erledigte** werden nie verschoben (nur ein Hinweis). «Nur diese Aufgabe speichern» lässt die Nachfolger unverändert.

### Feiertage

Unter **Einstellungen → Allgemein → Feiertage (Planung)** wählen Sie die Feiertage (Standard: gesetzliche Feiertage Basel-Landschaft – Neujahr, Karfreitag, Ostermontag, 1. Mai, Auffahrt, Pfingstmontag, 1. August, Weihnachten, Stephanstag; Knopf «Standard» stellt sie wieder her) und ergänzen eigene freie Tage, z. B. Betriebsferien oder kantonale Feiertage. Die Vorschau zeigt die Daten für dieses und nächstes Jahr. Feiertage zählen nicht als Arbeitstag: Dauern, Vorlagen und der Verschiebe-Vorschlag berücksichtigen sie, im Zeitplan sind sie grau hinterlegt. Bestehende Termine bleiben beim Ändern unverändert.

### Weitergeben an Outlook und Teams

Im Detail-Panel einer Aufgabe unter **Weitergeben**:
- **Per Mail**: Outlook öffnet eine Mail an die verantwortliche Person mit Titel, Projekt, Termin, Status, Quelle und Notiz. Gesendet wird erst mit Ihrem Klick in Outlook.
- **Teams-Chat**: öffnet den Chat mit der Person in Teams, Text vorbereitet (Teams-Adresse = E-Mail bzw. «Teams-Adresse» in Personen).
- **Kalender (.ics)**: lädt einen ganztägigen Kalendereintrag herunter; in Outlook öffnen und speichern. Outlook erinnert dann selbst.

Im Zeitplan exportiert **Kalender (.ics) …** alle Meilensteine (wahlweise Vorgänge und Pendenzen) in eine Datei. In der Aufgabenliste erscheint bei gewählter Person der Knopf **Offene (n) per Mail an …** mit der Liste ihrer offenen Aufgaben.
Kostendaten (Beträge, Belege) werden nie in Mails oder Kalendereinträge übernommen. Sehr lange Texte werden gekürzt (Grenze von Outlook).

## 8. Dokumente (C&Q)

Das Modul führt **Status, Termine und Abweichungen** der C&Q-Dokumente. Es ist kein GMP-System: Die gültigen Dokumente und Unterschriften bleiben im Firmensystem; hier stehen nur Nummer, Revision, Status, Termin und ein Verweis (Link oder Pfad).

### Systeme

Unter **Dokumente → Systeme** die Systeme des Projekts erfassen: System-ID, Name und die Einstufung aus der SIA (**direkt / nicht direkt**, **komplex / einfach (COTS)**), dazu GAMP-Kategorie und Part 11. Aus der Einstufung ergeben sich die **Soll-Dokumente**:

| Einstufung | Soll-Dokumente (Vorlage «C&Q Standard») |
|---|---|
| komplex · direkt | URS, QRA, DQ, FAT, SAT, IOC, IQ, OQ, PQ, QRA Stufe II, QR |
| komplex · nicht direkt | URS, SAT, IOC, Inbetriebnahmebericht |
| einfach · direkt | COTS URS/RA/DQ, COTS Testprotokoll, PQ, COTS Report |
| einfach · nicht direkt | COTS URS/RA/DQ, COTS Testprotokoll, COTS Report |
| Projekt (projektweit) | C&Q-Plan, SIA, Summary Report |

### Matrix

Zeilen = Projekt und Systeme, Spalten = Dokumenttypen. Eine Zelle zeigt Status und Revision. **fehlt** (gestrichelt) heisst: Soll, aber noch nicht angelegt; ein Klick legt das Dokument an. **fehlende anlegen** am Zeilenende legt alle fehlenden Soll-Dokumente der Zeile als Entwurf an. Rot = überfällig, «2 Abw.» = offene Abweichungen, ⚠ = Voraussetzung fehlt. Rechts der Fortschritt: erledigte Typen / (Soll-Typen plus zusätzlich angelegte Typen); «Entfällt» zählt als erledigt. Filter oben: System, Status, Verantwortlich (nicht passende Zellen werden abgeblendet), nur unvollständige, nur überfällige, nur mit offenen Abweichungen. Zeigt ein Dokument auf ein gelöschtes System, erscheint es in der Zeile **System fehlt** – im Dokument ein anderes System wählen. Escape schliesst das Panel.

### Status

| Ablauf | Status |
|---|---|
| Dokument (Plan, SIA, URS, QRA, DQ, Berichte) | Entwurf → In Prüfung → Freigegeben |
| Protokoll (FAT, SAT, IOC, IQ, OQ, PQ, COTS-Test) | Entwurf → Vorgenehmigung → Freigegeben → In Ausführung → Nachgenehmigung → Abgeschlossen |

Dazu **Entfällt** (mit Begründung, z. B. PQ nicht nötig) und **Neue Revision** (Revision +1, zurück auf Entwurf). Jeder Wechsel kommt in den Verlauf und ins Protokoll.

Die App **warnt** (einmal bestätigen, keine Sperre), wenn ein Wechsel Stufen überspringt, wenn ein Protokoll mit offenen Abweichungen abgeschlossen wird oder wenn eine **Voraussetzung** fehlt (z. B. OQ erst nach abgeschlossener IQ und IOC, FAT erst nach freigegebener DQ).

### Termin

Im Dokument entweder ein eigenes **Fällig am** setzen oder einen **Termin aus Planung** wählen: Dann folgt die Fälligkeit dem Vorgang bzw. Meilenstein, auch wenn er verschoben wird.

Wird in der Planung eine Aufgabe gelöscht, an der Dokumente hängen, fragt die App nach: Der Bezug wird entfernt, das letzte Datum bleibt als festes **Fällig am**.

### Abweichungen

Register **Abweichungen** (oder im Dokument **Neue Abweichung**): Nummer (Vorschlag ABW-001 …), Dokument, Prüfpunkt, Beschreibung, Klasse, Status, Verantwortlich, Fällig am.

| Klasse | Bedeutung | Hinweis der App |
|---|---|---|
| Minor | kein Retest | – |
| Major | Retest nach Abschluss der Massnahmen («Retest nötig» vorbelegt) | Warnung, wenn «Geschlossen» ohne erledigten Retest |
| Kritisch | Qualitätsdatensatz im operativen Abweichungsprozess (Retest bei Bedarf von Hand ankreuzen) | Warnung, solange die Nummer des Qualitätsdatensatzes fehlt |

Status: Offen → In Bearbeitung → Zur Genehmigung → Geschlossen. Warnungen gelten nach einem zweiten Klick auf Speichern als bestätigt.

- **Pendenz erzeugen** legt in der Planung eine Pendenz «ABW-001: …» mit Verantwortlichem, Fälligkeit und Quelle (Dokument · Prüfpunkt) an; die Abweichung zeigt sie danach mit Status.
- **Weitergeben**: Mail oder Teams-Chat mit vorbereitetem Text (wie bei Aufgaben).
- Das **Cockpit** zeigt «Dokumente überfällig» und «Offene Abweichungen» (Kritisch und Major zuerst).

### Punchliste

Register **Punchliste**: offene Punkte aus Begehung, Montage, FAT/SAT, Inbetriebnahme oder Sitzungen.

| Art | Bedeutung | Status |
|---|---|---|
| **Aktion** | etwas ist zu beheben | Offen → In Arbeit → Erledigt, mit Termin |
| **Frage** | braucht eine Antwort | erledigt, sobald das Feld «Antwort» ausgefüllt ist |
| **Information** | nur zur Kenntnis | kein Status, kein Termin |

- **Schnellerfassung** (oben): Art, System, Quelle und Lieferant wählen, Beschreibung tippen, **Enter**. Die Nummer (PL-001 …) wird vergeben, der Fokus bleibt in der Beschreibung, die übrigen Felder bleiben für den nächsten Punkt stehen. Ideal während einer Begehung.
- **Detail** (Klick auf die Zeile): Verantwortlich (Person) und/oder Lieferant, Ort / Tag-Nr., Termin, Antwort, Notiz.
- **Verweis auf Foto / Datei**: Pfad oder Link. Die Datei bleibt, wo sie ist; Links (http/https) lassen sich öffnen, Pfade kopieren.
- **Filter**: Art, Status (Standard: nicht erledigt; Informationen bleiben sichtbar), System, Verantwortlich, Lieferant, Quelle, nur überfällig, Text. **CSV** / **Excel** exportiert die ganze Punchliste (auch im Cockpit unter Export).
- **Überfällig** (Aktion oder Frage nach dem Termin, nicht erledigt): rot in der Liste, Zahl bei «Dokumente» in der Seitenleiste, in der Übersicht **orange** im Bereich Dokumente (nie rot) und in der Liste «Überfällig».
- Ein System mit Punchpunkten lässt sich nicht löschen.

### Eigene Vorlage (z. B. nach Firmen-SOP)

Dokumenttypen, Soll-Regeln und Voraussetzungen kommen aus einer **Dokumentvorlage**. Eine eigene Vorlage mit Vorlagennummern und Rollen (Autor / Prüfer / Freigeber) als `vorlagen/dokumente-<name>.json` in den Datenordner legen und die App neu laden; dann unter **Dokumente → Systeme** wählen (nur solange das Projekt noch keine Dokumente hat). Firmenspezifische Vorlagen gehören nur in den eigenen Datenordner.

## 9. Risiken

Persönliches **Risikoregister** des Projekts (Termin, Technik, Lieferant, Ressourcen …). Es ersetzt nicht die GMP-Risikoanalyse zu einem System (die bleibt ein Dokument im Modul Dokumente) und hat **keine Kostenwirkung**.

**Risiko** (oben rechts) öffnet das Formular: Nummer (Vorschlag R-01 …), Kategorie, Titel, Ursache, Auswirkung, Bewertung, Strategie (Vermeiden, Vermindern, Übertragen, Akzeptieren), Status (Offen, In Behandlung, Überwacht, Eingetreten, Geschlossen), Verantwortlich, nächste Überprüfung und optional ein Bezug zu einem System, Dokument oder einer Aufgabe.

### Bewertung 3 × 3

Kennzahl = Wahrscheinlichkeit × Auswirkung.

| Stufe | Kennzahl |
|---|---|
| niedrig | 1–2 |
| mittel | 3–4 |
| hoch | 6–9 |

- Wahrscheinlichkeit: 1 = unwahrscheinlich (< 10 %), 2 = möglich (10–50 %), 3 = wahrscheinlich (> 50 %).
- Auswirkung: 1 = gering (Verzug < 1 Woche, kein Einfluss auf Qualität), 2 = mittel (Verzug 1–4 Wochen oder Nacharbeit), 3 = hoch (Verzug > 4 Wochen, Meilenstein gefährdet, GMP/HSE betroffen).
- Es gibt nur eine Bewertung: Wirken Massnahmen, die Bewertung anpassen. Frühere Werte stehen unter «Änderungen».

### Massnahmen

Je Risiko eine Liste: Text, Verantwortlich (leer = wie Risiko), Fällig am, Häkchen = erledigt.

- **Pendenz erzeugen** (nur bei gespeicherten Massnahmen) legt in der Planung eine Pendenz «R-01: …» mit Quelle «Risiko R-01» an.
- Ist diese Pendenz in der Planung erledigt, bietet die Massnahme **erledigt (Planung) übernehmen** an.

### Hinweise der App

Warnungen gelten nach einem zweiten Klick auf Speichern als bestätigt:

- Risiko «hoch» ohne Massnahme (ausser Strategie «Akzeptieren»).
- «Geschlossen», obwohl noch Massnahmen offen sind.
- Doppelte Nummer.

Ohne Bestätigung sichtbar: **Überprüfung fällig** (Datum erreicht, nicht geschlossen) und **überfällige Massnahmen** in Rot.

Löschen Sie eine Aufgabe, ein System oder ein Dokument, auf das ein Risiko zeigt, fragt die App nach und entfernt den Verweis (unter «Änderungen» vermerkt).

### Matrix und Cockpit

- **Matrix**: Anzahl offener Risiken je Feld. Ein Klick auf ein Feld zeigt diese Risiken im Register (Filter oben wieder entfernen mit ×).
- **Cockpit**: Karte «Top-Risiken» (die fünf offenen Risiken mit der höchsten Kennzahl) mit kleiner Matrix.
- **Weitergeben**: Mail oder Teams-Chat mit vorbereitetem Text (wie bei Aufgaben).

## 10. Sitzungen (Jour fixe)

**Sitzungen** listet alle Sitzungen des Projekts, die neueste zuoberst, mit Teilnehmern, Anzahl Punkte und noch offenen Pendenzen daraus.

- **+ Sitzung**: Art, Nummer (Vorschlag aus dem Kürzel der Art, z. B. JF-04, änderbar), Datum, Zeit, Ort. Teilnehmer, Zeit und Ort werden von der letzten Sitzung gleicher Art übernommen.
- **Folgesitzung**: neue Sitzung eine Woche später mit gleicher Art, gleichen Teilnehmern (auch den Entschuldigten), Externen, Ort und Zeit.
- **Teilnehmer**: je Person «anwesend» oder «entschuldigt»; **Externe** mit Name und Firma.
- **Offene Pendenzen**: alle offenen Pendenzen des Projekts (aus früheren Sitzungen, Risiken, Abweichungen, Planung). Je Pendenz halten Sie den **Stand** fest; **Erledigt**, **Fällig** und **Verantwortlich** werden beim Speichern in der Planung nachgeführt.
- **Punkte**: Typ **Info**, **Beschluss** oder **Pendenz**. Unten Typ wählen, Titel tippen, **Enter** fügt den Punkt an. Zeit als `09:00` oder `9:00`. Ein Punkt vom Typ Pendenz wird beim Speichern als Pendenz in der Planung angelegt (Quelle z. B. «JF-04 vom 23.12.2026»); Verantwortlich und Fällig gleich am Punkt eintragen.
- **Speichern** (oder **Ctrl+S**) speichert den Entwurf. **Speichern & abschliessen** macht die Sitzung schreibgeschützt; **Wieder öffnen** erlaubt Korrekturen. Eine abgeschlossene Sitzung zeigt die Pendenzen mit dem damals festgehaltenen Stand.
- **Löschen** einer Sitzung lässt die Pendenzen in der Planung bestehen. Wird eine Pendenz in der Planung gelöscht, bleibt der Punkt in der Sitzung, nur der Verweis wird entfernt.
- **Eigene Sitzungsarten**: Einstellungen → Allgemein → **Sitzungsarten** (Name und Kürzel). Arten, die verwendet werden, lassen sich umbenennen, aber nicht entfernen.

## 11. Cockpit, Auswertung und Export

- **Cockpit**: Kennzahlen des Projekts, nächste Meilensteine, überfällige Pendenzen, überfällige Dokumente, offene Abweichungen, Top-Risiken, Kostenverlauf je Monat (Rechnungen nach Belegdatum, Personalkosten nach Monat), kumuliertes Ist gegen Budget, Top-Lieferanten und offene/überfällige Rechnungen.
  Liegen Elemente über Budget, weist ein Hinweis oben darauf hin.
  Im Diagramm zeigt die Maus oder die Pfeiltasten die Werte eines Monats. **Tabelle** zeigt dieselben Werte als Tabelle.
- **Export**: Kostenstruktur, Belege, Personalkosten und Änderungsprotokoll als **CSV** (Semikolon, UTF-8) oder **Excel**; **Alles als Excel** erzeugt eine Datei mit allen Blättern.
- **Änderungen**: alle Änderungen an Buchungen, Planung, Dokumenten, Risiken und Sitzungen dieses Projekts, und unter «Stammdaten» die Änderungen an Personen und Lieferanten. Nur lesen.

### Übersicht über alle Projekte

**Projekte → Übersicht** zeigt, welche Projekte im Soll sind und wo es brennt. Die Seite ändert keine Daten.

| Bereich | orange (Achtung) | rot (kritisch) |
|---|---|---|
| Kosten | Ausschöpfung 80–100 % (Ampelgrenzen aus den Einstellungen) | Ausschöpfung > 100 % oder ein Element über Budget |
| Termine | Pendenz überfällig oder Meilenstein gefährdet | Vorgang oder Meilenstein im Verzug |
| Dokumente | Dokument, Abweichung Major oder Punchpunkt (Aktion/Frage) überfällig | Abweichung Kritisch offen |
| Risiken | Überprüfung fällig | Risiko «hoch» offen |

- **im Soll** = kein Bereich rot. Bei «nein» steht der rote Grund fett in der jeweiligen Ampelzelle.
- Grauer Kreis = nichts zu bewerten (kein Budget, keine Planung, keine Dokumente, keine Risiken); zählt als im Soll.
- «Datei fehlerhaft» (Dokumente oder Risiken nicht lesbar): zählt nicht gegen «im Soll»; die Datei prüfen (Meldung beim Laden).
- Neben der Ampel stehen alle Gründe als Text; beim nächsten Meilenstein steht «gefährdet», wenn ein Vorgänger im Verzug ist.
- Ein Klick auf eine Ampel öffnet das passende Modul des Projekts.
- Oben: Anzahl Projekte und davon im Soll, Budget, Ist und Rest, überfällige Pendenzen, Meilensteine in Gefahr (gefährdet oder selbst im Verzug), Risiken «hoch».
- Filter: **abgeschlossene zeigen** (Standard aus; die Totalzeile zählt nur die angezeigten Projekte) und **nur nicht im Soll**.
- Darunter drei Listen über alle Projekte: **nächste Meilensteine (30 Tage)**, **überfällige Aufgaben, Dokumente und Punchpunkte** (am längsten überfällig zuerst) und **Risiken «hoch»**. Mit **Verantwortlich** lassen sie sich auf eine Person einschränken.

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

## 12. Sicherung

- **Einstellungen → Datenordner & Sicherung**: **Export** speichert den ganzen Datenordner als ZIP-Datei.
- **Import** stellt einen ZIP-Stand vollständig wieder her. Vorher legt die App eine Sicherung des aktuellen Stands in `.backup/` ab.
  Scheitert das Schreiben, wird der vorherige Stand automatisch wiederhergestellt.
- Zusätzlich legt die App **einmal pro Tag und Datei** vor der ersten Änderung eine Kopie in `.backup/` ab (`<Datei>.<Datum>.bak`). Die letzten 30 Tageskopien bleiben erhalten.
- Lange Listen (Belege, Protokoll) zeigen zuerst 200 Zeilen; **Weitere anzeigen** oder **Alle anzeigen** lädt den Rest.

## 13. Wenn etwas nicht klappt

| Meldung | Vorgehen |
|---|---|
| «Datei wurde extern geändert» | **Neu laden** übernimmt den Stand auf der Festplatte; **Überschreiben** speichert Ihre Änderung trotzdem. |
| Browser nicht unterstützt | Chrome oder Edge auf dem Desktop verwenden. |
| Daten konnten nicht geladen werden | Meldung lesen (betroffene Datei), **Erneut versuchen** oder einen ZIP-Stand importieren. |

## Datenschutz

Keine Anmeldung, kein Server, keine Telemetrie. Die App lädt keine Inhalte aus dem Internet nach; PDF-Erkennung und Export laufen vollständig im Browser.
