<script lang="ts">
  // Dokumentenliste mit Filtern (06-dokumente.md §4): sortiert nach Fälligkeit, Erledigte am Schluss.
  import Icon from '../components/Icon.svelte';
  import DokStatus from '../components/DokStatus.svelte';
  import { app } from '../app.svelte';
  import type { ProjektDaten } from '../../storage/repository';
  import { formatDatum, heuteIso } from '../../domain/money';
  import { vergleicheNr } from '../../domain/planung';
  import { ablaufVon, dokFaelligkeit, dokVerzugTage, istErledigt, offeneAbweichungen, sortiereSysteme, statusText, typVon } from '../../domain/dokumente';
  import type { DokStatus as Status } from '../../domain/types';

  let { pd, gewaehlt, onoeffne }: { pd: ProjektDaten; gewaehlt?: string; onoeffne: (id: string) => void } = $props();

  const heute = $derived(heuteIso(app.jetzt));
  const vorlage = $derived(app.dokVorlageFuer(pd));
  const personen = $derived(app.stand?.personen.personen ?? []);
  const personNach = $derived(new Map(personen.map((p) => [p.id, p])));
  const systemNach = $derived(new Map(pd.cq.systeme.map((s) => [s.id, s])));
  const systeme = $derived(sortiereSysteme(pd.cq.systeme));

  let fSystem = $state('');
  let fTyp = $state('');
  let fStatus = $state<'' | 'offen' | Status>('offen');
  let fPerson = $state('');
  let fVerzug = $state(false);
  let fText = $state('');
  const filterAktiv = $derived(!!(fSystem || fTyp || fStatus !== 'offen' || fPerson || fVerzug || fText));
  function filterLeeren() {
    fSystem = fTyp = fPerson = fText = '';
    fStatus = 'offen';
    fVerzug = false;
  }

  const ALLE_STATUS: Status[] = ['entwurf', 'inPruefung', 'freigegeben', 'inAusfuehrung', 'nachgenehmigung', 'abgeschlossen', 'entfaellt'];

  const zeilen = $derived.by(() => {
    const q = fText.trim().toLowerCase();
    const l = pd.cq.dokumente
      .map((d) => {
        const ablauf = ablaufVon(vorlage, d);
        return {
          d,
          ablauf,
          typ: typVon(vorlage, d.typ),
          faellig: dokFaelligkeit(d, pd.planung.aufgaben),
          verzug: dokVerzugTage(d, ablauf, pd.planung.aufgaben, heute),
          erledigt: istErledigt(d.status, ablauf),
          abw: offeneAbweichungen(d.id, pd.cq.abweichungen),
          system: d.systemId ? systemNach.get(d.systemId) : undefined,
        };
      })
      .filter((z) => {
        if (fSystem && (fSystem === 'projekt' ? z.d.systemId !== null : z.d.systemId !== fSystem)) return false;
        if (fTyp && z.d.typ !== fTyp) return false;
        if (fStatus === 'offen' ? z.erledigt : fStatus && z.d.status !== fStatus) return false;
        if (fPerson && (fPerson === '-' ? !!z.d.verantwortlich : z.d.verantwortlich !== fPerson)) return false;
        if (fVerzug && !z.verzug) return false;
        if (q && !`${z.d.nr} ${z.d.titel ?? ''} ${z.typ?.kurz ?? z.d.typ} ${z.typ?.name ?? ''} ${z.system?.nr ?? (z.d.systemId ? 'System fehlt' : 'Projekt')} ${z.system?.name ?? ''} ${z.d.notiz ?? ''}`.toLowerCase().includes(q)) return false;
        return true;
      });
    l.sort(
      (a, b) =>
        Number(a.erledigt) - Number(b.erledigt) ||
        (a.faellig ?? '9999').localeCompare(b.faellig ?? '9999') ||
        vergleicheNr(a.system?.nr ?? '', b.system?.nr ?? '') ||
        vorlage.typen.findIndex((t) => t.key === a.d.typ) - vorlage.typen.findIndex((t) => t.key === b.d.typ),
    );
    return l;
  });
</script>

