<script lang="ts">
  // Startseite: Browser-Prüfung, Ordnerwahl, Bestätigung nach Neustart, Initialisierungsfrage.
  import Icon from '../components/Icon.svelte';
  import { app } from '../app.svelte';
</script>

<main class="start">
  <div class="karte box">
    <div class="logo" aria-hidden="true"><Icon name="tree" size={28} /></div>
    <h1>Projekt-Cockpit</h1>
    <p class="muted">Budget, Kostenstruktur und Belege – lokal in Ihrem eigenen Ordner.</p>

    {#if app.phase === 'pruefen'}
      <p>Wird gestartet …</p>
    {:else if app.phase === 'nicht-unterstuetzt'}
      <div class="banner banner-warn" role="alert">
        <Icon name="alert" size={20} />
        <div>
          <strong>Browser nicht unterstützt</strong>
          <p>{app.nichtUnterstuetztGrund}</p>
          <p class="hinweis">Ihre Daten werden nur lokal gespeichert. Dafür braucht es den Ordnerzugriff, den derzeit nur Chrome und Edge (Desktop) bieten.</p>
        </div>
      </div>
    {:else if app.phase === 'start'}
      <p>Wählen Sie einen <strong>lokalen Datenordner</strong>. Alle Projekte, Belege und PDFs werden ausschliesslich dort gespeichert – nichts wird hochgeladen.</p>
      <ul class="punkte">
        <li>Leerer Ordner → wird eingerichtet (config.json, Vorlagen, projekte/)</li>
        <li>Bestehender Datenordner → wird geöffnet</li>
        <li>Empfehlung: Ordner, der regelmässig gesichert wird (z. B. OneDrive)</li>
      </ul>
      <button class="btn btn-primary gross" onclick={() => app.ordnerWaehlen()}><Icon name="folder" /> Datenordner wählen …</button>
    {:else if app.phase === 'bestaetigen'}
      <p>Zuletzt verwendet: <strong>{app.ordnerName}</strong></p>
      <p class="hinweis">Der Browser verlangt nach einem Neustart eine Bestätigung für den Ordnerzugriff.</p>
      <div class="knoepfe">
        <button class="btn btn-primary gross" onclick={() => app.ordnerBestaetigen()}><Icon name="check" /> Ordner «{app.ordnerName}» öffnen</button>
        <button class="btn" onclick={() => app.ordnerWechseln()}>Anderen Ordner wählen</button>
      </div>
    {:else if app.phase === 'init-frage'}
      <div class="banner banner-warn" role="alert">
        <Icon name="alert" size={20} />
        <div>
          <strong>Der Ordner «{app.ordnerName}» enthält bereits Dateien, aber keinen Datenstand des Projekt-Cockpits.</strong>
          <p>Soll er eingerichtet werden? Bestehende Dateien bleiben unverändert; es werden config.json, lieferanten.json, vorlagen/ und projekte/ ergänzt.</p>
        </div>
      </div>
      <div class="knoepfe">
        <button class="btn btn-primary" onclick={() => app.ordnerInitialisieren()}>Ordner einrichten</button>
        <button class="btn" onclick={() => app.ordnerWechseln()}>Anderen Ordner wählen</button>
      </div>
    {:else if app.phase === 'fehler'}
      <div class="banner banner-fehler" role="alert">
        <Icon name="alert" size={20} />
        <div><strong>Daten konnten nicht geladen werden</strong><p>{app.fehlerText}</p></div>
      </div>
      <div class="knoepfe">
        <button class="btn btn-primary" onclick={() => app.neuLaden()}><Icon name="refresh" /> Erneut versuchen</button>
        <button class="btn" onclick={() => app.ordnerWechseln()}>Anderen Ordner wählen</button>
      </div>
    {/if}
    <p class="fusszeile hinweis">Keine Telemetrie · keine Server · Daten bleiben auf Ihrem Gerät</p>
  </div>
</main>

<style>
  .start {
    min-height: 100%;
    display: grid;
    place-items: center;
    padding: var(--sp-8);
    background: linear-gradient(var(--c-header) 0 180px, var(--c-bg) 180px);
  }
  .box {
    width: min(620px, 100%);
    padding: var(--sp-8);
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
    box-shadow: var(--shadow-float);
  }
  .logo {
    width: 48px;
    height: 48px;
    border-radius: var(--r-lg);
    background: var(--c-header);
    color: #fff;
    display: grid;
    place-items: center;
  }
  h1 {
    font-size: var(--fs-xl);
  }
  p {
    margin: 0;
  }
  .punkte {
    margin: 0;
    padding-left: var(--sp-5);
    color: var(--c-text-muted);
  }
  .knoepfe {
    display: flex;
    gap: var(--sp-2);
    flex-wrap: wrap;
  }
  .gross {
    height: 40px;
    padding: 0 var(--sp-5);
    align-self: flex-start;
  }
  .banner p {
    margin: 4px 0 0;
  }
  .fusszeile {
    margin-top: var(--sp-4);
    border-top: 1px solid var(--c-border);
    padding-top: var(--sp-3);
  }
</style>
