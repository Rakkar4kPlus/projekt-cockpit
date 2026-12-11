<script lang="ts">
  // Status einer Aufgabe (M3) als Pille: Icon + Text (nie nur Farbe).
  import Icon from './Icon.svelte';
  import { STATUS_TEXT } from '../../domain/planung';
  import type { AufgabeStatus } from '../../domain/types';
  let { status, wartetAuf }: { status: AufgabeStatus; wartetAuf?: string } = $props();
  const ICON: Record<AufgabeStatus, string> = { offen: 'circle', inArbeit: 'halfcircle', wartet: 'pause', erledigt: 'checkCircle' };
</script>

<span class="st st-{status}"><Icon name={ICON[status]} size={12} />{STATUS_TEXT[status]}</span>{#if status === 'wartet' && wartetAuf}<span class="auf" title="wartet auf {wartetAuf}">auf: {wartetAuf}</span>{/if}

<style>
  .st {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: var(--fs-xs);
    font-weight: 600;
    border-radius: 999px;
    padding: 1px 8px 1px 6px;
    white-space: nowrap;
  }
  .st-offen {
    background: var(--c-surface-sunken);
    color: var(--c-text-muted);
  }
  .st-inArbeit {
    background: var(--c-primary-soft);
    color: var(--c-primary);
  }
  .st-wartet {
    background: var(--c-warn-soft);
    color: var(--c-warn-text);
  }
  .st-erledigt {
    background: var(--c-ok-soft);
    color: var(--c-ok-text);
  }
  .auf {
    font-size: var(--fs-xs);
    color: var(--c-text-muted);
    margin-left: 6px;
    white-space: nowrap;
  }
</style>
