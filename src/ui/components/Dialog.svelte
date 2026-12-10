<script lang="ts">
  // Modaler Dialog auf Basis von <dialog> (Fokusfalle und Escape durch den Browser).
  import type { Snippet } from 'svelte';
  let {
    offen,
    titel,
    onschliessen,
    children,
    fuss,
    breite = 560,
  }: {
    offen: boolean;
    titel: string;
    onschliessen: () => void;
    children: Snippet;
    fuss?: Snippet;
    breite?: number;
  } = $props();
  let el: HTMLDialogElement | undefined = $state();
  const titelId = `dlg-${Math.random().toString(36).slice(2, 8)}`;

  $effect(() => {
    if (!el) return;
    if (offen && !el.open) el.showModal();
    if (!offen && el.open) el.close();
  });
</script>

<dialog
  bind:this={el}
  class="dlg"
  style="width: min({breite}px, 92vw)"
  aria-labelledby={titelId}
  onclose={() => offen && onschliessen()}
>
  {#if offen}
    <div class="dlg-kopf" id={titelId}>{titel}</div>
    <div class="dlg-inhalt">{@render children()}</div>
    {#if fuss}<div class="dlg-fuss">{@render fuss()}</div>{/if}
  {/if}
</dialog>
