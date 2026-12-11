# Projekt-Cockpit

Persönliches, modulares Projektmanagement-Werkzeug im Browser: Budget, Kostenstruktur (PSP-artig), Belege und Personalkosten.

- **App:** https://rakkar4kplus.github.io/projekt-cockpit/ (Chrome oder Edge, Desktop)
- **Kurzanleitung:** [docs/kurzanleitung.md](docs/kurzanleitung.md) (auch in der App unter «Kurzanleitung»)
- **Konzept:** [docs/konzept/](docs/konzept/)

## Datenschutz

Reine Frontend-App ohne Server, Anmeldung oder Telemetrie. Alle Daten liegen ausschliesslich in einem lokal gewählten Ordner
(File System Access API). Das Repository enthält nur fiktive Testdaten.

## Entwicklung

```bash
npm ci
npm run dev      # Entwicklungsserver
npm run test     # Unit-Tests (Vitest)
npm run lint     # svelte-check
npm run build    # Produktionsbuild nach dist/
```

Deployment: GitHub Actions (`.github/workflows/pages.yml`) baut bei jedem Push auf `main` und veröffentlicht auf GitHub Pages.
