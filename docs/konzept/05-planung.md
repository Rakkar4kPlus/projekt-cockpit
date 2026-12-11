# Modul 2 «Planung» – Konzept (P1)

Stand: 11.12.2026 · Status: umgesetzt (Version 1.2.0) · Entscheide: D4, D5, M1–M5, N1–N5, Q1, R1

## 1. Umfang

| Teil | Inhalt | Schritt |
|---|---|---|
| Aufgaben & Pendenzen | Liste, Board (Offen / In Arbeit / Wartet auf / Erledigt), Schnellerfassung, Bezug auf Kostenelement | P2 |
| Zeitplan | Phasen, Vorgänge, Meilensteine, Balken (Gantt), Abhängigkeit Ende → Start, Verschiebe-Vorschlag | P3 |
| Outlook / Teams Stufe 1 | Mail vorbereiten (`mailto:`), Teams-Chat öffnen (Deep-Link), Kalenderdatei `.ics` | P4 |

Nicht im Umfang: kritischer Pfad, Ressourcen-Auslastung, Graph-API (Stufe 2, siehe `04-ms-schnittstelle.md`).

## 2. Datei und Datenmodell

Neue Datei je Projekt: `projekte/<Projektnr>/planung.json`. Fehlt sie, gilt eine leere Planung (keine Migration nötig).
Sie ist automatisch in ZIP-Export/-Import und in den Tageskopien `.backup/` (K7) enthalten, ebenso `vorlagen/planung-*.json`.

```jsonc
{
  "schemaVersion": 1,
  "aufgaben": [
    {
      "id": "uuid",
      "nr": "4.2",                 // Vorschlag automatisch (N2): Vorgang je Phase «<Phase>.<n>», Pendenz «P-01»; immer änderbar
      "titel": "IQ Durchführung",
      "art": "vorgang",            // phase | vorgang | meilenstein | pendenz   (M2)
      "parentId": "uuid-phase",    // nur eine Phase (eine Ebene) oder null
      "sort": 20,
      "start": "2026-12-14",       // nur vorgang
      "ende": "2026-12-18",        // nur vorgang, inklusive
      // "datum": "…"              // nur meilenstein
      // "faelligAm": "…"          // nur pendenz (Vorgang: Fälligkeit = ende, nie gespeichert)
      "vorgaenger": ["uuid"],      // Ende → Start (M1), nur vorgang/meilenstein
      "verantwortlich": "person-uuid",   // aus personen.json (D5)
      "status": "inArbeit",        // offen | inArbeit | wartet | erledigt   (M3)
      "wartetAuf": "Lieferant Fiktiv AG",// nur bei status = wartet
      "fortschrittBp": 4000,       // 0–10000, nur vorgang
      "elementId": "uuid",         // optional: Bezug Kostenelement
      "bezugAufgabeId": "uuid",    // optional, nur pendenz: z. B. Abweichung aus der OQ
      "quelle": "Sitzung 03.12.2026",    // optional
      "notiz": "",
      "erledigtAm": null,          // vorbelegt heute, änderbar
      "erstellt": "…", "geaendert": "…",
      "testdaten": true
    }
  ]
}
```

Felder je Art (Schema erzwingt dies mit `if/then`; Domain prüft zusätzlich, dass `parentId` auf eine Phase zeigt):

| Feld | phase | vorgang | meilenstein | pendenz |
|---|---|---|---|---|
| start / ende | – | Pflicht | – | – |
| datum | – | – | Pflicht | – |
| faelligAm | – | – | – | optional |
| vorgaenger | – | ja | ja | – |
| fortschrittBp | – (abgeleitet) | ja | – (aus Status: 0 / 100 %) | – |
| parentId | null | Phase oder null | Phase oder null | Phase oder null |
| bezugAufgabeId | – | – | – | optional |

Grundsätze wie Modul 1: Datum ISO, abgeleitete Werte (Dauer, Phasen-Start/-Ende/-Fortschritt, Verzug, KW, Fälligkeit eines Vorgangs) werden **nie gespeichert**, IDs stabil, Nummern änderbar.

**Planungsvorlagen** (M4) in `vorlagen/planung-<name>.json`: je Zeile `nr`, `titel`, `art`, `dauerAT`, `vorgaenger` (per Nr.). Beim Anwenden werden die Daten ab Projektstart über die Abhängigkeiten berechnet (gleiche Regeln wie T5/T5a). Fällt der Projektstart auf Sa/So, gilt der nächste Arbeitstag.