<div class="karte filter" role="search" aria-label="Filter Dokumente">
  <div class="feld"><label for="df-sys">System</label>
    <select id="df-sys" bind:value={fSystem}>
      <option value="">Alle</option>
      <option value="projekt">Projekt (projektweit)</option>
      {#each systeme as s (s.id)}<option value={s.id}>{s.nr} {s.name}</option>{/each}
    </select>
  </div>
  <div class="feld"><label for="df-typ">Typ</label>
    <select id="df-typ" bind:value={fTyp}>
      <option value="">Alle</option>
      {#each vorlage.typen as t (t.key)}<option value={t.key}>{t.kurz} – {t.name}</option>{/each}
    </select>
  </div>
  <div class="feld"><label for="df-status">Status</label>
    <select id="df-status" bind:value={fStatus}>
      <option value="">Alle</option>
      <option value="offen">nicht erledigt</option>
      {#each ALLE_STATUS as s (s)}<option value={s}>{statusText(s)}</option>{/each}
    </select>
  </div>
  <div class="feld"><label for="df-person">Verantwortlich</label>
    <select id="df-person" bind:value={fPerson}>
      <option value="">Alle</option>
      <option value="-">– offen –</option>
      {#each personen as p (p.id)}<option value={p.id}>{p.kuerzel} – {p.name}</option>{/each}
    </select>
  </div>
  <label class="check"><input type="checkbox" bind:checked={fVerzug} /> nur überfällig</label>
  <div class="feld text"><label for="df-text">Text</label><input id="df-text" type="search" bind:value={fText} placeholder="Nr., Typ, System …" /></div>
  {#if filterAktiv}<button class="btn btn-sm" onclick={filterLeeren}><Icon name="x" size={12} /> Zurücksetzen</button>{/if}
  <span class="hinweis anzahl">{zeilen.length} von {pd.cq.dokumente.length}</span>
</div>

<div class="karte tabelle">
  <table class="daten">
    <thead>
      <tr>
        <th>Nr.</th>
        <th>Typ</th>
        <th>System</th>
        <th>Rev.</th>
        <th>Status</th>
        <th><abbr title="Verantwortlich">Verantw.</abbr></th>
        <th aria-sort="ascending">Fällig</th>
        <th><abbr title="offene Abweichungen">Abw.</abbr></th>
        <th>Ablage</th>
      </tr>
    </thead>
    <tbody>
      {#each zeilen as z (z.d.id)}
        {@const p = z.d.verantwortlich ? personNach.get(z.d.verantwortlich) : undefined}
        <tr class:gewaehlt={z.d.id === gewaehlt} class:erledigt={z.erledigt} onclick={() => onoeffne(z.d.id)}>
          <td class="mono nr"><button class="zeilenlink" data-zeile={z.d.id} onclick={(e) => { e.stopPropagation(); onoeffne(z.d.id); }}>{z.d.nr || '(ohne Nr.)'}</button></td>
          <td title={z.typ?.name ?? 'unbekannter Typ'}>{z.typ?.kurz ?? z.d.typ}{#if z.d.titel}<span class="muted klein"> · {z.d.titel}</span>{/if}</td>
          <td>{#if z.system}<span class="mono">{z.system.nr}</span>{:else if z.d.systemId}<span class="warn-text">⚠ System fehlt</span>{:else}<span class="muted">Projekt</span>{/if}</td>
          <td class="mono">{z.d.revision}</td>
          <td><DokStatus status={z.d.status} ablauf={z.ablauf} /></td>
          <td>{#if p}<span class="kuerzel" title={p.name}>{p.kuerzel}</span>{:else}<span class="muted">–</span>{/if}</td>
          <td class="faellig" class:rot={z.verzug > 0}>
            {#if z.faellig}{#if z.verzug}<Icon name="alert" size={13} /> {/if}{formatDatum(z.faellig)}{#if z.verzug}<span>&nbsp;· überfällig {z.verzug} Tg.</span>{/if}{#if z.d.aufgabeId}<span class="muted klein" title="aus der Planung">&nbsp;· Plan</span>{/if}{:else}<span class="muted">–</span>{/if}
          </td>
          <td>{#if z.abw.length}<span class="abw" class:schwer={z.abw.some((a) => a.klasse !== 'minor')}>{z.abw.length}</span>{:else}<span class="muted">–</span>{/if}</td>
          <td>{#if z.d.ablage && /^https?:\/\//i.test(z.d.ablage)}<a href={z.d.ablage} target="_blank" rel="noopener noreferrer" title={z.d.ablage} onclick={(e) => e.stopPropagation()}><Icon name="link" size={13} /><span class="sr-only">Ablage öffnen (neues Fenster)</span></a>{:else if z.d.ablage}<span class="muted klein" title={z.d.ablage}>Pfad</span>{:else}<span class="muted">–</span>{/if}</td>
        </tr>
      {:else}
        <tr><td colspan="9" class="muted leer">{pd.cq.dokumente.length ? 'Keine Dokumente für diesen Filter.' : 'Noch keine Dokumente. In der Matrix auf «fehlt» klicken oder «Dokument» wählen.'}</td></tr>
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
  .abw {
    font-weight: 700;
    color: var(--c-warn-text);
  }
  .warn-text {
    color: var(--c-warn-text);
    font-weight: 600;
  }
  .abw.schwer {
    color: var(--c-danger-text);
  }
  .leer {
    padding: var(--sp-4);
  }
</style>
