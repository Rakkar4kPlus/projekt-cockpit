<script lang="ts">
  // Matrix System × Dokumenttyp (06-dokumente.md §4): Status, «fehlt», Verzug, offene Abweichungen, Voraussetzungen.
  import Icon from '../components/Icon.svelte';
  import DokStatus from '../components/DokStatus.svelte';
  import { app } from '../app.svelte';
  import type { ProjektDaten } from '../../storage/repository';
  import { heuteIso, zeitstempel } from '../../domain/money';
  import { neueId } from '../../domain/struktur';
  import { einstufungText, erstelleMatrix, neuesDokument, statusText, type MatrixZeile, type MatrixZelle } from '../../domain/dokumente';
  import { dokumenteAnlegen } from '../dokumente';
  import type { CqDokument, DokStatus as Status } from '../../domain/types';

  let {
    pd,
    gewaehlt,
    onoeffne,
    onneu,
    onsystem,
  }: { pd: ProjektDaten; gewaehlt?: string; onoeffne: (id: string) => void; onneu: (system: string, typ: string) => void; onsystem: () => void } = $props();

  const heute = $derived(heuteIso(app.jetzt));
  const vorlage = $derived(app.dokVorlageFuer(pd));
  const matrix = $derived(erstelleMatrix(vorlage, pd.cq, pd.planung.aufgaben, heute));
  let nurVerzug = $state(false);
  // QA B5: Filter wie §4 – System, Status, verantwortlich (zeilenweise; nicht passende Zellen werden abgeblendet)
  let fSystem = $state('');
  let fStatus = $state('');
  let fPerson = $state('');
  const personen = $derived(app.stand?.personen.personen ?? []);
  const ALLE_STATUS: Status[] = ['entwurf', 'inPruefung', 'freigegeben', 'inAusfuehrung', 'nachgenehmigung', 'abgeschlossen', 'entfaellt'];
  const zellFilter = $derived(!!(fStatus || fPerson));
  function passt(c: MatrixZelle | undefined): boolean {
    if (!c) return false;
    return c.dokumente.some((d) => (!fStatus || d.status === fStatus) && (!fPerson || (fPerson === '-' ? !d.verantwortlich : d.verantwortlich === fPerson)));
  }
  let nurAbw = $state(false);
  let nurOffen = $state(false);

  const zeilen = $derived(
    matrix.zeilen.filter((z) => {
      const zellen = [...z.zellen.values()];
      if (fSystem && (z.system?.id ?? 'projekt') !== fSystem) return false;
      if (zellFilter && !zellen.some(passt)) return false;
      if (nurVerzug && !zellen.some((c) => c.verzugTage > 0)) return false;
      if (nurAbw && !zellen.some((c) => c.offeneAbw > 0)) return false;
      if (nurOffen && z.erledigt === z.total) return false;
      return true;
    }),
  );

  function zeilenName(z: MatrixZeile): string {
    return z.verwaist ? 'System fehlt' : z.system ? z.system.nr : 'Projekt';
  }
  function fehlende(z: MatrixZeile): string[] {
    return [...z.zellen.values()].filter((c) => c.soll && !c.dokumente.length).map((c) => c.typ);
  }
  let laeuft = $state(false);
  async function fehlendeAnlegen(z: MatrixZeile) {
    const typen = fehlende(z);
    if (!typen.length || laeuft) return;
    const kurz = typen.map((t) => vorlage.typen.find((x) => x.key === t)?.kurz ?? t).join(', ');
    if (!confirm(`${typen.length} fehlende Dokumente für ${zeilenName(z)} als Entwurf anlegen?\n${kurz}`)) return;
    laeuft = true;
    try {
      const jetzt = zeitstempel();
      const neue: CqDokument[] = typen.map((typ) => neuesDokument({ id: neueId(), typ, systemId: z.system?.id ?? null }, heute, jetzt));
      await dokumenteAnlegen(pd, neue);
    } finally {
      laeuft = false;
    }
  }
  // QA D2 B8: gewählte Zelle in den sichtbaren Bereich der Tabelle scrollen
  $effect(() => {
    const id = gewaehlt;
    if (!id) return;
    setTimeout(() => document.querySelector(`table.matrix [data-zeile="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
  });
  const typName = (k: string) => vorlage.typen.find((t) => t.key === k)?.name ?? k;
</script>

{#if !pd.cq.systeme.length}
  <div class="banner banner-info leer" role="status">
    <Icon name="folder" />
    <div>
      Noch keine Systeme erfasst. Die Soll-Dokumente je System ergeben sich aus der Einstufung (direkt / nicht direkt, komplex / einfach).
      <button class="btn btn-sm" onclick={onsystem}><Icon name="plus" size={14} /> Erstes System erfassen</button>
    </div>
  </div>
{/if}

<div class="filter" role="group" aria-label="Filter Matrix">
  <label>System
    <select bind:value={fSystem}>
      <option value="">Alle</option>
      {#each matrix.zeilen as z (z.system?.id ?? 'projekt')}<option value={z.system?.id ?? 'projekt'}>{z.verwaist ? '⚠ System fehlt' : z.system ? `${z.system.nr} ${z.system.name}` : 'Projekt (projektweit)'}</option>{/each}
    </select>
  </label>
  <label>Status
    <select bind:value={fStatus}>
      <option value="">Alle</option>
      {#each ALLE_STATUS as st (st)}<option value={st}>{statusText(st)}</option>{/each}
    </select>
  </label>
  <label>Verantwortlich
    <select bind:value={fPerson}>
      <option value="">Alle</option>
      <option value="-">– offen –</option>
      {#each personen as p (p.id)}<option value={p.id}>{p.kuerzel} – {p.name}</option>{/each}
    </select>
  </label>
  <label><input type="checkbox" bind:checked={nurOffen} /> nur unvollständige</label>
  <label><input type="checkbox" bind:checked={nurVerzug} /> nur mit überfälligen</label>
  <label><input type="checkbox" bind:checked={nurAbw} /> nur mit offenen Abweichungen</label>
  <span class="legende muted" aria-hidden="true"><span class="fehlt-muster">fehlt</span> Soll, noch nicht angelegt · ⚠ Voraussetzung fehlt</span>
</div>

<div class="karte rahmen">
  <table class="matrix">
    <caption class="sr-only">Dokumentenmatrix: Zeilen = Projekt und Systeme, Spalten = Dokumenttypen</caption>
    <thead>
      <tr>
        <th scope="col" class="kopf-sys">System</th>
        {#each matrix.spalten as s (s.key)}<th scope="col" title={s.name}><abbr title={s.name}>{s.kurz}</abbr></th>{/each}
        <th scope="col" class="kopf-fort">Fortschritt</th>
      </tr>
    </thead>
    <tbody>
      {#each zeilen as z (z.system?.id ?? 'projekt')}
        {@const fehl = fehlende(z)}
        <tr>
          <th scope="row" class="sys">
            {#if z.verwaist}
              <span class="vs-fehlt"><Icon name="alert" size={13} /> System fehlt</span>
              <span class="einst">gelöscht oder unbekannt – Dokumente einem System zuordnen</span>
            {:else if z.system}
              <span class="mono">{z.system.nr}</span> <span class="sysname">{z.system.name}</span>
              <span class="einst">{einstufungText(z.system)}{z.system.gamp ? ` · GAMP ${z.system.gamp}` : ''}</span>
            {:else}
              <span class="projekt">Projekt</span> <span class="einst">projektweit</span>
            {/if}
          </th>
          {#each matrix.spalten as s (s.key)}
            {@const c = z.zellen.get(s.key)}
            <td class:soll={c?.soll} class:gedimmt={zellFilter && !passt(c)}>
              {#if c && c.dokumente.length}
                {@const d = c.dokumente[0]!}
                <button
                  class="zelle"
                  class:gewaehlt={c.dokumente.some((x) => x.id === gewaehlt)}
                  class:verzug={c.verzugTage > 0}
                  data-zeile={d.id}
                  onclick={() => onoeffne(d.id)}
                  aria-label="{s.name} {zeilenName(z)}: {d.nr || 'ohne Nr.'}{c.dokumente.length > 1 ? ` und ${c.dokumente.length - 1} weitere` : ''}"
                >
                  <DokStatus status={c.status!} ablauf={s.ablauf} kurz />
                  <span class="rev">Rev. {d.revision}{c.dokumente.length > 1 ? ` · ${c.dokumente.length}×` : ''}</span>
                  {#if c.verzugTage > 0}<span class="vz">überfällig {c.verzugTage} T</span>{/if}
                  {#if c.offeneAbw > 0}<span class="abw" class:schwer={c.offeneAbwSchwer > 0}>{c.offeneAbw} Abw.</span>{/if}
                  {#if c.voraussetzungFehlt}<span class="vs" title="Voraussetzung fehlt">⚠<span class="sr-only"> Voraussetzung fehlt</span></span>{/if}
                </button>
              {:else if c?.soll}
                <button class="fehlt" onclick={() => onneu(z.system?.id ?? 'projekt', s.key)} aria-label="{typName(s.key)} für {zeilenName(z)} anlegen (fehlt)">fehlt</button>
              {:else if !z.verwaist}
                <button class="leer-plus" onclick={() => onneu(z.system?.id ?? 'projekt', s.key)} aria-label="{typName(s.key)} für {zeilenName(z)} anlegen (kein Soll)"><Icon name="plus" size={12} /></button>
              {/if}
            </td>
          {/each}
          <td class="fort">
            <span class="num">{z.erledigt} / {z.total}</span>
            <span class="balken" aria-hidden="true"><span style:width="{z.total ? Math.round((z.erledigt / z.total) * 100) : 0}%"></span></span>
            {#if fehl.length}
              <button class="btn-link klein" onclick={() => fehlendeAnlegen(z)} disabled={laeuft}>{fehl.length} fehlende anlegen</button>
            {/if}
          </td>
        </tr>
      {:else}
        <tr><td colspan={matrix.spalten.length + 2} class="muted keine">Keine Zeilen für diesen Filter.</td></tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .leer {
    margin-bottom: var(--sp-3);
  }
  .leer .btn {
    margin-left: var(--sp-2);
  }
  .filter {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-2) var(--sp-4);
    align-items: center;
    margin-bottom: var(--sp-3);
    font-size: var(--fs-sm);
  }
  .filter label {
    display: inline-flex;
    gap: 6px;
    align-items: center;
  }
  .filter select {
    font-size: var(--fs-sm);
  }
  td.gedimmt > :global(*) {
    opacity: 0.35;
  }
  .legende {
    margin-left: auto;
    font-size: var(--fs-xs);
  }
  .fehlt-muster {
    border: 1px dashed var(--c-text-muted);
    border-radius: var(--r-sm);
    padding: 0 4px;
  }
  .rahmen {
    /* sticky Systemspalte links und Fortschritt rechts beim Hineinscrollen der gewählten Zelle berücksichtigen */
    scroll-padding-inline: 270px 150px;
    overflow-x: auto;
    /* Bezugsrahmen für sr-only-Texte (position: absolute), sonst ragen sie aus dem Scrollbereich */
    position: relative;
  }
  table.matrix {
    border-collapse: separate;
    border-spacing: 0;
    font-size: var(--fs-sm);
    min-width: 100%;
  }
  th,
  td {
    border-bottom: 1px solid var(--c-border);
    padding: 4px;
    text-align: center;
    vertical-align: middle;
  }
  thead th {
    background: var(--c-surface-sunken);
    font-size: var(--fs-xs);
    letter-spacing: 0.4px;
    white-space: nowrap;
    padding: var(--sp-2) 4px;
    position: sticky;
    top: 0;
  }
  abbr {
    text-decoration: none;
  }
  .kopf-sys,
  .sys {
    position: sticky;
    left: 0;
    background: var(--c-surface);
    text-align: left;
    min-width: 200px;
    max-width: 260px;
    z-index: 1;
    padding-left: var(--sp-3);
  }
  .kopf-sys {
    background: var(--c-surface-sunken);
    z-index: 2;
  }
  .sys {
    font-weight: 400;
  }
  .sysname {
    font-weight: 600;
  }
  .projekt {
    font-weight: 600;
  }
  .vs-fehlt {
    font-weight: 600;
    color: var(--c-warn-text);
  }
  .einst {
    display: block;
    font-size: var(--fs-xs);
    color: var(--c-text-muted);
  }
  td.soll {
    background: color-mix(in srgb, var(--c-primary-soft) 35%, transparent);
  }
  .zelle {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    min-width: 64px;
    padding: 4px;
    border: 1px solid transparent;
    border-radius: var(--r-sm);
    background: none;
    cursor: pointer;
    font: inherit;
    color: inherit;
  }
  .zelle:hover,
  .zelle:focus-visible {
    border-color: var(--c-primary);
  }
  .zelle.gewaehlt {
    border-color: var(--c-primary);
    background: var(--c-primary-soft);
  }
  .zelle.verzug {
    border-color: var(--c-danger-text);
  }
  .rev {
    font-size: 10px;
    color: var(--c-text-muted);
  }
  .vz {
    font-size: 10px;
    font-weight: 700;
    color: var(--c-danger-text);
  }
  .abw {
    font-size: 10px;
    font-weight: 600;
    color: var(--c-warn-text);
  }
  .abw.schwer {
    color: var(--c-danger-text);
  }
  .vs {
    font-size: 11px;
    color: var(--c-warn-text);
  }
  .fehlt {
    min-width: 64px;
    padding: 6px 4px;
    border: 1px dashed var(--c-text-muted);
    border-radius: var(--r-sm);
    background: var(--c-surface);
    color: var(--c-text-muted);
    font: inherit;
    font-size: var(--fs-xs);
    cursor: pointer;
  }
  .fehlt:hover,
  .fehlt:focus-visible {
    border-color: var(--c-primary);
    color: var(--c-primary);
  }
  .leer-plus {
    opacity: 0;
    border: 0;
    background: none;
    color: var(--c-text-muted);
    cursor: pointer;
    padding: 6px;
  }
  td:hover .leer-plus,
  .leer-plus:focus-visible {
    opacity: 1;
  }
  .fort {
    text-align: left;
    white-space: nowrap;
    min-width: 130px;
    padding-left: var(--sp-3);
  }
  /* QA D2 B8: Fortschritt und «fehlende anlegen» bleiben rechts sichtbar, wenn die Tabelle scrollt */
  .kopf-fort,
  .fort {
    position: sticky;
    right: 0;
    background: var(--c-surface);
    z-index: 1;
    box-shadow: -1px 0 0 var(--c-border);
  }
  .balken {
    display: block;
    height: 4px;
    background: var(--c-surface-sunken);
    border-radius: 2px;
    margin: 3px 0;
    width: 100px;
  }
  .balken span {
    display: block;
    height: 100%;
    background: var(--c-ok-text);
    border-radius: 2px;
  }
  .klein {
    font-size: var(--fs-xs);
  }
  .keine {
    padding: var(--sp-4);
  }
</style>
