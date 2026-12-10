# Phase 1 – Designsystem und Screen-Entwürfe

Stand: 10.12.2026 · Status: Entwurf zur Freigabe
Klickbarer Entwurf: `docs/konzept/screens.html` (eine Datei, offline, keine externen Ressourcen) · Screenshots 1600×1000: `docs/konzept/screens/`

| # | Ansicht | Hash | Screenshot |
|---|---|---|---|
| 1 | Projektübersicht | `#uebersicht` | `screens/1-uebersicht.png` |
| 2 | Projekt-Cockpit | `#cockpit` (Standard) | `screens/2-cockpit.png` |
| 3 | Strukturbaum (Hauptansicht) | `#baum` | `screens/3-strukturbaum.png` |
| 4a | Belege – Liste | `#belege` | `screens/4-belege.png` |
| 4b | Belege – Erfassung | `#erfassung` | `screens/5-erfassung.png` |
| 5 | Einstellungen | `#einstellungen` | `screens/6-einstellungen.png` |

Alle Beträge im Entwurf sind **fiktive Testdaten** (Banner + Pillen «Testdaten»). Die Kennzahlen werden im Entwurf aus Blattbudgets und Belegpositionen *berechnet* (gleiche Regeln wie `01-datenmodell.md` §3.5), dadurch gehen alle Summen auf den Rappen auf:
I.12578 Budget 197'450.00 · offeriert 156'550.00 · Obligo 81'300.00 · Ist 75'540.50 · Rest 40'609.50 · 79.4 %.

## 1. Anmutung

- **Kopfzeile** über volle Breite im Kneat-Stil: dunkelblau, links Home + Projektauswahl (Dropdown), Titel mittig, rechts Suche + Kürzel-Badge.
- **Seitenleiste** im 3D-Druck-Cockpit-Stil: Navy, Gruppen in Versalien, Zähler-Badges, geplante Module ausgegraut mit Pille «geplant», Fusszeile mit Speicherstatus und Datenordner.
- **Inhalt** hellgrau, weisse Karten mit 1-px-Rahmen, keine Verläufe/Effekte, ein Schatten nur für schwebende Elemente (Detail-Panel, Menüs).

## 2. Design-Tokens (CSS Custom Properties)

### 2.1 Farben – Kontraste geprüft (WCAG-Formel, gerechnet, nicht geschätzt)

