# Modul 6 «Sitzungen» und Modul 7 «Punchliste» – Konzept (S1)

Stand: 15.12.2026 · Status: Entwurf S1, Fragen F1–F8 offen · Grundlage: AB3 (Jour fixe dokumentieren), T4 (Punchliste)

## 0. Ausgangslage

- Das heutige **«Protokoll»** im Projekt ist ein **Änderungsprotokoll**. Die App schreibt es automatisch (wer hat wann welche Buchung, Aufgabe, welches Dokument oder Risiko geändert). Es ist nur lesbar und für Sitzungsnotizen nicht gedacht.
- Pendenzen kennen schon das Feld **Quelle** (z. B. «Sitzung 03.12.2026», M2). Die Sitzungsprotokolle bauen darauf auf: Aus einem Traktandum entsteht eine Pendenz in der Planung, und die Pendenz weiss, aus welcher Sitzung sie stammt.
- Nur lokale Daten, keine externen Dienste. Versand wie bisher über Mail-/Teams-Link (Stufe 1, 04-ms-schnittstelle.md).

---

## Teil A – Sitzungsprotokolle (Jour fixe)

### A1. Umfang

| Teil | Inhalt |
|---|---|
| Sitzungsliste je Projekt | Nr. (JF-01 …, vorgeschlagen, änderbar), Art, Datum, Zeit, Ort/Teams, Status, Anzahl Traktanden und daraus entstandene Pendenzen |
| Sitzung erfassen | Kopf (Art, Titel, Datum, Zeit, Ort), Teilnehmer aus der Personenliste plus externe Teilnehmer als Text (Name, Firma), entschuldigt |
| Traktanden | Liste mit Titel und Notiz; je Punkt die Art **Info**, **Beschluss** oder **Pendenz** |
| Pendenz aus Traktandum | Art «Pendenz» erzeugt eine Pendenz in der Planung (Verantwortlich, fällig am; Quelle «JF-03 vom 12.12.2026»). Der Status kommt immer live aus der Planung |
| Offene Pendenzen | Jede neue Sitzung zeigt automatisch die **offenen Pendenzen des Projekts** zur Besprechung (Stand, erledigt abhaken, Termin verschieben). Der Stand wird im Protokoll festgehalten |
| Folgesitzung | «Nächsten Jour fixe anlegen» übernimmt Art, Teilnehmer und Ort und schlägt Datum + 7 Tage vor [ANNAHME: wöchentlich] |
| Abschliessen | Status **Entwurf → Abgeschlossen**. Danach nur noch lesbar; Korrektur über «wieder öffnen» (steht im Änderungsprotokoll) |
| Ausgabe | **Drucken / als PDF speichern** (Druckansicht des Browsers), **Mail an Teilnehmer** (Text vorbereitet), **Teams-Chat**, Kopieren als Text |

Nicht im Umfang: Einladungen verschicken (bleibt in Outlook; eine .ics-Datei kann bei Bedarf folgen), Unterschriften, Freigabe-Workflow, Spracherkennung.

### A2. Datenmodell (`projekte/<Nr>/sitzungen.json`)

```ts
interface Sitzung {
  id: string; nr: string;                      // «JF-03»
  art: 'jourfixe' | 'kickoff' | 'begehung' | 'fat' | 'sat' | 'sonstige';
  titel: string; datum: string; zeit?: string; ort?: string;
  teilnehmer: string[];                        // Personen-IDs (D5)
  extern?: { name: string; firma?: string }[];
  entschuldigt?: string[];
  traktanden: Traktandum[];
  pendenzenStand?: { aufgabeId: string; stand: string }[];   // festgehaltener Stand der besprochenen Pendenzen
  status: 'entwurf' | 'abgeschlossen'; abgeschlossenAm?: string;
  notiz?: string; erstellt: string; geaendert: string; testdaten?: boolean;
}
interface Traktandum { id: string; titel: string; notiz?: string; typ: 'info' | 'beschluss' | 'pendenz'; pendenzId?: string; }
```

Löschen: Eine Sitzung mit Pendenzen fragt nach. Die Pendenzen bleiben in der Planung, nur der Verweis fällt weg (wie bei den Risiken).

### A3. Bildschirm (Textskizze)

```
Projekt I.12578 › Sitzungen                                  [+ Sitzung]
Nr     Datum       Art        Titel                  Traktanden  Pendenzen   Status
JF-03  12.12.2026  Jour fixe  Jour fixe Woche 50      6           2 offen     Entwurf
JF-02  05.12.2026  Jour fixe  Jour fixe Woche 49      5           1 offen     ✔ abgeschlossen

JF-03 · Jour fixe Woche 50 · 12.12.2026 10:00 · Teams                       [Drucken] [Mail] [Abschliessen]
Teilnehmer: HM, SB, + Müller (Lieferant A)   entschuldigt: LT
Offene Pendenzen (aus Planung)        Stand heute                         ✓ erledigt
  P-01 Revidierte Offerte (HM) 7 T überfällig  [ Offerte bis Mi zugesagt  ]  □
Traktanden
  1  Info       Lieferstatus Rührwerk – Versand KW 2
  2  Beschluss  FAT am 17.12. findet statt
  3  Pendenz    Zutritt Reinraum klären → P-07 SB fällig 19.12.
```

