<script lang="ts">
  // Abweichungen über alle Dokumente (06-dokumente.md §5 A4): Filter Klasse/Status/System, sortiert nach Fälligkeit.
  import Icon from '../components/Icon.svelte';
  import { app } from '../app.svelte';
  import type { ProjektDaten } from '../../storage/repository';
  import { formatDatum, heuteIso } from '../../domain/money';
  import { dokumentName, sortiereSysteme } from '../../domain/dokumente';
  import { ABW_KLASSEN, ABW_STATUS, ABW_STATUS_TEXT, KLASSE_TEXT, abwVerzugTage, istOffen, sortiereAbweichungen } from '../../domain/abweichungen';
  import type { AbwKlasse, AbwStatus } from '../../domain/types';

  let { pd, gewaehlt, onoeffne, onneu }: { pd: ProjektDaten; gewaehlt?: string; onoeffne: (id: string) => void; onneu: () => void } = $props();

  const heute = $derived(heuteIso(app.jetzt));
  const vorlage = $derived(app.dokVorlageFuer(pd));
  const personNach = $derived(new Map((app.stand?.personen.personen ?? []).map((p) => [p.id, p])));
  const dokNach = $derived(new Map(pd.cq.dokumente.map((d) => [d.id, d])));
  const systeme = $derived(sortiereSysteme(pd.cq.systeme));

  let fKlasse = $state<'' | AbwKlasse>('');
  let fStatus = $state<'' | 'offen' | AbwStatus>('offen');
  let fSystem = $state('');
  let fVerzug = $state(false);
  let fText = $state('');
  const filterAktiv = $derived(!!(fKlasse || fStatus !== 'offen' || fSystem || fVerzug || fText));
  function filterLeeren() {
    fKlasse = '';
    fStatus = 'offen';
    fSystem = fText = '';
    fVerzug = false;
  }

  const zeilen = $derived.by(() => {
    const q = fText.trim().toLowerCase();
    return sortiereAbweichungen(pd.cq.abweichungen)
      .map((a) => {
        const d = dokNach.get(a.dokumentId);
        return { a, d, dokName: d ? dokumentName(d, vorlage, pd.cq.systeme) : '(Dokument fehlt)', verzug: abwVerzugTage(a, heute) };
      })
      .filter((z) => {
        if (fKlasse && z.a.klasse !== fKlasse) return false;
        if (fStatus === 'offen' ? !istOffen(z.a) : fStatus && z.a.status !== fStatus) return false;
        if (fSystem && (fSystem === 'projekt' ? z.d?.systemId !== null : z.d?.systemId !== fSystem)) return false;
        if (fVerzug && !z.verzug) return false;
        if (q && !`${z.a.nr} ${z.a.titel} ${z.a.pruefpunkt ?? ''} ${z.dokName} ${z.a.qualityRecord ?? ''} ${z.a.notiz ?? ''}`.toLowerCase().includes(q)) return false;
        return true;
      });
  });
</script>

