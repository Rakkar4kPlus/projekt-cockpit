# Modul 3 «Dokumente» – Konzept (D1)

Stand: 14.12.2026 · Status: umgesetzt, Modul abgeschlossen (V1, Version 1.3.0) · Entscheide: S1–S5, T1–T5, U1, V1

Grundlage: Firmen-SOP C&Q (Planung, Prüfung, Dokumentation) von Nils. Die SOP liegt **nicht** im Repo. Übernommen wird nur die allgemeine Fachlogik (Ablauf nach Systemeinstufung, Status, Abweichungsklassen). Firmenname, SOP- und Vorlagennummern, Werkzeugnamen und die Freigabematrix stehen nur in einer **lokalen Vorlage** im Datenordner (siehe Kap. 6).

Abgrenzung: Das Modul ist ein **persönliches Steuerungswerkzeug**. Es ersetzt weder das validierte System für Dokumente und elektronische Unterschriften noch dessen Abweichungsverwaltung. Gespeichert werden nur Status, Termine, Nummern und ein Verweis (Pfad/Link) – keine Dokumentinhalte, keine Unterschriften.

## 1. Umfang

| Teil | Inhalt | Schritt |
|---|---|---|
| Systemliste | Systeme des Projekts mit Einstufung (direkt / nicht direkt, komplex / einfach, GAMP, Part 11) | D2 |
| Dokumente & Matrix | Soll-Dokumente je System aus der Einstufung, Status, Revision, verantwortlich, Fälligkeit, Ablage-Verweis; Matrix System × Dokumenttyp | D2 |
| Abweichungen | je Dokument / Prüfpunkt: Klasse Minor / Major / Kritisch, Status, Retest, Pendenz erzeugen | D3 |
| Verknüpfungen | Fälligkeit aus Planung und Voraussetzungs-Hinweise (vorgezogen in D2); Löschschutz Planung, Cockpit-Karten | D3 |

Nicht im Umfang: Dokumentinhalte, Prüfpunkte im Detail, Rückverfolgbarkeitsmatrix (URS ↔ Test), Unterschriften, Punchliste der Montage (siehe Kap. 8). Modul «Risiken» folgt separat (Kap. 8).

## 2. Datei und Datenmodell

Neue Datei je Projekt: `projekte/<Projektnr>/dokumente.json`. Fehlt sie, gilt «leer». Automatisch in ZIP-Export/-Import und Tageskopien `.backup/` (K7), ebenso `vorlagen/dokumente-*.json`.

```jsonc
{
  "schemaVersion": 1,
  "systeme": [
    {
      "id": "uuid",
      "nr": "R-201",                 // System-ID, frei, eindeutig im Projekt
      "name": "Reaktor 200 L",
      "impact": "direkt",            // direkt | nichtDirekt
      "komplexitaet": "komplex",     // komplex | einfach
      "gamp": "4",                   // optional: 1 | 3 | 4 | 5
      "part11": false,               // optional
      "elementId": "uuid",           // optional: Bezug Kostenelement
      "sort": 10, "notiz": "",
      "erstellt": "…", "geaendert": "…", "testdaten": true
    }
  ],
  "dokumente": [
    {
      "id": "uuid",
      "systemId": "uuid",            // null = projektweit (z. B. C&Q-Plan, SIA-Tabelle, Summary Report)
      "typ": "oq",                   // Schlüssel aus der Vorlage (Kap. 6)
      "nr": "OQ-R201-001",           // Dokumentnummer, frei (aus dem Firmensystem)
      "titel": "",                   // optional, sonst Typname + System
      "revision": "01",
      "status": "inAusfuehrung",     // siehe Kap. 3
      "entfaelltGrund": "",          // Pflicht bei status = entfaellt
      "verantwortlich": "person-uuid",
      "aufgabeId": "uuid",           // optional: Fälligkeit aus Planung (Vorgang-Ende / Meilenstein-Datum)
      "faelligAm": "2027-03-12",     // nur ohne aufgabeId
      "ablage": "https://… oder \\\\server\\pfad",   // Verweis, keine Kopie
      "verlauf": [ { "status": "freigegeben", "datum": "2027-02-20" } ],
      "notiz": "",
      "erstellt": "…", "geaendert": "…", "testdaten": true
    }
  ],
  "abweichungen": [
    {
      "id": "uuid",
      "nr": "ABW-001",               // Vorschlag automatisch, änderbar (Nr. aus dem Firmensystem eintragen)
      "dokumentId": "uuid",
      "pruefpunkt": "PP 5.3.2",      // optional
      "titel": "Kalibrierzertifikat falsche Instrumentennummer",
      "klasse": "minor",             // minor | major | kritisch
      "status": "offen",             // offen | inBearbeitung | zurGenehmigung | geschlossen
      "retest": false,               // major: Retest nötig (Standard true), erledigt über retestErledigtAm
      "retestErledigtAm": null,
      "qualityRecord": "",           // nur kritisch: Nr. des Qualitätsdatensatzes (operativer Abweichungsprozess)
      "verantwortlich": "person-uuid",
      "faelligAm": "2027-03-05",
      "pendenzId": "uuid",           // optional: erzeugte Pendenz in planung.json
      "erfasstAm": "2027-03-01", "geschlossenAm": null,
      "notiz": "", "erstellt": "…", "geaendert": "…", "testdaten": true
    }
  ]
}
```

