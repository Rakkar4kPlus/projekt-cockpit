# Modul 6 «Sitzungen» und Modul 7 «Punchliste» – Konzept (S1)

Stand: 17.12.2026 · Status: S1 freigegeben (AC2, AD1); S2 Sitzungen freigegeben (AE1); S3 Punchliste umgesetzt (in dokumente.json, Feld «punch») · Grundlage: AB3 (Jour fixe dokumentieren), T4 (Punchliste)

## 0. Ausgangslage

- Das heutige «Protokoll» im Projekt ist ein **Änderungsprotokoll**. Die App schreibt es automatisch und es ist nur lesbar. Es heisst künftig **«Änderungen»** (F4).
- Pendenzen kennen schon das Feld **Quelle** (M2). Darauf bauen die Sitzungen auf: Eine Pendenz aus einer Sitzung ist eine normale Pendenz der Planung, und ihre Quelle verweist auf die Sitzung.
- Nur lokale Daten, keine externen Dienste.

## 1. Struktur – kritisch geprüft

**Befund 1 – zwei Projektlisten.** «Übersicht» (Lage, Ampeln) und «Alle Projekte» (Kosten, Neues Projekt) zeigen dieselben Projekte zweimal mit überlappenden Spalten. Seit Ü2 hat die Übersicht schon Budget, Obligo, Ist und Rest.
→ **Vorschlag E1:** eine Seite **«Projekte»** = die heutige Übersicht.
  - Ihre Kopfleiste erhält die Knöpfe *Neues Projekt*, *Projekte hinzufügen (ZIP)* und *Testprojekt laden*, jede Zeile den Papierkorb.
  - «Alle Projekte» fällt weg; alte Adressen leiten weiter.
  - Die Seitenleiste wird um einen Eintrag kürzer.

**Befund 2 – Projektmenü wächst auf 8 Punkte.** Mit Sitzungen und Punchliste wären es Cockpit, Kosten, Planung, Dokumente, Punchliste, Risiken, Sitzungen und Änderungen.
→ **Vorschlag E2:**
  - Die Punchliste wird ein **Register in «Dokumente»**: Matrix · Liste · Abweichungen · **Punchliste** · Systeme. Das passt zu F8, und Punchpunkte hängen wie Dokumente an den Systemen.
  - «Änderungen» rückt ans Ende und wird kleiner dargestellt, weil man es selten braucht.
  - Ergebnis: **Cockpit · Kosten · Planung · Sitzungen · Dokumente · Risiken · Änderungen**.

**Befund 3 – mehrere Listen offener Punkte.** Pendenzen (Planung), Massnahmen (Risiken), Abweichungen (Dokumente), dazu neu Sitzungspunkte und Punchpunkte. Damit es nicht unübersichtlich wird, gilt:
- **Sitzungen haben keine eigene Pendenzenliste.** Ein Sitzungspunkt der Art «Pendenz» ist eine Pendenz der Planung, gleiche Liste und gleiches Board.
- **Punchpunkte bleiben eine eigene Liste.** Sie hängen an System und Ort, gehen oft an Lieferanten und werden bei Begehungen in Serie erfasst.
- **Alles Überfällige** (Pendenzen, Dokumente, Punchpunkte) erscheint gemeinsam in der Übersicht (Liste «Überfällig») und im Cockpit.

**Befund 4 – Begriffe.** «Protokoll» wird «Änderungen» (F4). Die Arten heissen je Liste eindeutig: Sitzungspunkt *Info / Beschluss / Pendenz*, Punchpunkt *Aktion / Information / Frage* (F5).

## 2. Teil A – Sitzungen (Jour fixe)

| Teil | Inhalt |
|---|---|
| Sitzungsliste je Projekt | Nr. (JF-01 …, vorgeschlagen, änderbar), Art, Datum, Titel, Anzahl Punkte, daraus offene Pendenzen |
| Arten (F1) | Jour fixe, Kick-off, Begehung, FAT, SAT, Sonstige; **eigene Arten** in Einstellungen → Allgemein ergänzen, umbenennen und entfernen (eine Art, die verwendet wird, lässt sich nicht entfernen) |
| Kopf | Art, Titel, Datum, Zeit, Ort/Teams, Teilnehmer aus der Personenliste plus externe Teilnehmer (Name, Firma), entschuldigt |
| Punkte (F3) | einfache Liste je Sitzung: Titel, Notiz, Art **Info / Beschluss / Pendenz**; Schnellerfassung mit Enter (nächster Punkt) |
| Pendenz | Art «Pendenz» mit Verantwortlich und fällig am → legt eine Pendenz in der Planung an (Quelle «JF-03 vom 12.12.2026»); der Status kommt live aus der Planung |
| Offene Pendenzen (F2) | Jede Sitzung zeigt oben die offenen Pendenzen des Projekts. Je Pendenz ein Feld «Stand» (wird in der Sitzung festgehalten), «erledigt» abhaken und den Termin verschieben (beides ändert die Pendenz in der Planung) |
| Folgesitzung | «Nächste Sitzung anlegen» übernimmt Art, Teilnehmer und Ort; Datum + 7 Tage [ANNAHME] |
| Abschliessen | Entwurf → Abgeschlossen (danach nur lesbar, «wieder öffnen» möglich) |

