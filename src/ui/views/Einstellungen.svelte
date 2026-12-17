<script lang="ts">
  // Einstellungen: Datenordner, ZIP-Export/-Import, Benutzerkürzel, Vergleichsbasis, Ampel, MWST-Sätze.
  import { KRUME_PROJEKTE } from '../navigation';
  import Seitenkopf from '../components/Seitenkopf.svelte';
  import Icon from '../components/Icon.svelte';
  import Dialog from '../components/Dialog.svelte';
  import Vorlagen from './Vorlagen.svelte';
  import FeiertageEinstellung from '../components/FeiertageEinstellung.svelte';
  import SitzungsArtenEinstellung from '../components/SitzungsArtenEinstellung.svelte';
  import { app, routeZuHash, type EinstellungenTab } from '../app.svelte';
  import type { ZipPruefung } from '../../storage/zipcore';
  import { formatProzentBp, parseProzentBp, formatDatum } from '../../domain/money';
  import type { Config, MwstSatz } from '../../domain/types';

  let { tab }: { tab: EinstellungenTab } = $props();
  const REGISTER: { id: EinstellungenTab; text: string }[] = [
    { id: 'allgemein', text: 'Allgemein' },
    { id: 'vorlagen', text: 'Vorlagen' },
    { id: 'datenordner', text: 'Datenordner & Sicherung' },
  ];

  const c = $derived(app.config!);

  let kuerzel = $state('');
  let basis = $state<Config['vergleichsbasis']>('netto');
  let orange = $state('');
  let rot = $state('');
  let saetze = $state<{ code: string; bezeichnung: string; satz: string; standard: boolean }[]>([]);
  let fehler = $state('');

  function zuruecksetzen() {
    kuerzel = c.benutzerKuerzel ?? '';
    basis = c.vergleichsbasis;
    orange = formatProzentBp(c.ampel.orangeAbBp, 2).replace(/\s*%$/, '').replace(' ', '');
    rot = formatProzentBp(c.ampel.rotUeberBp, 2).replace(/\s*%$/, '').replace(' ', '');
    saetze = c.mwstSaetze.map((s) => ({
      code: s.code,
      bezeichnung: s.bezeichnung,
      satz: formatProzentBp(s.satzBp, 2).replace(/\s*%$/, '').replace(' ', ''),
      standard: !!s.standard,
    }));
    fehler = '';
  }
  $effect(() => {
    void app.config;
    zuruecksetzen();
  });

  async function speichern(e: SubmitEvent) {
    e.preventDefault();
    fehler = '';
    const o = parseProzentBp(orange);
    const r = parseProzentBp(rot);
    if (o === null || r === null) return void (fehler = 'Ampel-Schwellen: ungültige Prozentwerte');
    if (o > r) return void (fehler = 'Schwelle orange muss ≤ Schwelle rot sein');
    const ms: MwstSatz[] = [];
    for (const s of saetze) {
      const bp = parseProzentBp(s.satz);
      if (bp === null || bp > 10000) return void (fehler = `MWST-Satz «${s.bezeichnung}»: ungültig`);
      if (!s.code.trim() || !s.bezeichnung.trim()) return void (fehler = 'MWST: Code und Bezeichnung sind Pflicht');
      ms.push({ code: s.code.trim(), bezeichnung: s.bezeichnung.trim(), satzBp: bp, ...(s.standard ? { standard: true } : {}) });
    }
    if (!ms.length) return void (fehler = 'Mindestens ein MWST-Satz nötig');
    await app.speichereConfig({ ...c, benutzerKuerzel: kuerzel.trim().toUpperCase(), vergleichsbasis: basis, ampel: { orangeAbBp: o, rotUeberBp: r }, mwstSaetze: ms });
  }

  function standardSetzen(i: number) {
    saetze = saetze.map((s, j) => ({ ...s, standard: i === j }));
  }

  // ---- ZIP-Import
  let pruefung = $state<ZipPruefung | null>(null);
  let importFehler = $state('');
  let dateiInput: HTMLInputElement | undefined = $state();

  async function zipGewaehlt(e: Event) {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    importFehler = '';
    pruefung = null;
    if (!f) return;
    try {
      pruefung = await app.zipPruefen(f);
    } catch (err) {
      importFehler = (err as Error).message;
    }
    if (dateiInput) dateiInput.value = '';
  }

  const vorschau = $derived.by(() => {
    if (!pruefung) return null;
    const projekte = [...pruefung.dateien.keys()].filter((p) => /^projekte\/[^/]+\/projekt\.json$/.test(p)).length;
    const pdfs = [...pruefung.dateien.keys()].filter((p) => p.toLowerCase().endsWith('.pdf')).length;
    return { projekte, pdfs, dateien: pruefung.dateien.size };
  });

  async function importieren() {
    if (!pruefung) return;
    const p = pruefung;
    pruefung = null;
    await app.zipImport(p);
  }