| Token | Wert | Verwendung | Kontrast (gegen) | Soll |
|---|---|---|---|---|
| `--c-header` | `#34507A` | Kopfzeile | Weiss 8.16:1 | 4.5 ✓ |
| `--c-header-muted` | `#B5C3D6` | Label «Projekt» in Kopfzeile | auf Header 4.56:1 | 4.5 ✓ |
| `--c-sidebar` | `#1F3550` | Seitenleiste | Weiss 12.48:1 | ✓ |
| `--c-sidebar-text` | `#C9D3E0` | Menüpunkte | auf Sidebar 8.24:1, auf Badge `#2E4A6E` 5.98:1 | ✓ |
| `--c-sidebar-muted` | `#8FA0B6` | Gruppentitel, Untertitel, geplante Punkte | auf Sidebar 4.68:1 | 4.5 ✓ |
| `--c-sidebar-hover` | `#28415F` | Hover Menüpunkt | – | – |
| `--c-sidebar-active` | `#2E4A6E` | aktiver Menüpunkt | Weiss 9.05:1 | ✓ |
| `--c-bg` | `#F5F7FA` | Inhaltsfläche | – | – |
| `--c-surface` / `-alt` / `-sunken` | `#FFFFFF` / `#F9FAFC` / `#E9EDF2` | Karten / Tabellenkopf / Balkenspur, inaktiv | – | – |
| `--c-border` | `#D9DFE7` | Karten- und Zeilenrahmen (dekorativ) | 1.34:1 | nicht relevant* |
| `--c-border-strong` | `#8592A3` | Eingabefelder, Buttons | gegen Weiss 3.16:1 | 3.0 ✓ (1.4.11) |
| `--c-text` | `#1A2433` | Fliesstext, Zahlen | Weiss 15.62:1, Bg 14.56:1 | ✓ |
| `--c-text-muted` | `#5A6878` | Labels, Hinweise | Weiss 5.70, Bg 5.31, Sunken 4.85, Primary-soft 4.96 | 4.5 ✓ |
| `--c-primary` | `#1F5FAF` | Links, Primär-Button, Fokus | Weiss 6.34:1, Bg 5.90:1; Weiss auf Primary 6.34:1 | ✓ |
| `--c-primary-hover` | `#184C8C` | Hover Primär | Weiss 8.57:1 | ✓ |
| `--c-primary-soft` | `#E8F0FB` | Auswahl, Status «freigegeben» | Primary darauf 5.52:1 | ✓ |
| `--c-ok` / `--c-ok-text` | `#2E8540` / `#1E7B3A` | Ampel grün Grafik / Text | Grafik 4.62:1 / Text 5.32:1 | 3.0 / 4.5 ✓ |
| `--c-warn` / `--c-warn-text` | `#D97706` / `#A15C00` | Ampel orange Grafik / Text | Grafik 3.19:1 / Text 5.19:1 (auf warn-soft 4.62) | 3.0 / 4.5 ✓ |
| `--c-danger` / `--c-danger-text` | `#C62828` / `#B3261E` | Ampel rot Grafik / Text, negative Beträge | 5.62:1 / 6.54:1 | ✓ |
| `--c-*-soft` | `#E7F4EA` / `#FDF0DC` / `#FCE8E6` | Hintergründe Banner/Pillen | Text-Token darauf ≥ 4.62:1 | ✓ |
| `--c-check-bg` | `#FFF4C2` | «Bitte prüfen»-Felder, Testdaten-Pille | Text `#1A2433` 14.11:1 | ✓ |
| `--c-check-text` | `#7A5A00` | Hinweistext «bitte prüfen» | 5.77:1 | ✓ |
| `--c-check-border` | `#8A6700` | Rahmen/Marker «bitte prüfen», Nummern-Badges | auf check-bg 4.72:1, Weiss darauf 5.22:1 | ✓ (erster Entwurf `#B78A00` = 3.16:1 → ersetzt) |
| `--c-focus` / `--c-focus-on-dark` | `#1F5FAF` / `#FFFFFF` | Fokusring hell / auf Navy | ≥ 6.3:1 | 3.0 ✓ |
| `--c-s1/-s2/-s3` | `#2F5D9E` / `#17A08A` / `#A65FC4` | Diagramm-Serien (Hauptkostenarten), feste Reihenfolge | Weiss 6.60 / 3.27 / 4.15 | 3.0 ✓ |

\* Kartenrahmen sind nicht zur Bedienung nötig (WCAG 1.4.11 gilt für Bedienelemente/Grafiken). Eingabefelder und Buttons nutzen `--c-border-strong`.
Diagramm-Palette mit dem dataviz-Validator geprüft: Helligkeitsband, Chroma, CVD-Abstand (Deutan ΔE 11.0), Normalsicht (ΔE 21.3), Kontrast – alle PASS. Statusfarben (Ampel) werden **nie** als Serienfarbe verwendet.
Inaktive Elemente (geplante Module) sind nach 1.4.3 ausgenommen, erreichen aber trotzdem 4.68:1.

### 2.2 Typografie
Systemschrift-Stack, keine Webfonts: `system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`; Monospace `ui-monospace, "Cascadia Mono", Consolas, …` nur für Beleg-Nummern und Dateinamen.

| Token | Grösse | Einsatz |
|---|---|---|
| `--fs-xs` | 11 px | Gruppentitel (Versalien, Sperrung 0.9 px), Pillen, Badges |
| `--fs-sm` | 12 px | Breadcrumb, Labels, Hinweise, Tabellenkopf |
| Tabelle | 13 px | Tabellenzellen (dicht) |
| `--fs-base` | 14 px | Standardtext, Buttons, Menü |
| `--fs-md` | 16 px | Kartentitel, App-Titel |
| `--fs-xl` | 24 px | Seitentitel (fett) |
| `--fs-kpi` | 26 px | KPI-Werte (fett) |

