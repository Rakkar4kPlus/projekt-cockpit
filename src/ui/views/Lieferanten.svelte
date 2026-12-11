<script lang="ts">
  // Lieferantenliste (wird in Phase 3 bei der Belegerfassung automatisch aufgebaut).
  import { KRUME_PROJEKTE } from '../navigation';
  import Seitenkopf from '../components/Seitenkopf.svelte';
  import { app } from '../app.svelte';

  const liste = $derived([...(app.stand?.lieferanten.lieferanten ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'de-CH')));
  const anzahlBelege = $derived.by(() => {
    const m = new Map<string, number>();
    for (const pd of app.stand?.projekte ?? []) for (const b of pd.belege.belege) m.set(b.lieferantId, (m.get(b.lieferantId) ?? 0) + 1);
    return m;
  });
</script>

<Seitenkopf pfad={[KRUME_PROJEKTE, 'Stammdaten']} titel="Lieferanten" />

<section class="karte">
  {#if liste.length === 0}
    <p class="karte-inhalt muted">Noch keine Lieferanten. Sie werden ab Phase 3 bei der Belegerfassung automatisch angelegt.</p>
  {:else}
    <table class="daten">
      <thead><tr><th>Name</th><th>UID</th><th>IBAN</th><th class="num">Belege</th><th></th></tr></thead>
      <tbody>
        {#each liste as l (l.id)}
          <tr>
            <td>{l.name}</td>
            <td class="mono">{l.uid ?? '–'}</td>
            <td class="mono">{l.ibans?.join(', ') || '–'}</td>
            <td class="num">{anzahlBelege.get(l.id) ?? 0}</td>
            <td>{#if l.testdaten}<span class="pille pille-test">Testdaten</span>{/if}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
</section>
