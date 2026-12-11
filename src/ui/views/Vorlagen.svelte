<script lang="ts">
  // Einstellungen › Vorlagen (K1): vorhandene Kostenstruktur-Vorlagen ansehen; aktuelles Projekt als Vorlage speichern.
  import Icon from '../components/Icon.svelte';
  import { app } from '../app.svelte';
  import { baueIndex } from '../../domain/struktur';
  import { vorlageAusProjekt } from '../../domain/vorlage';

  let gewaehlt = $state('');
  let quelle = $state('');
  let name = $state('');
  let fehler = $state('');

  const vorlagen = $derived(app.stand?.vorlagen ?? []);
  const aktiv = $derived(vorlagen.find((v) => v.name === gewaehlt) ?? vorlagen.find((v) => v.name === app.config?.standardVorlage) ?? vorlagen[0]);
  const zeilen = $derived.by(() => {
    if (!aktiv) return [];
    const idx = baueIndex(aktiv.elemente);
    return idx.reihenfolge.map((e) => ({ e, ebene: idx.ebene(e.id), blatt: idx.istBlatt(e.id) }));
  });

  async function speichern(ev: SubmitEvent) {
    ev.preventDefault();
    fehler = '';
    const pd = app.stand?.projekte.find((p) => p.ordner === quelle);
    if (!pd) return void (fehler = 'Projekt wählen');
    const n = name.trim().toLowerCase().replace(/\s+/g, '-');
    if (!/^[a-z0-9äöü._-]+$/.test(n)) return void (fehler = 'Name: nur Buchstaben, Ziffern, - _ .');
    if (vorlagen.some((v) => v.name === n) && !confirm(`Vorlage «${n}» überschreiben?`)) return;
    await app.speichereVorlage(vorlageAusProjekt(pd.projekt, n, `aus ${pd.projekt.projektNr}`));
    gewaehlt = n;
    name = '';
  }
</script>

<div class="raster">
  <section class="karte">
    <div class="karte-kopf">
      <h2>Vorlage</h2>
      <select value={aktiv?.name ?? ''} onchange={(e) => (gewaehlt = e.currentTarget.value)} aria-label="Vorlage wählen">
        {#each vorlagen as v (v.name)}<option value={v.name}>{v.name}</option>{/each}
      </select>
    </div>
    {#if aktiv}
      <p class="karte-inhalt hinweis">{aktiv.beschreibung || '–'} · Nummern relativ zur Projektnummer; Budgets werden beim Anlegen auf 0 gesetzt.</p>
      <table class="daten">
        <thead><tr><th>Nummer (Suffix)</th><th>Bezeichnung</th><th>Typ</th></tr></thead>
        <tbody>
          {#each zeilen as z (z.e.id)}
            <tr>
              <td style="padding-left: {8 + z.ebene * 16}px" class="mono">{z.e.nummer || '‹Projektnr.›'}</td>
              <td>{z.e.bezeichnung}</td>
              <td class="muted">{z.blatt ? 'Blatt' : 'Summe'}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  </section>

  <form class="karte" onsubmit={speichern}>
    <div class="karte-kopf"><h2>Projekt als Vorlage speichern</h2></div>
    <div class="karte-inhalt stapel">
      <div class="feld">
        <label for="vq">Projekt</label>
        <select id="vq" bind:value={quelle}>
          <option value="">– wählen –</option>
          {#each app.stand?.projekte ?? [] as pd (pd.ordner)}<option value={pd.ordner}>{pd.projekt.projektNr} · {pd.projekt.bezeichnung}</option>{/each}
        </select>
      </div>
      <div class="feld">
        <label for="vn">Name der Vorlage</label>
        <input id="vn" bind:value={name} placeholder="z. B. kostenstruktur-umbau" />
        <span class="hinweis">Gespeichert als vorlagen/&lt;name&gt;.json im Datenordner. Struktur wird übernommen, Budgets nicht.</span>
      </div>
      {#if fehler}<p class="fehlertext" role="alert">{fehler}</p>{/if}
      <div><button class="btn btn-primary" type="submit"><Icon name="copy" /> Als Vorlage speichern</button></div>
    </div>
  </form>
</div>

<style>
  .raster {
    display: grid;
    grid-template-columns: 2fr 1fr;
    gap: var(--sp-4);
    align-items: start;
  }
  .stapel {
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
  }
  p {
    margin: 0;
  }
</style>
