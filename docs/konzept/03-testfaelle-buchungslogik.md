# Phase 1 – Testfälle Buchungslogik

Stand: 10.12.2026 (nachgeführt Phase 3a: E1, Duplikat-Normalisierung, MWST-Hinweis) · Status: Entwurf zur Freigabe · Verfasser: controlling-expert
Bezug: `docs/konzept/01-datenmodell.md` (Entwurf). Alle erwarteten Werte wurden mit exakter Bruchrechnung (python3 `fractions`) nachgerechnet.

## 0. Konventionen für alle Fälle

| Punkt | Regel |
|---|---|
| Beträge | Erwartete Werte als **Rappen (Integer)** und **CH-Format**, z. B. `19745000` = 197'450.00. Negative Werte mit vorangestelltem `-` (ASCII) [ANNAHME]. |
| Rundung | `rund(x)` = kaufmännisch, half away from zero (`40.5 → 41`, `-40.5 → -41`), **einmal je Position**, Zwischenprodukt exakt (Integer/BigInt, kein Float). |
| MWST | `mwst = rund(netto × satzBp / 10'000)`; `brutto = netto + mwst`. Belegwerte gelten: `brutto ≠ netto + mwst` → **Fehler**; \|mwst − Rechenwert\| = 0.01 → **Hinweis** (keine Bestätigung); > 0.01 → **Warnung** (Pflichtbestätigung). |
| Kurs | `kursMikro` = CHF je 1 EUR × 1'000'000. `chf = rund(betragRp × kursMikro / 1'000'000)`, netto und brutto **je separat** gerundet; MWST CHF = Brutto CHF − Netto CHF (abgeleitet). |
| Split % | Anteile in Basispunkten, Σ = 10'000 (sonst Fehler). Jede Position `rund(total × bp / 10'000)`; Rest = total − Σ Positionen → **grösster Anteil** (Gleichstand: erste Position). Netto und brutto je separat nach derselben Regel. |
| Split Netto-Eingabe | Netto je Position vom Nutzer; Σ muss exakt = Netto total (sonst Fehler). Brutto je Position = `rund(brutto total × netto_i / netto total)`, Rest → betragsmässig grösste Netto-Position (Gleichstand: erste). Bei EUR analog Netto CHF je Position = `rund(netto CHF total × netto_i / netto total)`, Rest gleich. |
| Obligo | **Je (Bestellung, Element)**: `max(0, Σ Bestellpos − Σ Rechnungspos mit dieser bestellungId auf diesem Element)`; 0 wenn `bestellungErledigt`. Obere Ebene = Σ Blätter. (Präzisierung gegenüber 01-datenmodell.md, siehe Befunde.) |
| Rest | Budget − Obligo − Ist |
| Ausschöpfung | (Obligo + Ist) / Budget [ANNAHME aus 01, siehe F3]; Anzeige 1 Nachkommastelle, kaufmännisch gerundet [ANNAHME]. |
| Ampel | Exakter Integer-Vergleich, **nicht** auf dem gerundeten Anzeigewert: grün wenn `(O+I)×10'000 < Budget×8'000`; rot wenn `(O+I)×10'000 > Budget×10'000`; sonst orange. Budget 0 und O+I > 0 → «n/a», rot. Budget 0 und O+I = 0 → «–», neutral [ANNAHME]. |
| Vergleichsbasis | netto (Standard); bei brutto werden Offeriert/Obligo/Ist aus `bruttoChfRp` gerechnet, Budget bleibt unverändert. |

### Teststruktur I.12578 (Grundzustand «G») [ANNAHME: Zwischenebenen gemäss Vorlage-Suffixen]

| Element | Typ | Budget aktuell | Rappen |
|---|---|---|---|
| I.12578 | Wurzel (budgetVorgabeRp = 19745000) | 197'450.00 | 19745000 |
| ├ .01 | oben | 197'450.00 | 19745000 |
| │ ├ .01.699 | oben | 145'000.00 | 14500000 |
| │ │ └ .699.01 | Blatt | 145'000.00 | 14500000 |
| │ ├ .01.788 | oben | 18'000.00 | 1800000 |
| │ │ └ .788.10 | Blatt | 18'000.00 | 1800000 |
| │ ├ .01.789 | oben | 16'500.00 | 1650000 |
| │ │ ├ .789.10 | Blatt | 3'000.00 | 300000 |
| │ │ ├ .789.11 | Blatt | 6'000.00 | 600000 |
| │ │ ├ .789.12 | Blatt | 6'000.00 | 600000 |
| │ │ └ .789.13 | Blatt | 1'500.00 | 150000 |
| │ └ .01.999 | oben | 17'950.00 | 1795000 |
| │   └ .999.99 | Blatt | 17'950.00 | 1795000 |

Kurzschreibweise in den Tabellen: «789.11» = Blatt I.12578.01.789.11, «789» = Element I.12578.01.789. Belege in CHF und mit MWST 8.1 % (810 Bp), sofern nicht anders angegeben. Jeder Fall startet im Grundzustand G, ausser die Ausgangslage sagt anderes.

---

## 1. AGG – Aggregation

| ID | Ausgangslage | Aktion | Erwartetes Ergebnis |
|---|---|---|---|
| AGG-01 | G, keine Belege | Kennzahlen berechnen | 789 Budget `1650000` = 16'500.00; .01 und Wurzel Budget `19745000` = 197'450.00; Obligo/Ist `0` = 0.00; Rest Wurzel 197'450.00; Ausschöpfung 0.0 %, grün; keine Abweichungsmarkierung (Vorgabe = Summe). |
| AGG-02 | G | Rechnung 789.11 netto 2'345.65 (`234565`) | MWST rund(18'999.765) = `19000` = 190.00, brutto 2'535.65. Netto-Basis: 789.11 Ist 2'345.65, Rest `365435` = 3'654.35; 789 Rest `1415435` = 14'154.35; Wurzel Ist 2'345.65, Rest `19510435` = 195'104.35. |
| AGG-03 | G | 4 Rechnungen: 699.01 50'000.00; 788.10 7'500.50; 789.13 1'499.99; 999.99 0.01 | Wurzel Ist `5900050` = 59'000.50; Rest `13844950` = 138'449.50; Ausschöpfung 29.881… → 29.9 %, grün. 789 Ist 1'499.99, Rest 15'000.01. 789.13: 1'499.99 / 1'500.00 = 99.9993 % → Anzeige 100.0 %, Ampel **orange** (nicht rot). |
| AGG-04 | wie AGG-03 | Belege in umgekehrter Reihenfolge laden; zusätzlich Anzeige-Filter «nur 789» bzw. «nur Rechnungen ab 01.12.2026» aktiv | Summen identisch zu AGG-03 (Wurzel Ist 59'000.50). Filter ändern nur die Listenanzeige, **nicht** die Baum-Summen. |
| AGG-05 | G; 789.11 (ohne Belege) erhält Kinder 789.11.01 (übernimmt Budget 6'000.00 per Dialog) und 789.11.02 (Budget 0.00) | Rechnung 789.11.02 netto 1'000.00 | 789.11.02: Budget 0.00, Ist 1'000.00, Rest -1'000.00, «n/a», rot. 789.11: Budget 6'000.00, Ist 1'000.00, Rest 5'000.00, 16.7 %, grün. 789 Rest `1550000` = 15'500.00. Wurzel Budget unverändert 197'450.00 (4 Ebenen tief korrekt). |

## 2. BUD – Budget, Nachträge, Vorgabe-Abweichung

Abweichung = Summe Blätter − budgetVorgabeRp (positiv = Summe über Vorgabe) [ANNAHME Vorzeichen].

| ID | Ausgangslage | Aktion | Erwartetes Ergebnis |
|---|---|---|---|
| BUD-01 | G | Nachtrag 699.01 +5'000.00 (01.12.2026, «Zusatzpumpe») | 699.01 Budget `15000000` = 150'000.00; Wurzel `20245000` = 202'450.00; Abweichung Wurzel +5'000.00 → Markierung «Abweichung». Protokoll `budget-nachtrag`. |
| BUD-02 | G | Nachtrag 789.13 -1'500.00 | 789.13 Budget 0.00; 789 `1500000` = 15'000.00; Wurzel `19595000` = 195'950.00; Abweichung -1'500.00. |
| BUD-03 | G | Nachträge 788.10 +2'000.00 und -500.00 | 788.10 Budget `1950000` = 19'500.00; Wurzel 198'950.00; Abweichung +1'500.00. Reihenfolge der Nachträge ohne Einfluss. |
| BUD-04 | G | Nachtrag 789.13 -2'000.00 | **Fehler** «Budget aktuell darf nicht negativ werden» (1'500.00 − 2'000.00 = -500.00) [ANNAHME]; nichts gespeichert. |
| BUD-05 | G; 789 budgetVorgabeRp = 1600000 | Kennzahlen | 789 Budget = Summe = 16'500.00 (nicht 16'000.00); Abweichung +500.00 markiert. Ausschöpfung/Rest rechnen mit 16'500.00. |
| BUD-06 | G; Wurzel budgetVorgabeRp = 20000000 | Kennzahlen | Wurzel Budget 197'450.00; Abweichung -2'550.00 markiert; Vorgabe fliesst in keine Summe ein. |
| BUD-07 | G | Nachtrag auf oberes Element 789 | **Fehler** «Nachträge nur auf Blattelemente»; nichts gespeichert. |

## 3. RND – Rundung, Währung, MWST, Format

| ID | Ausgangslage | Aktion | Erwartetes Ergebnis (Rechenweg) |
|---|---|---|---|
| RND-01 | – | MWST 8.1 %, netto 1'235.00 (`123500`) | 123500 × 810 / 10000 = 10003.5 → `10004` = 100.04; brutto `133504` = 1'335.04. |
| RND-02 | – | MWST 8.1 %, netto 5.00 / netto -5.00 | 500 × 0.081 = 40.5 → 41 = 0.41; -40.5 → **-41** = -0.41 (half away from zero, nicht -40). |
| RND-03 | – | MWST 2.6 %, netto 1'002.50 (`100250`) | 100250 × 260 / 10000 = 2606.5 → `2607` = 26.07; brutto `102857` = 1'028.57. |
| RND-04 | – | MWST 3.8 %, netto 1'000.00 | `3800` = 38.00; brutto 1'038.00. |
| RND-05 | – | MWST 0 %, netto 980.00 | MWST 0.00; brutto = netto = 980.00; netto/brutto-Umschaltung ohne Wirkung auf diesen Beleg. |
| RND-06 | – | Beleg netto 1'235.00, MWST-Belegwert 100.03 (berechnet 100.04), brutto 1'335.03 | Differenz 0.01 ≤ 1 Rp → gespeichert, Hinweis (keine Warnung) «MWST weicht 0.01 vom Rechenwert ab (gerechnet 100.04)». Belegwerte gelten: Ist brutto 1'335.03. |
| RND-07 | – | Beleg netto 1'235.00, MWST 100.02 (Diff. 0.02), brutto 1'335.02 | Warnung mit Pflichtbestätigung «Abweichung 0.02» [ANNAHME, siehe Befund]; nach Bestätigung Belegwerte gespeichert. |
| RND-08 | – | Beleg netto 1'000.00, MWST 81.00, brutto 1'081.01 | **Fehler** «Brutto ≠ Netto + MWST (Differenz 0.01)»; Speichern gesperrt. |
| RND-09 | – | EUR netto 10'000.00, MWST 8.1 % = 810.00, brutto 10'810.00, kursMikro 952300 | Netto CHF 1000000 × 0.9523 = `952300` = 9'523.00; brutto CHF 1081000 × 0.9523 = 1029436.3 → `1029436` = 10'294.36; MWST CHF abgeleitet 771.36. |
| RND-10 | – | EUR netto 123.50, kursMikro 950000 | 12350 × 0.95 = 11732.5 → `11733` = 117.33 CHF. |
| RND-11 | – | EUR netto 1'000.00, kursMikro 937125 | 100000 × 0.937125 = 93712.5 → `93713` = 937.13 CHF. |
| RND-12 | – | Kurs-Eingabe «0.9523456» (7 Nachkommastellen) bzw. «0» bzw. leer bei EUR | **Fehler** «Kurs max. 6 Nachkommastellen, > 0, Pflicht bei EUR» [ANNAHME: ablehnen statt runden]. Bei CHF: kursMikro muss fehlen/null sein. |
| RND-13 | – | Robustheit: EUR netto `75751302273` Rp, kursMikro 866652 | Produkt 65'650'017'617'499'996 > 2^53. Exakt: 65650017617.499996 → `65650017617` = 656'500'176.17. Float-Rechnung (`Math.round(n*k/1e6)`) ergäbe fälschlich …618 → `money.ts` muss BigInt verwenden. |
| RND-14 | – | Formatierung | `19745000` → «197'450.00»; `-634565` → «-6'345.65»; `5` → «0.05»; `0` → «0.00»; `100000000000` → «1'000'000'000.00». |

## 4. SPL – Split

| ID | Ausgangslage | Aktion | Erwartetes Ergebnis (Rechenweg) |
|---|---|---|---|
| SPL-01 | G | Rechnung netto 1'000.01 (`100001`), MWST rund(8100.081) = 81.00, brutto 1'081.01; Split 50.00 % / 50.00 % auf 789.11 / 789.12 | Netto: je 50000.5 → 50001, Σ 100002, Rest -1 → Gleichstand → 1. Position: **789.11 = 500.00, 789.12 = 500.01**. Brutto: je 54050.5 → 54051, Rest -1 → **540.50 / 540.51**. Σ netto 1'000.01, Σ brutto 1'081.01 ✓. |
| SPL-02 | G | Rechnung netto 1'000.00, brutto 1'081.00; Split 33.33 / 33.33 / 33.34 % auf 789.10 / 789.11 / 789.12 | Netto exakt 333.30 / 333.30 / 333.40. Brutto: 36029.73 → 36030; 36029.73 → 36030; 36040.54 → 36041; Σ 108101, Rest -1 → grösster Anteil (33.34 %): **360.30 / 360.30 / 360.40**. 789 Ist netto 1'000.00. |
| SPL-03 | G | Rechnung netto 100.01 (`10001`), Split 33.33 / 33.33 / 33.34 % | 3333.3333 → 3333; 3333.3333 → 3333; 3334.3334 → 3334; Σ 10000, Rest +1 → 3. Position: **33.33 / 33.33 / 33.35**. |
| SPL-04 | G | Split 33.33 / 33.33 / 33.33 % (Σ 99.99 %) | **Fehler** «Summe Anteile 99.99 % ≠ 100.00 %»; Speichern gesperrt. |
| SPL-05 | G | Rechnung netto 1'000.00, Netto-Eingabe 400.00 + 599.99 | **Fehler** (nicht Warnung) «Positionen 999.99 ≠ Beleg 1'000.00, Differenz 0.01»; Speichern gesperrt. |
| SPL-06 | G | Netto 300.03 (`30003`), MWST rund(2430.243) = 24.30, brutto 324.33; Netto-Eingabe 100.05 / 100.05 / 99.93 | Brutto: 32433 × 10005/30003 = 10815.32 → 10815 (2×); × 9993/30003 = 10802.35 → 10802; Σ 32432, Rest +1 → grösste Netto-Position, Gleichstand → 1.: **108.16 / 108.15 / 108.02** (Σ 324.33 ✓). |
| SPL-07 | G | Netto-Eingabe 333.33 / 666.67, brutto total 1'081.00 | 36032.973 → 36033; 72067.027 → 72067; Σ 108100, kein Rest: **360.33 / 720.67**. |
| SPL-08 | G | EUR netto 10'000.00 / brutto 10'810.00, kursMikro 952300; Split 33.33 / 33.33 / 33.34 % | Split auf **CHF-Totalen** (nicht je EUR-Position umrechnen). Netto 952300: 317401.59 → 317402 (2×); 317496.82 → 317497; Rest -1 → 3.: **3'174.02 / 3'174.02 / 3'174.96**. Brutto 1029436: 343111.02 → 343111 (2×); 343213.96 → 343214; Rest 0: **3'431.11 / 3'431.11 / 3'432.14**. |
| SPL-09 | G | Split-Position auf oberes Element 789 | **Fehler** «Buchung nur auf Blattelemente». |
| SPL-10 | Beleg aus SPL-02 gespeichert | Position 789.12 nachträglich von 333.40 auf 333.39 ändern | **Fehler** (Σ 999.99 ≠ 1'000.00); Speichern gesperrt, gespeicherter Stand bleibt. |

## 5. OBL – Obligo

Basis: 789.12 Budget 6'000.00, sofern nicht anders angegeben.

| ID | Ausgangslage | Aktion | Erwartetes Ergebnis |
|---|---|---|---|
| OBL-01 | G | Bestellung B1 789.12 netto 4'000.00 | 789.12 Obligo `400000` = 4'000.00, Ist 0.00, Rest 2'000.00, 66.7 %, grün. 789 Obligo 4'000.00, Rest 12'500.00. |
| OBL-02 | OBL-01 | Teilrechnung R1 1'500.00, bestellungId = B1, auf 789.12 | Obligo 2'500.00; Ist 1'500.00; Rest unverändert 2'000.00. |
| OBL-03 | OBL-02 | Teilrechnung R2 2'500.00, bestellungId = B1 | Obligo 0.00; Ist 4'000.00; Rest 2'000.00. |
| OBL-04 | OBL-01 | Rechnung 4'300.00 auf B1 (Rechnung > Bestellung) | Obligo **0.00** (nicht -300.00); Ist 4'300.00; Rest 1'700.00; 71.7 %, grün. Warnung «Rechnungen übersteigen Bestellung B1 um 300.00 CHF». Vergleich netto über die ganze Bestellung; haben Bestellung und alle Rechnungen dieselbe Währung, in Belegwährung (EUR-Kursdifferenz ist keine Überschreitung, vgl. F2), sonst in CHF. |
| OBL-05 | OBL-02 | B1 «erledigt» setzen | Obligo 0.00; Ist 1'500.00; Rest 4'500.00; 25.0 %. Protokoll `geaendert` (bestellungErledigt false → true). |
| OBL-06 | OBL-05 | weitere Rechnung 500.00 auf B1 | Obligo bleibt 0.00; Ist 2'000.00; Rest 4'000.00; Warnung «Bestellung B1 ist erledigt». Zurücksetzen «erledigt» → Obligo 4'000.00 − 2'000.00 = 2'000.00. |
| OBL-07 | OBL-01 | Rechnung 1'500.00 auf 789.12 **ohne** bestellungId | Obligo bleibt 4'000.00; Ist 1'500.00; Rest 500.00; 91.7 %, orange. Hinweis «offene Bestellung desselben Lieferanten – verknüpfen?» [ANNAHME]. |
| OBL-08 | OBL-01 | Rechnung 1'500.00, bestellungId = B1, aber Position auf **789.13** | [E1 = SAP-Logik] **Fehler** «‹789.13› ist nicht in Bestellung B1 kontiert. Bestellung anpassen oder ohne Bestellbezug buchen.»; Speichern gesperrt. Kennzahlen bei trotzdem vorhandenen Daten (Import): 789.12 Obligo 4'000.00, Rest 2'000.00; 789.13 Ist 1'500.00, Rest 0.00, 100.0 %, orange; 789 Obligo 4'000.00, Ist 1'500.00, Rest 11'000.00. |
| OBL-09 | G | B2 mit 2 Positionen: 789.10 1'000.00, 789.11 3'000.00; Rechnung 2'000.00 auf B2, nur 789.11 | 789.11 Obligo 1'000.00, Ist 2'000.00, Rest 3'000.00; 789.10 Obligo 1'000.00 (unverändert), Rest 2'000.00; 789 Obligo 2'000.00, Ist 2'000.00, Rest 12'500.00. |
| OBL-10 | G | B3 mit 2 Positionen **auf demselben Element** 789.11: 1'000.00 + 3'000.00; Rechnung 3'500.00 auf B3 | Obligo je (Bestellung, Element): max(0, 4'000.00 − 3'500.00) = **500.00**; Ist 3'500.00; Rest 2'000.00. (Formel in 01 Abschn. 3.5 wörtlich ergäbe 0.00 → Befund.) |
| OBL-11 | G | B4 699.01 EUR netto 10'000.00, kursMikro 952300; Teilrechnung 4'000.00 EUR, kursMikro 940000, auf B4 | Obligo Start 9'523.00. Ist 400000 × 0.94 = 3'760.00. [★F2] Obligo = rund(offen 6'000.00 EUR × 0.9523) = `571380` = 5'713.80; Rest 699.01 = 145'000.00 − 5'713.80 − 3'760.00 = `13552620` = 135'526.20. (Entwurf 01: 9'523.00 − 3'760.00 = 5'763.00.) |
| OBL-12 | OBL-11 | Schlussrechnung 6'000.00 EUR, kursMikro 940000, auf B4 | Ist 3'760.00 + 5'640.00 = 9'400.00. [★F2] Obligo **0.00**; Rest 135'600.00. (Entwurf 01: Rest-Obligo 123.00 «Kursdifferenz» bliebe stehen.) |
| OBL-13 | OBL-01 mit brutto 4'324.00 | Rechnung auf B1 netto 1'500.00 / brutto 1'621.50; Vergleichsbasis netto, dann brutto | Netto: Obligo 2'500.00, Ist 1'500.00, Rest 2'000.00. Brutto: Obligo 4'324.00 − 1'621.50 = 2'702.50, Ist 1'621.50, Rest `167600` = 1'676.00. |
| OBL-14 | OBL-02 | Rechnung R1 löschen | Obligo wieder 4'000.00; Ist 0.00; Protokoll `geloescht` mit Snapshot. |
| OBL-15 | OBL-02 | Bestellung B1 löschen | **Gesperrt** «Bestellung hat verknüpfte Rechnungen (1)» [ANNAHME]. |

## 6. DUP – Duplikate

Vorhanden: Rechnung, Lieferant «Muster AG», Beleg-Nr. «R-4711». Normalisierung Lieferantenname: trim, Mehrfach-Leerzeichen → 1, case-insensitive. Beleg-Nr.: zusätzlich Leerzeichen und Trennzeichen `- _ / .` ignoriert (Entscheid: «R-4711» = «R 4711» = «r4711»). Vergleich je Belegtyp, projektübergreifend.

| ID | Ausgangslage | Aktion | Erwartetes Ergebnis |
|---|---|---|---|
| DUP-01 | vorhanden | neue Rechnung «muster ag» / «r-4711» | Warnung «möglicher Duplikat-Beleg» mit Verweis auf vorhandenen Beleg. |
| DUP-02 | vorhanden | «  Muster AG  » / « R-4711 » | Warnung; Lieferant wird **nicht** neu angelegt (gleicher normalisierter Name → bestehende lieferantId). |
| DUP-03 | vorhanden | «Muster  AG» (2 Leerzeichen) / «R-4711» | Warnung (Mehrfach-Leerzeichen normalisiert). |
| DUP-04 | vorhanden | «Muster AG» / «R-4712» | keine Warnung. |
| DUP-04b | vorhanden | «Muster AG» / «R 4711», «r4711», «R/4711», «R_4711», «R.4711» bzw. «R-47110», «4711» | Warnung bei den ersten fünf (Trennzeichen ignoriert); keine Warnung bei «R-47110» und «4711». |
| DUP-05 | vorhanden (netto 1'000.00 auf 789.11) | DUP-01 trotzdem speichern | Speichern erlaubt (Warnung, keine Blockade); 789.11 Ist `200000` = 2'000.00; Protokoll vermerkt «Duplikat-Warnung bestätigt» [ANNAHME]. |
| DUP-06 | vorhanden | Offerte «Muster AG» / «R-4711» | keine Warnung (Duplikatprüfung je Belegtyp; Entscheid). |
| DUP-07 | vorhanden | bestehenden Beleg R-4711 öffnen und Bemerkung ändern | keine Warnung (Beleg wird nicht mit sich selbst verglichen). |
| DUP-08 | vorhanden in I.12578 | gleiche Rechnung in anderem Projekt erfassen | Warnung mit Verweis auf Projekt (Prüfung projektübergreifend, Lieferantenstamm ist global; Entscheid). |

## 7. OFF – Offerten

| ID | Ausgangslage | Aktion | Erwartetes Ergebnis |
|---|---|---|---|
| OFF-01 | G | Offerte 789.10 netto 3'500.00 | 789.10 Offeriert 3'500.00; Obligo 0.00; Ist 0.00; Rest 3'000.00; 0.0 %, grün. Wurzel Offeriert 3'500.00, Rest 197'450.00. |
| OFF-02 | OFF-01 | Bestellung 789.10 netto 3'200.00, offerteId = Offerte | Offeriert bleibt 3'500.00 (Info); Obligo 3'200.00; Rest -200.00; 106.7 %, rot. |
| OFF-03 | G | Offerte EUR 2'000.00, kursMikro 952300, auf 999.99 | Offeriert 200000 × 0.9523 = `190460` = 1'904.60 CHF; Ist/Obligo/Rest unverändert (Rest 17'950.00). |
| OFF-04 | OFF-01 | Offerte löschen | Offeriert 0.00; alle übrigen Kennzahlen unverändert. |

## 8. STR – Strukturänderungen, Löschschutz

| ID | Ausgangslage | Aktion | Erwartetes Ergebnis |
|---|---|---|---|
| STR-01 | G | 789.13 löschen (keine Belege) | erlaubt; 789 `1500000` = 15'000.00; Wurzel 195'950.00; Abweichung zur Vorgabe -1'500.00. Protokoll `element-geloescht`. |
| STR-02 | G + Rechnung 500.00 auf 789.12 | 789.12 löschen | **gesperrt** «Element hat 1 Beleg». |
| STR-03 | G + Offerte auf 789.12 | Teilbaum 789 löschen | **gesperrt** (Offerte zählt als Beleg) [ANNAHME]. |
| STR-04 | G | Kind unter 789.11 anlegen (789.11 ohne Belege) | erlaubt; Dialog überträgt 6'000.00 + Nachträge auf das Kind; 789.11 Budget = Σ Kind = 6'000.00; Wurzel unverändert 197'450.00. |
| STR-05 | G + Rechnung auf 789.12 | Kind unter 789.12 anlegen | **gesperrt** «Blatt mit Belegen kann kein oberes Element werden». |
| STR-06 | G + Rechnung 500.00 auf 789.13 | 789.13 unter 788 verschieben (bleibt Blatt) | erlaubt; 788 Budget `1950000` = 19'500.00, Ist 500.00; 789 Budget 15'000.00, Ist 0.00; Wurzel Budget 197'450.00, Ist 500.00 unverändert. Belege behalten elementId. |
| STR-07 | G + Rechnung auf 789.10 | 789.13 unter 789.10 verschieben | **gesperrt** (Ziel 789.10 würde oberes Element, hat Belege). |
| STR-08 | G | 789 unter 789.11 verschieben | **gesperrt** «Zyklus» (Ziel ist Nachfahre). |
| STR-09 | G + Rechnung auf 789.11 | PSP-Nummer 789.11 → 789.21 ändern | erlaubt; Beleg weiterhin auf derselben id; Kennzahlen unverändert. |
| STR-10 | AGG-05 ohne Rechnung | 789.11.01 und 789.11.02 löschen | erlaubt; 789.11 wird Blatt mit budgetOriginalRp = **0** [ANNAHME] → 789 Budget 10'500.00, Wurzel 191'450.00, Abweichung -6'000.00; Hinweis «Budget neu erfassen». |

## 9. AMP – Ampel, Prozent, netto/brutto

| ID | Ausgangslage | Aktion | Erwartetes Ergebnis |
|---|---|---|---|
| AMP-01 | G | Ist 789.13 = 1'199.99 | 119999/150000 = 79.9993 % → Anzeige 80.0 %, Ampel **grün** (exakter Vergleich 1'199'990'000 < 1'200'000'000). |
| AMP-02 | G | Ist 789.13 = 1'200.00 | 80.0 %, **orange** (Grenze inklusiv). |
| AMP-03 | G | Ist 789.13 = 1'500.00 | 100.0 %, **orange**; Rest 0.00. |
| AMP-04 | G | Ist 789.13 = 1'500.01 | 100.0007 % → Anzeige 100.0 %, **rot**; Rest -0.01. |
| AMP-05 | BUD-02 (789.13 Budget 0.00) | Ist 789.13 = 0.01 | «n/a», **rot**; Rest -0.01. 789: 0.01 / 15'000.00 → 0.0 %, grün. |
| AMP-06 | BUD-02 | keine Belege auf 789.13 | «–», neutral [ANNAHME]; Rest 0.00. |
| AMP-07 | G | 788.10: Bestellung 10'000.00 + Rechnung 5'000.00 ohne Bestellbezug | [★F3] (10'000.00 + 5'000.00) / 18'000.00 = 83.3 %, **orange**; Rest 3'000.00. (Variante «nur Ist»: 27.8 %, grün.) |
| AMP-08 | G | Rechnung 789.11 netto 5'600.00, MWST 453.60, brutto 6'053.60; Umschaltung netto → brutto | Netto: Ist 5'600.00, Rest 400.00, 93.3 %, orange. Brutto: Ist 6'053.60, Rest `-5360` = -53.60, 100.9 %, **rot**. Budget bleibt 6'000.00. |
| AMP-09 | AGG-03 | Prozent oberer Ebene | Wurzel = Σ(O+I) / Σ Budget = 59'000.50 / 197'450.00 = 29.9 % (kein Mittelwert der Kinder-Prozente). |

## 10. PK – Personalkosten (Phase 3b, D2/D3)

Formel: `betrag = rund(pensumBp × sollstunden(1/100 h) × satzRp / 1'000'000)`, einmal gerundet. Fiktive Personen: **Anna Muster** (AM, 182.00 h, 120.00 ab 01.2026, 130.00 ab 07.2026, Liste unsortiert), **Beat Test** (BT, 168.00 h, 95.00 ab 01.2025), **Carla Inaktiv** (CI, inaktiv, 110.00), **Dario Kein** (DK, Satz erst ab 01.2027). «Heute» = 12.2026. Umsetzung: `src/domain/personal.test.ts`.

| ID | Ausgangslage | Aktion | Erwartetes Ergebnis |
|---|---|---|---|
| PK-01 | – | 50 % × 182.00 h × 120.00 | `1092000` = 10'920.00 |
| PK-02 | – | 33.33 % × 182.00 h × 125.00; 25 % × 173.25 h × 90.00; 0.01 % × 0.01 h × 5'000.00 / 4'999.99 / 15'000.00 | 758'257.5 → `758258` (7'582.58); 389'812.5 → `389813` (3'898.13); 0.5 → `1`; 0.499999 → `0`; 1.5 → `2` |
| PK-03 | – | 33.33 % × 182.00 h × 124.99 | 758'196.6… → `758197` (einmal gerundet) |
| PK-04 | – | 99.99 % × 299.99 h × 999'999.97 | Zwischenprodukt 29'995'999'200'119'997 (> 2^53) exakt → `29995999200` |
| PK-05 | – | Ergebnis > 2^53 oder Nicht-Ganzzahl als Eingabe | RangeError |
| PK-06 | – | Pensum 0 | `0` (Buchung aber Fehler, siehe PK-17) |
| PK-07 | AM | Satz für 12.2025 / 01.2026 / 06.2026 / 07.2026 / 12.2026 / 05.2030; leere Liste | kein Satz / 120.00 / 120.00 / 130.00 / 130.00 / 130.00; kein Satz |
| PK-08 | AM | 50 % auf 789.11 in 06.2026 und 07.2026 | 10'920.00 bzw. `1183000` = 11'830.00 |
| PK-09 | – | Monat ± n | 12.2026 + 1 = 01.2027; 01.2027 − 1 = 12.2026; 11.2026 + 14 = 01.2028; 03.2026 − 15 = 12.2024 |
| PK-10 | – | Eingabe «11.2026», « 1/2027 », «2026-11», «13.2026», «0.2026», «11.26» | 2026-11, 2027-01, 2026-11, ungültig, ungültig, ungültig |
| PK-11 | AM 50 % 12.2026 + 01.2027, BT 40 % 12.2026 | Summe je Monat | 12.2026: 11'830.00 + 6'384.00 = `1821400`; 01.2027: `1183000` |
| PK-12 | AM | Buchung 11.2026, 25 % auf 789.10; danach Satz/Sollstunden der Person ändern | Satz 130.00, 182.00 h, `591500` = 5'915.00; Buchung bleibt unverändert (Momentaufnahme) |
| PK-13 | AM; DK | 100 % mit Sollstunden 160.00 und Satz 125.00 überschrieben; DK in 11.2026 | `2000000` = 20'000.00; DK: Fehler «kein Stundensatz» |
| PK-14 | G | AM 50 % 11.2026 auf 789.11 | keine Fehler, keine Warnungen |
| PK-15 | G | Buchung auf 789 (Summenelement) / unbekanntes Element | **Fehler** «… ist kein Blattelement» / «Element wählen» |
| PK-16 | AM 30 % 11.2026 auf 789.11 vorhanden | zweite Zeile AM 11.2026 789.11 | **Fehler** Duplikat; anderes Element oder anderer Monat → kein Fehler; dieselbe Zeile bearbeiten → kein Fehler |
| PK-17 | G | Pensum 0 / 100.01 % / 100 % / 0.01 % | Fehler / Fehler / ok / ok |
| PK-18 | PK-14 | betragRp ± 0.01 oder Pensum ohne Betrag geändert | **Fehler** «Betrag stimmt nicht …» |
| PK-19 | PK-14 | Person unbekannt / Monat 2026-13 / Sollstunden 0 / Satz 0 | je **Fehler** |
| PK-20 | AM 60 % 11.2026 in Projekt I.99999 | AM 50 % 11.2026 hier | **Warnung** «insgesamt mit 110 %»; mit 40 % (= 100 %) keine; anderer Monat zählt nicht; eigene Zeile nicht doppelt |
| PK-21 | CI | Buchung | **Warnung** «inaktiv» |
| PK-22 | 789.11 abgeschlossen | Buchung | **Warnung** «abgeschlossen» |
| PK-23 | heute 12.2026 | Buchung 01.2027 / 12.2026 | **Warnung** «in der Zukunft» / keine |
| PK-24 | AM | 50 % 11.2026 mit Satz 125.00 statt 130.00 | `1137500` = 11'375.00; **Warnung** «Satz 125.00 weicht vom gültigen Satz 130.00 (ab 07.2026) ab» |
| PK-25 | 06.2026: AM 789.11 50 %, AM 789.10 20 %, BT 789.12 40 %, CI 789.13, DK 789.13 (manueller Satz), unbekannte Person; 07.2026: AM 789.10 vorhanden | Vormonat übernehmen → 07.2026 | neu: AM 789.11 50 % Satz 130.00 → `1183000`; BT 789.12 40 % → `638400` (Bemerkung übernommen). Ausgelassen: «Carla Inaktiv: inaktiv», «Dario Kein: kein Stundensatz für 07.2026»; AM 789.10 und unbekannte Person still übersprungen; 05.2026 nicht berücksichtigt |
| PK-26 | 12.2026: AM 789.11 zweimal (kaputte Daten) | Vormonat übernehmen → 01.2027 | genau 1 Vorschlag, 01.2027, `1183000` |
| PK-27 | PK-25 übernommen | nochmals übernehmen | nichts Neues |
| PK-28 | AM, BT, CI, DK | AM prüfen | keine Fehler/Warnungen |
| PK-29 | AM vorhanden | neue Person mit Kürzel « am » | **Fehler** «Kürzel «am» ist bereits vergeben»; «AMX» ok |
| PK-30 | – | Name/Kürzel leer; Sollstunden 0 / 300.01 / 300.00; Satz-Monat doppelt, Satz 0, Monat 2026-13; keine Sätze; E-Mail ohne TLD | Fehler / Fehler / Fehler / ok; je Fehler; **Warnung** «Kein Stundensatz»; Fehler |
| PK-31 | AM vorhanden | neue Person « anna muster » | nur **Warnung** «existiert bereits» |
| PK-32 | AM: 2 Buchungen I.12578, 1 in I.99999 | AM löschen / CI löschen | gesperrt «3 Personalkosten-Buchung(en) (Projekt I.12578, I.99999) …» / erlaubt |
| PK-33 | PK-14 | Pensum 50 % → 40 % | Protokoll-Diff nur `pensumBp` 5000→4000, `betragRp` 1183000→`946400` |
| PK-34 | G | AM 06.2026 25 % 789.11; BT 11.2026 40 % 789.12; AM 11.2026 10 % 789.10 | `546000` / `638400` / `236600` |
| PK-35 | PK-34 + Rechnung 789.11 netto 100.00 | Kennzahlen **netto** | 789.11: Ist 5'560.00, Rest 440.00, 92.7 %, orange · 789.12: Ist 6'384.00, Rest -384.00, 106.4 %, **rot** · 789.10: Ist 2'366.00, Rest 634.00, 78.9 %, grün · 789: Ist 14'310.00, Rest 2'190.00, 86.7 %, orange · Wurzel: Ist 14'310.00, Rest 183'140.00, 7.2 % (725 Bp), grün; Obligo/Offeriert 0 |
| PK-36 | PK-35 | Kennzahlen **brutto** | 789.11: Ist 5'568.10 (nur Rechnung mit MWST), Rest 431.90, 92.8 %; Personal unverändert; Wurzel Ist 14'318.10, Rest 183'131.90 |
| PK-37 | nur PK-34 | netto vs. brutto | identisch; Wurzel Ist 14'210.00 |
| PK-38 | PK-35 | Buchungen umgekehrt sortiert | Kennzahlen identisch |
| PK-39 | PK-35 ohne Parameter `personal` | Kennzahlen | Wurzel Ist 100.00 (rückwärtskompatibel) |
| PK-40 | Personalbuchung auf 789 (kaputte Daten) | Kennzahlen | nicht gezählt (Repository meldet Warnung beim Laden) |

---

## Offene Fachfragen

| # | Frage | Vorschlag |
|---|---|---|
| F1 | **Entschieden (E1, 10.12.2026): harte Sperre wie SAP** – siehe OBL-08. Ursprüngliche Frage: Rechnung mit `bestellungId`, aber Position auf einem Element, das in der Bestellung nicht vorkommt (OBL-08): Wie wird Obligo abgebaut? | ★ Warnung beim Erfassen; Abbau nur je (Bestellung, Element), also **kein** Abbau auf fremdem Element. Nutzer korrigiert Bestellung (Position umhängen) oder setzt sie «erledigt». Alternative: harte Sperre wie SAP (Kontierung aus Bestellposition). |
| F2 | EUR-Bestellung mit Rechnungen zu anderem Kurs (OBL-11/12): Kursdifferenz als Rest-Obligo stehen lassen? | ★ Abbau in **Belegwährung**: Rest-Obligo = rund(offen EUR × Kurs der Bestellung); dazu je Position zusätzlich `betragBwRp` (Belegwährung) speichern. Rechnung in anderer Währung als Bestellung → Abbau in CHF + Warnung. |
| F3 | Ausschöpfung % und Ampel mit oder ohne Obligo (AMP-07)? Agent-Regel sagt «Ist / Budget», Entwurf 01 sagt «(Obligo + Ist) / Budget». | ★ Mit Obligo (Verpflichtung = verbraucht, wie SAP «verfügbar»); Ist-Quote zusätzlich als Spalte anzeigen. |

### OBL-16 Rückverweise (Nachtrag QA Phase 3a, B1)
Wird eine Bestellung bearbeitet, auf die Rechnungen verweisen: Typwechsel, Lieferantenwechsel und Entfernen eines Elements, auf dem eine verknüpfte Rechnung gebucht ist → **Fehler, Speichern gesperrt** (E1, Obligo bleibt konsistent). Element ergänzen ist erlaubt. Offerte mit Verweisen: Typwechsel → Fehler. Umsetzung: `src/domain/beleg.test.ts` «OBL-16».
