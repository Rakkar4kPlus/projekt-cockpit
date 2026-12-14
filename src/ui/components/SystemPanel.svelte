<script lang="ts">
  import { onMount } from 'svelte';
  // Detail-Panel eines Systems (06-dokumente.md §1): System-ID, Name, Einstufung, GAMP, Part 11, Kostenelement.
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { risikoLoeschHinweis, risikoLoeschSperre } from '../risiken';
  import type { ProjektDaten } from '../../storage/repository';
  import type { CqSystem } from '../../domain/types';
  import { zeitstempel } from '../../domain/money';
  import { neueId } from '../../domain/struktur';
  import { neuesSystem, pruefeSystem, sollTypen, systemLoeschbar } from '../../domain/dokumente';
  import { systemLoeschen, systemSpeichern } from '../dokumente';

  let {
    pd,
    systemId,
    onschliessen,
    ongeoeffnet,
    onneuesDokument,
  }: { pd: ProjektDaten; systemId: string; onschliessen: () => void; ongeoeffnet?: (id: string) => void; onneuesDokument?: (systemId: string) => void } = $props();

  const neu = $derived(systemId === 'neu');
  const s = $derived(neu ? undefined : pd.cq.systeme.find((x) => x.id === systemId));
  const vorlage = $derived(app.dokVorlageFuer(pd));

  type Form = { nr: string; name: string; impact: CqSystem['impact']; komplexitaet: CqSystem['komplexitaet']; gamp: string; part11: boolean; elementId: string; notiz: string };
  function formVon(x?: CqSystem): Form {
    return x
      ? { nr: x.nr, name: x.name, impact: x.impact, komplexitaet: x.komplexitaet, gamp: x.gamp ?? '', part11: !!x.part11, elementId: x.elementId ?? '', notiz: x.notiz ?? '' }
      : { nr: '', name: '', impact: 'direkt', komplexitaet: 'komplex', gamp: '', part11: false, elementId: '', notiz: '' };
  }
  // svelte-ignore state_referenced_locally
  let f = $state<Form>(formVon(s));
  // svelte-ignore state_referenced_locally
  let geladen = $state.raw<Form>(formVon(s));
  const ungespeichert = $derived(JSON.stringify(f) !== JSON.stringify(geladen));
  $effect(() => {
    app.dokUngespeichert = ungespeichert;
  });
  $effect(() => () => (app.dokUngespeichert = false));

  let fehler = $state<string[]>([]);
  let laeuft = $state(false);
  let nrFeld: HTMLInputElement | undefined = $state();
  $effect(() => {
    if (neu) nrFeld?.focus();
  });

  const anzahlDok = $derived(s ? pd.cq.dokumente.filter((d) => d.systemId === s.id).length : 0);
  const sollVorschau = $derived(sollTypen(vorlage, { id: '', nr: '', name: '', impact: f.impact, komplexitaet: f.komplexitaet, erstellt: '', geaendert: '' }));
  const einstufungGeaendert = $derived(!!s && (s.impact !== f.impact || s.komplexitaet !== f.komplexitaet));

  async function speichern(e: SubmitEvent) {
    e.preventDefault();
    if (laeuft) return;
    const jetzt = zeitstempel();
    const x: CqSystem = s
      ? { ...s, nr: f.nr, name: f.name, impact: f.impact, komplexitaet: f.komplexitaet, part11: f.part11, elementId: f.elementId, notiz: f.notiz }
      : neuesSystem({ id: neueId(), nr: f.nr, name: f.name, impact: f.impact, komplexitaet: f.komplexitaet, part11: f.part11, elementId: f.elementId, notiz: f.notiz, sort: (Math.max(0, ...pd.cq.systeme.map((y) => y.sort ?? 0)) + 10) }, jetzt);
    if (f.gamp === '1' || f.gamp === '3' || f.gamp === '4' || f.gamp === '5') x.gamp = f.gamp;
    else delete x.gamp;
    const p = pruefeSystem(x, pd.cq.systeme);
    fehler = p.fehler;
    if (p.fehler.length) return;
    laeuft = true;
    try {
      if (await systemSpeichern(pd, x)) {
        const g = app.stand?.projekte.find((q) => q.ordner === pd.ordner)?.cq.systeme.find((y) => y.id === x.id);
        f = formVon(g);
        geladen = formVon(g);
        app.dokUngespeichert = false;
        if (neu) ongeoeffnet?.(x.id);
      }
    } finally {
      laeuft = false;
    }
  }
  async function loeschen() {
    if (!s) return;
    const l = systemLoeschbar(s.id, pd.cq);
    if (!l.ok) {
      app.melde('fehler', l.grund!);
      return;
    }
    // QA R2 B4: Sperre (fehlerhafte risiken.json) vor der Rückfrage melden
    const sperreRisiko = risikoLoeschSperre(pd);
    if (sperreRisiko) {
      app.melde('fehler', sperreRisiko);
      return;
    }
    if (!confirm(`System «${s.nr} ${s.name}» löschen?${risikoLoeschHinweis(pd, 'system', s.id)}`)) return;
    if (await systemLoeschen(pd, s.id)) {
      app.dokUngespeichert = false;
      onschliessen();
    }
  }
  function schliessen() {
    if (ungespeichert && !confirm('Ungespeicherte Änderungen verwerfen?')) return;
    app.dokUngespeichert = false;
    onschliessen();
  }
  const kurz = (k: string) => vorlage.typen.find((t) => t.key === k)?.kurz ?? k;
  // QA D2 B4: Fokus ins Panel
  let panelEl: HTMLElement | undefined = $state();
  onMount(() => panelEl?.focus({ preventScroll: true }));
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) schliessen(); }} />

