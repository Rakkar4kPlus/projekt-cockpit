<script lang="ts">
  // Projektübersicht: Kacheln je Projekt (Budget, Ist, Obligo, Rest, % Ausschöpfung, Status, Ampel).
  import Seitenkopf from '../components/Seitenkopf.svelte';
  import AmpelIcon from '../components/AmpelIcon.svelte';
  import Dialog from '../components/Dialog.svelte';
  import Icon from '../components/Icon.svelte';
  import { app, routeZuHash } from '../app.svelte';
  import { formatBetrag, formatQuote, STATUS_TEXT } from '../format';

  const kacheln = $derived(
    (app.stand?.projekte ?? []).map((pd) => {
      const wurzel = pd.projekt.elemente.find((e) => e.parentId === null);
      const k = wurzel ? app.kennzahlen(pd).get(wurzel.id) : undefined;
      return { pd, k };
    }),
  );
  const hatTestprojekt = $derived((app.stand?.projekte ?? []).some((p) => p.projekt.testdaten));

  let dlgOffen = $state(false);
  let nr = $state('');
  let bez = $state('');
  let beschr = $state('');
  let vorlageName = $state('');
  let fehler = $state('');
  let laeuft = $state(false);

  function oeffnen() {
    nr = '';
    bez = '';
    beschr = '';
    fehler = '';
    vorlageName = app.config?.standardVorlage ?? app.vorlagen()[0]?.name ?? '';
    dlgOffen = true;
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
</script>

<Seitenkopf pfad={['Cockpit', 'Übersicht']} titel="Projektübersicht">
  {#snippet aktionen()}
    {#if !hatTestprojekt}
      <button class="btn" onclick={() => app.testprojektAnlegen()}>Testprojekt laden</button>
    {/if}
    <button class="btn btn-primary" onclick={oeffnen}><Icon name="plus" /> Neues Projekt</button>
  {/snippet}
</Seitenkopf>

{#if kacheln.length === 0}
  <div class="karte leer">
    <h2>Noch keine Projekte</h2>
    <p class="muted">Legen Sie ein Projekt aus der Vorlage «Standard» an – oder laden Sie das Testprojekt mit fiktiven Daten, um das Tool kennenzulernen.</p>
    <div class="knoepfe">
      <button class="btn btn-primary" onclick={oeffnen}><Icon name="plus" /> Neues Projekt</button>
      <button class="btn" onclick={() => app.testprojektAnlegen()}>Testprojekt laden</button>
    </div>
  </div>
{:else}
  <ul class="kacheln">
    {#each kacheln as { pd, k } (pd.ordner)}
      <li class="karte kachel">
        <a class="kopf" href={routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'baum' })}>
          <span class="nr">{pd.projekt.projektNr}</span>
          <span class="bez">{pd.projekt.bezeichnung}</span>
        </a>
        <div class="pillen">
          <span class="pille pille-{pd.projekt.status}">{STATUS_TEXT[pd.projekt.status]}</span>
          {#if pd.projekt.testdaten}<span class="pille pille-test">Testdaten</span>{/if}
          {#if k}<AmpelIcon ampel={k.ampel} mitText />{/if}
        </div>
        {#if k}
          <dl class="werte">
            <dt>Budget</dt><dd class="num">{formatBetrag(k.budget)}</dd>
            <dt>Obligo</dt><dd class="num">{formatBetrag(k.obligo)}</dd>
            <dt>Ist</dt><dd class="num">{formatBetrag(k.ist)}</dd>
            <dt>Rest</dt><dd class="num" class:neg={k.rest < 0}>{formatBetrag(k.rest)}</dd>
          </dl>
          <div class="balken-zeile">
            <div class="balken" role="img" aria-label="Ausschöpfung {formatQuote(k)}">
              <div class="ist" style="width: {k.budget > 0 ? Math.min(100, (k.ist / k.budget) * 100) : 0}%"></div>
              <div class="obligo" style="width: {k.budget > 0 ? Math.max(0, Math.min(100 - (k.ist / k.budget) * 100, (k.obligo / k.budget) * 100)) : 0}%"></div>
            </div>
            <span class="num quote">{formatQuote(k)}</span>
          </div>
          <div class="legende hinweis"><span class="l-ist"></span>Ist <span class="l-obligo"></span>Obligo · Beträge CHF {app.config?.vergleichsbasis}</div>
        {/if}
      </li>
    {/each}
  </ul>
{/if}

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
  .leer {
    padding: var(--sp-8);
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
    max-width: 640px;
  }
  .leer p {
    margin: 0;
  }
  .knoepfe {
    display: flex;
    gap: var(--sp-2);
  }
  .kacheln {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
    gap: var(--sp-4);
  }
  .kachel {
    padding: var(--sp-4);
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
  }
  .kopf {
    display: flex;
    flex-direction: column;
    text-decoration: none;
    color: var(--c-text);
  }
  .kopf:hover .bez {
    text-decoration: underline;
  }
  .nr {
    font-size: var(--fs-sm);
    color: var(--c-text-muted);
    font-variant-numeric: tabular-nums;
  }
  .bez {
    font-weight: 700;
    font-size: var(--fs-md);
  }
  .pillen {
    display: flex;
    gap: var(--sp-2);
    align-items: center;
    flex-wrap: wrap;
  }
  .werte {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 2px var(--sp-4);
    margin: 0;
    font-size: var(--fs-table);
  }
  dt {
    color: var(--c-text-muted);
  }
  dd {
    margin: 0;
  }
  .balken-zeile {
    display: flex;
    align-items: center;
    gap: var(--sp-3);
  }
  .balken {
    flex: 1;
    height: 8px;
    border-radius: 4px;
    background: var(--c-surface-sunken);
    display: flex;
    overflow: hidden;
  }
  .ist {
    background: var(--c-primary);
  }
  .obligo {
    background: repeating-linear-gradient(45deg, #7fa3d6 0 3px, #b9cde9 3px 6px);
  }
  .quote {
    font-weight: 700;
    min-width: 60px;
  }
  .legende {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .l-ist,
  .l-obligo {
    width: 10px;
    height: 10px;
    border-radius: 2px;
    display: inline-block;
    background: var(--c-primary);
  }
  .l-obligo {
    background: repeating-linear-gradient(45deg, #7fa3d6 0 3px, #b9cde9 3px 6px);
    margin-left: 6px;
  }
  .formular {
    display: flex;
    flex-direction: column;
    gap: var(--sp-4);
  }
</style>
