<script lang="ts">
  // Planung P2 – Board (M3): feste Spalten Offen / In Arbeit / Wartet auf / Erledigt (letzte 30 Tage, N5).
  // Status ändern per Menü «…» (Tastatur: Umschalt+F10 / Kontextmenü-Taste) oder per Ziehen mit der Maus.
  import Icon from '../components/Icon.svelte';
  import Dialog from '../components/Dialog.svelte';
  import AufgabeStatus from '../components/AufgabeStatus.svelte';
  import Faelligkeit from '../components/Faelligkeit.svelte';
  import { app, routeZuHash } from '../app.svelte';
  import type { ProjektDaten } from '../../storage/repository';
  import type { Aufgabe, AufgabeArt, AufgabeStatus as Status } from '../../domain/types';
  import { formatDatum, heuteIso, parseDatum } from '../../domain/money';
  import { ART_TEXT, BOARD_ERLEDIGT_TAGE, STATUS_REIHE, STATUS_TEXT, boardSpalten, faelligkeit, gefaehrdetDurch, istImVerzug, verzug, verzugText } from '../../domain/planung';
  import { statusAendern, wartetAufVorschlaege } from '../planung';

  let { pd, gewaehlt, onoeffne }: { pd: ProjektDaten; gewaehlt?: string; onoeffne: (id: string) => void } = $props();

  const heute = $derived(heuteIso(app.jetzt));
  const alle = $derived(pd.planung.aufgaben);
  const personen = $derived(app.stand?.personen.personen ?? []);
  const personNach = $derived(new Map(personen.map((p) => [p.id, p])));
  const elementNach = $derived(new Map(pd.projekt.elemente.map((e) => [e.id, e])));
  const projektNr = $derived(pd.projekt.projektNr);

  let fPerson = $state('');
  let fArt = $state<'' | AufgabeArt>('');
  let fBis = $state('');
  let fVerzug = $state(false);

  const gefiltert = $derived.by(() => {
    const bis = fBis.trim() ? parseDatum(fBis) : null;
    return alle.filter((a) => {
      if (fPerson && a.verantwortlich !== fPerson) return false;
      if (fArt && a.art !== fArt) return false;
      if (bis && a.status !== 'erledigt') {
        const f = faelligkeit(a);
        if (!f || f > bis) return false;
      }
      if (fVerzug && !istImVerzug(a, heute)) return false;
      return true;
    });
  });
  const spalten = $derived(boardSpalten(gefiltert, heute));

  function kurzElement(id?: string): string {
    const e = id ? elementNach.get(id) : undefined;
    if (!e) return '';
    return e.nummer.startsWith(projektNr) ? e.nummer.slice(projektNr.length) : e.nummer;
  }

  // ---- Statuswechsel (mit Pflichtabfrage «Wartet auf», N5)
  let ansage = $state('');
  let wartetFuer = $state<Aufgabe | null>(null);
  let wartetText = $state('');
  let wartetFehler = $state('');

  async function wechsle(a: Aufgabe, s: Status) {
    menuFuer = null;
    if (s === a.status) return fokusKarte(a.id);
    if (s === 'wartet') {
      wartetFuer = a;
      wartetText = a.wartetAuf ?? '';
      wartetFehler = '';
      return;
    }
    if (await statusAendern(pd, a, s)) ansage = `${a.nr} nach «${STATUS_TEXT[s]}» verschoben`;
    fokusKarte(a.id);
  }

  async function wartetBestaetigen(e: SubmitEvent) {
    e.preventDefault();
    const a = wartetFuer;
    if (!a) return;
    if (!wartetText.trim()) return void (wartetFehler = 'Bitte angeben, auf wen gewartet wird (Pflichtfeld).');
    wartetFuer = null;
    if (await statusAendern(pd, a, 'wartet', wartetText)) ansage = `${a.nr} nach «Wartet auf» verschoben (${wartetText.trim()})`;
    fokusKarte(a.id);
  }

  /** Vorgelesener Text der Karte (QA P2 B7): Inhalt statt nur Titel. */
  function karteText(a: Aufgabe): string {
    const t = [`${a.nr} ${a.titel}`, ART_TEXT[a.art], STATUS_TEXT[a.status]];
    if (a.status === 'wartet' && a.wartetAuf) t.push(`wartet auf ${a.wartetAuf}`);
    const p = a.verantwortlich ? personNach.get(a.verantwortlich) : undefined;
    if (p) t.push(`verantwortlich ${p.name}`);
    if (a.status === 'erledigt') {
      if (a.erledigtAm) t.push(`erledigt ${formatDatum(a.erledigtAm)}`);
    } else {
      const f = faelligkeit(a);
      if (f) t.push(`fällig ${formatDatum(f)}`);
      const v = verzug(a, heute);
      if (v) t.push(verzugText(v));
      const g = gefaehrdetDurch(a, alle, heute);
      if (g) t.push(`gefährdet, Vorgänger ${g.nr} im Verzug`);
      if (a.art === 'vorgang') t.push(`${Math.round((a.fortschrittBp ?? 0) / 100)} % erledigt`);
    }
    return `${t.join(', ')}. Enter öffnet Details, Umschalt+F10 ändert den Status.`;
  }

  function fokusKarte(id: string) {
    queueMicrotask(() => document.querySelector<HTMLElement>(`[data-karte="${CSS.escape(id)}"]`)?.focus());
  }

  // ---- Menü je Karte
  let menuFuer = $state<string | null>(null);
  let menuEl: HTMLElement | undefined = $state();

  function menuOeffnen(id: string) {
    menuFuer = id;
    queueMicrotask(() => menuEl?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus());
  }
  function menuTaste(e: KeyboardEvent, a: Aufgabe) {
    const items = [...(menuEl?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(i + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(i - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      menuFuer = null;
      fokusKarte(a.id);
    }
  }
  function karteTaste(e: KeyboardEvent, a: Aufgabe) {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onoeffne(a.id);
    } else if ((e.shiftKey && e.key === 'F10') || e.key === 'ContextMenu') {
      e.preventDefault();
      menuOeffnen(a.id);
    }
  }
  function aussenKlick(e: MouseEvent) {
    if (menuFuer && menuEl && !menuEl.contains(e.target as Node) && !(e.target as HTMLElement).closest('.menu-knopf')) menuFuer = null;
  }

  // ---- Ziehen (Maus); Tastatur-Alternative ist das Menü
  let gezogen = $state<string | null>(null);
  let ueber = $state<Status | null>(null);
  function ablegen(e: DragEvent, s: Status) {
    e.preventDefault();
    ueber = null;
    const id = e.dataTransfer?.getData('text/plain') || gezogen;
    gezogen = null;
    const a = alle.find((x) => x.id === id);
    if (a) void wechsle(a, s);
  }

  const SPALTEN: { id: Status; zusatz?: string }[] = [
    { id: 'offen' },
    { id: 'inArbeit' },
    { id: 'wartet', zusatz: 'mit «auf wen»' },
    { id: 'erledigt', zusatz: `letzte ${BOARD_ERLEDIGT_TAGE} Tage` },
  ];
</script>

<svelte:window onclick={aussenKlick} />

<div class="filter" role="search" aria-label="Board filtern">
  <select bind:value={fPerson} aria-label="Person">
    <option value="">Person: Alle</option>
    {#each personen.filter((p) => p.aktiv || alle.some((a) => a.verantwortlich === p.id)) as p (p.id)}<option value={p.id}>{p.kuerzel} – {p.name}</option>{/each}
  </select>
  <select bind:value={fArt} aria-label="Art">
    <option value="">Art: Alle</option>
    {#each ['pendenz', 'vorgang', 'meilenstein'] as const as x (x)}<option value={x}>{ART_TEXT[x]}</option>{/each}
  </select>
  <input bind:value={fBis} placeholder="fällig bis TT.MM.JJJJ" aria-label="fällig bis" class="datum" />
  <label class="check"><input type="checkbox" bind:checked={fVerzug} /> nur im Verzug</label>
  <span class="hinweis rechts">Spalten fest · nach Fälligkeit sortiert · Status per «…» oder Ziehen</span>
</div>

<div class="board">
  {#each SPALTEN as sp (sp.id)}
    {@const karten = spalten[sp.id]}
    <section
      class="spalte"
      class:ziel={ueber === sp.id}
      aria-labelledby="sp-{sp.id}"
      ondragover={(e) => { if (gezogen) { e.preventDefault(); ueber = sp.id; } }}
      ondragleave={(e) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) ueber = null; }}
      ondrop={(e) => ablegen(e, sp.id)}
    >
      <h2 id="sp-{sp.id}" class="spaltenkopf">
        <AufgabeStatus status={sp.id} /> <span class="anz">{karten.length}</span>
        {#if sp.zusatz}<span class="hinweis zusatz">{sp.zusatz}</span>{/if}
      </h2>
      <ul class="karten">
        {#each karten as a (a.id)}
          {@const p = a.verantwortlich ? personNach.get(a.verantwortlich) : undefined}
          {@const imVerzug = istImVerzug(a, heute)}
          <li>
            <div
              class="karte-a"
              class:rot={imVerzug}
              class:gewaehlt={a.id === gewaehlt}
              class:zieht={gezogen === a.id}
              data-karte={a.id}
              tabindex="0"
              role="button"
              aria-label={karteText(a)}
              draggable="true"
              ondragstart={(e) => { gezogen = a.id; e.dataTransfer?.setData('text/plain', a.id); }}
              ondragend={() => { gezogen = null; ueber = null; }}
              onclick={() => onoeffne(a.id)}
              onkeydown={(e) => karteTaste(e, a)}
            >
              <div class="k-kopf">
                <span class="mono nr">{a.nr}</span>
                <span class="art art-{a.art}">{ART_TEXT[a.art]}</span>
                {#if a.quelle}<span class="quelle">· {a.quelle}</span>{/if}
              </div>
              <div class="k-titel">{a.titel}</div>
              <div class="k-fuss">
                {#if p}<span class="kuerzel" title={p.name}>{p.kuerzel}</span>{/if}
                {#if a.status === 'erledigt'}<span class="muted">erledigt {a.erledigtAm?.split('-').reverse().join('.')}</span>{:else}<Faelligkeit {a} {alle} {heute} kurz />{/if}
                {#if a.elementId}<span class="mono el" title={elementNach.get(a.elementId)?.bezeichnung}>{kurzElement(a.elementId)}</span>{/if}
              </div>
              {#if a.status === 'wartet' && a.wartetAuf}<div class="wartet"><Icon name="pause" size={12} /> wartet auf: {a.wartetAuf}</div>{/if}
              {#if a.art === 'vorgang' && a.status !== 'erledigt'}<div class="fs" aria-label="{Math.round((a.fortschrittBp ?? 0) / 100)} % erledigt"><span style="width: {(a.fortschrittBp ?? 0) / 100}%"></span></div>{/if}
            </div>
            <button
              class="menu-knopf"
              aria-haspopup="menu"
              aria-expanded={menuFuer === a.id}
              aria-label="Status ändern: {a.nr}"
              onclick={(e) => { e.stopPropagation(); menuFuer === a.id ? (menuFuer = null) : menuOeffnen(a.id); }}
            ><Icon name="dots" size={16} /></button>
            {#if menuFuer === a.id}
              <div class="menu" role="menu" aria-label="Status ändern" bind:this={menuEl} tabindex="-1" onkeydown={(e) => menuTaste(e, a)}>
                <div class="menu-titel" aria-hidden="true">Status ändern</div>
                {#each STATUS_REIHE as s (s)}
                  <button role="menuitemradio" aria-checked={a.status === s} class:aktuell={a.status === s} onclick={() => wechsle(a, s)}>
                    <span class="haken" aria-hidden="true">{a.status === s ? '✓' : ''}</span>{STATUS_TEXT[s]}{s === 'wartet' ? ' …' : ''}
                  </button>
                {/each}
                <hr />
                <button role="menuitem" onclick={() => { menuFuer = null; onoeffne(a.id); }}><span class="haken"></span>Details öffnen</button>
              </div>
            {/if}
          </li>
        {:else}
          <li class="leer">–</li>
        {/each}
      </ul>
      {#if sp.id === 'erledigt' && spalten.aeltereErledigte > 0}
        <a class="hinweis aelter" href={routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'planung', planTab: 'aufgaben' })}>{spalten.aeltereErledigte} ältere Erledigte in der Liste</a>
      {/if}
    </section>
  {/each}
</div>
<p class="sr-only" aria-live="polite">{ansage}</p>

<Dialog offen={!!wartetFuer} titel="Wartet auf …" onschliessen={() => { const a = wartetFuer; wartetFuer = null; if (a) fokusKarte(a.id); }} breite={440}>
  <form id="wartet-form" class="formular" onsubmit={wartetBestaetigen}>
    <p>{wartetFuer?.nr} {wartetFuer?.titel}</p>
    <div class="feld">
      <label for="wf-text">Auf wen wird gewartet? <span class="pflicht">Pflicht</span></label>
      <!-- svelte-ignore a11y_autofocus -->
      <input id="wf-text" bind:value={wartetText} list="wf-liste" placeholder="Person oder Lieferant" autofocus aria-required="true" />
      <datalist id="wf-liste">{#each wartetAufVorschlaege() as n (n)}<option value={n}></option>{/each}</datalist>
    </div>
    {#if wartetFehler}<p class="fehlertext" role="alert">{wartetFehler}</p>{/if}
  </form>
  {#snippet fuss()}
    <button class="btn" type="button" onclick={() => { const a = wartetFuer; wartetFuer = null; if (a) fokusKarte(a.id); }}>Abbrechen</button>
    <button class="btn btn-primary" type="submit" form="wartet-form">Übernehmen</button>
  {/snippet}
</Dialog>

<style>
  .filter {
    display: flex;
    gap: var(--sp-2);
    align-items: center;
    flex-wrap: wrap;
    margin-bottom: var(--sp-3);
  }
  .filter select,
  .filter input {
    height: 32px;
  }
  .datum {
    width: 170px;
  }
  .check {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .rechts {
    margin-left: auto;
  }
  .board {
    display: grid;
    grid-template-columns: repeat(4, minmax(220px, 1fr));
    gap: var(--sp-3);
    align-items: start;
    overflow-x: auto;
  }
  .spalte {
    background: var(--c-surface-sunken);
    border: 1px solid var(--c-border);
    border-radius: var(--r-lg);
    padding: var(--sp-2);
    min-height: 200px;
  }
  .spalte.ziel {
    outline: 2px dashed var(--c-primary);
    outline-offset: -2px;
    background: var(--c-primary-soft);
  }
  .spaltenkopf {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
    font-size: var(--fs-sm);
    margin: 0 0 var(--sp-2);
    padding: 2px 4px;
  }
  .anz {
    font-size: var(--fs-xs);
    background: var(--c-surface);
    border-radius: 999px;
    padding: 0 7px;
  }
  .zusatz {
    margin-left: auto;
    font-weight: 400;
  }
  .karten {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--sp-2);
  }
  .karten > li {
    position: relative;
  }
  .karte-a {
    background: var(--c-surface);
    border: 1px solid var(--c-border);
    border-radius: var(--r-md);
    padding: var(--sp-2) var(--sp-3);
    padding-right: 32px;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .karte-a:hover {
    border-color: var(--c-border-strong);
  }
  .karte-a.rot {
    box-shadow: inset 3px 0 0 var(--c-danger);
  }
  .karte-a.gewaehlt {
    border-color: var(--c-primary);
    background: var(--c-primary-soft);
  }
  .karte-a.zieht {
    opacity: 0.5;
  }
  .k-kopf {
    display: flex;
    gap: 6px;
    align-items: center;
    font-size: var(--fs-xs);
    color: var(--c-text-muted);
    min-width: 0;
  }
  .k-kopf .nr,
  .k-kopf .art {
    white-space: nowrap;
    flex: none;
  }
  .quelle {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .k-titel {
    font-weight: 600;
    font-size: var(--fs-table);
  }
  .k-fuss {
    display: flex;
    gap: var(--sp-2);
    align-items: center;
    flex-wrap: wrap;
    font-size: var(--fs-sm);
  }
  .el {
    margin-left: auto;
    font-size: var(--fs-xs);
    color: var(--c-text-muted);
  }
  .wartet {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: var(--fs-xs);
    font-weight: 600;
    color: var(--c-warn-text);
    background: var(--c-warn-soft);
    border-radius: var(--r-sm);
    padding: 2px 6px;
  }
  .fs {
    height: 4px;
    background: var(--c-surface-sunken);
    border-radius: 2px;
    overflow: hidden;
  }
  .fs span {
    display: block;
    height: 100%;
    background: var(--c-primary);
  }
  .art {
    font-size: var(--fs-xs);
    font-weight: 600;
    border: 1px solid var(--c-border-strong);
    border-radius: var(--r-sm);
    padding: 0 5px;
    color: var(--c-text);
  }
  .art-vorgang,
  .art-meilenstein {
    color: var(--c-primary);
    border-color: var(--c-primary);
    background: var(--c-primary-soft);
  }
  .kuerzel {
    font-size: var(--fs-xs);
    font-weight: 700;
    background: var(--c-surface-sunken);
    border-radius: 999px;
    padding: 1px 7px;
  }
  .menu-knopf {
    position: absolute;
    top: 4px;
    right: 4px;
    border: 1px solid transparent;
    background: none;
    border-radius: var(--r-sm);
    color: var(--c-text-muted);
    cursor: pointer;
    padding: 2px 4px;
    line-height: 0;
  }
  .menu-knopf:hover,
  .menu-knopf[aria-expanded='true'] {
    border-color: var(--c-border-strong);
    background: var(--c-surface);
    color: var(--c-text);
  }
  .menu {
    position: absolute;
    top: 30px;
    right: 4px;
    z-index: 30;
    background: var(--c-surface);
    border: 1px solid var(--c-border);
    border-radius: var(--r-md);
    box-shadow: var(--shadow-float);
    padding: var(--sp-1) 0;
    min-width: 190px;
    display: flex;
    flex-direction: column;
  }
  .menu-titel {
    font-size: var(--fs-xs);
    letter-spacing: 0.9px;
    text-transform: uppercase;
    color: var(--c-text-muted);
    padding: 4px var(--sp-3);
  }
  .menu button {
    border: 0;
    background: none;
    text-align: left;
    padding: 6px var(--sp-3);
    font: inherit;
    cursor: pointer;
    display: flex;
    gap: 6px;
  }
  .menu button:hover,
  .menu button:focus-visible {
    background: var(--c-primary-soft);
  }
  .menu .aktuell {
    font-weight: 700;
  }
  .haken {
    width: 14px;
    display: inline-block;
  }
  .menu hr {
    border: 0;
    border-top: 1px solid var(--c-border);
    margin: 4px 0;
    width: 100%;
  }
  .leer {
    color: var(--c-text-muted);
    text-align: center;
    padding: var(--sp-3);
  }
  .aelter {
    display: block;
    margin-top: var(--sp-2);
    padding: 0 4px;
  }
  .pflicht {
    font-size: var(--fs-xs);
    color: var(--c-warn-text);
    font-weight: 600;
  }
  .formular {
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
  }
  .formular p {
    margin: 0;
  }
</style>
