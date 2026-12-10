<script lang="ts">
  // Breadcrumb über fettem Seitentitel; rechts optionale Aktionen.
  import type { Snippet } from 'svelte';
  let { pfad, titel, testdaten = false, aktionen }: { pfad: string[]; titel: string; testdaten?: boolean; aktionen?: Snippet } = $props();
</script>

<div class="seitenkopf">
  <div>
    <nav aria-label="Brotkrumen" class="krumen">{pfad.join(' › ')}</nav>
    <h1>{titel} {#if testdaten}<span class="pille pille-test">Testdaten</span>{/if}</h1>
  </div>
  {#if aktionen}<div class="aktionen">{@render aktionen()}</div>{/if}
</div>

<style>
  .seitenkopf {
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: var(--sp-4);
    margin-bottom: var(--sp-5);
    flex-wrap: wrap;
  }
  .krumen {
    font-size: var(--fs-sm);
    color: var(--c-text-muted);
    margin-bottom: 2px;
  }
  h1 {
    font-size: var(--fs-xl);
    display: flex;
    align-items: center;
    gap: var(--sp-3);
  }
  .aktionen {
    display: flex;
    gap: var(--sp-2);
    flex-wrap: wrap;
  }
</style>
