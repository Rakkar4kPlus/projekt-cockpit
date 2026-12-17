<script lang="ts">
  import { onMount } from 'svelte';
  import Header from './components/Header.svelte';
  import Sidebar from './components/Sidebar.svelte';
  import Dialog from './components/Dialog.svelte';
  import Icon from './components/Icon.svelte';
  import Start from './views/Start.svelte';
  import Gesamtuebersicht from './views/Gesamtuebersicht.svelte';
  import Strukturbaum from './views/Strukturbaum.svelte';
  import Einstellungen from './views/Einstellungen.svelte';
  import Lieferanten from './views/Lieferanten.svelte';
  import Platzhalter from './views/Platzhalter.svelte';
  import Belege from './views/Belege.svelte';
  import Personen from './views/Personen.svelte';
  import Personalkosten from './views/Personalkosten.svelte';
  import BelegErfassen from './views/BelegErfassen.svelte';
  import Cockpit from './views/Cockpit.svelte';
  import Hilfe from './views/Hilfe.svelte';
  import ProtokollAnsicht from './views/Protokoll.svelte';
  import Planung from './views/Planung.svelte';
  import Dokumente from './views/Dokumente.svelte';
  import Risiken from './views/Risiken.svelte';
  import Sitzungen from './views/Sitzungen.svelte';
  import { app } from './app.svelte';
  import { KRUME_PROJEKTE } from './navigation';

  onMount(() => {
    void app.start();
  });

  const r = $derived(app.route);

  /**
   * 5b Tastenkürzel (nur ausserhalb von Eingabefeldern, ohne Strg/Alt/Cmd):
   * / Suche · B Beleg erfassen · S Schnellerfassung · C Cockpit · K Kosten · ? Kurzanleitung
   */
  function kuerzel(e: KeyboardEvent) {
    if (app.phase !== 'bereit' || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (document.querySelector('dialog[open]')) return;
    // QA B2: nie aus einem Formular heraus (z. B. Typ-Knopf im Belegformular) und nicht im offenen Beleg – sonst gehen Eingaben verloren
    if (t?.closest('form, [role="radiogroup"]')) return;
    if (r.seite === 'projekt' && r.beleg && e.key !== '/' && e.key !== '?') return;
    // QA P2 B2: bei offenem Aufgaben-Panel keine Navigation per Taste (Eingaben gingen verloren)
    if (r.seite === 'projekt' && r.ansicht === 'planung' && r.aufgabe && e.key !== '/') return;
    const o = r.seite === 'projekt' ? r.ordner : app.letzterOrdner;
    const projekt = (ansicht: 'cockpit' | 'baum') => o && app.gehe({ seite: 'projekt', ordner: o, ansicht });
    switch (e.key) {
      case '/':
        document.querySelector<HTMLInputElement>('input[aria-label="Globale Suche"]')?.focus();
        break;
      case 'b':
      case 'B':
        if (!o) return;
        app.gehe({ seite: 'projekt', ordner: o, ansicht: 'belege', beleg: 'neu' });
        break;
      case 's':
      case 'S':
        if (!o) return;
        app.schnellerfassung(o);
        break;
      case 'c':
      case 'C':
        if (!o) return;
        projekt('cockpit');
        break;
      case 'k':
      case 'K':
        if (!o) return;
        projekt('baum');
        break;
      case 'p':
      case 'P':
        if (!o) return;
        app.gehe({ seite: 'projekt', ordner: o, ansicht: 'planung' });
        break;
      case 'n':
      case 'N':
        // Neue Pendenz: Schnellerfassung in der Aufgabenliste
        if (!o) return;
        app.fokusSchnellPlanung = true;
        app.gehe({ seite: 'projekt', ordner: o, ansicht: 'planung', planTab: 'aufgaben' });
        break;
      case '?':
        app.gehe({ seite: 'hilfe' });
        break;
      default:
        return;
    }
    e.preventDefault();
  }
  const pd = $derived(app.aktivesProjekt);
</script>

<svelte:window onkeydown={kuerzel} />

{#if app.phase !== 'bereit'}
  <Start />
{:else}
  <a class="skip" href="#inhalt">Zum Inhalt springen</a>
  <div class="layout">
    <Header />
    <Sidebar />
    <main id="inhalt" class="inhalt" tabindex="-1">
      {#if r.seite === 'uebersicht'}
        <Gesamtuebersicht />
      {:else if r.seite === 'einstellungen'}
        <Einstellungen tab={r.tab ?? 'allgemein'} />
      {:else if r.seite === 'hilfe'}
        <Hilfe />
      {:else if r.seite === 'lieferanten'}
        <Lieferanten />
      {:else if r.seite === 'personen'}
        <Personen />
      {:else if r.seite === 'geplant'}
        <Platzhalter titel={r.modul} pfad={[KRUME_PROJEKTE, 'Geplant']} text="Dieses Modul ist geplant und wird in einer späteren Ausbaustufe umgesetzt." />
      {:else if r.seite === 'projekt'}
        {#if !pd}
          <Platzhalter titel="Projekt nicht gefunden" pfad={[KRUME_PROJEKTE]} text="Das Projekt existiert nicht (mehr) im Datenordner." />
        {:else if r.ansicht === 'baum'}
          <Strukturbaum {pd} elementId={r.element} />
        {:else if r.ansicht === 'cockpit'}
          <Cockpit {pd} />
        {:else if r.ansicht === 'planung'}
          <Planung {pd} tab={r.planTab} aufgabe={r.aufgabe} />
        {:else if r.ansicht === 'dokumente'}
          <Dokumente {pd} tab={r.dokTab} auswahl={r.auswahl} system={r.system} typ={r.typ} dok={r.dok} />
        {:else if r.ansicht === 'sitzungen'}
          <Sitzungen {pd} auswahl={r.auswahl} />
        {:else if r.ansicht === 'risiken'}
          <Risiken {pd} tab={r.risTab} auswahl={r.auswahl} />
        {:else if r.ansicht === 'protokoll'}
          {#key pd.ordner}<ProtokollAnsicht {pd} />{/key}
        {:else if r.ansicht === 'personal'}
          <!-- QA 3b B1: Monatswechsel setzt das Formular zurück (keine Buchung wandert unbemerkt in einen anderen Monat) -->
          {#key `${pd.ordner}|${r.monat ?? ''}`}<Personalkosten {pd} monat={r.monat} />{/key}
        {:else}
          {#if r.beleg}
            {#key `${r.beleg}|${r.bestellung ?? ''}|${r.element ?? ''}`}<BelegErfassen {pd} belegId={r.beleg} bestellungVorgabe={r.bestellung} elementVorgabe={r.element} />{/key}
          {:else}
            {#key pd.ordner}<Belege {pd} element={r.element} />{/key}
          {/if}
        {/if}
      {/if}
    </main>
  </div>
{/if}

<div class="meldungen" aria-live="polite">
  {#each app.meldungen as m (m.id)}
    <div class="meldung meldung-{m.art}" role={m.art === 'fehler' ? 'alert' : 'status'}>
      <Icon name={m.art === 'ok' ? 'check' : 'alert'} />
      <span>{m.text}</span>
      <button onclick={() => app.schliesseMeldung(m.id)} aria-label="Meldung schliessen"><Icon name="x" size={14} /></button>
    </div>
  {/each}
</div>

<Dialog offen={!!app.konflikt} titel="Datei wurde extern geändert" onschliessen={() => app.konflikt?.aufloesen('abbrechen')}>
  <p>
    Die Datei <code>{app.konflikt?.pfad}</code> wurde seit dem Laden ausserhalb des Projekt-Cockpits geändert (z. B. durch einen
    anderen Browser-Tab, OneDrive oder einen Editor).
  </p>
  <ul>
    <li><strong>Neu laden</strong>: externe Änderung übernehmen, Ihre letzte Änderung verwerfen.</li>
    <li><strong>Überschreiben</strong>: Ihre Änderung speichern, externe Änderung geht verloren (Kopie in .backup/).</li>
  </ul>
  {#snippet fuss()}
    <button class="btn" onclick={() => app.konflikt?.aufloesen('abbrechen')}>Abbrechen</button>
    <button class="btn" onclick={() => app.konflikt?.aufloesen('ueberschreiben')}>Überschreiben</button>
    <button class="btn btn-primary" onclick={() => app.konflikt?.aufloesen('neu-laden')}>Neu laden</button>
  {/snippet}
</Dialog>

<style>
  .layout {
    display: grid;
    grid-template-areas: 'kopf kopf' 'leiste inhalt';
    grid-template-columns: var(--w-sidebar) 1fr;
    grid-template-rows: var(--h-header) 1fr;
    height: 100vh;
  }
  .inhalt {
    grid-area: inhalt;
    overflow: auto;
    padding: var(--sp-6) var(--sp-8);
    min-width: 0;
  }
  .inhalt:focus {
    outline: none;
  }
  .skip {
    position: absolute;
    left: -9999px;
    top: 8px;
    z-index: 100;
    background: #fff;
    padding: var(--sp-2) var(--sp-3);
    border-radius: var(--r-md);
  }
  .skip:focus {
    left: 8px;
  }
  .meldungen {
    position: fixed;
    bottom: var(--sp-4);
    right: var(--sp-4);
    display: flex;
    flex-direction: column;
    gap: var(--sp-2);
    z-index: 200;
    max-width: 460px;
    /* Behälter lässt Klicks durch (verdeckte Panel-Knöpfe); nur die Meldungen selbst sind klickbar */
    pointer-events: none;
  }
  .meldung {
    pointer-events: auto;
    display: flex;
    gap: var(--sp-2);
    align-items: flex-start;
    padding: var(--sp-3);
    border-radius: var(--r-lg);
    background: #fff;
    border: 1px solid var(--c-border);
    border-left-width: 4px;
    box-shadow: var(--shadow-float);
    font-size: var(--fs-sm);
  }
  .meldung span {
    flex: 1;
  }
  .meldung button {
    border: 0;
    background: none;
    cursor: pointer;
    color: var(--c-text-muted);
  }
  .meldung-ok {
    border-left-color: var(--c-ok);
  }
  .meldung-ok :global(svg) {
    color: var(--c-ok-text);
  }
  .meldung-fehler {
    border-left-color: var(--c-danger);
  }
  .meldung-fehler > :global(svg) {
    color: var(--c-danger-text);
  }
  .meldung-info {
    border-left-color: var(--c-primary);
  }
  p,
  ul {
    margin: 0;
  }
  code {
    font-family: var(--mono);
  }
</style>
