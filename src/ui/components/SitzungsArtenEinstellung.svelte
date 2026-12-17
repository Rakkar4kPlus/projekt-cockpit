<script lang="ts">
  // Einstellungen → Allgemein: Sitzungsarten (F1: Standardarten + eigene). Kürzel = Präfix der Sitzungsnummer.
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { artInGebrauch, neuerArtKey, pruefeArten, sitzungsArten, STANDARD_SITZUNGSARTEN } from '../../domain/sitzungen';
  import type { SitzungsArt } from '../../domain/types';

  const c = $derived(app.config!);
  let arten = $state<SitzungsArt[]>([]);
  let fehler = $state<string[]>([]);
  function laden(l: readonly SitzungsArt[]) {
    arten = l.map((a) => ({ ...a }));
    fehler = [];
  }
  $effect(() => {
    void app.config;
    laden(sitzungsArten(app.config));
  });
  const alle = $derived((app.stand?.projekte ?? []).map((p) => p.sitzungen));
  const gebrauch = (key: string) => artInGebrauch(key, alle);

  function hinzu() {
    arten = [...arten, { key: '', name: '', kurz: '' }];
    setTimeout(() => document.querySelector<HTMLInputElement>(`#sa-name-${arten.length - 1}`)?.focus());
  }
  function weg(i: number) {
    const a = arten[i]!;
    const n = a.key ? gebrauch(a.key) : 0;
    if (n) {
      fehler = [`«${a.name}» wird in ${n} Sitzung${n === 1 ? '' : 'en'} verwendet und kann nicht entfernt werden (umbenennen ist möglich).`];
      return;
    }
    arten = arten.filter((_, j) => j !== i);
  }
  async function speichern(ev: SubmitEvent) {
    ev.preventDefault();
    const l: SitzungsArt[] = [];
    for (const a of arten) l.push({ key: a.key || neuerArtKey(a.name, [...arten, ...l]), name: a.name.trim(), kurz: a.kurz.trim().toUpperCase() });
    // entfernte, aber verwendete Arten (z. B. durch «Standard») bleiben erhalten
    const fehlend = sitzungsArten(c).filter((a) => !l.some((x) => x.key === a.key) && gebrauch(a.key));
    const f = pruefeArten(l);
    if (fehlend.length) f.push(`In Gebrauch und nicht entfernbar: ${fehlend.map((a) => a.name).join(', ')}`);
    fehler = f;
    if (f.length) return;
    await app.speichereConfig({ ...c, sitzungsArten: l });
  }
</script>

<form class="karte breit" onsubmit={speichern} aria-labelledby="sa-titel">
  <div class="karte-kopf">
    <h2 id="sa-titel">Sitzungsarten</h2>
    <div class="knoepfe">
      <button type="button" class="btn btn-sm" onclick={() => laden(STANDARD_SITZUNGSARTEN)}>Standard</button>
      <button type="button" class="btn btn-sm" onclick={() => laden(sitzungsArten(c))}>Zurücksetzen</button>
      <button type="submit" class="btn btn-primary btn-sm">Speichern</button>
    </div>
  </div>
  <div class="karte-inhalt">
    <p class="hinweis">Das Kürzel bildet die Sitzungsnummer (z. B. JF-03). Arten, die in einer Sitzung verwendet werden, lassen sich umbenennen, aber nicht entfernen.</p>
    <table class="daten arten">
      <thead><tr><th>Name</th><th>Kürzel</th><th class="num">Sitzungen</th><th><span class="sr-only">Aktion</span></th></tr></thead>
      <tbody>
        {#each arten as a, i (i)}
          {@const n = a.key ? gebrauch(a.key) : 0}
          <tr>
            <td><input id="sa-name-{i}" bind:value={a.name} aria-label="Name Sitzungsart {i + 1}" placeholder="z. B. Lenkungsausschuss" /></td>
            <td><input bind:value={a.kurz} aria-label="Kürzel Sitzungsart {i + 1}" size="5" maxlength="5" class="mono" /></td>
            <td class="num">{n || '–'}</td>
            <td><button type="button" class="btn btn-sm" onclick={() => weg(i)} disabled={n > 0} title={n ? 'In Gebrauch – nicht entfernbar' : 'Entfernen'} aria-label="Sitzungsart {a.name} entfernen"><Icon name="x" size={12} /></button></td>
          </tr>
        {/each}
      </tbody>
    </table>
    <button type="button" class="btn btn-sm hinzu" onclick={hinzu}><Icon name="plus" size={12} /> Art hinzufügen</button>
    {#if fehler.length}<div class="fehlertext" role="alert">{#each fehler as x (x)}<div>{x}</div>{/each}</div>{/if}
  </div>
</form>

<style>
  .arten {
    max-width: 560px;
  }
  .hinzu {
    margin-top: var(--sp-2);
  }
</style>