Grundsätze wie Modul 1/2: Datum ISO; abgeleitete Werte (Soll-Dokumente, «fehlt», Fälligkeit aus Planung, Verzug, Fortschritt, Voraussetzungs-Hinweise) werden **nie gespeichert**; IDs stabil, Nummern änderbar; jede Änderung → Protokoll (Objekte `system`, `dokument`, `abweichung`).

Löschschutz: System nur ohne Dokumente; Dokument nur ohne Abweichungen; Planungsaufgabe mit verknüpften Dokumenten nur nach Bestätigung (Bezug wird entfernt und protokolliert), analog Kostenelement.

## 3. Status und Ablauf

Jeder Dokumenttyp hat einen von zwei Abläufen (aus der Vorlage):

| Ablauf | Status (in Reihenfolge) | Typen (Beispiele) |
|---|---|---|
| **Dokument** | Entwurf → In Prüfung → Freigegeben | C&Q-Plan, SIA, URS, QRA, DQ, Berichte, Freigabe |
| **Protokoll** | Entwurf → In Prüfung (Vorgenehmigung) → Freigegeben → In Ausführung → Nachgenehmigung → Abgeschlossen | FAT, SAT, IOC, IQ, OQ, PQ, COTS-Protokoll |

Hinweis (T2): Kein GMP-System – Ziel ist das Verfolgen von Status und Abweichungen. Dazu für beide: **Entfällt** (mit Begründung, z. B. «PQ entfällt – OQ deckt Routinebetrieb ab») und **Neue Revision** (setzt auf Entwurf zurück, Revision +1, Verlauf bleibt).

Regeln:
- **R1** Statuswechsel frei wählbar; ein Sprung über Stufen → Warnung mit Bestätigung (G1, T2).
- **R2** Protokoll → «Abgeschlossen» bzw. Bericht → «Freigegeben» mit offenen Abweichungen am Dokument → Warnung mit Bestätigung (SOP: keine offenen Abweichungen). Keine Sperre (T2).
- **R3** Voraussetzungen aus der Vorlage (z. B. «IQ erst nach IOC Nachgenehmigung», «OQ erst nach IQ abgeschlossen», «FAT erst nach DQ freigegeben») erscheinen als **Hinweis** am Dokument und in der Matrix (Symbol ⚠ + Text), sobald das Dokument auf «In Ausführung» steht oder dorthin wechselt und die Voraussetzung fehlt.
- **R4** Verzug: Fälligkeit überschritten und Status nicht Ziel-Status (Freigegeben bzw. Abgeschlossen, oder Entfällt) → «überfällig n Tage» (Kalendertage wie N5).
- **R5** Fälligkeit: mit `aufgabeId` = Ende des Vorgangs bzw. Datum des Meilensteins (folgt Verschiebungen automatisch); sonst `faelligAm`.

## 4. Matrix und Soll-Dokumente

Die **Soll-Dokumente** je System ergeben sich aus der Einstufung (Regeln in der Vorlage). Beispiel eingebaute Vorlage «C&Q Standard (allgemein)»:

| Einstufung | Soll-Dokumente je System |
|---|---|
| komplex · direkt | URS, QRA, DQ, FAT, SAT, IOC, IQ, OQ, PQ, QRA Stufe II, Qualifizierungsbericht |
| komplex · nicht direkt | URS, SAT, IOC, Inbetriebnahmebericht |
| einfach · direkt | COTS URS/RA/DQ, COTS Testprotokoll, PQ, COTS Report |
| einfach · nicht direkt | COTS URS/RA/DQ, COTS Testprotokoll, COTS Report (T3) |
| projektweit (Zeile «Projekt») | C&Q-(Master-)Plan, SIA, Summary Report |

