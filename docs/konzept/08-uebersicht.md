# Modul 5 «Übersicht über alle Projekte» – Konzept (Ü1)

Stand: 15.12.2026 · Status: umgesetzt, Modul abgeschlossen (AB1, Version 1.5.0) · Grundlage: T6 (Dashboard über alle Projekte – Kosten, Verzug, im Soll ja/nein), Z3

Ziel: auf **einer** Seite sehen, welche Projekte im Soll sind und wo es brennt – ohne jedes Cockpit einzeln zu öffnen. Nur Auswertung: Es werden keine Daten geändert und keine neuen Dateien angelegt.

## 1. Umfang

| Teil | Inhalt | Schritt |
|---|---|---|
| Projekttabelle | je Projekt Teilampeln **Kosten · Termine · Dokumente · Risiken** und **«im Soll» ja/nein**; Kennzahlen wie heute (Budget, Obligo, Ist, Rest, Ausschöpfung) | Ü2 |
| Kopfkennzahlen | Anzahl Projekte, davon im Soll, Summen Budget/Ist/Rest, überfällige Pendenzen, Meilensteine in Gefahr, Risiken «hoch» | Ü2 |
| Listen über alle Projekte | nächste Meilensteine (30 Tage), überfällige Pendenzen und Dokumente, offene Risiken «hoch» – je Zeile mit Projekt und Link | Ü2 |
| Filter | abgeschlossene Projekte aus-/einblenden, «nur nicht im Soll», Verantwortlich (für die Listen) | Ü2 |

Ort (F4): **eigene Seite «Übersicht»** in der Seitenleiste unter «Projekte» (Adresse `#/uebersicht-projekte`). «Alle Projekte» bleibt als Liste mit «Neues Projekt» und «Testprojekt laden».

Nicht im Umfang: Vergleich Kosten gegen Fortschritt (F1: nicht nötig), Basisplan/Soll-Termine speichern (Baseline), Prognose Endkosten, Export dieser Seite (kommt bei Bedarf), Vergleich über die Zeit.

## 2. Datenbasis

Umsetzung Ü2: `src/domain/uebersicht.ts` (Bereich je Ampel mit Text, Gründen und den roten Gründen; Ampel zusätzlich «neutral» = nichts zu bewerten und «fehler» = Datei fehlerhaft). Alles wird aus den geladenen Projektdateien berechnet (projekt.json, belege.json, personalkosten.json, planung.json, dokumente.json, risiken.json). Neue reine Funktion `src/domain/uebersicht.ts` (ohne Browser-APIs, voll getestet):

```ts
interface ProjektLage {
  ordner: string;
  kosten:   { ampel: Ampel; ausschoepfungBp: number; roteBlaetter: number };
  termine:  { ampel: Ampel; vorgaengeVerzug: number; meilensteineGefaehrdet: number; pendenzenUeberfaellig: number; naechsterMeilenstein?: { nr: string; titel: string; datum: string } };
  dokumente:{ ampel: Ampel | null; ueberfaellig: number; abwKritisch: number; abwOffen: number };   // null = keine Dokumente
  risiken:  { ampel: Ampel | null; hoch: number; pruefungFaellig: number };                         // null = keine Risiken
  imSoll: boolean;
  gruende: string[];   // z. B. «2 Vorgänge im Verzug», «Ausschöpfung 104 %»
}
```

## 3. Regeln «im Soll» (F1–F3 entschieden)

Ampel = grün / orange / rot. **Farbe nie allein**: immer mit Symbol und Text (z. B. «⚠ 2 im Verzug»).

| Bereich | grün | orange | rot |
|---|---|---|---|
| **Kosten** | Ausschöpfung < 80 % und kein Blatt über Budget | Ausschöpfung 80–100 % | Ausschöpfung > 100 % **oder** mindestens ein Blatt über Budget |
| **Termine** | nichts im Verzug | Pendenz überfällig **oder** Meilenstein gefährdet (N3) | Vorgang oder Meilenstein im Verzug |
| **Dokumente** | nichts überfällig | Dokument überfällig **oder** Abweichung Major überfällig | Abweichung Kritisch offen |
| **Risiken** | kein Risiko «hoch» | Überprüfung fällig | Risiko «hoch» offen |

