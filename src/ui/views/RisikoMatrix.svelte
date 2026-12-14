<script lang="ts">
  // 3×3-Matrix der offenen Risiken (07-risiken.md §5): Anzahl je Feld, Klick filtert das Register.
  import { A_KURZ, SKALA, W_KURZ, matrixZaehlung, stufeVon, STUFE_TEXT } from '../../domain/risiken';
  import type { Risiko, Skala } from '../../domain/types';

  let {
    risiken,
    gewaehlt,
    onzelle,
    kompakt = false,
  }: { risiken: readonly Risiko[]; gewaehlt?: { w: Skala; a: Skala } | null; onzelle?: (w: Skala, a: Skala) => void; kompakt?: boolean } = $props();

  const m = $derived(matrixZaehlung(risiken));
  const zeilen: Skala[] = [3, 2, 1];
</script>

<table class="matrix" class:kompakt>
  <caption class:sr-only={kompakt}>Offene Risiken nach Wahrscheinlichkeit (Zeilen) und Auswirkung (Spalten)</caption>
  <thead>
    <tr>
      <th scope="col"><span class="sr-only">Wahrscheinlichkeit</span></th>
      {#each SKALA as a (a)}<th scope="col">{kompakt ? `A${a}` : `${a} ${A_KURZ[a]}`}</th>{/each}
    </tr>
  </thead>
  <tbody>
    {#each zeilen as w (w)}
      <tr>
        <th scope="row">{kompakt ? `W${w}` : `${w} ${W_KURZ[w]}`}</th>
        {#each SKALA as a (a)}
          {@const n = m[w - 1]![a - 1]!}
          {@const s = stufeVon(w * a)}
          {@const aktiv = gewaehlt?.w === w && gewaehlt?.a === a}
          <td class="s-{s}" class:leer={!n} class:aktiv>
            {#if onzelle && n}
              <button onclick={() => onzelle(w, a)} aria-pressed={aktiv} aria-label="{n} Risiko{n === 1 ? '' : 'en'}, Wahrscheinlichkeit {w}, Auswirkung {a}, Stufe {STUFE_TEXT[s]} – Register filtern">
                <span class="n">{n}</span>{#if !kompakt}<span class="k">{w * a} {STUFE_TEXT[s]}</span>{/if}
              </button>
            {:else}
              <span class="inhalt" title={kompakt ? `W${w} × A${a} = ${w * a} ${STUFE_TEXT[s]}: ${n} Risik${n === 1 ? 'o' : 'en'}` : undefined}><span class="n">{n || '·'}</span>{#if !kompakt}<span class="k">{w * a} {STUFE_TEXT[s]}</span>{:else}<span class="sr-only">&nbsp;Risik{n === 1 ? 'o' : 'en'}, Stufe {w * a} {STUFE_TEXT[s]}</span>{/if}</span>
            {/if}
          </td>
        {/each}
      </tr>
    {/each}
  </tbody>
</table>
{#if kompakt}<p class="hinweis legende-k" aria-hidden="true"><span class="lk s-hoch">hoch 6–9</span><span class="lk s-mittel">mittel 3–4</span><span class="lk s-niedrig">niedrig 1–2</span></p>{:else}<p class="hinweis legende">Wahrscheinlichkeit: 1 &lt; 10 % · 2 = 10–50 % · 3 &gt; 50 %. Auswirkung: 1 Verzug &lt; 1 Woche · 2 Verzug 1–4 Wochen oder Nacharbeit · 3 Verzug &gt; 4 Wochen, Meilenstein gefährdet, GMP/HSE betroffen.</p>{/if}

<style>
  .matrix {
    border-collapse: separate;
    border-spacing: 4px;
  }
  caption {
    text-align: left;
    font-size: var(--fs-sm);
    color: var(--c-text-muted);
    padding-bottom: var(--sp-2);
  }
  th {
    font-size: var(--fs-sm);
    color: var(--c-text-muted);
    font-weight: 600;
    padding: 4px 8px;
    text-align: center;
  }
  th[scope='row'] {
    text-align: right;
    white-space: nowrap;
  }
  td {
    width: 120px;
    height: 72px;
    border-radius: var(--radius, 6px);
    border: 1px solid transparent;
    text-align: center;
    padding: 0;
  }
  .kompakt td {
    width: 40px;
    height: 32px;
  }
  .kompakt th {
    font-size: var(--fs-xs);
    padding: 2px 4px;
  }
  td button,
  .inhalt {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    border: 0;
    background: none;
    font: inherit;
    color: inherit;
  }
  td button {
    cursor: pointer;
    border-radius: inherit;
  }
  td button:hover {
    outline: 2px solid var(--c-primary);
  }
  .n {
    font-size: var(--fs-lg, 1.25rem);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .kompakt .n {
    font-size: var(--fs-sm);
  }
  .k {
    font-size: var(--fs-xs);
  }
  .s-hoch {
    background: var(--c-danger-soft);
    color: var(--c-danger-text);
    border-color: var(--c-danger);
  }
  .s-mittel {
    background: var(--c-warn-soft);
    color: var(--c-warn-text);
    border-color: var(--c-warn);
  }
  .s-niedrig {
    background: var(--c-ok-soft);
    color: var(--c-ok-text);
    border-color: var(--c-ok);
  }
  td.leer {
    background: var(--c-surface-alt);
    border-color: var(--c-border);
  }
  td.leer .n {
    color: var(--c-text-muted);
    font-weight: 400;
  }
  td.aktiv {
    outline: 3px solid var(--c-primary);
    outline-offset: 1px;
  }
  .legende-k {
    margin: 4px 0 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: var(--fs-xs);
  }
  .lk {
    border: 1px solid;
    border-radius: 4px;
    padding: 0 4px;
  }
  .legende {
    max-width: 560px;
    margin-top: var(--sp-2);
  }
</style>