Matrix: Zeilen = «Projekt» + Systeme, Spalten = Dokumenttypen (nur die im Projekt vorkommenden). Zelle:

| Zelle | Anzeige |
|---|---|
| Soll, noch nicht angelegt | «fehlt» (gestrichelter Rahmen) – Klick legt das Dokument an |
| angelegt | Status-Kurztext + Symbol (z. B. «◐ Ausf.»), Revision klein; überfällig rot mit Text |
| offene Abweichungen | Zähler «2 Abw.» (Major/Kritisch hervorgehoben) |
| Voraussetzung fehlt | ⚠ + Tooltip |
| entfällt | «n/a» grau |
| kein Soll | leer (Doppelklick legt trotzdem an, z. B. FAT bei einfachem System) |

Rechts je Zeile: Fortschritt «7 / 11 abgeschlossen». Filter: System, Status, verantwortlich, «nur überfällig», «nur mit offenen Abweichungen». Farbe nie allein (WCAG): immer Text oder Symbol.

## 5. Abweichungen

- Klassen nach SOP: **Minor** (kein Retest), **Major** (Retest nötig, erst nach Abschluss der Massnahmen), **Kritisch** (Qualitätsdatensatz im operativen Abweichungsprozess – Nummer erfassen).
- **A1** Major → `retest` vorbelegt true; «Geschlossen» ohne erledigten Retest → Warnung mit Bestätigung.
- **A2** Kritisch ohne `qualityRecord` → Warnung beim Speichern.
- **A3** Knopf «Pendenz erzeugen» → neue Pendenz in der Planung (Titel «ABW-001: …», verantwortlich, fällig, `quelle` = Dokumentnr. + Prüfpunkt), verknüpft über `pendenzId`.
- **A4** Ansicht «Abweichungen»: Liste über alle Dokumente, Filter Klasse/Status/System, Sortierung fällig.
- **A5** Weitergeben per Mail / Teams (wie Aufgaben, Stufe 1).

## 6. Vorlagen

Eingebaut (im Repo): **«C&Q Standard (allgemein)»** – Dokumenttypen mit Kürzel, Name, Ablauf, Soll-Regeln (Kap. 4), Voraussetzungen (R3), Reihenfolge der Spalten. Nur allgemeine Fachbegriffe.

Lokal (nur im Datenordner, nie im Repo): **`vorlagen/dokumente-<name>.json`** mit firmenspezifischen Angaben: Vorlagennummer je Dokumenttyp, Rollen Autor / Prüfer / Freigeber, eigene Typen. Ich erstelle für Nils eine Datei nach seiner SOP als Download ausserhalb des Repos; er legt sie selbst in `vorlagen/` ab.

```jsonc
{
  "schemaVersion": 1, "typ": "dokumente", "name": "firma", "bezeichnung": "C&Q nach Firmen-SOP",
  "typen": [
    { "key": "oq", "kurz": "OQ", "name": "Operational Qualification", "ablauf": "protokoll",
      "vorlageNr": "…", "rollen": { "autor": "C&Q", "pruefer": ["Design Lead", "Process Owner", "System Owner"], "freigeber": "Quality" },
      "voraussetzungen": [ { "typ": "ioc", "status": "abgeschlossen" }, { "typ": "iq", "status": "abgeschlossen" } ] }
  ],
  "soll": { "komplex.direkt": ["urs", "qra", "dq", "…"], "projekt": ["plan", "sia", "qsr"] }
}
```

Projekt wählt seine Vorlage einmal (Standard: allgemein); Wechsel nur, solange keine Dokumente bestehen [ANNAHME].

## 7. Bildschirme

Neuer Projektbereich **Dokumente** in der Seitenleiste (nach Planung), Register **Matrix | Liste | Abweichungen | Systeme**, Detail-Panel rechts wie im Kostenbaum.

```
Matrix                                     [Filter: System ▾ Status ▾ Person ▾ □ überfällig □ mit Abw.]
            Plan   SIA    URS    QRA    DQ     FAT    SAT    IOC    IQ     OQ     PQ    QR    Fortschr.
Projekt     ✔ Frg  ✔ Frg  ·      ·      ·      ·      ·      ·      ·      ·      ·     ·     2/3
R-201 Reak  ·      ·      ✔ Frg  ✔ Frg  ✔ Frg  ✔ Abg  ✔ Abg  ✔ Abg  ◐ Ausf ○ Entw  ┆fehlt┆ ┆fehlt┆ 6/11
            ·      ·      ·      ·      ·      ·      ·      ·      2 Abw  ⚠             
P-301 Pumpe ·      ·      COTS URS/RA/DQ ✔   COTS Test ◐   PQ n/a   COTS Rep ┆fehlt┆            2/4
```

