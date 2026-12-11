<script lang="ts">
  // Fälligkeit mit Verzug (T10, N5: Kalendertage) bzw. «gefährdet» (N3) – Icon + Text, nie nur Farbe.
  import Icon from './Icon.svelte';
  import { formatDatum } from '../../domain/money';
  import { faelligkeit, gefaehrdetDurch, verzug, verzugText } from '../../domain/planung';
  import type { Aufgabe } from '../../domain/types';
  let { a, alle, heute, kurz = false }: { a: Aufgabe; alle: readonly Aufgabe[]; heute: string; kurz?: boolean } = $props();
  const f = $derived(faelligkeit(a));
  const v = $derived(verzug(a, heute));
  const g = $derived(gefaehrdetDurch(a, alle, heute));
</script>

{#if !f}
  <span class="muted">–</span>
{:else}
  <span class="fl" class:rot={v && v.art !== 'heute'} class:heute={v?.art === 'heute'} class:erledigt={a.status === 'erledigt'}>
    {#if v && v.art !== 'heute'}<Icon name="alert" size={13} />{:else if v}<Icon name="clock" size={13} />{/if}
    <span class="d">{formatDatum(f)}</span>
    {#if v}<span class="zusatz">· {kurz && v.art === 'ueberfaellig' ? `${v.tage} Tg. überfällig` : verzugText(v)}</span>{/if}
    {#if g}<span class="gef" title="Vorgänger {g.nr} im Verzug"><Icon name="alert" size={13} /> gefährdet</span>{/if}
  </span>
{/if}

<style>
  .fl {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .rot {
    color: var(--c-danger-text);
    font-weight: 600;
  }
  .heute {
    color: var(--c-warn-text);
    font-weight: 600;
  }
  .erledigt {
    color: var(--c-text-muted);
  }
  .zusatz {
    font-size: var(--fs-xs);
  }
  .gef {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    font-size: var(--fs-xs);
    font-weight: 700;
    color: var(--c-warn-text);
    background: var(--c-warn-soft);
    border-radius: 999px;
    padding: 0 6px;
  }
</style>
