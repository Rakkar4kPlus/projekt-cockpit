<script lang="ts">
  // K1: Register im Bereich «Kosten» (Struktur | Belege | Personalkosten) mit gemeinsamer Kennzahlenzeile (Projekt total).
  import AmpelIcon from './AmpelIcon.svelte';
  import { app, routeZuHash } from '../app.svelte';
  import { formatBetrag, formatQuote } from '../format';
  import type { ProjektDaten } from '../../storage/repository';

  let { pd, aktiv }: { pd: ProjektDaten; aktiv: 'baum' | 'belege' | 'personal' } = $props();

  const basis = $derived(app.config?.vergleichsbasis ?? 'netto');
  const wurzel = $derived(pd.projekt.elemente.find((e) => e.parentId === null));
  const k = $derived(wurzel ? app.kennzahlen(pd).get(wurzel.id) : undefined);
  const tabs = $derived([
    { id: 'baum' as const, text: 'Struktur', anzahl: undefined },
    { id: 'belege' as const, text: 'Belege', anzahl: pd.belege.belege.length },
    { id: 'personal' as const, text: 'Personalkosten', anzahl: pd.personal.buchungen.length },
  ]);
</script>

<div class="kostenkopf">
  <nav class="register" aria-label="Kosten">
    {#each tabs as t (t.id)}
      <a href={routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: t.id })} class:aktiv={t.id === aktiv} aria-current={t.id === aktiv ? 'page' : undefined}>
        {t.text}{#if t.anzahl !== undefined}<span class="anz">{t.anzahl}</span>{/if}
      </a>
    {/each}
  </nav>
  {#if k}
    <dl class="kpi-zeile" aria-label="Projekt total, CHF {basis}">
      <div><dt>Budget</dt><dd class="num">{formatBetrag(k.budget)}</dd></div>
      <div><dt>Obligo</dt><dd class="num">{formatBetrag(k.obligo)}</dd></div>
      <div><dt>Ist</dt><dd class="num">{formatBetrag(k.ist)}</dd></div>
      <div><dt>Rest</dt><dd class="num" class:neg={k.rest < 0}>{formatBetrag(k.rest)}</dd></div>
      <div><dt>Ausschöpfung</dt><dd class="num">{formatQuote(k)} <AmpelIcon ampel={k.ampel} /></dd></div>
      {#if k.roteBlaetter > 0}
        <div class="rot"><dt>Überschritten</dt><dd>{k.roteBlaetter} {k.roteBlaetter === 1 ? 'Element' : 'Elemente'}</dd></div>
      {/if}
      <div class="basis"><dt class="sr-only">Basis</dt><dd class="hinweis">CHF {basis}</dd></div>
    </dl>
  {/if}
</div>

<style>
  .kostenkopf {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--sp-2) var(--sp-6);
    border-bottom: 1px solid var(--c-border);
    margin: calc(-1 * var(--sp-2)) 0 var(--sp-5);
  }
  .register {
    display: flex;
    gap: var(--sp-1);
  }
  .register a {
    display: inline-flex;
    align-items: center;
    gap: var(--sp-2);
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
  .anz {
    font-size: var(--fs-xs);
    background: var(--c-surface-sunken);
    color: var(--c-text-muted);
    border-radius: 999px;
    padding: 0 6px;
    font-weight: 600;
  }
  .kpi-zeile {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-1) var(--sp-5);
    margin: 0;
    padding-bottom: var(--sp-2);
    font-size: var(--fs-sm);
  }
  .kpi-zeile div {
    display: flex;
    gap: var(--sp-2);
    align-items: baseline;
  }
  dt {
    color: var(--c-text-muted);
  }
  dd {
    margin: 0;
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .neg,
  .rot dd {
    color: var(--c-danger-text);
  }
  .basis dd {
    font-weight: 400;
  }
</style>