Detail-Panel Dokument: Typ, System, Nr., Revision, Status (Knöpfe nächster Schritt), verantwortlich, Fälligkeit (Planung-Verknüpfung oder Datum), Ablage-Link (öffnet in neuem Fenster), Rollen aus Vorlage (nur Anzeige), Voraussetzungen ✔/⚠, Abweichungen (Liste + «Neue Abweichung»), Verlauf.

Cockpit: Karten **«Dokumente überfällig»** und **«Offene Abweichungen (Major/Kritisch zuerst)»**.

## 8. Später (nicht im Umfang)

- **Modul «Risiken»** (Entscheid S5): Projektrisiko-Register, Bewertung **3 × 3** (Wahrscheinlichkeit × Auswirkung), Ampel, Massnahmen als Aufgaben, **ohne Kostenwirkung**. Eigenes Konzept nach Modul 3.
- Punchliste Montage/Vor-Inbetriebnahme (Kritikalität Sicherheit / C&Q-kritisch / unkritisch) – aktuell nicht, als sinnvoll vorgemerkt (T4).
- **Projektübersicht über alle Projekte** (Dashboard): Kosten (Budget / Obligo / Ist / Ampel), Terminverzug, «im Soll» je Projekt – eigenes Modul, vorgemerkt.
- Requalifizierung / periodische Überprüfung (Termine je System), Rückverfolgbarkeitsmatrix.

## 9. Testfälle (erwartete Ergebnisse)

| Nr | Gegeben | Aktion | Erwartet |
|---|---|---|---|
| DK-01 | System R-201 komplex · direkt, keine Dokumente | Matrix öffnen | 11 Zellen «fehlt», Fortschritt 0/11 |
| DK-02 | System einfach · direkt | Matrix | Soll: COTS URS/RA/DQ, COTS Testprotokoll, PQ, COTS Report; URS/IQ/OQ leer |
| DK-03 | PQ R-201 «Entfällt» ohne Begründung | Speichern | Fehler «Begründung nötig» |
| DK-04 | PQ R-201 «Entfällt» mit Begründung | Matrix | Zelle «n/a», Fortschritt zählt PQ als erledigt: Nenner 11, Zähler +1 |
| DK-05 | IQ Status Freigegeben, IOC Status In Ausführung | IQ → In Ausführung | Hinweis ⚠ «Voraussetzung: IOC Nachgenehmigung/abgeschlossen fehlt»; Speichern möglich |
| DK-06 | OQ Entwurf | direkt → Abgeschlossen | Warnung «überspringt 4 Stufen» (R1), nach Bestätigung gespeichert, Verlauf 1 Eintrag |
| DK-07 | OQ In Ausführung, 1 Abweichung Major offen | OQ → Abgeschlossen | Warnung R2 mit Zahl offener Abweichungen |
| DK-08 | OQ verknüpft mit Vorgang «OQ Durchführung» Ende 12.03.2027 | Vorgang um 5 AT verschieben | Fälligkeit OQ = neues Ende, nichts in dokumente.json geändert |
| DK-09 | Fälligkeit 05.03.2027, heute 10.03.2027, Status In Prüfung | Liste | «überfällig 5 Tage» |
| DK-10 | Abweichung Major | anlegen | `retest` = true vorbelegt |
| DK-11 | Abweichung Major, Retest nicht erledigt | → Geschlossen | Warnung A1 |
| DK-12 | Abweichung Kritisch ohne Qualitätsdatensatz-Nr. | Speichern | Warnung A2 |
| DK-13 | Abweichung | «Pendenz erzeugen» | Pendenz in planung.json mit Quelle «OQ-R201-001 · PP 5.3.2», `pendenzId` gesetzt; zweiter Klick öffnet die bestehende |
| DK-14 | System mit 1 Dokument | System löschen | gesperrt mit Meldung |
| DK-15 | OQ Freigegeben Rev. 01 | «Neue Revision» | Rev. 02, Status Entwurf, Verlauf behält Rev. 01 |
| DK-16 | lokale Vorlage mit unbekanntem Voraussetzungs-Typ | laden | Warnung, Eintrag ignoriert, Rest gültig |
