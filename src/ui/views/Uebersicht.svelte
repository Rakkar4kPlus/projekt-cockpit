<script lang="ts">
  // Projekte (K1): Tabelle je Projekt (Budget, Obligo, Ist, Rest, Ausschöpfung, Status) mit Totalzeile; Klick öffnet das Cockpit.
  import Seitenkopf from '../components/Seitenkopf.svelte';
  import AmpelIcon from '../components/AmpelIcon.svelte';
  import Dialog from '../components/Dialog.svelte';
  import Icon from '../components/Icon.svelte';
  import { app, routeZuHash } from '../app.svelte';
  import { formatBetrag, formatQuote, STATUS_TEXT } from '../format';
  import { baueIndex, effektiverStatus } from '../../domain/struktur';

  const kacheln = $derived(
    (app.stand?.projekte ?? []).map((pd) => {
      const wurzel = pd.projekt.elemente.find((e) => e.parentId === null);
      const k = wurzel ? app.kennzahlen(pd).get(wurzel.id) : undefined;
      // QA B7: Status der Projektwurzel (im Detail-Panel pflegbar), nicht das nie bearbeitete projekt.status
      const st = wurzel ? effektiverStatus(baueIndex(pd.projekt.elemente), wurzel.id) : pd.projekt.status;
      return { pd, k, st };
    }),
  );
  const total = $derived(
    kacheln.reduce(
      (t, { k }) => (k ? { budget: t.budget + k.budget, obligo: t.obligo + k.obligo, ist: t.ist + k.ist, rest: t.rest + k.rest } : t),
      { budget: 0, obligo: 0, ist: 0, rest: 0 },
    ),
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
    const alle = app.vorlagen();
    const std = app.config?.standardVorlage;
    vorlageName = (alle.some((v) => v.name === std) ? std : alle[0]?.name) ?? '';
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

<Seitenkopf pfad={[]} titel="Projekte">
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
  <div class="karte">
    <table class="daten projekte">
      <thead>
        <tr>
          <th>Projekt</th>
          <th>Status</th>
          <th class="num">Budget</th>
          <th class="num">Obligo</th>
          <th class="num">Ist</th>
          <th class="num">Rest</th>
          <th class="quote-th">Ausschöpfung</th>
        </tr>
      </thead>
      <tbody>
        {#each kacheln as { pd, k, st } (pd.ordner)}
          <tr>
            <td>
              <a class="projekt" href={routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'cockpit' })}>
                <span class="nr">{pd.projekt.projektNr}</span>
                <span class="bez">{pd.projekt.bezeichnung}</span>
              </a>
              {#if pd.projekt.testdaten}<span class="pille pille-test">Testdaten</span>{/if}
            </td>
            <td><span class="pille pille-{st}">{STATUS_TEXT[st]}</span></td>
            {#if k}
              <td class="num">{formatBetrag(k.budget)}</td>
              <td class="num">{formatBetrag(k.obligo)}</td>
              <td class="num">{formatBetrag(k.ist)}</td>
              <td class="num" class:neg={k.rest < 0}>{formatBetrag(k.rest)}</td>
              <td>
                <div class="balken-zeile">
                  <div class="balken" role="img" aria-label="Ausschöpfung {formatQuote(k)}">
                    <div class="ist" style="width: {k.budget > 0 ? Math.min(100, Math.max(0, (k.ist / k.budget) * 100)) : 0}%"></div>
                    <div class="obligo" style="width: {k.budget > 0 ? Math.max(0, Math.min(100 - Math.max(0, (k.ist / k.budget) * 100), (k.obligo / k.budget) * 100)) : 0}%"></div>
                  </div>
                  <span class="num quote">{formatQuote(k)}</span>
                  <AmpelIcon ampel={k.ampel} />
                  {#if k.roteBlaetter > 0}<span class="rot hinweis" title="Elemente über Budget">{k.roteBlaetter} rot</span>{/if}
                </div>
              </td>
            {:else}
              <td colspan="5" class="muted">keine Struktur</td>
            {/if}
          </tr>
        {/each}
      </tbody>
      {#if kacheln.length > 1}
        <tfoot>
          <tr>
            <th scope="row" colspan="2">Total {kacheln.length} Projekte</th>
            <td class="num">{formatBetrag(total.budget)}</td>
            <td class="num">{formatBetrag(total.obligo)}</td>
            <td class="num">{formatBetrag(total.ist)}</td>
            <td class="num" class:neg={total.rest < 0}>{formatBetrag(total.rest)}</td>
            <td></td>
          </tr>
        </tfoot>
      {/if}
    </table>
    <div class="legende hinweis"><span class="l-ist"></span>Ist <span class="l-obligo"></span>Obligo · Beträge CHF {app.config?.vergleichsbasis}</div>
  </div>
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
  .projekte td {
    vertical-align: middle;
  }
  .projekt {
    display: inline-flex;
    flex-direction: column;
    text-decoration: none;
    color: var(--c-text);
    margin-right: var(--sp-2);
  }
  .projekt:hover .bez {
    text-decoration: underline;
  }
  .nr {
    font-size: var(--fs-sm);
    color: var(--c-text-muted);
    font-variant-numeric: tabular-nums;
  }
  .bez {
    font-weight: 700;
  }
  .quote-th {
    width: 280px;
  }
  tfoot th,
  tfoot td {
    font-weight: 700;
    border-top: 2px solid var(--c-border);
  }
  tfoot th {
    text-align: left;
  }
  .neg,
  .rot {
    color: var(--c-danger-text);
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
    padding: var(--sp-2) var(--sp-3);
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