</script>

<Seitenkopf pfad={[KRUME_PROJEKTE]} titel="Einstellungen" />

<nav class="register" aria-label="Einstellungen">
  {#each REGISTER as t (t.id)}
    <a href={routeZuHash({ seite: 'einstellungen', tab: t.id })} class:aktiv={t.id === tab} aria-current={t.id === tab ? 'page' : undefined}>{t.text}</a>
  {/each}
</nav>

{#if tab === 'vorlagen'}
  <Vorlagen />
{:else if tab === 'datenordner'}
<div class="raster">
  <section class="karte">
    <div class="karte-kopf"><h2>Datenordner</h2></div>
    <div class="karte-inhalt stapel">
      <div class="ordner"><Icon name="folder" size={20} /> <strong>{app.ordnerName}</strong></div>
      <p class="hinweis">Alle Daten liegen ausschliesslich in diesem lokalen Ordner. Vor jedem Überschreiben wird die bisherige Datei nach <code>.backup/</code> kopiert.</p>
      <div class="knoepfe">
        <button class="btn" onclick={() => app.neuLaden()}><Icon name="refresh" /> Neu laden</button>
        <button class="btn" onclick={() => app.ordnerWechseln()}>Anderen Ordner wählen</button>
      </div>
    </div>
  </section>

  <section class="karte">
    <div class="karte-kopf"><h2>Sicherung (ZIP)</h2></div>
    <div class="karte-inhalt stapel">
      <p class="hinweis">Export: kompletter Datenstand inkl. PDFs mit Prüfsummen (manifest.json). Import: ersetzt den Ordnerinhalt; vorher wird automatisch ein Sicherungs-ZIP in <code>.backup/</code> abgelegt.</p>
      <div class="knoepfe">
        <button class="btn btn-primary" onclick={() => app.zipExport()}><Icon name="download" /> ZIP exportieren</button>
        <label class="btn">
          <Icon name="upload" /> ZIP importieren …
          <input bind:this={dateiInput} type="file" accept=".zip,application/zip" class="sr-only" onchange={zipGewaehlt} />
        </label>
      </div>
      {#if importFehler}<p class="fehlertext" role="alert">{importFehler}</p>{/if}
    </div>
  </section>
</div>
{:else}
<div class="raster">
  <form class="karte breit" onsubmit={speichern}>
    <div class="karte-kopf">
      <h2>Berechnung & Anzeige</h2>
      <div class="knoepfe">
        <button type="button" class="btn btn-sm" onclick={zuruecksetzen}>Zurücksetzen</button>
        <button type="submit" class="btn btn-primary btn-sm">Speichern</button>
      </div>
    </div>
    <div class="karte-inhalt felder">
      <div class="feld">
        <label for="e-kuerzel">Benutzerkürzel</label>
        <input id="e-kuerzel" bind:value={kuerzel} maxlength="4" placeholder="z. B. NF" />
        <span class="hinweis">Kopfzeile und Änderungsprotokoll</span>
      </div>
      <fieldset class="feld">
        <legend class="label">Vergleichsbasis Budget ↔ Kosten</legend>
        <label class="radio"><input type="radio" bind:group={basis} value="netto" /> netto (exkl. MWST)</label>
        <label class="radio"><input type="radio" bind:group={basis} value="brutto" /> brutto (inkl. MWST)</label>
        <span class="hinweis">Das Budget gilt in der gewählten Basis.</span>
      </fieldset>
      <div class="feld">
        <label for="e-orange">Ampel orange ab (%)</label>
        <input id="e-orange" class="num" bind:value={orange} inputmode="decimal" />
      </div>
      <div class="feld">
        <label for="e-rot">Ampel rot über (%)</label>
        <input id="e-rot" class="num" bind:value={rot} inputmode="decimal" />
        <span class="hinweis">grün &lt; orange ≤ … ≤ rot &lt; rot</span>
      </div>
    </div>
    <div class="karte-inhalt">
      <h3 class="label">MWST-Sätze</h3>
      <table class="daten mwst">
        <thead><tr><th>Code</th><th>Bezeichnung</th><th class="num">Satz %</th><th>Standard</th><th></th></tr></thead>
        <tbody>
          {#each saetze as s, i (i)}
            <tr>
              <td><input bind:value={s.code} aria-label="Code" size="3" /></td>
              <td><input bind:value={s.bezeichnung} aria-label="Bezeichnung" /></td>
              <td><input class="num" bind:value={s.satz} aria-label="Satz in Prozent" size="6" /></td>
              <td><input type="radio" name="mwst-standard" checked={s.standard} onchange={() => standardSetzen(i)} aria-label="Standardsatz" /></td>
              <td><button type="button" class="btn btn-sm" onclick={() => (saetze = saetze.filter((_, j) => j !== i))} aria-label="Satz entfernen"><Icon name="x" size={12} /></button></td>
            </tr>
          {/each}
        </tbody>
      </table>
      <button type="button" class="btn btn-sm hinzu" onclick={() => (saetze = [...saetze, { code: '', bezeichnung: '', satz: '0.00', standard: false }])}><Icon name="plus" size={12} /> Satz hinzufügen</button>
      {#if fehler}<p class="fehlertext" role="alert">{fehler}</p>{/if}
    </div>
  </form>
  <FeiertageEinstellung />
  <SitzungsArtenEinstellung />
</div>
{/if}

<Dialog offen={!!pruefung} titel="ZIP importieren" onschliessen={() => (pruefung = null)}>
  {#if pruefung && vorschau}
    <dl class="vorschau">
      <dt>Exportiert</dt><dd>{formatDatum(pruefung.manifest.exportiert.slice(0, 10))} {pruefung.manifest.exportiert.slice(11, 16)}</dd>
      <dt>App-Version</dt><dd>{pruefung.manifest.appVersion}</dd>
      <dt>Projekte</dt><dd>{vorschau.projekte}</dd>
      <dt>PDF-Dokumente</dt><dd>{vorschau.pdfs}</dd>
      <dt>Dateien total</dt><dd>{vorschau.dateien}</dd>
    </dl>
    {#if pruefung.fehler.length}
      <div class="banner banner-fehler" role="alert"><Icon name="alert" /><div><strong>Prüfung fehlgeschlagen – Import nicht möglich</strong><ul>{#each pruefung.fehler as f}<li>{f}</li>{/each}</ul></div></div>
    {:else}
      <div class="banner banner-warn"><Icon name="alert" /><div>Prüfsummen ok. Der aktuelle Inhalt von «{app.ordnerName}» wird <strong>ersetzt</strong>. Vorher wird automatisch eine Sicherung in <code>.backup/</code> erstellt. Tab während des Imports nicht schliessen; bei Abbruch die Sicherung <code>.backup/vor-import-….zip</code> erneut importieren.</div></div>
    {/if}
  {/if}
  {#snippet fuss()}
    <button class="btn" onclick={() => (pruefung = null)}>Abbrechen</button>
    <button class="btn btn-primary" onclick={importieren} disabled={!!pruefung?.fehler.length}>Ersetzen und importieren</button>
  {/snippet}
</Dialog>

<style>
  .register {
    display: flex;
    gap: var(--sp-1);
    border-bottom: 1px solid var(--c-border);
    margin: calc(-1 * var(--sp-2)) 0 var(--sp-5);
  }
  .register a {
    padding: var(--sp-2) var(--sp-3);
    color: var(--c-text-muted);
    text-decoration: none;
    font-weight: 600;
    border-bottom: 3px solid transparent;
    margin-bottom: -1px;
  }
  .register a:hover {
    color: var(--c-text);
  }
  .register a.aktiv {
    color: var(--c-primary);
    border-bottom-color: var(--c-primary);
  }
  .raster {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(420px, 1fr));
    gap: var(--sp-4);
    align-items: start;
  }
  .breit {
    grid-column: 1 / -1;
  }
  .stapel {
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
  }
  .stapel p {
    margin: 0;
  }
  .ordner {
    display: flex;
    gap: var(--sp-2);
    align-items: center;
  }
  .knoepfe {
    display: flex;
    gap: var(--sp-2);
    flex-wrap: wrap;
  }
  .felder {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: var(--sp-4);
  }
  fieldset {
    border: 0;
    margin: 0;
    padding: 0;
  }
  .label {
    font-size: var(--fs-sm);
    color: var(--c-text-muted);
    font-weight: 600;
    padding: 0;
    margin-bottom: var(--sp-1);
  }
  .radio {
    display: flex;
    gap: var(--sp-2);
    align-items: center;
  }
  .mwst {
    max-width: 640px;
  }
  .mwst input {
    height: 28px;
  }
  .hinzu {
    margin-top: var(--sp-2);
  }
  .vorschau {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 4px var(--sp-4);
    margin: 0;
  }
  .vorschau dd {
    margin: 0;
  }
  code {
    font-family: var(--mono);
    font-size: var(--fs-sm);
  }
</style>