Nicht im Umfang (F3): Druck, PDF, Word, Mail-Versand. Kann später folgen.

```ts
// projekte/<Nr>/sitzungen.json
interface Sitzung {
  id: string; nr: string; art: string;          // Schlüssel aus config.sitzungsArten
  titel: string; datum: string; zeit?: string; ort?: string;
  teilnehmer: string[]; extern?: { name: string; firma?: string }[]; entschuldigt?: string[];
  punkte: { id: string; titel: string; notiz?: string; typ: 'info' | 'beschluss' | 'pendenz'; pendenzId?: string }[];
  pendenzenStand?: { aufgabeId: string; stand: string }[];
  status: 'entwurf' | 'abgeschlossen'; abgeschlossenAm?: string;
  notiz?: string; erstellt: string; geaendert: string; testdaten?: boolean;
}
```

Eine Sitzung mit Pendenzen löschen: Rückfrage; die Pendenzen bleiben in der Planung, nur der Verweis fällt weg.

```
Projekt I.12578 › Sitzungen                                          [+ Sitzung]
JF-03  12.12.2026  Jour fixe  Woche 50     6 Punkte   2 Pendenzen offen   Entwurf
JF-02  05.12.2026  Jour fixe  Woche 49     5 Punkte   1 Pendenz offen     ✔ abgeschlossen

JF-03 · Jour fixe Woche 50 · 12.12.2026 10:00 · Teams        [Nächste Sitzung] [Abschliessen]
Teilnehmer: HM, SB, + Müller (Lieferant A) · entschuldigt: LT
Offene Pendenzen                       Stand                           erledigt
  P-01 Revidierte Offerte (HM) ⚠ 7 T    [ Offerte bis Mi zugesagt ]     □
Punkte
  1  Info       Lieferstatus Rührwerk – Versand KW 2
  2  Beschluss  FAT findet am 17.12. statt
  3  Pendenz    Zutritt Reinraum klären → P-07 · SB · fällig 19.12.
  [+ Punkt … (Enter)]
```

## 3. Teil B – Punchliste (Register in «Dokumente»)

| | Abweichung | Punchpunkt |
|---|---|---|
| entsteht bei | Test in einem Protokoll (Prüfpunkt) | Begehung, Montage, FAT/SAT, Inbetriebnahme, Sitzung |
| Arten | Minor / Major / Kritisch | **Aktion / Information / Frage** (F5) |
| Status | bis Genehmigung, ggf. Retest | **Offen → In Arbeit → Erledigt** (F6) |

- **Felder:** Nr. (PL-001 …), Art, System (optional, aus Modul 3), Ort/Tag-Nr., Beschreibung, Verantwortlich (Person oder Lieferant), fällig am, Quelle (Begehung/FAT/SAT/Sitzung …), **Verweis** auf Foto/Datei (Pfad oder Link, F7), Notiz.
- **Je Art:**
  - **Aktion** = zu beheben, mit Status und Termin.
  - **Frage** = braucht eine Antwort: Feld «Antwort»; erledigt, sobald beantwortet [ANNAHME, E3].
  - **Information** = nur zur Kenntnis: kein Status, kein Termin [ANNAHME, E3].
- **Liste:**
  - Filter Art, Status, System, Verantwortlich, Lieferant, Quelle; Zähler.
  - Schnellerfassung während der Begehung: eine Zeile je Punkt, Enter = nächster Punkt; System und Quelle bleiben vorbelegt.
  - Export CSV/Excel.
- **Hinweise:** Punchpunkt überfällig, als Warnung, nicht als Sperre (T2).
- **Übersicht (F8):**
  - Punchpunkte zählen im Bereich Dokumente: Aktion oder Frage überfällig → **orange** [ANNAHME]; kein Rot, da es keine Schwere-Klasse gibt.
  - Überfällige Punchpunkte stehen in der Liste «Überfällig».

## 4. Schritte

| Schritt | Inhalt | Abschluss |
|---|---|---|
| S1 | dieses Konzept | Freigabe E1–E3 |
| S2 | Struktur (E1 Projekte-Seite, «Änderungen») + Sitzungen | qa-reviewer → STOPP |
| S3 | Punchliste als Register in Dokumente + Übersicht | qa-reviewer → STOPP |

## 5. Entscheide

AC2 (17.12.2026):
- F1 Arten i.O., dazu eigene Arten anlegen.
- F2 offene Pendenzen in jeder Sitzung.
- F3 nur in der App (kein Druck/Word).
- F4 «Änderungen» + «Sitzungen».
- F5 Punch-Arten Aktion / Information / Frage.
- F6 nur «Erledigt», keine Verifikation.
- F7 Foto als Verweis.
- F8 Punchliste zählt in der Übersicht zu Dokumente.

Offen:
- **E1** «Übersicht» und «Alle Projekte» zu einer Seite «Projekte» zusammenlegen?
- **E2** Punchliste als Register in «Dokumente» (statt eigener Menüpunkt), «Änderungen» ans Ende?
- **E3** Punch-Art «Frage» mit Feld «Antwort» (erledigt = beantwortet), «Information» ohne Status und Termin?