<div class="karte filter" role="search" aria-label="Filter Abweichungen">
  <div class="feld"><label for="af-klasse">Klasse</label>
    <select id="af-klasse" bind:value={fKlasse}>
      <option value="">Alle</option>
      {#each ABW_KLASSEN as k (k)}<option value={k}>{KLASSE_TEXT[k]}</option>{/each}
    </select>
  </div>
  <div class="feld"><label for="af-status">Status</label>
    <select id="af-status" bind:value={fStatus}>
      <option value="">Alle</option>
      <option value="offen">nicht geschlossen</option>
      {#each ABW_STATUS as s (s)}<option value={s}>{ABW_STATUS_TEXT[s]}</option>{/each}
    </select>
  </div>
  <div class="feld"><label for="af-sys">System</label>
    <select id="af-sys" bind:value={fSystem}>
      <option value="">Alle</option>
      <option value="projekt">Projekt (projektweit)</option>
      {#each systeme as s (s.id)}<option value={s.id}>{s.nr} {s.name}</option>{/each}
    </select>
  </div>
  <label class="check"><input type="checkbox" bind:checked={fVerzug} /> nur überfällig</label>
  <div class="feld text"><label for="af-text">Text</label><input id="af-text" type="search" bind:value={fText} placeholder="Nr., Prüfpunkt, Dokument …" /></div>
  {#if filterAktiv}<button class="btn btn-sm" onclick={filterLeeren}><Icon name="x" size={12} /> Zurücksetzen</button>{/if}
  <span class="hinweis anzahl">{zeilen.length} von {pd.cq.abweichungen.length}</span>
</div>

<div class="karte tabelle">
  <table class="daten">
    <thead>
      <tr>
        <th>Nr.</th>
        <th>Beschreibung</th>
        <th>Dokument · Prüfpunkt</th>
        <th>Klasse</th>
        <th>Status</th>
        <th>Retest</th>
        <th><abbr title="Verantwortlich">Verantw.</abbr></th>
        <th aria-sort="ascending">Fällig</th>
        <th>Pendenz</th>
      </tr>
    </thead>
    <tbody>
      {#each zeilen as z (z.a.id)}
        {@const p = z.a.verantwortlich ? personNach.get(z.a.verantwortlich) : undefined}
        {@const pz = z.a.pendenzId ? pd.planung.aufgaben.find((x) => x.id === z.a.pendenzId) : undefined}
        <tr class:gewaehlt={z.a.id === gewaehlt} class:erledigt={!istOffen(z.a)} onclick={() => onoeffne(z.a.id)}>
          <td class="mono nr"><button class="zeilenlink" data-zeile={z.a.id} onclick={(e) => { e.stopPropagation(); onoeffne(z.a.id); }}>{z.a.nr}</button></td>
          <td>{z.a.titel}</td>
          <td><span class="mono">{z.dokName}</span>{#if z.a.pruefpunkt}<span class="muted klein">&nbsp;· PP {z.a.pruefpunkt}</span>{/if}</td>
          <td><span class="klasse k-{z.a.klasse}">{#if z.a.klasse !== 'minor'}<Icon name="alert" size={12} /> {/if}{KLASSE_TEXT[z.a.klasse]}</span></td>
          <td>{ABW_STATUS_TEXT[z.a.status]}</td>
          <td>{#if !z.a.retest}<span class="muted">–</span>{:else if z.a.retestErledigtAm}✔ {formatDatum(z.a.retestErledigtAm)}{:else}<span class="warn-text">nötig</span>{/if}</td>
          <td>{#if p}<span class="kuerzel" title={p.name}>{p.kuerzel}</span>{:else}<span class="muted">–</span>{/if}</td>
          <td class="faellig" class:rot={z.verzug > 0}>
            {#if z.a.faelligAm}{#if z.verzug}<Icon name="alert" size={13} /> {/if}{formatDatum(z.a.faelligAm)}{#if z.verzug}<span>&nbsp;· überfällig {z.verzug} Tg.</span>{/if}{:else}<span class="muted">–</span>{/if}
          </td>
          <td>{#if pz}<span class="mono klein">{pz.nr}</span>{:else}<span class="muted">–</span>{/if}</td>
        </tr>
      {:else}
        <tr><td colspan="9" class="muted leer">
          {#if pd.cq.abweichungen.length}Keine Abweichungen für diesen Filter.
          {:else}Noch keine Abweichungen. <button class="btn btn-sm" onclick={onneu}><Icon name="plus" size={12} /> Abweichung erfassen</button>{/if}
        </td></tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .filter {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-2) var(--sp-3);
    align-items: flex-end;
    padding: var(--sp-3) var(--sp-4);
    margin-bottom: var(--sp-3);
  }
  .filter .feld select {
    min-width: 130px;
  }
  .text input {
    width: 180px;
  }
  .check {
    display: flex;
    gap: 6px;
    align-items: center;
    height: 32px;
  }
  .anzahl {
    margin-left: auto;
  }
  .tabelle {
    overflow-x: auto;
    position: relative;
  }
  tbody tr {
    cursor: pointer;
  }
  tr.gewaehlt {
    background: var(--c-primary-soft);
  }
  tr.erledigt td {
    color: var(--c-text-muted);
  }
  .zeilenlink {
    border: 0;
    background: none;
    padding: 0;
    font: inherit;
    color: var(--c-primary);
    cursor: pointer;
    text-align: left;
  }
  .klein {
    font-size: var(--fs-xs);
  }
  .kuerzel {
    font-family: var(--mono);
    font-size: var(--fs-xs);
  }
  .faellig {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .rot {
    color: var(--c-danger-text);
    font-weight: 600;
  }
  .warn-text {
    color: var(--c-warn-text);
    font-weight: 600;
  }
  .klasse {
    white-space: nowrap;
    font-weight: 600;
  }
  .klasse :global(svg),
  .faellig :global(svg) {
    margin-right: 3px;
    vertical-align: -2px;
  }
  .k-major {
    color: var(--c-warn-text);
  }
  .k-kritisch {
    color: var(--c-danger-text);
  }
  .leer {
    padding: var(--sp-4);
  }
</style>
