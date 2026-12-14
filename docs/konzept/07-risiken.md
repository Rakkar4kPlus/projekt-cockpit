# Modul 4 «Risiken» – Konzept (R1)

Stand: 14.12.2026 · Status: R1 freigegeben (Y1), R2 umgesetzt, QA B1–B5 und B7 behoben (B6 offen, app-weit) – Freigabe R2 offen · Grundlage: S5 (3×3, ohne Kostenwirkung), T2 (Warnung statt Sperre)

Abgrenzung: persönliches **Projekt-Risikoregister** (Termin, Technik, Lieferant, Ressourcen …). Es ersetzt **nicht** die GMP-Qualitätsrisikoanalyse (QRA/FMEA zu Systemen); diese bleibt ein Dokument im Modul «Dokumente». Keine Kostenwirkung (S5): kein Geldbetrag, keine Verbindung zu Budget oder Unvorhergesehenem.

## 1. Umfang

| Teil | Inhalt | Schritt |
|---|---|---|
| Register | Risiken je Projekt: Beschreibung, Kategorie, Ursache/Auswirkung, Bewertung 3×3, Strategie, Status, Verantwortlich, nächste Überprüfung | R2 |
| Matrix | 3×3-Heatmap mit Anzahl je Feld; Klick filtert das Register | R2 |
| Massnahmen | je Risiko eine Liste; jede Massnahme kann eine Pendenz in der Planung erzeugen (wie Abweichungen A3) | R2 |
| Verknüpfungen | optional Bezug zu System, Dokument oder Planungsaufgabe; Cockpit-Karte «Top-Risiken»; Seitenleiste mit Zähler | R2 |

Nicht im Umfang: Geldwerte/Erwartungswert, Monte-Carlo, Chancen (positive Risiken, F5), Restrisiko-Bewertung nach Massnahmen (F3: nein), Risiken über mehrere Projekte (kommt mit der Projektübersicht T6).

## 2. Datei und Datenmodell

Neue Datei je Projekt: `projekte/<Projektnr>/risiken.json`. Fehlt sie, gilt «leer». Automatisch in ZIP-Export/-Import und Tageskopien `.backup/` (K7). Laden nachsichtig wie `dokumente.json` (Fehler sperren nur dieses Modul).

```jsonc
{
  "schemaVersion": 1,
  "risiken": [
    {
      "id": "uuid",
      "nr": "R-01",                      // Vorschlag fortlaufend, änderbar
      "titel": "Liefertermin Rührwerk verzögert sich",
      "kategorie": "lieferant",          // siehe Kap. 3
      "ursache": "Lieferant meldet Engpass bei Gussteilen",
      "auswirkung": "FAT und SAT verschieben sich um 4–6 Wochen",
      "w": 2, "a": 3,                    // Wahrscheinlichkeit, Auswirkung 1–3 (aktuelle Einschätzung)
      "strategie": "vermindern",         // vermeiden | vermindern | uebertragen | akzeptieren
      "status": "offen",                 // offen | inBehandlung | ueberwacht | eingetreten | geschlossen
      "verantwortlich": "person-id",
      "naechstePruefung": "2027-01-15",
      "bezug": { "art": "system", "id": "uuid" },   // optional: system | dokument | aufgabe
      "massnahmen": [
        { "id": "uuid", "text": "Zweitlieferant anfragen", "verantwortlich": "person-id",
          "faelligAm": "2027-01-10", "erledigtAm": null, "pendenzId": "uuid" }
      ],
      "erfasstAm": "2026-12-14", "geschlossenAm": null, "notiz": "",
      "erstellt": "…", "geaendert": "…"
    }
  ]
}
```

## 3. Bewertung 3×3

| | Auswirkung 1 gering | 2 mittel | 3 hoch |
|---|---|---|---|
| **Wahrscheinlichkeit 3 wahrscheinlich** | 3 mittel | 6 hoch | 9 hoch |
| **2 möglich** | 2 niedrig | 4 mittel | 6 hoch |
| **1 unwahrscheinlich** | 1 niedrig | 2 niedrig | 3 mittel |

- Kennzahl = W × A; Stufe **niedrig** (1–2), **mittel** (3–4), **hoch** (6–9) (F1 bestätigt).
- Hilfetexte zur Einstufung (F1 bestätigt): Auswirkung 1 = Verzug < 1 Woche / kein Einfluss auf Qualität; 2 = Verzug 1–4 Wochen oder Nacharbeit; 3 = Verzug > 4 Wochen, Meilenstein gefährdet, GMP/HSE betroffen. Wahrscheinlichkeit 1 = < 10 %, 2 = 10–50 %, 3 = > 50 %.
- Farbe nie allein (WCAG): Feld zeigt Kennzahl und Stufe als Text.
- Kategorien (F2 bestätigt): Termin, Technik, Qualität/GMP, HSE, Lieferant, Ressourcen, Schnittstellen/Betrieb, Sonstiges.

## 4. Regeln (Warnung statt Sperre, T2)

