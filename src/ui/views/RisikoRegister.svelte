<script lang="ts">
  // Risikoregister (07-risiken.md §5): Filter Kategorie/Stufe/Status/Verantwortlich, sortiert nach Kennzahl.
  import Icon from '../components/Icon.svelte';
  import RisikoStufe from '../components/RisikoStufe.svelte';
  import { app } from '../app.svelte';
  import type { ProjektDaten } from '../../storage/repository';
  import { formatDatum, heuteIso } from '../../domain/money';
  import {
    KATEGORIEN,
    KATEGORIE_TEXT,
    RISIKO_STATUS,
    RISIKO_STATUS_TEXT,
    STUFEN,
    STUFE_TEXT,
    istOffen,
    kennzahl,
    massnahmeVerzugTage,
    pruefungFaellig,
    sortiereRisiken,
    stufe,
  } from '../../domain/risiken';
  import type { RisikoKategorie, RisikoStatus, RisikoStufe as Stufe, Skala } from '../../domain/types';

  let {
    pd,
    gewaehlt,
    zelle,
    onzelleLoeschen,
    onoeffne,
    onneu,
  }: {
    pd: ProjektDaten;
    gewaehlt?: string;
    zelle: { w: Skala; a: Skala } | null;
    onzelleLoeschen: () => void;
    onoeffne: (id: string) => void;
    onneu: () => void;
  } = $props();

  const heute = $derived(heuteIso(app.jetzt));
  const personen = $derived(app.stand?.personen.personen ?? []);
  const personNach = $derived(new Map(personen.map((p) => [p.id, p])));

  let fKat = $state<'' | RisikoKategorie>('');
  let fStufe = $state<'' | Stufe>('');
  let fStatus = $state<'' | 'offen' | RisikoStatus>('offen');
  let fPerson = $state('');
  let fPruefung = $state(false);
  let fText = $state('');
  const filterAktiv = $derived(!!(fKat || fStufe || fStatus !== 'offen' || fPerson || fPruefung || fText || zelle));
  function filterLeeren() {
    fKat = fStufe = '';
    fStatus = 'offen';
    fPerson = fText = '';
    fPruefung = false;
    onzelleLoeschen();
  }

  const zeilen = $derived.by(() => {
    const q = fText.trim().toLowerCase();
    return sortiereRisiken(pd.risiken.risiken)
      .map((r) => ({
        r,
        k: kennzahl(r),
        faellig: pruefungFaellig(r, heute),
        offen: r.massnahmen.filter((m) => !m.erledigtAm).length,
        mVerzug: r.massnahmen.some((m) => massnahmeVerzugTage(m, heute) > 0),
      }))
      .filter((z) => {
        if (zelle && (z.r.w !== zelle.w || z.r.a !== zelle.a || !istOffen(z.r))) return false;
        if (fKat && z.r.kategorie !== fKat) return false;
        if (fStufe && stufe(z.r) !== fStufe) return false;
        if (fStatus === 'offen' ? !istOffen(z.r) : fStatus && z.r.status !== fStatus) return false;
        if (fPerson && z.r.verantwortlich !== fPerson && !z.r.massnahmen.some((m) => m.verantwortlich === fPerson)) return false;
        if (fPruefung && !z.faellig) return false;
        if (q && !`${z.r.nr} ${z.r.titel} ${z.r.ursache ?? ''} ${z.r.auswirkung ?? ''} ${z.r.notiz ?? ''} ${z.r.massnahmen.map((m) => m.text).join(' ')}`.toLowerCase().includes(q)) return false;
        return true;
      });
  });
</script>

