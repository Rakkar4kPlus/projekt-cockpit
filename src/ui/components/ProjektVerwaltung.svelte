<script lang="ts">
  // Projektverwaltung (E1): Dialoge «Neues Projekt», «Projekte hinzufügen (ZIP)» (AB2) und «Projekt entfernen» (AC1).
  // Wird von der Seite «Projekte» über bind:this angesteuert.
  import Dialog from './Dialog.svelte';
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import type { ProjektZipPruefung } from '../../storage/zipcore';
  import type { ProjektDaten } from '../../storage/repository';

  let dlgOffen = $state(false);
  let nr = $state('');
  let bez = $state('');
  let beschr = $state('');
  let vorlageName = $state('');
  let fehler = $state('');
  let laeuft = $state(false);

  /** Dialog «Neues Projekt» öffnen */
  export function neu() {
    nr = '';
    bez = '';
    beschr = '';
    fehler = '';
    const alle = app.vorlagen();
    const std = app.config?.standardVorlage;
    vorlageName = (alle.some((v) => v.name === std) ? std : alle[0]?.name) ?? '';
    dlgOffen = true;
  }

  // AB2: Projekte aus ZIP hinzufügen (ergänzt, ersetzt nichts)
  let zipInput: HTMLInputElement | undefined = $state();
  let zipPruefung = $state<ProjektZipPruefung | null>(null);
  let zipFehler = $state('');
  let zipLaeuft = $state(false);
  const testOrdner = $derived(new Set((app.stand?.projekte ?? []).filter((p) => p.projekt.testdaten).map((p) => p.ordner.toLowerCase())));
  const zipNeu = $derived(zipPruefung ? zipPruefung.projekte.filter((x) => !x.hinderungsgrund).length : 0);

  async function zipGewaehlt(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    zipFehler = '';
    zipPruefung = null;
    try {
      zipPruefung = await app.projektZipPruefen(f);
    } catch (err) {
      zipFehler = (err as Error).message;
      zipPruefung = { projekte: [], fehler: [] };
    }
  }
  async function zipUebernehmen() {
    if (!zipPruefung) return;
    zipLaeuft = true;
    const ok = await app.projekteHinzufuegen(zipPruefung);
    zipLaeuft = false;
    if (ok) zipPruefung = null;
  }

  // AC1: Projekt entfernen – Sicherung in .backup/; echte Projekte mit Inhalt nur nach Eingabe der Nummer
  let entfernen = $state<ProjektDaten | null>(null);
  let bestaetigung = $state('');
  let entferntLaeuft = $state(false);
  const inhalt = $derived(
    entfernen
      ? {
          belege: entfernen.belege.belege.length,
          personal: entfernen.personal.buchungen.length,
          aufgaben: entfernen.planung.aufgaben.length,
          dokumente: entfernen.cq.dokumente.length + entfernen.cq.abweichungen.length,
          risiken: entfernen.risiken.risiken.length,
        }
      : null,
  );
  const mitInhalt = $derived(!!inhalt && Object.values(inhalt).some((n) => n > 0));
  const nummerNoetig = $derived(!!entfernen && !entfernen.projekt.testdaten && mitInhalt);
  /** Dialog «Projekt entfernen» öffnen */
  export function entfernenOeffnen(pd: ProjektDaten) {
    entfernen = pd;
    bestaetigung = '';
  }
  async function entfernenAusfuehren() {
    if (!entfernen) return;
    if (nummerNoetig && bestaetigung.trim() !== entfernen.projekt.projektNr) return;
    entferntLaeuft = true;
    const ok = await app.projektEntfernen(entfernen.ordner);
    entferntLaeuft = false;
    if (ok) entfernen = null;
  }

  async function anlegen(e: SubmitEvent) {
    e.preventDefault();
    fehler = '';
    if (!nr.trim()) return void (fehler = 'Projektnummer ist Pflicht');
    if (!bez.trim()) return void (fehler = 'Bezeichnung ist Pflicht');
    const v = app.vorlagen().find((x) => x.name === vorlageName) ?? app.vorlagen()[0]!;
    laeuft = true;
    const ok = await app.projektAnlegen({ projektNr: nr, bezeichnung: bez, beschreibung: beschr }, v);
    laeuft = false;
    if (ok) dlgOffen = false;
  }
  /** Dateiauswahl «Projekte hinzufügen (ZIP)» öffnen */
  export function zipWaehlen() {
    zipInput?.click();
  }
</script>

<input bind:this={zipInput} type="file" accept=".zip,application/zip" hidden onchange={zipGewaehlt} />

