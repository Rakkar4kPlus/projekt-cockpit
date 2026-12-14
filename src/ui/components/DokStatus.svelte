<script lang="ts">
  // Status eines C&Q-Dokuments als Pille: Icon + Text (nie nur Farbe). kurz = Matrix-Kurztext.
  import Icon from './Icon.svelte';
  import { istErledigt, statusKurz, statusText } from '../../domain/dokumente';
  import type { DokAblauf, DokStatus } from '../../domain/types';
  let { status, ablauf, kurz = false }: { status: DokStatus; ablauf: DokAblauf; kurz?: boolean } = $props();
  const fertig = $derived(status !== 'entfaellt' && istErledigt(status, ablauf));
  const icon = $derived(status === 'entfaellt' ? 'x' : fertig ? 'checkCircle' : status === 'entwurf' ? 'circle' : 'halfcircle');
  const klasse = $derived(status === 'entfaellt' ? 'na' : fertig ? 'ok' : status === 'entwurf' ? 'neu' : status === 'nachgenehmigung' || status === 'inPruefung' ? 'pruef' : 'lauf');
</script>

<span class="st st-{klasse}" title={kurz ? statusText(status, ablauf) : undefined}><Icon name={icon} size={12} />{kurz ? statusKurz(status, ablauf) : statusText(status, ablauf)}{#if kurz}<span class="sr-only"> ({statusText(status, ablauf)})</span>{/if}</span>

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
  .st-neu {
    background: var(--c-surface-sunken);
    color: var(--c-text-muted);
  }
  .st-pruef {
    background: var(--c-warn-soft);
    color: var(--c-warn-text);
  }
  .st-lauf {
    background: var(--c-primary-soft);
    color: var(--c-primary);
  }
  .st-ok {
    background: var(--c-ok-soft);
    color: var(--c-ok-text);
  }
  .st-na {
    background: transparent;
    color: var(--c-text-muted);
    border: 1px dashed var(--c-border);
  }
</style>