<div class="karte filter" role="search" aria-label="Filter Risiken">
  <div class="feld"><label for="rf-kat">Kategorie</label>
    <select id="rf-kat" bind:value={fKat}>
      <option value="">Alle</option>
      {#each KATEGORIEN as k (k)}<option value={k}>{KATEGORIE_TEXT[k]}</option>{/each}
    </select>
  </div>
  <div class="feld"><label for="rf-stufe">Stufe</label>
    <select id="rf-stufe" bind:value={fStufe}>
      <option value="">Alle</option>
      {#each STUFEN as s (s)}<option value={s}>{STUFE_TEXT[s]}</option>{/each}
    </select>
  </div>
  <div class="feld"><label for="rf-status">Status</label>
    <select id="rf-status" bind:value={fStatus}>
      <option value="">Alle</option>
      <option value="offen">nicht geschlossen</option>
      {#each RISIKO_STATUS as s (s)}<option value={s}>{RISIKO_STATUS_TEXT[s]}</option>{/each}
    </select>
  </div>
  <div class="feld"><label for="rf-person">Verantwortlich</label>
    <select id="rf-person" bind:value={fPerson}>
      <option value="">Alle</option>
      {#each personen as p (p.id)}<option value={p.id}>{p.kuerzel} – {p.name}</option>{/each}
    </select>
  </div>
  <label class="check"><input type="checkbox" bind:checked={fPruefung} /> Überprüfung fällig</label>
  <div class="feld text"><label for="rf-text">Text</label><input id="rf-text" type="search" bind:value={fText} placeholder="Nr., Titel, Massnahme …" /></div>
  {#if zelle}<span class="pille pille-warn">Matrixfeld W{zelle.w} × A{zelle.a} <button class="x" onclick={onzelleLoeschen} aria-label="Matrixfilter entfernen"><Icon name="x" size={11} /></button></span>{/if}
  {#if filterAktiv}<button class="btn btn-sm" onclick={filterLeeren}><Icon name="x" size={12} /> Zurücksetzen</button>{/if}
  <span class="hinweis anzahl">{zeilen.length} von {pd.risiken.risiken.length}</span>
</div>

<div class="karte tabelle">
  <table class="daten">
    <thead>
      <tr>
        <th>Nr.</th>
        <th>Risiko</th>
        <th>Kategorie</th>
        <th><abbr title="Wahrscheinlichkeit × Auswirkung">W×A</abbr></th>
        <th aria-sort="descending">Stufe</th>
        <th><abbr title="Massnahmen offen / total">Massn.</abbr></th>
        <th><abbr title="Verantwortlich">Verantw.</abbr></th>
        <th>Überprüfung</th>
        <th>Status</th>
      </tr>
    </thead>
    <tbody>
      {#each zeilen as z (z.r.id)}
        {@const p = z.r.verantwortlich ? personNach.get(z.r.verantwortlich) : undefined}
        <tr class:gewaehlt={z.r.id === gewaehlt} class:erledigt={!istOffen(z.r)} onclick={() => onoeffne(z.r.id)}>
          <td class="mono nr"><button class="zeilenlink" data-zeile={z.r.id} onclick={(e) => { e.stopPropagation(); onoeffne(z.r.id); }}>{z.r.nr}</button></td>
          <td>{z.r.titel}</td>
          <td>{KATEGORIE_TEXT[z.r.kategorie]}</td>
          <td class="mono">{z.r.w}×{z.r.a}</td>
          <td><RisikoStufe k={z.k} /></td>
          <td class="massn" class:rot={z.mVerzug}>
            {#if z.r.massnahmen.length}{#if z.mVerzug}<Icon name="alert" size={12} /><span class="sr-only">Massnahme überfällig: </span>{/if}{z.offen}/{z.r.massnahmen.length}{:else}<span class="muted">–</span>{/if}
          </td>
          <td>{#if p}<span class="kuerzel" title={p.name}>{p.kuerzel}</span>{:else}<span class="muted">–</span>{/if}</td>
          <td class="datum" class:rot={z.faellig}>
            {#if z.r.naechstePruefung}{#if z.faellig}<Icon name="alert" size={13} /><span class="sr-only">fällig: </span>{/if}{formatDatum(z.r.naechstePruefung)}{:else}<span class="muted">–</span>{/if}
          </td>
          <td>{RISIKO_STATUS_TEXT[z.r.status]}</td>
        </tr>
      {:else}
        <tr><td colspan="9" class="muted leer">
          {#if pd.risiken.risiken.length}Keine Risiken für diesen Filter.
          {:else}Noch keine Risiken erfasst. <button class="btn btn-sm" onclick={onneu}><Icon name="plus" size={12} /> Risiko erfassen</button>{/if}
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
    min-width: 120px;
  }
  .text input {
    width: 170px;
  }
  .check {
    display: flex;
    gap: 6px;
    align-items: center;
    height: 32px;
  }
  .x {
    border: 0;
    background: none;
    padding: 0 0 0 4px;
    cursor: pointer;
    color: inherit;
    vertical-align: -1px;
  }
  .anzahl {
    margin-left: auto;
  }
  .tabelle {
    overflow-x: auto;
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
  .nr {
    white-space: nowrap;
  }
  .zeilenlink {
    white-space: nowrap;
    border: 0;
    background: none;
    padding: 0;
    font: inherit;
    color: var(--c-primary);
    cursor: pointer;
    text-align: left;
  }
  .kuerzel {
    font-family: var(--mono);
    font-size: var(--fs-xs);
  }
  .datum,
  .massn {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .rot {
    color: var(--c-danger-text);
    font-weight: 600;
  }
  .datum :global(svg),
  .massn :global(svg) {
    margin-right: 3px;
    vertical-align: -2px;
  }
  .leer {
    padding: var(--sp-4);
  }
</style>