<aside class="karte panel" bind:this={panelEl} tabindex="-1" aria-label={neu ? 'Neues System' : `System ${s?.nr ?? ''}`}>
  <div class="kopf">
    <div>
      <h2>{neu ? 'Neues System' : s ? `${s.nr} ${s.name}` : 'System nicht gefunden'}</h2>
      {#if s}<p class="hinweis">{anzahlDok} Dokument{anzahlDok === 1 ? '' : 'e'}</p>{/if}
    </div>
    <button class="schliessen" onclick={schliessen} aria-label="Details schliessen"><Icon name="x" /></button>
  </div>
  {#if neu || s}
    <form class="formular" onsubmit={speichern} novalidate>
      <section>
        <div class="zwei">
          <div class="feld"><label for="sp-nr">System-ID</label><input id="sp-nr" bind:this={nrFeld} bind:value={f.nr} placeholder="z. B. R-201" /></div>
          <div class="feld"><label for="sp-name">Name</label><input id="sp-name" bind:value={f.name} placeholder="z. B. Reaktor 200 L" /></div>
        </div>
        <fieldset>
          <legend>Einstufung (SIA)</legend>
          <div class="zwei">
            <div class="radios" role="radiogroup" aria-label="Impact">
              <label><input type="radio" bind:group={f.impact} value="direkt" /> direkt</label>
              <label><input type="radio" bind:group={f.impact} value="nichtDirekt" /> nicht direkt</label>
            </div>
            <div class="radios" role="radiogroup" aria-label="Komplexität">
              <label><input type="radio" bind:group={f.komplexitaet} value="komplex" /> komplex</label>
              <label><input type="radio" bind:group={f.komplexitaet} value="einfach" /> einfach (COTS)</label>
            </div>
          </div>
        </fieldset>
        <div class="zwei">
          <div class="feld">
            <label for="sp-gamp">GAMP-Kategorie</label>
            <select id="sp-gamp" bind:value={f.gamp}>
              <option value="">– keine –</option>
              {#each ['1', '3', '4', '5'] as g (g)}<option value={g}>Kat. {g}</option>{/each}
            </select>
          </div>
          <label class="check"><input type="checkbox" bind:checked={f.part11} /> 21 CFR Part 11 relevant</label>
        </div>
        {#if (f.gamp === '4' || f.gamp === '5') && f.komplexitaet === 'einfach'}
          <p class="warntext">⚠ Einfache Systeme mit GAMP 4/5 folgen in der Regel dem Ablauf für komplexe Systeme.</p>
        {/if}
        <p class="hinweis">Soll-Dokumente: {sollVorschau.map(kurz).join(', ') || '–'}</p>
        {#if einstufungGeaendert && anzahlDok}<p class="warntext">⚠ Einstufung geändert: bestehende Dokumente bleiben, die Soll-Dokumente in der Matrix passen sich an.</p>{/if}
      </section>
      <section>
        <div class="feld">
          <label for="sp-el">Bezug Kostenelement <span class="hinweis">optional</span></label>
          <select id="sp-el" bind:value={f.elementId}>
            <option value="">– kein –</option>
            {#each pd.projekt.elemente as e (e.id)}<option value={e.id}>{e.nummer} · {e.bezeichnung}</option>{/each}
          </select>
        </div>
        <div class="feld"><label for="sp-notiz">Notiz</label><textarea id="sp-notiz" rows="3" bind:value={f.notiz}></textarea></div>
      </section>
      <div class="fuss">
        {#if ungespeichert && !neu}<p class="hinweis">Ungespeicherte Änderungen</p>{/if}
        {#if fehler.length}<div role="alert">{#each fehler as x (x)}<p class="fehlertext">{x}</p>{/each}</div>{/if}
        <div class="knoepfe">
          <button class="btn btn-primary" type="submit" disabled={laeuft}>{neu ? 'Anlegen' : 'Speichern'}</button>
          <button class="btn" type="button" onclick={schliessen}>Schliessen</button>
          {#if s}<button class="btn" type="button" onclick={() => onneuesDokument?.(s.id)}><Icon name="plus" size={14} /> Dokument</button>{/if}
          {#if s}<button class="btn btn-danger loesch" type="button" onclick={loeschen} title={anzahlDok ? 'Nur ohne Dokumente löschbar' : ''}><Icon name="trash" size={14} /> Löschen</button>{/if}
        </div>
      </div>
    </form>
  {/if}
</aside>

<style>
  .panel {
    position: sticky;
    top: 0;
    max-height: calc(100vh - var(--h-header) - 48px);
    overflow-y: auto;
  }
  .panel:focus {
    outline: none;
  }
  .panel:focus-visible {
    outline: 2px solid var(--c-primary);
  }
  @media (max-width: 1599px) {
    .panel {
      position: fixed;
      top: calc(var(--h-header) + 16px);
      right: 16px;
      width: 400px;
      max-height: calc(100vh - var(--h-header) - 32px);
      box-shadow: var(--shadow-float);
      z-index: 20;
    }
  }
  .kopf {
    display: flex;
    justify-content: space-between;
    gap: var(--sp-2);
    padding: var(--sp-4);
    border-bottom: 1px solid var(--c-border);
  }
  h2 {
    font-size: var(--fs-md);
    margin: 0 0 4px;
  }
  .kopf .hinweis {
    margin: 0;
  }
  .schliessen {
    border: 0;
    background: none;
    color: var(--c-primary);
    cursor: pointer;
    align-self: flex-start;
    padding: 4px;
  }
  section {
    padding: var(--sp-3) var(--sp-4);
    border-bottom: 1px solid var(--c-border);
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
  }
  fieldset {
    border: 1px solid var(--c-border);
    border-radius: var(--r-sm);
    padding: var(--sp-2) var(--sp-3);
    margin: 0;
  }
  legend {
    font-size: var(--fs-sm);
    font-weight: 600;
    padding: 0 4px;
  }
  .radios {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .radios label,
  .check {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .formular {
    display: flex;
    flex-direction: column;
  }
  .zwei {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--sp-2);
  }
  .fuss {
    padding: var(--sp-3) var(--sp-4) var(--sp-4);
    display: flex;
    flex-direction: column;
    gap: var(--sp-2);
  }
  .knoepfe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-2);
  }
  .loesch {
    margin-left: auto;
  }
  .warntext {
    color: var(--c-warn-text);
    margin: 0;
    font-size: var(--fs-sm);
  }
</style>