Zahlen: `font-variant-numeric: tabular-nums`, rechtsbündig, Format `197'450.00`, negative Werte mit echtem Minus «−» und `--c-danger-text`. Prozent `79.4 %` (schmales Leerzeichen), eine Nachkommastelle. Datum `TT.MM.JJJJ`. Währung «CHF» nachgestellt bzw. in der Spaltenüberschrift.

### 2.3 Abstände, Radien, Masse
| Token | Wert | | Token | Wert |
|---|---|---|---|---|
| `--sp-1…8` | 4 / 8 / 12 / 16 / 20 / 24 / 32 px (4er-Raster) | | `--r-sm` | 4 px (Fokus, Typ-Badge) |
| `--h-header` | 52 px | | `--r-md` | 6 px (Buttons, Felder, Menüpunkte) |
| `--w-sidebar` | 256 px | | `--r-lg` | 8 px (Karten, Panels) |
| `--h-row` | 32 px (Tabellenzeile) | | `--r-pill` | 999 px |
| `--w-panel` | 320 px (Detail-Panel) | | `--shadow-panel` | `0 4px 16px rgba(31,53,80,.12)` – nur schwebend |

## 3. Layout-Raster

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ⌂  Projekt ▾ I.12578 · …        Projekt-Cockpit [Entwurf]     [🔍 Suchen …] (NF)│ 52 px
├──────────────┬───────────────────────────────────────────────────────────────┤
│ Projekt-     │ Cockpit › I.12578 › Strukturbaum                               │
│ Cockpit      │ Seitentitel (24 px fett)                       [Aktionen]      │
│ PROJEKT      │ ┌KPI┐┌KPI┐┌KPI┐┌KPI┐┌KPI┐┌KPI┐   (6 Spalten, Gap 12)            │
│  Übersicht   │ ┌──────── Karte 2fr ────────┐┌── Karte 1fr ──┐  (Gap 16)        │
│  Cockpit     │ └───────────────────────────┘└───────────────┘                   │
│  Strukturb.  │                                                                  │
│  Belege  14  │ Strukturbaum: ┌──── Tabelle 1fr ────┐┌ Panel 320 ┐              │
│ VERWALTUNG   │               └─────────────────────┘└───────────┘              │
│ GEPLANT      │                                                                  │
│ ● gespeichert│  Padding Inhalt 20/24 px, Inhalt scrollt, Kopf + Leiste fix     │
└──────────────┴───────────────────────────────────────────────────────────────┘
      256 px                       1fr (bei 1600 px: 1344 px)
