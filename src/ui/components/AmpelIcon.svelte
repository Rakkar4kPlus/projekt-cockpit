<script lang="ts">
  // Ampel nie nur über Farbe (WCAG 1.4.1): Form + Text für Screenreader.
  import type { Ampel } from '../../domain/kennzahlen';
  import { AMPEL_TEXT } from '../format';
  let { ampel, mitText = false, label }: { ampel: Ampel; mitText?: boolean; /** ersetzt den Standardtext (Titel, Screenreader) */ label?: string } = $props();
  const t = $derived(label ?? AMPEL_TEXT[ampel]);
</script>

<span class="ampel ampel-{ampel}" title={t}>
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
    {#if ampel === 'gruen'}
      <circle cx="8" cy="8" r="7" fill="var(--c-ok)" /><path d="M4.5 8.2l2.3 2.3 4.7-5" stroke="#fff" stroke-width="1.8" fill="none" />
    {:else if ampel === 'orange'}
      <path d="M8 1l7 13H1z" fill="var(--c-warn)" /><path d="M8 6v4M8 11.8v.4" stroke="#fff" stroke-width="1.8" />
    {:else if ampel === 'rot'}
      <circle cx="8" cy="8" r="7" fill="var(--c-danger)" /><path d="M5.3 5.3l5.4 5.4M10.7 5.3l-5.4 5.4" stroke="#fff" stroke-width="1.8" />
    {:else}
      <circle cx="8" cy="8" r="6" fill="none" stroke="var(--c-border-strong)" stroke-width="1.5" />
    {/if}
  </svg>
  {#if mitText}<span class="t">{t}</span>{:else}<span class="sr-only">{t}</span>{/if}
</span>

<style>
  .ampel {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: var(--fs-sm);
  }
  .ampel-gruen .t {
    color: var(--c-ok-text);
  }
  .ampel-orange .t {
    color: var(--c-warn-text);
  }
  .ampel-rot .t {
    color: var(--c-danger-text);
  }
  .ampel-neutral .t {
    color: var(--c-text-muted);
  }
</style>