---

## Teil B – Punchliste (T4)

### B1. Abgrenzung

| | Abweichung (Modul 3) | Punchpunkt (neu) |
|---|---|---|
| entsteht bei | Test in einem Protokoll (Prüfpunkt) | Begehung, Montage, FAT/SAT, Inbetriebnahme |
| Klassen | Minor / Major / Kritisch | Kategorie **A / B / C** |
| Abschluss | Genehmigung, ggf. Retest | behoben → **verifiziert** (Gegenkontrolle vor Ort) |

Ein Punchpunkt kann optional mit einer Abweichung verknüpft werden, wenn daraus eine Abweichung wird.

### B2. Umfang

- Liste je Projekt mit Filtern (Kategorie, Status, System, Verantwortlich, Lieferant), Zähler und Export (CSV/Excel) für Lieferanten.
- Felder:
  - Nr. (PL-001 …), System (aus Modul 3, optional), Ort/Tag-Nr.
  - Beschreibung, Kategorie.
  - Verantwortlich: Person oder Lieferant.
  - fällig am, Quelle (Begehung/FAT/SAT/Sitzung), Fotos/PDF als Verweis im Ordner `dokumente/` (freiwillig).
- Status: **Offen → In Arbeit → Behoben → Verifiziert**, dazu **Entfällt** mit Begründung.
- Kategorien [ANNAHME, gängige Praxis]:
  - **A** = vor Übergabe/Inbetriebnahme zu beheben;
  - **B** = vor Abschluss der Qualifizierung;
  - **C** = nachrangig.
- Hinweise wie bei den anderen Modulen (Warnung, keine Sperre, T2):
  - Kategorie A offen, aber der Meilenstein «Übergabe» ist erreicht;
  - Punchpunkt überfällig.
- Schnellerfassung während der Begehung: eine Zeile pro Punkt, Taste Enter = nächster Punkt; System und Quelle bleiben vorbelegt.
- Übersicht (Modul 5):
  - Bereich Dokumente oder ein eigener Bereich **Punchliste** (F8);
  - [ANNAHME] **rot** = Kategorie A überfällig, **orange** = Punchpunkt überfällig.

---

## C. Navigation [ANNAHME]

Projekt: Cockpit · Kosten · Planung · Dokumente · **Punchliste** · Risiken · **Sitzungen** · **Änderungen** (bisher «Protokoll», umbenannt, damit «Protokoll» nicht doppelt belegt ist).

## D. Schritte

| Schritt | Inhalt | Abschluss |
|---|---|---|
| S1 | dieses Konzept, Fragen F1–F8 | Freigabe |
| S2 | Sitzungen: Datenmodell + Tests, Liste, Erfassung, Traktanden → Pendenzen, offene Pendenzen, Folgesitzung, Druck/Mail | qa-reviewer → STOPP |
| S3 | Punchliste: Datenmodell + Tests, Liste, Schnellerfassung, Status, Export, Hinweise, Übersicht | qa-reviewer → STOPP |

## E. Fragen

**Sitzungen**
- **F1** Arten: Jour fixe, Kick-off, Begehung, FAT, SAT, Sonstige – passt das, oder fehlen welche (z. B. Lenkungsausschuss)?
- **F2** Offene Pendenzen automatisch in jeder neuen Sitzung zur Besprechung zeigen, mit Feld «Stand» – gewünscht?
- **F3** Ausgabe: Druckansicht/PDF + Mail-Text reichen? Oder brauchst du ein Word-Protokoll nach Firmenvorlage (dann nur als lokale Vorlage, nicht im Repo)?
- **F4** Navigation: «Protokoll» in «Änderungen» umbenennen und «Sitzungen» als eigenen Punkt – i.O.?

**Punchliste**
- **F5** Kategorien A/B/C wie in B2 – entspricht das eurer Praxis, oder andere Bezeichnungen (z. B. 1/2/3, «vor Übergabe / vor PQ / nachrangig»)?
- **F6** Verifizieren (Gegenkontrolle) als eigener Status mit Datum und Person – nötig, oder reicht «Erledigt»?
- **F7** Fotos zu Punchpunkten: als Datei im Projektordner (wie PDFs) – gewünscht, oder reicht ein Verweis/Link?
- **F8** In der Übersicht (Modul 5): Punchliste als **eigener Bereich** neben Dokumente, oder im Bereich Dokumente mitzählen?

Reihenfolge [ANNAHME]: zuerst S2 Sitzungen (von dir zuletzt gewünscht), dann S3 Punchliste.
