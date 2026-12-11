<script lang="ts">
  // Brotkrumen (verlinkt) über fettem Seitentitel; rechts optionale Aktionen. Setzt document.title.
  import type { Snippet } from 'svelte';
  import type { Krume } from '../navigation';
  let { pfad, titel, testdaten = false, aktionen }: { pfad: (string | Krume)[]; titel: string; testdaten?: boolean; aktionen?: Snippet } = $props();
  const krumen = $derived(pfad.map((k) => (typeof k === 'string' ? { text: k } : k)));

  $effect(() => {
    const projekt = krumen.find((k) => k.projekt)?.text;
    document.title = [titel, projekt && !titel.includes(projekt) ? projekt : null, 'Projekt-Cockpit'].filter(Boolean).join(' · ');
  });
</script>

<div class="seitenkopf">
  <div>
    <nav aria-label="Brotkrumen" class="krumen">
      {#each krumen as k, i (i)}
        {#if i > 0}<span class="trenner" aria-hidden="true">›</span>{/if}
        {#if k.href}<a href={k.href}>{k.text}</a>{:else}<span>{k.text}</span>{/if}
      {/each}
    </nav>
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
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--sp-1);
  }
  .krumen a {
    color: var(--c-text-muted);
    text-decoration: none;
  }
  .krumen a:hover,
  .krumen a:focus-visible {
    color: var(--c-primary);
    text-decoration: underline;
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