**Sortierung** im Board und in der Liste: Fälligkeit (Vorgang = Ende, Meilenstein = Datum, Pendenz = fällig am; ohne Datum zuletzt), dann Nr. [ANNAHME]. Kein eigenes Board-Sortierfeld.

**Löschschutz über Module**: Ein Kostenelement, auf das Aufgaben verweisen (`elementId`), lässt sich nur nach Bestätigung löschen; der Bezug wird dabei entfernt und protokolliert.

## 3. Regeln der Terminlogik

| # | Regel | Verletzung |
|---|---|---|
| T1 | Arbeitstage = Mo–Fr ohne die in `config.json` gewählten Feiertage (Q1, ersetzt «ohne Feiertage» aus M5; Standard R1: Feiertage Basel-Landschaft – Neujahr, Karfreitag, Ostermontag, 1. Mai, Auffahrt, Pfingstmontag, 1. August, Weihnachten, Stephanstag [ANNAHME: ohne Berchtoldstag]; dazu frei wählbare Tage, z. B. Betriebsferien). Die Domäne ohne Einstellung rechnet ohne Feiertage (Tests PL-xx ohne Vermerk). `dauerAT(start, ende)` zählt Arbeitstage inklusive beider Daten. `naechsterAT(x)` = erster Arbeitstag **nach** x (ab Sa/So: Montag) | – |
| T2 | Vorgang: `ende ≥ start` und Dauer ≥ 1 AT. Hat Vorrang vor T3 (Meldung «Dauer 0 AT – kein Arbeitstag im Zeitraum») | Fehler |
| T3 | Start oder Ende auf Sa/So | Warnung «kein Arbeitstag» |
| T4 | Meilenstein: nur `datum`, Dauer 0 | – |
| T5 | Nachfolger-**Vorgang**: Start ≥ `naechsterAT(max(Ende bzw. Datum aller Vorgänger))` | Warnung «Konflikt mit Vorgänger X» (keine Sperre) |
| T5a | Nachfolger-**Meilenstein**: Datum ≥ max(Ende aller Vorgänger) – darf am selben Tag liegen (Freigabe am letzten Tag) | wie T5 |
| T5b | Ist ein Vorgänger **erledigt**, zählt `erledigtAm` statt geplantem Ende | – |
| T6 | Zyklen in den Abhängigkeiten | Fehler |
| T7 | Phase: Start = min(start/datum), Ende = max(ende/datum) der Kinder. Fortschritt = Σ (Fortschritt × Dauer AT) / Σ Dauer AT der Vorgänge, einmal kaufmännisch gerundet auf Bp; nur Meilensteine → Anteil erledigter Meilensteine; leere Phase → «–». Phase hat keine eigenen Daten und keine Vorgänger | – |
| T8 | Verschieben (M1): Wird Ende bzw. Datum später, berechnet die App in **topologischer Reihenfolge** für jeden direkten oder indirekten Nachfolger den frühesten zulässigen Start nach T5/T5a über **alle** seine Vorgänger (Raute: jeder Nachfolger genau einmal). Verschoben wird nur, wenn der heutige Start davor liegt; Dauer in AT bleibt. Vorgezogene Vorgänge ziehen Nachfolger **nicht** nach [ANNAHME: Puffer bleibt] | Dialog «Übernehmen / Nur diesen Vorgang»; jeder Nachfolger einzeln abwählbar, Standard alle gewählt (N4). Abgewählte bleiben, ihre Nachfolger werden mit den verbleibenden Daten neu gerechnet |
| T8a | Nachfolger **erledigt**: nie verschieben, Hinweis «Nachfolger X bereits erledigt». **In Arbeit**: Start (Ist) bleibt, nur das Ende wird um die nötigen AT verschoben, mit Hinweis | – |
| T9 | Status `erledigt` ⇒ Fortschritt 100 %, `erledigtAm` = heute (änderbar). Zurück auf nicht erledigt ⇒ `erledigtAm` = null, Fortschritt bleibt bis zur Änderung. Fortschritt 100 % ⇒ Vorschlag «erledigt»; Fortschritt > 0 bei «offen» ⇒ Vorschlag «In Arbeit» | – |
| T10 | Verzug: Vorgang `ende < heute` und nicht erledigt = **überfällig**; `start < heute` und Status offen = **Start verpasst**; Meilenstein/Pendenz Datum < heute und nicht erledigt = **überfällig**. Angezeigt in **Kalendertagen** (N5, «3 Tage überfällig»); Dauern bleiben in AT | Anzeige mit Icon + Text |
| T10a | Meilenstein **gefährdet** (N3): nicht erledigt, nicht selbst überfällig, und ein direkter oder indirekter Vorgänger ist im Verzug (T10). Eigene Farbe orange + Icon + Text «gefährdet» | Anzeige |
| T11 | `wartet` ohne «Wartet auf» (N5: Pflichtfeld beim Statuswechsel) | Fehler |
| T12 | Verantwortlich inaktiv bzw. Element nicht vorhanden | Warnung bzw. Fehler |
| T13 | Löschen: Vorgang mit Nachfolgern → Bestätigung, Abhängigkeiten werden entfernt; Phase nur leer | Bestätigung / Fehler |
| T14 | Kalenderwoche nach ISO 8601 (2026 hat **KW 53**: 28.12.2026–03.01.2027) | – |
| T15 | Jede Änderung an Aufgaben → Projektprotokoll, Objekt `aufgabe` | – |
| T16 | `.ics` nach RFC 5545: `BEGIN:VCALENDAR`, `VERSION:2.0`, `PRODID:-//Projekt-Cockpit//DE`, je Eintrag `UID` = `<id>@projekt-cockpit`, `DTSTAMP` (UTC), ganztägig `DTSTART;VALUE=DATE`, `DTEND` = Folgetag exklusiv. Text maskiert `\` `;` `,` Zeilenumbruch → `\\` `\;` `\,` `\n`. Zeilen ≤ 75 Oktette, gefaltet mit CRLF + Leerzeichen, nie innerhalb eines UTF-8-Zeichens. Zeilenende CRLF | – |
| T17 | `mailto:` nach RFC 6068 kodiert; ist die **kodierte** URL länger als 1'800 Zeichen, wird der Text an einer Zeichengrenze gekürzt und mit «… (gekürzt)» markiert [ANNAHME: Outlook-Grenze ~2'000] | – |

## 4. Testfälle Terminlogik (erwartete Ergebnisse)

Heute = Fr 11.12.2026 (KW 50). Alle Werte nachgerechnet (Controlling-Agent).

| ID | Eingabe | Erwartet |
|---|---|---|
| PL-01 | dauerAT(14.12.2026, 18.12.2026) | 5 |
| PL-02 | dauerAT(14.12.2026, 21.12.2026) | 6 (Wochenende zählt nicht) |
| PL-03 | dauerAT(18.12.2026, 14.12.2026) | Fehler T2 |
| PL-04 | naechsterAT(18.12.2026) | Mo 21.12.2026 |
| PL-05 | endeAusDauer(21.12.2026, 10 AT) | Fr 01.01.2027 |
| PL-06 | Start Sa 12.12.2026, Ende 18.12. | Warnung T3 |
| PL-07 | A 14.–18.12., B Vorgänger A, Start 21.12. | gültig |
| PL-08 | wie PL-07, B Start 18.12. | Warnung T5 «Konflikt mit Vorgänger A» |
| PL-09 | A → B → A | Fehler T6 |
| PL-10 | A Ende 18.12. → 23.12. (+3 AT); B 21.–22.12.; C (nach B) 23.–24.12. | Vorschlag B 24.–25.12., C 28.–29.12. |
| PL-11 | A Ende 18.12. → 21.12.; B startet erst 05.01.2027 (Puffer) | kein Vorschlag |
| PL-12 | A Ende 18.12. → 16.12. (vorgezogen) | kein Vorschlag (T8) |
| PL-13 | Meilenstein M 18.12., Nachfolger-Vorgang B | B frühestens Mo 21.12. |
| PL-14 | Phase mit A (5 AT, 100 %) und B (5 AT, 0 %) | Fortschritt 50 %; Start = min(start), Ende = max(ende) |
| PL-15 | Vorgang Ende 10.12., Status In Arbeit | überfällig |
| PL-16 | Vorgang Start 07.12., Status Offen, Ende 18.12. | Start verpasst |
| PL-17 | Pendenz fällig 11.12. (heute), offen | nicht überfällig |
| PL-18 | KW(31.12.2026), KW(04.01.2027) | 53 / 1 |
| PL-19 | Status → erledigt | Fortschritt 10000 Bp, erledigtAm 2026-12-11 |
| PL-20 | `.ics` Meilenstein 18.12.2026 «FAT; Abnahme, Teil 1» | `DTSTART;VALUE=DATE:20261218`, `DTEND;VALUE=DATE:20261219`, `SUMMARY:FAT\; Abnahme\, Teil 1` |
| PL-21 | Vorlage C&Q (Abschnitt 6, Basis), Projektstart Mo 04.01.2027 | 1.1 04.–15.01., 1.2 18.–29.01., 1.3 Fr 29.01., 2.1 01.02.–26.03., 2.2 Fr 26.03., 2.3 29.03.–09.04., 3.1 12.–16.04., 3.2 Fr 16.04., 4.1 19.–30.04., 4.2 Fr 30.04., 5.1 03.–21.05., 5.2 24.–28.05., 6.1 Fr 28.05.2027 |
| PL-22 | Raute: A 14.–18.12.; B 21.–22.12. und C 21.12. (beide nach A); D nach B und C, 23.–24.12. A Ende → 22.12. | ohne Feiertage: B 23.–24.12., C 23.12., D 25.–28.12. · **mit CH-Feiertagen (Q1): D 28.–29.12.**; D genau einmal im Dialog |
| PL-23 | wie PL-22, D liegt bereits 04.–05.01.2027 | B und C verschoben, D nicht |
| PL-24 | A Ende 18.12. → 23.12.; Nachfolger B (21.–22.12.) erledigt | B nicht verschoben, Hinweis «Nachfolger B bereits erledigt» |
| PL-25 | Vorgang Start = Ende = Sa 12.12.2026 | Fehler T2 (Vorrang vor T3) |
| PL-26 | KW(28.12.2026), KW(01.01.2027), KW(03.01.2027), KW(04.01.2027) | 53, 53, 53 (ISO-Jahr 2026), 1/2027 |
| PL-27 | endeAusDauer(Mo 28.12.2026, 5 AT) | Fr 01.01.2027 |
| PL-28 | Phase: A 3 AT 5000 Bp, B 4 AT 2500 Bp, C 2 AT 0 Bp | 25000/9 = 2777.78 → 2778 Bp |
| PL-29 | `.ics` SUMMARY «OQ Rührwerksbehälter B-201; Temperaturmapping, Prüfpunkte 1–12 – Übergabe» | Zeile 1 (75 Oktette) `SUMMARY:OQ Rührwerksbehälter B-201\; Temperaturmapping\, Prüfpunkte 1–`, Zeile 2 ` 12 – Übergabe`, CRLF |
| PL-30 | `.ics` SUMMARY = 66 × «A» + «äB» | Zeile 1 `SUMMARY:` + 66 × A (74 Oktette), Zeile 2 ` äB` |
| PL-31 | `.ics` Vorgang 14.–18.12.2026, Notiz «Zeile1⏎C:\Temp» | `DTSTART;VALUE=DATE:20261214`, `DTEND;VALUE=DATE:20261219`, `DESCRIPTION:Zeile1\nC:\\Temp`, `DTSTAMP` vorhanden |
| PL-32 | Vorgänger-Vorgang endet Sa 19.12.2026, Nachfolger-Meilenstein | Warnung T3 beim Vorgänger; Meilenstein frühestens Sa 19.12. → als Datum Mo 21.12. vorgeschlagen (T3) |
| PL-33 | Vorgänger A erledigt am 16.12. (geplant bis 18.12.); B Start 17.12. | keine Warnung (T5b) |

## 5. Bildschirme

Entwürfe: `screens-planung.html` und `screens/planung-*.png` (Design-Agent). Register **Zeitplan | Aufgaben | Board**, Detail-Panel rechts wie im Kostenbaum, Cockpit-Karten «Nächste Meilensteine» und «Überfällige Pendenzen». Board: Spalte Erledigt zeigt die letzten 30 Tage (N5, nach `erledigtAm`), ältere über die Liste.

## 6. Vorlage C&Q (M4)

**Basis** (wie in M4 bestätigt; SAT und Freigabe IQ getrennt). Dauern sind Startwerte [ANNAHME], frei änderbar.

| Nr | Phase / Vorgang | Art | Dauer AT | Vorgänger |
|---|---|---|---|---|
| 1 | Engineering | Phase | | |
| 1.1 | URS / Lastenheft | Vorgang | 10 | – |
| 1.2 | Risikoanalyse, DQ | Vorgang | 10 | 1.1 |
| 1.3 | Freigabe DQ | Meilenstein | 0 | 1.2 |
| 2 | Lieferung | Phase | | |
| 2.1 | Fertigung Lieferant | Vorgang | 40 | 1.3 |
| 2.2 | FAT | Meilenstein | 0 | 2.1 |
| 2.3 | Lieferung / Montage | Vorgang | 10 | 2.2 |
| 3 | IQ | Phase | | |
| 3.1 | IQ Durchführung (inkl. SAT) | Vorgang | 5 | 2.3 |
| 3.2 | Freigabe IQ | Meilenstein | 0 | 3.1 |
| 4 | OQ | Phase | | |
| 4.1 | OQ Durchführung | Vorgang | 10 | 3.2 |
| 4.2 | Freigabe OQ | Meilenstein | 0 | 4.1 |
| 5 | PQ | Phase | | |
| 5.1 | PQ Durchführung | Vorgang | 15 | 4.2 |
| 5.2 | Abschlussbericht | Vorgang | 5 | 5.1 |
| 6 | Übergabe | Phase | | |
| 6.1 | Übergabe an Betrieb | Meilenstein | 0 | 5.2 |

**Erweitert – aktive Standardvorlage (N1)**, Basis bleibt als zweite Vorlage: FAT als Vorgang (3 AT) + Meilenstein «FAT bestanden»; eigene Phase **Inbetriebnahme (Commissioning)** mit SAT; je IQ/OQ/PQ ein Vorgang «Protokoll erstellen/freigeben» vor der Durchführung (parallel zur Fertigung). Ab Mo 04.01.2027 ergäbe das Übergabe Mo 21.06.2027 statt Fr 28.05.2027.

| Nr | Phase / Vorgang | Art | Dauer AT | Vorgänger | ab Mo 04.01.2027 |
|---|---|---|---|---|---|
| 1 | Engineering | Phase | | | |
| 1.1 | URS / Lastenheft | Vorgang | 10 | – | 04.–15.01. |
| 1.2 | Risikoanalyse, DQ | Vorgang | 10 | 1.1 | 18.–29.01. |
| 1.3 | Freigabe DQ | Meilenstein | | 1.2 | Fr 29.01. |
| 2 | Lieferung | Phase | | | |
| 2.1 | Fertigung Lieferant | Vorgang | 40 | 1.3 | 01.02.–26.03. |
| 2.2 | FAT | Vorgang | 3 | 2.1 | 29.–31.03. |
| 2.3 | FAT bestanden | Meilenstein | | 2.2 | Mi 31.03. |
| 2.4 | Lieferung / Montage | Vorgang | 10 | 2.3 | 01.–14.04. |
| 3 | Inbetriebnahme | Phase | | | |
| 3.1 | Inbetriebnahme (Commissioning) | Vorgang | 10 | 2.4 | 15.–28.04. |
| 3.2 | SAT | Vorgang | 3 | 3.1 | 29.04.–03.05. |
| 4 | IQ | Phase | | | |
| 4.1 | IQ-Protokoll erstellen/freigeben | Vorgang | 5 | 1.3 | 01.–05.02. |
| 4.2 | IQ Durchführung | Vorgang | 5 | 3.2, 4.1 | 04.–10.05. |
| 4.3 | Freigabe IQ | Meilenstein | | 4.2 | Mo 10.05. |
| 5 | OQ | Phase | | | |
| 5.1 | OQ-Protokoll erstellen/freigeben | Vorgang | 5 | 4.1 | 08.–12.02. |
| 5.2 | OQ Durchführung | Vorgang | 10 | 4.3, 5.1 | 11.–24.05. |
| 5.3 | Freigabe OQ | Meilenstein | | 5.2 | Mo 24.05. |
| 6 | PQ | Phase | | | |
| 6.1 | PQ-Protokoll erstellen/freigeben | Vorgang | 5 | 5.1 | 15.–19.02. |
| 6.2 | PQ Durchführung | Vorgang | 15 | 5.3, 6.1 | 25.05.–14.06. |
| 6.3 | Abschlussbericht | Vorgang | 5 | 6.2 | 15.–21.06. |
| 7 | Übergabe | Phase | | | |
| 7.1 | Übergabe an Betrieb | Meilenstein | | 6.3 | Mo 21.06.2027 |

Speicherort: eingebaute Vorlagen im Code; eigene als `vorlagen/planung-<name>.json` (`typ: "planung"`, Zeilen mit Nr, Titel, Art, Dauer AT, Vorgänger-Nr). Anwenden nur auf einen Zeitplan ohne Phasen/Vorgänge/Meilensteine [ANNAHME]; Pendenzen bleiben.

Weitere mögliche Schritte (nicht in der Vorlage, nur Hinweis): Qualifizierungsplan/VMP-Eintrag, Change Control, Kalibrierung vor OQ, SOPs/Schulung vor PQ, Abweichungen/CAPA vor Freigabe, Rückverfolgbarkeitsmatrix.

## 7. Später (nicht im Umfang)

Basisplan / Soll-Ist-Vergleich der Termine (analog SAP-PS Ecktermine Basis/Prognose), Ressourcenauslastung.