- **RR1** Stufe «hoch» ohne Massnahme und Strategie ≠ «akzeptieren» → Warnung beim Speichern.
- **RR2** «Geschlossen» mit offenen Massnahmen → Warnung.
- **RR3** Überprüfung fällig (`naechstePruefung` ≤ heute, nicht geschlossen) → Hinweis in Liste, Seitenleiste und Cockpit.
- **RR4** Massnahme überfällig → wie Pendenzen (rot, Tage).
- **RR5** «Pendenz erzeugen» je Massnahme: Titel «R-01: <Massnahme>», verantwortlich, fällig, Quelle «Risiko R-01»; Pendenz erledigt → Massnahme zeigt «erledigt (Planung)» als Vorschlag, Übernahme mit einem Klick (F4 bestätigt).
- **RR6** Löschschutz: Planungsaufgabe/Pendenz, System oder Dokument mit Risiko-Bezug → Rückfrage, Bezug wird entfernt und protokolliert (wie D3).
- Jede Änderung → Protokoll (Objekt «Risiko»).

## 5. Bildschirme (Textskizzen, T5)

Seitenleiste: «Risiken» (heute «geplant») wird aktiv, Zähler = offene Risiken, die «hoch» sind oder deren Überprüfung fällig ist (jedes Risiko einmal).

```
Risiken                                   [+ Risiko]
Register | Matrix                         3 hoch · 2 Überprüfung fällig
Filter: Kategorie ▾ Stufe ▾ Status ▾ Verantwortlich ▾ □ Überprüfung fällig  Text
Nr.   Risiko                        Kat.       W×A   Stufe    Massn.  Verantw.  Prüfung     Status
R-01  Liefertermin Rührwerk …       Lieferant  2×3   6 hoch   1/2     HM        15.01.2027  in Behandlung
R-03  Reinraum-Zutritt Monteure …   Ressourcen 2×2   4 mittel 0/1     SB        ⚠ 10.12.2026 offen

Matrix (offene Risiken, ohne Geschlossen)
          gering   mittel   hoch
wahrsch.  ·        1        ·
möglich   ·        2        1      ← Klick filtert das Register
unwahr.   1        ·        ·
```

Detail-Panel rechts (wie Dokumente): Kopf mit Stufe; Felder; Bewertung als zwei Auswahlfelder W und A mit Vorschau Kennzahl/Stufe; Massnahmen-Liste mit «+ Massnahme», «Pendenz erzeugen», erledigt-Häkchen; Bezug; Weitergeben (Mail/Teams wie A5); Änderungen der Bewertung stehen im Protokoll.

Cockpit: Karte **«Top-Risiken»** (hoch zuerst, dann Kennzahl, dann Prüfdatum; max. 5) mit kleiner 3×3-Übersicht.

## 6. Schritte

| Schritt | Inhalt | Abschluss |
|---|---|---|
| R1 | dieses Konzept, Fragen F1–F5 | freigegeben (Y1) |
| R2 | Datei, Register, Panel, Matrix, Massnahmen + Pendenz, Löschschutz, Cockpit, Seitenleiste, fiktive Testdaten, Kurzanleitung | qa-reviewer → STOPP |

## 7. Entscheide (Y1)

- **F1** Skala und Stufen wie Kap. 3 – i.O.
- **F2** Kategorien wie Kap. 3 – i.O.
- **F3** Restrisiko nach Massnahmen – **nein** (nur eine Bewertung, wird bei Bedarf angepasst).
- **F4** Massnahmen als Liste im Risiko mit optionaler Pendenz – i.O.
- **F5** nur Bedrohungen, keine Chancen – i.O.

## 8. Testfälle (erwartete Ergebnisse)

| Nr. | Ausgangslage | Aktion | Erwartet |
|---|---|---|---|
| RK-01 | W 2, A 3 | Speichern | Kennzahl 6, Stufe hoch |
| RK-02 | W 1, A 2 | Speichern | Kennzahl 2, Stufe niedrig |
| RK-03 | Stufe hoch, keine Massnahme, Strategie vermindern | Speichern | Warnung RR1; zweiter Klick speichert |
| RK-04 | Stufe hoch, Strategie akzeptieren | Speichern | keine Warnung |
| RK-05 | 1 Massnahme offen | → Geschlossen | Warnung RR2 |
| RK-06 | Titel leer | Speichern | Fehler «Titel fehlt», nichts gespeichert |
| RK-07 | naechstePruefung gestern, offen | Liste | «Überprüfung fällig», Zähler +1 |
| RK-08 | Massnahme | «Pendenz erzeugen» | Pendenz «R-01: …», Quelle «Risiko R-01», pendenzId gesetzt |
| RK-09 | Pendenz zur Massnahme erledigt | Panel öffnen | Vorschlag «erledigt übernehmen» |
| RK-10 | Aufgabe mit Risiko-Bezug | in Planung löschen | Rückfrage, Bezug entfernt, protokolliert |
| RK-11 | 3 Risiken (6, 4, 9) | Cockpit | Reihenfolge 9, 6, 4 |
| RK-12 | risiken.json Feld keine Liste | Laden | Modul schreibgeschützt, Rest des Projekts geladen |
