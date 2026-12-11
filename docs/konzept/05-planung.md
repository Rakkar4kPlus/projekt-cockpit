# Modul 2 «Planung» – Konzept (P1)

Stand: 11.12.2026 · Status: Entwurf zur Freigabe · Entscheide: D4, D5, M1–M5

## 1. Umfang

| Teil | Inhalt | Schritt |
|---|---|---|
| Aufgaben & Pendenzen | Liste, Board (Offen / In Arbeit / Wartet auf / Erledigt), Schnellerfassung, Bezug auf Kostenelement | P2 |
| Zeitplan | Phasen, Vorgänge, Meilensteine, Balken (Gantt), Abhängigkeit Ende → Start, Verschiebe-Vorschlag | P3 |
| Outlook / Teams Stufe 1 | Mail vorbereiten (`mailto:`), Teams-Chat öffnen (Deep-Link), Kalenderdatei `.ics` | P4 |

Nicht im Umfang: kritischer Pfad, Ressourcen-Auslastung, Feiertage, Graph-API (Stufe 2, siehe `04-ms-schnittstelle.md`).

## 2. Datei und Datenmodell

Neue Datei je Projekt: `projekte/<Projektnr>/planung.json`. Fehlt sie, gilt eine leere Planung (keine Migration nötig).

```jsonc
{
  "schemaVersion": 1,
  "aufgaben": [
    {
      "id": "uuid",
      "nr": "3.2",                 // frei änderbar, Vorschlag fortlaufend je Phase
      "titel": "IQ Durchführung",
      "art": "vorgang",            // phase | vorgang | meilenstein | pendenz   (M2)
      "parentId": "uuid-phase",    // Phase (nur eine Ebene) oder null
      "sort": 20,
      "start": "2026-12-14",       // vorgang
      "ende": "2026-12-18",        // vorgang, inklusive
      "datum": null,               // meilenstein
      "faelligAm": null,           // pendenz (optional auch bei vorgang = ende)
      "vorgaenger": ["uuid"],      // Ende → Start (M1), nur vorgang/meilenstein
      "verantwortlich": "person-uuid",   // aus personen.json (D5)
      "status": "offen",           // offen | inArbeit | wartet | erledigt   (M3)
      "wartetAuf": "Lieferant Fiktiv AG",// nur bei status = wartet
      "fortschrittBp": 4000,       // 0–10000, nur vorgang
      "elementId": "uuid",         // optional: Bezug Kostenelement
      "quelle": "Sitzung 03.12.2026",    // optional, v. a. Pendenzen
      "notiz": "",
      "erledigtAm": null,
      "erstellt": "…", "geaendert": "…",
      "testdaten": true
    }
  ]
}
```

Grundsätze wie Modul 1: Datum ISO, abgeleitete Werte (Dauer, Phasen-Start/-Ende, Verzug, KW) werden **nie gespeichert**, IDs stabil, Nummern änderbar. Planungsvorlagen (M4) liegen in `vorlagen/planung-<name>.json` mit **relativen Arbeitstagen** ab Projektstart (`startOffsetAT`, `dauerAT`).

## 3. Regeln der Terminlogik

| # | Regel | Verletzung |
|---|---|---|
| T1 | Arbeitstage = Mo–Fr, keine Feiertage (M5). `dauerAT(start, ende)` zählt Arbeitstage inklusive beider Daten | – |
| T2 | Vorgang: `ende ≥ start`; Dauer ≥ 1 AT | Fehler |
| T3 | Start oder Ende auf Sa/So | Warnung («kein Arbeitstag») |
| T4 | Meilenstein: nur `datum`, Dauer 0 | – |
| T5 | Ende → Start: Nachfolger darf frühestens am **nächsten Arbeitstag nach** Ende/Datum des Vorgängers beginnen | Warnung «Konflikt mit Vorgänger X» (keine Sperre) |
| T6 | Zyklen in den Abhängigkeiten | Fehler |
| T7 | Phase: Start = min, Ende = max der Kinder; Fortschritt = Σ (Fortschritt × Dauer AT) / Σ Dauer AT; Phase hat keine eigenen Daten und keine Vorgänger | – |
| T8 | Verschieben (M1): Wird Ende bzw. Datum später, schlägt die App vor, alle **direkt und indirekt** betroffenen Nachfolger **so weit wie nötig** (nicht pauschal um n Tage) zu verschieben, Dauer in AT bleibt. Vorgezogene Vorgänge ziehen Nachfolger **nicht** nach [ANNAHME: Puffer bleibt] | Dialog «Übernehmen / Nur diesen Vorgang» |
| T9 | Status `erledigt` ⇒ Fortschritt 100 %, `erledigtAm` = heute; Fortschritt 100 % ⇒ Vorschlag «erledigt» | – |
| T10 | Verzug: Vorgang `ende < heute` und nicht erledigt = **überfällig**; `start < heute` und Status offen = **Start verpasst**; Meilenstein/Pendenz Datum < heute und nicht erledigt = **überfällig** | Anzeige mit Icon + Text |
| T11 | `wartet` ohne «Wartet auf» | Warnung |
| T12 | Verantwortlich inaktiv bzw. Element nicht vorhanden | Warnung bzw. Fehler |
| T13 | Löschen: Vorgang mit Nachfolgern → Bestätigung, Abhängigkeiten werden entfernt; Phase nur leer | Bestätigung / Fehler |
| T14 | Kalenderwoche nach ISO 8601 (2026 hat **KW 53**) | – |
| T15 | Jede Änderung an Aufgaben → Projektprotokoll, Objekt `aufgabe` | – |
| T16 | `.ics`: ganztägig (`DTSTART;VALUE=DATE`, `DTEND` = Folgetag exklusiv), `UID` = `<id>@projekt-cockpit`, Text nach RFC 5545 maskiert, Zeilen gefaltet ≤ 75 Oktette | – |
| T17 | `mailto:` RFC 6068 kodiert; über 1'800 Zeichen wird der Text gekürzt und mit «… (gekürzt)» markiert [ANNAHME: Outlook-Grenze ~2'000] | – |

