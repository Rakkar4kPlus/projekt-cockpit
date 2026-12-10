# Konzept – Microsoft-Schnittstelle (Outlook, Teams, Kalender)

Stand: 10.12.2026 · Status: Planung (nicht bauen in Modul 1) · Auslöser: Entscheid D5

## 1. Ausgangslage und Grenze

Das Projekt-Cockpit ist eine **reine Frontend-App ohne Server**. Daraus folgt:

| Möglich | Nicht möglich ohne Server |
|---|---|
| Aktion **auslösen, während die App offen ist** (Mail vorbereiten, Teams-Chat öffnen, Termin exportieren) | **Automatische Benachrichtigung im Hintergrund**, z. B. «Aufgabe morgen fällig» per Mail, wenn das Tool geschlossen ist |
| Anmeldung bei Microsoft direkt aus dem Browser (MSAL, OAuth «SPA») | Versand mit einem technischen Konto, Zeitsteuerung, Webhooks |

Automatische Erinnerungen lassen sich trotzdem abbilden: Wir **übergeben Fälligkeiten an Outlook/To Do/Planner**. Microsoft erinnert dann selbst.

## 2. Stufen

| Stufe | Inhalt | Technik | Anmeldung / Freigabe | Daten verlassen das Gerät |
|---|---|---|---|---|
| **S1 (Modul 2)** | «Per Mail senden» (Aufgabe/Pendenz), «Im Teams-Chat öffnen», Termin/Meilenstein als Kalendereintrag | `mailto:`-Link (öffnet Outlook mit vorbereiteter Mail), Teams-Deep-Link `https://teams.microsoft.com/l/chat/0/0?users=<mail>&message=<text>`, `.ics`-Datei (Outlook/Teams-Kalender) | keine | nur wenn der Nutzer selbst auf «Senden» klickt |
| **S2 (später, optional)** | Aufgaben direkt als Outlook-Termin / To-Do / Planner-Aufgabe anlegen, Mail direkt senden, Teams-Nachricht posten | Microsoft Graph API aus dem Browser (MSAL.js, Delegated Permissions: `Mail.Send`, `Tasks.ReadWrite`, `Calendars.ReadWrite`, `ChatMessage.Send`) | **App-Registrierung in Entra ID** (kostenlos). In einem Firmen-Tenant meist **Admin-Zustimmung durch die IT** nötig | ja, gezielt die übergebenen Aufgabendaten |
| **S3 (nicht geplant)** | Automatische Erinnerungen ohne geöffnete App | Server/Azure Function/Power Automate | kostenpflichtig bzw. IT-Betrieb | ja |

[ANNAHME] Power Automate wäre eine Alternative zu S3 *ausserhalb* des Tools (z. B. Flow liest eine exportierte Datei). Nicht Teil der Planung.

## 3. Architektur (vorbereitet wie beim Extractor)

```ts
interface Benachrichtiger {
  id: 'link' | 'graph';
  verfuegbar(): Promise<boolean>;
  mailVorbereiten(an: Person[], betreff: string, text: string): Promise<void>;
  teamsChatOeffnen(an: Person[], text: string): Promise<void>;
  kalenderEintrag(e: { titel: string; start: string; ende: string; ort?: string; text?: string }): Promise<void>;
}
```
- Stufe 1: `LinkBenachrichtiger` (mailto, Teams-Deep-Link, .ics-Download).
- Stufe 2: `GraphBenachrichtiger` – gleiche Schnittstelle, nur nach Konfiguration (Client-ID, Tenant) aktiv.

## 4. Datenmodell-Ergänzung (ab Phase 3b)

`personen.json` (global, im Datenordner) – gemeinsam für Personalkosten und Aufgaben (D5):

| Feld | Beispiel | Zweck |
|---|---|---|
| id | uuid | |
| name | «Muster Hans» | Anzeige |
| kuerzel | «HM» | Tabellen, Gantt |
| rolle | «Engineering» | Personalkosten, Filter |
| email | «h.muster@example.com» | Mail, Teams-Deep-Link (UPN = Mail) |
| teamsUpn | optional, falls ≠ E-Mail | Teams |
| sollstundenMonat | 18200 (= 182.00 h, in 1/100 h) | Personalkosten (D2) |
| stundensaetze[] | `{ abMonat: "2026-01", satzRp: 12000 }` | Personalkosten, Satz je Gültigkeit |
| aktiv | true | |

## 5. Datenschutz
- Personendaten (Name, Mail, Stundensatz) liegen nur im lokalen Datenordner.
- Stufe 1 sendet nichts automatisch. Stufe 2 sendet nur, was der Nutzer pro Aktion auslöst; **Belegdaten werden nie übertragen** (Regel aus CLAUDE.md bleibt).
- Stufe 2 erfordert eine Anpassung der CSP (`connect-src https://graph.microsoft.com https://login.microsoftonline.com`) – nur wenn aktiviert.

## 6. Offene Fragen (vor Stufe 2)
1. Firmen-Tenant (IT-Freigabe nötig) oder privates Microsoft-Konto (eingeschränkt: kein Planner/Teams-Chat-Versand)?
2. Ziel für Aufgaben: Outlook-Kalender, Microsoft To Do oder Planner?
