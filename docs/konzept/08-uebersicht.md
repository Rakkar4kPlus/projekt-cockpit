# Modul 5 «Übersicht über alle Projekte» – Konzept (Ü1)

Stand: 14.12.2026 · Status: Entwurf, Freigabe offen · Grundlage: T6 (Dashboard über alle Projekte – Kosten, Verzug, im Soll ja/nein), Z3

Ziel: auf **einer** Seite sehen, welche Projekte im Soll sind und wo es brennt – ohne jedes Cockpit einzeln zu öffnen. Nur Auswertung: Es werden keine Daten geändert und keine neuen Dateien angelegt.

## 1. Umfang

| Teil | Inhalt | Schritt |
|---|---|---|
| Projekttabelle | je Projekt Teilampeln **Kosten · Termine · Dokumente · Risiken** und **«im Soll» ja/nein**; Kennzahlen wie heute (Budget, Obligo, Ist, Rest, Ausschöpfung) | Ü2 |
| Kopfkennzahlen | Anzahl Projekte, davon im Soll, Summen Budget/Ist/Rest, überfällige Pendenzen, Meilensteine in Gefahr, Risiken «hoch» | Ü2 |
| Listen über alle Projekte | nächste Meilensteine (30 Tage), überfällige Pendenzen und Dokumente, offene Risiken «hoch» – je Zeile mit Projekt und Link | Ü2 |
| Filter | abgeschlossene Projekte aus-/einblenden, «nur nicht im Soll», Verantwortlich (für die Listen) | Ü2 |

Ort [ANNAHME, F4]: Die bestehende Seite **Projekte → Alle Projekte** wird zur Übersicht ausgebaut (kein zusätzlicher Menüpunkt). «Neues Projekt» und «Testprojekt laden» bleiben dort.

Nicht im Umfang: Basisplan/Soll-Termine speichern (Baseline), Prognose Endkosten, Export dieser Seite (kommt bei Bedarf), Vergleich über die Zeit.

## 2. Datenbasis

Alles wird aus den geladenen Projektdateien berechnet (projekt.json, belege.json, personalkosten.json, planung.json, dokumente.json, risiken.json). Neue reine Funktion `src/domain/uebersicht.ts` (ohne Browser-APIs, voll getestet):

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

## 3. Regeln «im Soll» (Vorschlag, F1–F3)

Ampel = grün / orange / rot. **Farbe nie allein**: immer mit Symbol und Text (z. B. «⚠ 2 im Verzug»).

| Bereich | grün | orange | rot |
|---|---|---|---|
| **Kosten** | Ausschöpfung < 80 % und kein Blatt über Budget | Ausschöpfung 80–100 % | Ausschöpfung > 100 % **oder** mindestens ein Blatt über Budget |
| **Termine** | nichts im Verzug | Pendenz überfällig **oder** Meilenstein gefährdet (N3) | Vorgang oder Meilenstein im Verzug |
| **Dokumente** | nichts überfällig | Dokument überfällig **oder** Abweichung Major überfällig | Abweichung Kritisch offen |
| **Risiken** | kein Risiko «hoch» | Überprüfung fällig | Risiko «hoch» offen |

- Kosten-Grenzen = die bestehende Ampel aus den Einstellungen (80 % / 100 %), keine neue Einstellung.
- **«im Soll» = Kosten und Termine nicht rot** [ANNAHME, F3]. Dokumente und Risiken werden angezeigt, zählen aber nicht für «im Soll».
- Projekte ohne Budget (0 CHF, z. B. frisch angelegte SAP-Projekte): Kosten «–» (grau, «kein Budget»), zählen als im Soll.
- Abgeschlossene Projekte (Status Abgeschlossen) standardmässig ausgeblendet, Totalzeile nur über die sichtbaren.
- Neben der Ampel stehen die **Gründe** als Text; ein Klick springt in das passende Modul des Projekts (Kosten, Planung, Dokumente, Risiken).

## 4. Bildschirm (Textskizze, T5)

```
Projekte                                                [Testprojekt laden] [+ Neues Projekt]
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
| Ü1 | dieses Konzept, Fragen F1–F5 | STOPP |
| Ü2 | `uebersicht.ts` + Tests, Seite «Alle Projekte» ausbauen, Kopfkennzahlen, drei Listen, Filter, Kurzanleitung | qa-reviewer → STOPP |

## 6. Offene Fragen

- **F1 Kosten**: «im Soll» nur über die Ausschöpfungs-Ampel (Obligo + Ist gegen Budget, wie heute) – oder zusätzlich gegen den **Fortschritt** der Planung (z. B. 70 % ausgeschöpft bei 40 % Fortschritt = Warnung)?
- **F2 Termine**: Regeln wie Kap. 3 (rot = Vorgang/Meilenstein im Verzug, orange = Pendenz überfällig oder Meilenstein gefährdet) – passt das? Ein gespeicherter **Basisplan** (Soll-Termine zum Vergleich) wäre ein eigener späterer Schritt.
- **F3 «im Soll»**: nur Kosten und Termine – oder sollen auch Dokumente (kritische Abweichung) und Risiken («hoch») «im Soll = nein» auslösen?
- **F4 Ort**: bestehende Seite «Alle Projekte» ausbauen (Vorschlag) – oder eigene Seite «Übersicht» zusätzlich?
- **F5 Listen**: die drei Listen (Meilensteine 30 Tage, Überfälliges, Risiken hoch) über alle Projekte – gewünscht, und reicht «30 Tage»?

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
| UE-08 | Abweichung Kritisch offen | Dokumente rot, im Soll unverändert (F3) |
| UE-09 | Risiko 3×3 offen | Risiken rot «1 hoch», im Soll unverändert (F3) |
| UE-10 | 3 Projekte, eines abgeschlossen | Standard: 2 Zeilen, Total über 2; «abgeschlossene zeigen» → 3 |
| UE-11 | Meilensteine in 5, 25, 40 Tagen | Liste zeigt 5 und 25, sortiert nach Datum |
| UE-12 | Projekt mit fehlerhafter dokumente.json | Dokumente «Datei fehlerhaft», Rest normal |