<Dialog offen={zipPruefung !== null} titel="Projekte hinzufügen" onschliessen={() => (zipPruefung = null)} breite={620}>
  {#if zipFehler}
    <p class="fehlertext" role="alert">{zipFehler}</p>
  {:else if zipPruefung}
    <p class="hinweis">Die Projekte werden zum Datenordner hinzugefügt. Bestehende Projekte und alle übrigen Daten bleiben unverändert.</p>
    <ul class="zip-liste">
      {#each zipPruefung.projekte as x (x.ordner)}
        <li class:gesperrt={!!x.hinderungsgrund}>
          <Icon name={x.hinderungsgrund ? 'x' : 'check'} />
          <span><strong>{x.projektNr}</strong> {x.bezeichnung}{#if x.hinderungsgrund}<br /><span class="hinweis">nicht hinzugefügt: {x.hinderungsgrund}{#if testOrdner.has(x.ordner.toLowerCase())}&nbsp;– dort liegt das Testprojekt (alte Nummer). Testprojekt in der Liste mit dem Papierkorb entfernen und das ZIP erneut hinzufügen.{/if}</span>{/if}</span>
        </li>
      {/each}
    </ul>
    {#if zipPruefung.fehler.length}
      <details><summary>{zipPruefung.fehler.length} Hinweis{zipPruefung.fehler.length === 1 ? '' : 'e'}</summary><ul>{#each zipPruefung.fehler as f (f)}<li>{f}</li>{/each}</ul></details>
    {/if}
  {/if}
  {#snippet fuss()}
    <button class="btn" type="button" onclick={() => (zipPruefung = null)}>Abbrechen</button>
    <button class="btn btn-primary" type="button" disabled={zipLaeuft || zipNeu === 0} onclick={zipUebernehmen}>{zipNeu === 1 ? '1 Projekt' : `${zipNeu} Projekte`} hinzufügen</button>
  {/snippet}
</Dialog>

<Dialog offen={entfernen !== null} titel="Projekt entfernen" onschliessen={() => (entfernen = null)}>
  {#if entfernen && inhalt}
    <p><strong>{entfernen.projekt.projektNr}</strong> {entfernen.projekt.bezeichnung}{#if entfernen.projekt.testdaten}&nbsp;<span class="pille pille-test">Testdaten</span>{/if}</p>
    {#if mitInhalt}
      <p>Enthält: {inhalt.belege} Belege · {inhalt.personal} Personalbuchungen · {inhalt.aufgaben} Aufgaben · {inhalt.dokumente} Dokumente/Abweichungen · {inhalt.risiken} Risiken.</p>
    {:else}
      <p class="muted">Das Projekt enthält noch keine Buchungen, Aufgaben, Dokumente oder Risiken.</p>
    {/if}
    <p class="hinweis">Der Projektordner wird aus dem Datenordner entfernt. Vorher legt die App eine Sicherung als ZIP in <code>.backup/</code> ab; über «Projekte hinzufügen (ZIP)» lässt sich das Projekt wieder einlesen.</p>
    {#if nummerNoetig}
      <div class="feld">
        <label for="ent-nr">Zur Bestätigung Projektnummer eingeben: <strong>{entfernen.projekt.projektNr}</strong></label>
        <input id="ent-nr" bind:value={bestaetigung} autocomplete="off" />
      </div>
    {/if}
  {/if}
  {#snippet fuss()}
    <button class="btn" type="button" onclick={() => (entfernen = null)}>Abbrechen</button>
    <button class="btn btn-danger" type="button" disabled={entferntLaeuft || (nummerNoetig && bestaetigung.trim() !== entfernen?.projekt.projektNr)} onclick={entfernenAusfuehren}><Icon name="trash" /> Projekt entfernen</button>
  {/snippet}
</Dialog>

<Dialog offen={dlgOffen} titel="Neues Projekt" onschliessen={() => (dlgOffen = false)}>
  <form id="neu-form" onsubmit={anlegen} class="formular">
    <div class="feld">
      <label for="np-nr">Projektnummer *</label>
      <input id="np-nr" bind:value={nr} placeholder="z. B. I.12578" autocomplete="off" />
    </div>
    <div class="feld">
      <label for="np-bez">Bezeichnung *</label>
      <input id="np-bez" bind:value={bez} placeholder="z. B. Kapazitätserweiterung" />
    </div>
    <div class="feld">
      <label for="np-vorlage">Vorlage Kostenstruktur</label>
      <select id="np-vorlage" bind:value={vorlageName}>
        {#each app.vorlagen() as v (v.name)}<option value={v.name}>{v.name}{v.beschreibung ? ` – ${v.beschreibung}` : ''}</option>{/each}
      </select>
      <span class="hinweis">Die Nummern werden aus Projektnummer + Vorlage vorgeschlagen und sind danach frei änderbar.</span>
    </div>
    <div class="feld">
      <label for="np-beschr">Beschreibung</label>
      <textarea id="np-beschr" rows="2" bind:value={beschr}></textarea>
    </div>
    {#if fehler}<p class="fehlertext" role="alert">{fehler}</p>{/if}
  </form>
  {#snippet fuss()}
    <button class="btn" type="button" onclick={() => (dlgOffen = false)}>Abbrechen</button>
    <button class="btn btn-primary" type="submit" form="neu-form" disabled={laeuft}>Projekt anlegen</button>
  {/snippet}
</Dialog>

<style>
</style>