```

- Zielbreite 1440–1920 px, Mindestbreite 1280 px.
- Strukturbaum: ab 1600 px Panel **neben** der Tabelle; unter 1600 px schwebt das Panel rechts über der Tabelle (Esc/✕ schliesst) – sonst würden 10 Spalten nicht passen.
- Übersicht: Projektkacheln 3-spaltig; Cockpit: KPI 6-spaltig, darunter 2fr/1fr; Einstellungen 2-spaltig.
- Belegerfassung: 50/50 geteilt, PDF links (sticky), Formular rechts 3-spaltiges Feldraster.

## 4. Komponenten und Zustände

| Komponente | Varianten | Zustände / Regeln |
|---|---|---|
| Kopfzeile | – | Projektauswahl: `aria-haspopup`, `aria-expanded`, Esc schliesst, Fokus zurück auf Auslöser |
| Menüpunkt (Seitenleiste) | normal, mit Badge, geplant | default, hover (`--c-sidebar-hover`), aktiv (`aria-current="page"`, hellerer Grund, fett), Fokus (weisser Ring innen), geplant (`aria-disabled`, nicht fokussierbar, kursive Pille «geplant») |
| Fusszeile Leiste | – | Statuspunkt grün «gespeichert vor x Min.» / orange «ungespeicherte Änderungen» / rot «Ordner nicht verbunden» [ANNAHME] – immer mit Text, `role="status"` |
| Button | primär, sekundär, ghost, klein | default, hover, Fokus, deaktiviert (`aria-disabled` + Begründungstext via `aria-describedby`) |
| KPI-Kachel | Wert, Prozent | Label 12 px grau, Wert 26 px fett, Hinweis 12 px (grau oder Link-blau) |
| Karte | mit Titel-Link rechts | Titel fett links, «Details»/«Alle anzeigen» unterstrichen rechts |
| Status-Pille | geplant, freigegeben, abgeschlossen, Testdaten, Split | Text immer sichtbar, Farbe nur zusätzlich |
| Typ-Badge | Offerte, Bestellung, Rechnung | eckig (r 4) zur Unterscheidung von Status-Pillen |
| Ampel | grün/orange/rot | **Form + Farbe + Text**: Kreis ✓ «im Rahmen», Dreieck ! «Achtung», Achteck ✕ «überschritten». In dichten Tabellen nur Form + `sr-only`-Text + `title` |
| Fortschrittsbalken | Ausschöpfung | Skala 0–120 %, Schwellenstriche bei 80 % und 100 %, Füllfarbe = Ampel, `role="img"` mit Textalternative |
| Tabelle | dicht, sortierbar | Zeile 32 px, Kopf sticky, Hover-Zeile, Summenzeile (tfoot) mit stärkerer Linie; Sortierung über Button im `th` + `aria-sort` |
| Strukturbaum | treegrid | Chevron auf/zu, Einrückung 14 px/Ebene, obere Ebenen fett, Wurzel getönt, gewählte Zeile Primary-soft + 3-px-Balken links, Abweichungs-Pille «⚠ Abw.» |
| Detail-Panel | Blatt / oberes Element | Kennzahlen, Budget & Nachträge (Blatt) bzw. Vorgabe vs. Summe (oben, Warnhinweis bei Abweichung), Belegliste; ✕ / Esc |
| Filterleiste | Select, Datum, Text | Labels sichtbar über Feldern, «Zurücksetzen», Trefferzahl als `role="status"` |
| «Bitte prüfen»-Feld | offen, bestätigt, geändert | offen: Gelbgrund, 3-px-Linie links, Nummer = Markierung im PDF, Hinweis «? bitte prüfen · Quelle» (`aria-describedby`), Button ✓ «bestätigen»; bestätigt: weiss, grüne Linie, «✓ bestätigt». Manuell geändert = bestätigt [ANNAHME] |
| Duplikat-Banner | Warnung | `role="alert"`, Icon + Titel + Text, Aktionen «Bestehenden Beleg öffnen», «Erfassung verwerfen»; blockiert nicht |
| Split-Tabelle | 1…n Positionen | Element, Anteil %, Netto, Brutto (berechnet); Summenzeile; Kontrolle Netto/Brutto mit ✓ bzw. ✕ + Differenzbetrag; Verbuchen gesperrt bei Differenz |
| PDF-Vorschau | Platzhalter | Toolbar Zoom/Seite, erkannte Werte nummeriert umrahmt (gleiche Nummer wie Feld) |
| Diagramm | gestapelte Säulen | max. 3–4 Serien, Legende oben + Summenlabel je Säule, 2-px-Lücke zwischen Segmenten, Tooltip (`<title>`), Umschalter «Als Tabelle» |
| Balkenliste | horizontal | Ist (voll) + Obligo (schraffiert = Textur statt nur Farbe), Wert rechts, Total |

## 5. Ansichten – Inhalt

1. **Übersicht:** 4 KPI (Summen aller Projekte), Kachel je Projekt (Nr., Bezeichnung, Status, Budget/Ist/Obligo/Rest, offeriert, Ausschöpfungsbalken, Ampel), Kachel «Neues Projekt», Ampel-Legende.
2. **Cockpit:** KPI Budget, Ist, Obligo, Rest, offeriert, Ausschöpfung (mit Link auf rote Elemente); Ist pro Monat gestapelt nach Hauptkostenart (699/788/789); Top-Lieferanten (Ist + Obligo); letzte 5 Belege; fällige Rechnungen.
3. **Strukturbaum:** Toolbar (Alle auf/zu, Element hinzufügen, Export CSV, Filter, «nur Abweichungen»); Spalten Nummer · Bezeichnung · Budget · offeriert · Obligo · Ist · Rest · % · Ampel · Status; Beispiel-Abweichung: `.789 Installationen` Vorgabe 15'000.00 ≠ Summe 16'500.00. Beispiel Nachtrag: `.699.01` 140'000.00 + 5'000.00 = 145'000.00.
4. **Belege:** Filter (Typ, Lieferant, Element, Zeitraum, Text), sortierbare Tabelle (Datum, Typ, Nr., Lieferant, Element/Split, Netto, MWST, Brutto, Fällig/bezahlt, Verknüpfung inkl. offenem Obligo, PDF), Summen je Typ. **Erfassung:** Duplikat-Banner, PDF links, Formular rechts mit 6 offenen Vorschlägen, Split 789.10/789.12 mit Summenkontrolle, «Verbuchen» gesperrt bis alles geprüft (Regel 8).
5. **Einstellungen:** Datenordner (Name, Status, wieder verbinden, anderer Ordner, ZIP-Export/-Import), Ampel-Schwellen mit Vorschau, Vergleichsbasis netto/brutto, MWST-Sätze mit Standard, Vorlagen.

## 6. Accessibility (WCAG 2.1 AA)

| Kriterium | Umsetzung |
|---|---|
| 1.3.1 Struktur | Landmarks `header`, `nav`, `main`, `aside`; Überschriften-Hierarchie h1 › h2 › h3; Tabellen mit `th scope`; Beschriftete Gruppen (`aria-labelledby`) |
| 1.4.1 Farbe | Ampel Form + Text, Obligo schraffiert, Abweichung mit Icon + Text, negative Beträge mit «−», Split als Text-Pille |
| 1.4.3 / 1.4.11 Kontrast | siehe Tabelle 2.1 – alle Text ≥ 4.5:1, Grafik/Bedienelement-Ränder ≥ 3:1 |
| 1.4.4 / 1.4.10 Zoom 200 % | rem-/px-Raster ohne feste Höhen bei Textcontainern; Tabellen scrollen horizontal im eigenen Container; Panel wird schwebend [in Phase 2 testen] |
| 2.1.1 Tastatur | alles per Tab erreichbar; Projektmenü mit Esc; Sortier-Buttons; Diagramm-Tabellenalternative |
| Strukturbaum | `role="treegrid"`, Zeilen mit `aria-level`, `aria-expanded`, `aria-selected`, `aria-posinset/-setsize`; Roving tabindex (eine Zeile `tabindex=0`); ↑/↓, Pos1/Ende, → aufklappen/erstes Kind, ← zuklappen/Eltern, Enter/Leertaste Details, Esc schliesst Panel. Chevrons sind `aria-hidden` und `tabindex=-1` (Bedienung über Zeile). [Phase 2: Zellnavigation ←/→ innerhalb Zeile optional] |
| 2.4.1 Bypass | Skip-Link «Zum Inhalt springen» |
| 2.4.2 / 2.4.3 | Seitentitel je Ansicht; nach Ansichtswechsel Fokus auf h1 |
| 2.4.7 Fokus | 2-px-Ring `--c-focus` mit 2 px Abstand, auf Navy weiss |
| 3.1.1 Sprache | `lang="de-CH"` |
| 3.3.1 / 3.3.2 | Alle Felder mit sichtbarem `label`; Vorschläge mit Hinweistext; Summenfehler als Text mit Differenz; gesperrter Button mit Begründung |
| 4.1.3 Statusmeldungen | Speicherstatus, Trefferzahl, Split-Kontrolle als `role="status"`; Duplikat als `role="alert"` |

## 7. Offene Designfragen
1. **Bezahlt-Status** fehlt im Datenmodell; für «fällige Rechnungen» nötig. Vorschlag: Feld `bezahltAm` (optional) in `belege.json` – im Entwurf so angenommen. [ANNAHME]
2. **Bestätigungspflicht:** Muss jeder Vorschlag einzeln bestätigt werden (Entwurf), oder reicht «Alle geprüft» + Verbuchen?
3. **Ausschöpfung inkl. Obligo** (Datenmodell §3.5) ist im Entwurf so umgesetzt – bestätigen.
4. **Strukturbaum < 1600 px:** Panel schwebend über der Tabelle (Entwurf) oder Spalte «offeriert» ausblenden?
5. **Nummernanzeige:** volle PSP-Nummer (Entwurf) oder relativ ab Projekt (`699.01`) für schmalere Spalte?
