<script lang="ts">
  // Stufe eines Risikos: Kennzahl + Text, nie Farbe allein (WCAG, 07-risiken.md §3).
  import Icon from './Icon.svelte';
  import { stufeVon, STUFE_TEXT } from '../../domain/risiken';

  let { k, kompakt = false }: { k: number; kompakt?: boolean } = $props();
  const s = $derived(stufeVon(k));
</script>

<span class="stufe s-{s}" class:kompakt>{#if s === 'hoch'}<Icon name="alert" size={12} />{/if}<span class="zahl">{k}</span>&nbsp;{STUFE_TEXT[s]}</span>

<style>
  .stufe {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    white-space: nowrap;
    font-weight: 600;
    font-size: var(--fs-sm);
    padding: 1px 8px;
    border-radius: 999px;
    border: 1px solid transparent;
  }
  .kompakt {
    padding: 0 6px;
    font-size: var(--fs-xs);
  }
  .zahl {
    font-variant-numeric: tabular-nums;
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
</style>