- Kosten-Grenzen = die bestehende Ampel aus den Einstellungen (80 % / 100 %), keine neue Einstellung.
- **«im Soll» = kein Bereich rot** (F3): Kosten, Termine, Dokumente (kritische Abweichung offen) und Risiken («hoch» offen) zählen alle.
- Projekte ohne Budget (0 CHF, z. B. frisch angelegte SAP-Projekte): Kosten «–» (grau, «kein Budget»), zählen als im Soll.
- Abgeschlossene Projekte (Status Abgeschlossen) standardmässig ausgeblendet, Totalzeile nur über die sichtbaren.
- Neben der Ampel stehen die **Gründe** als Text; ein Klick springt in das passende Modul des Projekts (Kosten, Planung, Dokumente, Risiken).

## 4. Bildschirm (Textskizze, T5)

```
Übersicht
┌ 3 Projekte · 2 im Soll ┐┌ Budget 1'204'000 ┐┌ Ist 312'400 · Rest 640'100 ┐┌ ⚠ 4 Pendenzen überfällig ┐┌ ⚠ 1 Meilenstein gefährdet ┐┌ 2 Risiken hoch ┐
Filter: □ abgeschlossene zeigen  □ nur nicht im Soll

Projekt                     Status       Kosten        Termine              Dokumente        Risiken     im Soll   Budget    Ist   Rest  Ausschöpfung
I.12578 Kapazitätserw. …    Freigegeben  ● 62 %        ⚠ 2 im Verzug        ⚠ 2 überfällig   ⚠ 2 hoch    ✗ nein    197'450 …
I.12577 Folienschweissg.    Eröffnet     – kein Budget ✔                    –                –           ✔ ja      0.00 …
I.12464 Fraktionssammler    Eröffnet     ✔ 0 %         ✔                    –                –           ✔ ja      …
Total (sichtbar)                                                                                                    …

Nächste Meilensteine (30 Tage)       Überfällig (Pendenzen, Dokumente)        Risiken «hoch»
19.12. I.12578 1.4 FAT bestanden ⚠    11.12. I.12578 P-02 Zutritt … (SB)       I.12578 R-03 Not-Aus … 9
…                                     …                                         …
```

## 5. Schritte

| Schritt | Inhalt | Abschluss |
|---|---|---|
| Ü1 | dieses Konzept, Fragen F1–F5 | freigegeben (AA1) |
| Ü2 | `uebersicht.ts` + Tests, neue Seite «Übersicht», Kopfkennzahlen, drei Listen, Filter, Kurzanleitung | qa-reviewer → STOPP |

## 6. Entscheide (AA1)

Abweichungen von der Skizze Kap. 4 (Ü2): Status steht unter dem Projektnamen; Ausschöpfung steht im Text der Kosten-Ampel statt in eigener Spalte (Platz bei 1280 px); Kopfzahl «Meilensteine in Gefahr» = gefährdet oder selbst im Verzug.


- **F1** Kosten nur über die Ausschöpfungs-Ampel, kein Vergleich mit dem Fortschritt.
- **F2** Termin-Regeln wie Kap. 3 i.O.; Basisplan später.
- **F3** «im Soll» = kein Bereich rot (auch Dokumente und Risiken zählen).
- **F4** eigene Seite «Übersicht».
- **F5** drei Listen über alle Projekte, Meilensteine 30 Tage.

## 7. Testfälle (erwartete Ergebnisse)

| Nr. | Ausgangslage | Erwartet |
|---|---|---|
| UE-01 | Budget 100, Obligo+Ist 79 | Kosten grün |
| UE-02 | Budget 100, Obligo+Ist 85 | Kosten orange, im Soll ja |
| UE-03 | Ausschöpfung 60 %, ein Blatt über Budget | Kosten rot, Grund «1 Element über Budget», im Soll nein |
| UE-04 | Budget 0, keine Belege | Kosten «kein Budget», im Soll ja |
| UE-05 | Vorgang Ende gestern, nicht erledigt | Termine rot, Grund «1 Vorgang im Verzug», im Soll nein |
| UE-06 | nur Pendenz überfällig | Termine orange, im Soll ja |
| UE-07 | Meilenstein gefährdet (Vorgänger im Verzug) | Termine rot (Vorgänger) und Grund «Meilenstein gefährdet» |
| UE-08 | Abweichung Kritisch offen | Dokumente rot, im Soll nein (F3) |
| UE-09 | Risiko 3×3 offen | Risiken rot «1 hoch», im Soll nein (F3) |
| UE-10 | 3 Projekte, eines abgeschlossen | Standard: 2 Zeilen, Total über 2; «abgeschlossene zeigen» → 3 |
| UE-11 | Meilensteine in 5, 25, 40 Tagen | Liste zeigt 5 und 25, sortiert nach Datum |
| UE-12 | Projekt mit fehlerhafter dokumente.json | Dokumente «Datei fehlerhaft», Rest normal |
