<script lang="ts">
  // Systemliste (06-dokumente.md §1): Einstufung, Fortschritt; Auswahl der Dokumentvorlage des Projekts (§6).
  import Icon from '../components/Icon.svelte';
  import { app } from '../app.svelte';
  import type { ProjektDaten } from '../../storage/repository';
  import { heuteIso } from '../../domain/money';
  import { einstufungText, erstelleMatrix, sollTypen } from '../../domain/dokumente';
  import { STANDARD_DOKVORLAGE } from '../../domain/dokumentVorlage';
  import { vorlageWaehlen } from '../dokumente';

  let { pd, gewaehlt, onoeffne, onneu }: { pd: ProjektDaten; gewaehlt?: string; onoeffne: (id: string) => void; onneu: () => void } = $props();

  const heute = $derived(heuteIso(app.jetzt));
  const vorlage = $derived(app.dokVorlageFuer(pd));
  const vorlagen = $derived(app.dokVorlagen());
  const matrix = $derived(erstelleMatrix(vorlage, pd.cq, pd.planung.aufgaben, heute));
  const zeilen = $derived(matrix.zeilen.filter((z) => z.system));
  const elementNach = $derived(new Map(pd.projekt.elemente.map((e) => [e.id, e])));
  const gewaehlteVorlage = $derived(pd.cq.vorlage ?? STANDARD_DOKVORLAGE);
  const fehlt = $derived(!vorlagen.some((v) => v.name === gewaehlteVorlage));

  async function vorlageGeaendert(e: Event) {
    const sel = e.currentTarget as HTMLSelectElement;
    const ok = await vorlageWaehlen(pd, sel.value);
    if (!ok) sel.value = gewaehlteVorlage;
  }
</script>

<div class="karte vorlage">
  <div class="feld">
    <label for="ds-vorlage">Dokumentvorlage des Projekts</label>
    <select id="ds-vorlage" value={gewaehlteVorlage} onchange={vorlageGeaendert} disabled={pd.cq.dokumente.length > 0} aria-describedby="ds-vorlage-hinweis">
      {#each vorlagen as v (v.name)}<option value={v.name}>{v.bezeichnung}</option>{/each}
      {#if fehlt}<option value={gewaehlteVorlage}>{gewaehlteVorlage} (Datei fehlt)</option>{/if}
    </select>
  </div>
  <p class="hinweis" id="ds-vorlage-hinweis">
    {#if pd.cq.dokumente.length}Wechsel nur möglich, solange keine Dokumente bestehen.{:else}Eigene Vorlagen (z. B. nach Firmen-SOP) als <code>vorlagen/dokumente-&lt;name&gt;.json</code> in den Datenordner legen und neu laden.{/if}
    {#if fehlt}<br /><span class="warntext">⚠ Die gewählte Vorlage «{gewaehlteVorlage}» wurde nicht gefunden – es gilt «{vorlage.bezeichnung}».</span>{/if}
  </p>
</div>

<div class="karte tabelle">
  <table class="daten">
    <thead>
      <tr>
        <th>System-ID</th>
        <th>Name</th>
        <th>Einstufung</th>
        <th>GAMP</th>
        <th><abbr title="21 CFR Part 11 relevant">Part 11</abbr></th>
        <th>Soll-Dokumente</th>
        <th>Fortschritt</th>
        <th>Kostenelement</th>
      </tr>
    </thead>
    <tbody>
      {#each zeilen as z (z.system!.id)}
        {@const s = z.system!}
        {@const el = s.elementId ? elementNach.get(s.elementId) : undefined}
        <tr class:gewaehlt={s.id === gewaehlt} onclick={() => onoeffne(s.id)}>
          <td class="mono"><button class="zeilenlink" data-zeile={s.id} onclick={(e) => { e.stopPropagation(); onoeffne(s.id); }}>{s.nr}</button></td>
          <td>{s.name}</td>
          <td>{einstufungText(s)}</td>
          <td>{s.gamp ?? '–'}</td>
          <td>{s.part11 ? 'ja' : 'nein'}</td>
          <td class="muted klein">{sollTypen(vorlage, s).map((k) => vorlage.typen.find((t) => t.key === k)?.kurz ?? k).join(', ') || '–'}</td>
          <td class="num">{z.erledigt} / {z.total}</td>
          <td class="mono muted klein" title={el ? `${el.nummer} ${el.bezeichnung}` : ''}>{el ? el.bezeichnung : '–'}</td>
        </tr>
      {:else}
        <tr>
          <td colspan="8" class="muted leer">
            Noch keine Systeme. <button class="btn btn-sm" onclick={onneu}><Icon name="plus" size={14} /> System erfassen</button>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .vorlage {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-2) var(--sp-4);
    align-items: flex-end;
    padding: var(--sp-3) var(--sp-4);
    margin-bottom: var(--sp-3);
  }
  .vorlage .feld select {
    min-width: 260px;
  }
  .vorlage .hinweis {
    margin: 0;
    flex: 1 1 300px;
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
  .zeilenlink {
    border: 0;
    background: none;
    padding: 0;
    font: inherit;
    color: var(--c-primary);
    cursor: pointer;
  }
  .klein {
    font-size: var(--fs-xs);
  }
  .leer {
    padding: var(--sp-4);
  }
  .warntext {
    color: var(--c-warn-text);
  }
</style>
