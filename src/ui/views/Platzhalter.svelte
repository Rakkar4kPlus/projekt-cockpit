<script lang="ts">
  import type { Krume } from '../navigation';
  import Seitenkopf from '../components/Seitenkopf.svelte';
  let { titel, pfad, text }: { titel: string; pfad: (string | Krume)[]; text: string } = $props();
</script>

<Seitenkopf {pfad} {titel} />
<div class="karte box">
  <span class="pille pille-geplant">folgt</span>
  <p>{text}</p>
</div>

<style>
  .box {
    padding: var(--sp-8);
    max-width: 640px;
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
    align-items: flex-start;
  }
  p {
    margin: 0;
    color: var(--c-text-muted);
  }
</style>