## 4. Testfälle Terminlogik (erwartete Ergebnisse)

Heute = Fr 11.12.2026 (KW 50).

| ID | Eingabe | Erwartet |
|---|---|---|
| PL-01 | dauerAT(14.12.2026, 18.12.2026) | 5 |
| PL-02 | dauerAT(14.12.2026, 21.12.2026) | 6 (Wochenende zählt nicht) |
| PL-03 | dauerAT(18.12.2026, 14.12.2026) | Fehler T2 |
| PL-04 | plusAT(18.12.2026, 1) | Mo 21.12.2026 |
| PL-05 | endeAusDauer(21.12.2026, 10 AT) | Fr 01.01.2027 |
| PL-06 | Start Sa 12.12.2026 | Warnung T3 |
| PL-07 | A 14.–18.12., B Vorgänger A, Start 21.12. | gültig |
| PL-08 | wie PL-07, B Start 18.12. | Warnung T5 «Konflikt mit Vorgänger A» |
| PL-09 | A → B → A | Fehler T6 |
| PL-10 | A Ende 18.12. → 23.12. (+3 AT); B 21.–22.12.; C (nach B) 23.–24.12. | Vorschlag B 24.–25.12., C 28.–29.12. |
| PL-11 | A Ende 18.12. → 21.12.; B startet erst 05.01.2027 (Puffer) | kein Vorschlag (B nicht betroffen) |
| PL-12 | A Ende 18.12. → 16.12. (vorgezogen) | kein Vorschlag (T8) |
| PL-13 | Meilenstein M 18.12., Nachfolger B | B frühestens 21.12. |
| PL-14 | Phase mit A (5 AT, 100 %) und B (5 AT, 0 %) | Fortschritt 50 %, Start/Ende = A.start/B.ende |
| PL-15 | Vorgang Ende 10.12., Status In Arbeit | überfällig |
| PL-16 | Vorgang Start 07.12., Status Offen, Ende 18.12. | Start verpasst |
| PL-17 | Pendenz fällig 11.12. (heute), offen | nicht überfällig |
| PL-18 | KW(31.12.2026), KW(04.01.2027) | 53 / 1 |
| PL-19 | Status → erledigt | Fortschritt 10000 Bp, erledigtAm 2026-12-11 |
| PL-20 | `.ics` für Meilenstein 18.12.2026 «FAT; Abnahme, Teil 1» | `DTSTART;VALUE=DATE:20261218`, `DTEND;VALUE=DATE:20261219`, `SUMMARY:FAT\; Abnahme\, Teil 1` |
| PL-21 | Vorlage C&Q, Projektstart Mo 04.01.2027 | erste Phase beginnt 04.01.2027; Offsets in AT korrekt umgesetzt |

## 5. Bildschirme

Entwürfe: `screens-planung.html` und `screens/planung-*.png` (Design-Agent). Register **Zeitplan | Aufgaben | Board**, Detail-Panel rechts wie im Kostenbaum, Cockpit-Karten «Nächste Meilensteine» und «Überfällige Pendenzen».

## 6. Vorlage C&Q (M4) [ANNAHME: Dauern als Startwert, frei änderbar]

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
| 3.1 | IQ Durchführung | Vorgang | 5 | 2.3 |
| 3.2 | SAT / Freigabe IQ | Meilenstein | 0 | 3.1 |
| 4 | OQ | Phase | | |
| 4.1 | OQ Durchführung | Vorgang | 10 | 3.2 |
| 4.2 | Freigabe OQ | Meilenstein | 0 | 4.1 |
| 5 | PQ | Phase | | |
| 5.1 | PQ Durchführung | Vorgang | 15 | 4.2 |
| 5.2 | Abschlussbericht | Vorgang | 5 | 5.1 |
| 6 | Übergabe | Phase | | |
| 6.1 | Übergabe an Betrieb | Meilenstein | 0 | 5.2 |
