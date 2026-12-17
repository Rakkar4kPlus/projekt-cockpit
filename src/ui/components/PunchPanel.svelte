<script lang="ts">
  // Detail-Panel eines Punchpunkts (09 Teil B): Art (E3), Status bis «Erledigt» (F6), Frage mit Antwort, Verweis (F7).
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';
  import { app, routeZuHash } from '../app.svelte';
  import type { ProjektDaten } from '../../storage/repository';
  import type { PunchArt, PunchPunkt, PunchStatus } from '../../domain/types';
  import { formatDatum, heuteIso, parseDatum, zeitstempel } from '../../domain/money';
  import { neueId } from '../../domain/struktur';
  import { sortiereSysteme } from '../../domain/dokumente';
  import { naechstePunchNr, neuerPunch, pruefePunch, PUNCH_ARTEN, PUNCH_ART_TEXT, PUNCH_QUELLEN, PUNCH_STATUS, PUNCH_STATUS_TEXT, punchVerzugTage } from '../../domain/punch';
  import { punchLoeschen, punchSpeichern } from '../dokumente';

  let { pd, punchId, onschliessen, ongeoeffnet }: { pd: ProjektDaten; punchId: string; onschliessen: () => void; ongeoeffnet?: (id: string) => void } = $props();

  const heute = $derived(heuteIso(app.jetzt));
  const neu = $derived(punchId === 'neu');
  const p = $derived(neu ? undefined : pd.cq.punch.find((x) => x.id === punchId));
  const personen = $derived(app.stand?.personen.personen ?? []);
  const lieferanten = $derived([...(app.stand?.lieferanten.lieferanten ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'de-CH')));
  const systeme = $derived(sortiereSysteme(pd.cq.systeme));
  const gesperrt = $derived(!!pd.cqFehler);
  const quellen = $derived([...new Set([...PUNCH_QUELLEN, ...pd.cq.punch.map((x) => x.quelle).filter((q): q is string => !!q)])]);

  type Form = { nr: string; art: PunchArt; titel: string; systemId: string; ort: string; verantwortlich: string; lieferantId: string; faelligAm: string; quelle: string; verweis: string; antwort: string; notiz: string; status: PunchStatus };
  const dt = (iso?: string | null) => (iso ? formatDatum(iso) : '');
  function formVon(x: PunchPunkt): Form {
    return {
      nr: x.nr, art: x.art, titel: x.titel, systemId: x.systemId ?? '', ort: x.ort ?? '', verantwortlich: x.verantwortlich ?? '', lieferantId: x.lieferantId ?? '',
      faelligAm: dt(x.faelligAm), quelle: x.quelle ?? '', verweis: x.verweis ?? '', antwort: x.antwort ?? '', notiz: x.notiz ?? '', status: x.status,
    };
  }
  function formNeu(): Form {
    return { nr: naechstePunchNr(pd.cq.punch), art: 'aktion', titel: '', systemId: '', ort: '', verantwortlich: '', lieferantId: '', faelligAm: '', quelle: '', verweis: '', antwort: '', notiz: '', status: 'offen' };
  }
  // svelte-ignore state_referenced_locally
  let f = $state<Form>(p ? formVon(p) : formNeu());
  // svelte-ignore state_referenced_locally
  let geladen = $state.raw<Form>(p ? formVon(p) : formNeu());
  // svelte-ignore state_referenced_locally
  let geladenObjekt: PunchPunkt | undefined = p;
  const ungespeichert = $derived(JSON.stringify(f) !== JSON.stringify(geladen));
  $effect(() => {
    app.dokUngespeichert = ungespeichert;
  });
  $effect(() => () => (app.dokUngespeichert = false));
  $effect(() => {
    const x = p;
    if (!x || x === geladenObjekt) return;
    geladenObjekt = x;
    if (!ungespeichert) {
      f = formVon(x);
      geladen = formVon(x);
    }
  });

  // QA S3 B3: Frage ohne Antwort kann nicht «erledigt» sein – Auswahl nie leer
  $effect(() => {
    if (f.art === 'frage' && !f.antwort.trim() && f.status === 'erledigt') f.status = 'offen';
  });

  let fehler = $state<string[]>([]);
  let warnungen = $state<string[]>([]);
  let bestaetigt = '';
  let laeuft = $state(false);

  function bauen(): PunchPunkt | null {
    let faellig: string | undefined;
    if (f.faelligAm.trim() && f.art !== 'information') {
      faellig = parseDatum(f.faelligAm) ?? undefined;
      if (!faellig) {
        fehler = ['Fällig am: Datum im Format TT.MM.JJJJ'];
        return null;
      }
    }
    const basis: PunchPunkt = p ?? neuerPunch({ id: neueId(), nr: f.nr, art: f.art, titel: f.titel }, heute, zeitstempel());
    return {
      ...basis,
      nr: f.nr.trim(), art: f.art, titel: f.titel.trim(), systemId: f.systemId, ort: f.ort, verantwortlich: f.verantwortlich, lieferantId: f.lieferantId,
      faelligAm: faellig ?? '', quelle: f.quelle, verweis: f.verweis, antwort: f.antwort, notiz: f.notiz, status: f.status,
    };
  }

  async function speichern(e: SubmitEvent) {
    e.preventDefault();
    if (laeuft || gesperrt) return;
    fehler = [];
    const x = bauen();
    if (!x) return;
    const pr = pruefePunch(x, pd.cq, heute);
    if (pr.fehler.length) {
      fehler = pr.fehler;
      warnungen = [];
      return;
    }
    const schluessel = JSON.stringify(pr.warnungen);
    if (pr.warnungen.length && schluessel !== bestaetigt) {
      warnungen = pr.warnungen;
      bestaetigt = schluessel;
      return;
    }
    laeuft = true;
    try {
      if (await punchSpeichern(pd, x, pr.warnungen)) {
        warnungen = [];
        bestaetigt = '';
        const g = app.stand?.projekte.find((q) => q.ordner === pd.ordner)?.cq.punch.find((y) => y.id === x.id);
        if (g) {
          geladenObjekt = g;
          f = formVon(g);
          geladen = formVon(g);
        }
        app.dokUngespeichert = false;
        if (neu) ongeoeffnet?.(x.id);
      }
    } finally {
      laeuft = false;
    }
  }
  async function loeschen() {
    if (!p) return;
    if (!confirm(`Punchpunkt «${p.nr}» löschen?`)) return;
    if (await punchLoeschen(pd, p.id)) {
      app.dokUngespeichert = false;
      onschliessen();
    }
  }
  function schliessen() {
    if (ungespeichert && !confirm('Ungespeicherte Änderungen verwerfen?')) return;
    app.dokUngespeichert = false;
    onschliessen();
  }
  /** Verweis als Link nur bei http(s) – Dateipfade kann der Browser nicht öffnen (lokal kopieren) */
  const verweisLink = $derived(/^https?:\/\//i.test(f.verweis.trim()) ? f.verweis.trim() : '');
  async function verweisKopieren() {
    try {
      await navigator.clipboard.writeText(f.verweis.trim());
      app.melde('ok', 'Verweis kopiert');
    } catch {
      app.melde('fehler', 'Kopieren nicht möglich');
    }
  }
  const verzug = $derived(p ? punchVerzugTage(p, heute) : 0);

  let panel: HTMLElement | undefined = $state();
  onMount(() => panel?.focus({ preventScroll: true }));
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) schliessen(); }} />

<aside class="karte panel" bind:this={panel} tabindex="-1" aria-label={neu ? 'Neuer Punchpunkt' : `Punchpunkt ${p?.nr ?? ''}`}>
  <div class="kopf">
    <div>
      {#if p}
        <div class="meta"><span>Punchpunkt</span><span>· {PUNCH_ART_TEXT[p.art]}</span>{#if p.art !== 'information'}<span>· {PUNCH_STATUS_TEXT[p.status]}</span>{/if}</div>
        <h2>{p.nr}<span class="titel"> {p.titel}</span></h2>
      {:else if neu}
        <h2>Neuer Punchpunkt</h2>
      {:else}
        <h2>Punchpunkt nicht gefunden</h2>
      {/if}
    </div>
    <button class="schliessen" onclick={schliessen} aria-label="Details schliessen"><Icon name="x" /></button>
  </div>

  {#if p && verzug > 0}
    <div class="banner banner-fehler ban" role="status"><Icon name="alert" /><div><strong>überfällig {verzug} {verzug === 1 ? 'Tag' : 'Tage'}</strong> (fällig {formatDatum(p.faelligAm)})</div></div>
  {/if}

  {#if neu || p}
    <form class="formular" onsubmit={speichern} novalidate>
      <fieldset class="aussen" disabled={gesperrt}>
      <legend class="sr-only">Punchpunkt</legend>
      <section>
        <div class="zwei">
          <div class="feld"><label for="pp-nr">Nummer</label><input id="pp-nr" bind:value={f.nr} /></div>
          <div class="feld"><label for="pp-quelle">Quelle <span class="hinweis">optional</span></label><input id="pp-quelle" bind:value={f.quelle} list="pp-quellen" placeholder="z. B. Begehung" /><datalist id="pp-quellen">{#each quellen as q (q)}<option value={q}></option>{/each}</datalist></div>
        </div>
        <fieldset class="arten">
          <legend>Art</legend>
          {#each PUNCH_ARTEN as a (a)}
            <label><input type="radio" name="pp-art" value={a} bind:group={f.art} /> {PUNCH_ART_TEXT[a]}</label>
          {/each}
        </fieldset>
        <p class="hinweis">Aktion: zu beheben, mit Status und Termin · Frage: erledigt, sobald beantwortet · Information: nur zur Kenntnis, ohne Status und Termin.</p>
        <div class="feld"><label for="pp-titel">Beschreibung</label><textarea id="pp-titel" rows="2" bind:value={f.titel}></textarea></div>
        {#if f.art === 'frage'}
          <div class="feld"><label for="pp-antwort">Antwort <span class="hinweis">leer = offen</span></label><textarea id="pp-antwort" rows="2" bind:value={f.antwort}></textarea></div>
        {/if}
      </section>

      <section>
        <div class="zwei">
          <div class="feld"><label for="pp-sys">System <span class="hinweis">optional</span></label>
            <select id="pp-sys" bind:value={f.systemId}><option value="">–</option>{#each systeme as s (s.id)}<option value={s.id}>{s.nr} {s.name}</option>{/each}</select>
          </div>
          <div class="feld"><label for="pp-ort">Ort / Tag-Nr. <span class="hinweis">optional</span></label><input id="pp-ort" bind:value={f.ort} /></div>
        </div>
        <div class="zwei">
          <div class="feld"><label for="pp-person">Verantwortlich</label>
            <select id="pp-person" bind:value={f.verantwortlich}><option value="">– offen –</option>{#each personen as x (x.id)}<option value={x.id}>{x.kuerzel} – {x.name}</option>{/each}</select>
          </div>
          <div class="feld"><label for="pp-lief">Lieferant</label>
            <select id="pp-lief" bind:value={f.lieferantId}><option value="">–</option>{#each lieferanten as l (l.id)}<option value={l.id}>{l.name}</option>{/each}</select>
          </div>
        </div>
        {#if f.art !== 'information'}
          <div class="zwei">
            {#if f.art === 'aktion'}
              <div class="feld"><label for="pp-status">Status</label>
                <select id="pp-status" bind:value={f.status}>{#each PUNCH_STATUS as s (s)}<option value={s}>{PUNCH_STATUS_TEXT[s]}</option>{/each}</select>
              </div>
            {:else}
              <div class="feld"><label for="pp-status">Status</label>
                <select id="pp-status" bind:value={f.status} disabled={!!f.antwort.trim()}>
                  {#if f.antwort.trim()}<option value={f.status}>Erledigt (beantwortet)</option>{:else}<option value="offen">Offen</option><option value="inArbeit">In Arbeit</option>{/if}
                </select>
              </div>
            {/if}
            <div class="feld"><label for="pp-faellig">Fällig am</label><input id="pp-faellig" bind:value={f.faelligAm} placeholder="TT.MM.JJJJ" /></div>
          </div>
        {/if}
        {#if p}<p class="hinweis">Erfasst am {formatDatum(p.erfasstAm)}{#if p.erledigtAm}&nbsp;· erledigt am {formatDatum(p.erledigtAm)}{/if}</p>{/if}
      </section>

      <section>
        <div class="feld">
          <label for="pp-verweis">Verweis auf Foto / Datei <span class="hinweis">Pfad oder Link</span></label>
          <input id="pp-verweis" bind:value={f.verweis} placeholder="z. B. Fotos/Begehung/PL-001.jpg" />
        </div>
        {#if f.verweis.trim()}
          <div class="reihe">
            {#if verweisLink}<a class="btn btn-sm" href={verweisLink} target="_blank" rel="noopener noreferrer"><Icon name="link" size={13} /> Öffnen<span class="sr-only"> (neues Fenster)</span></a>{/if}
            <button type="button" class="btn btn-sm" onclick={verweisKopieren}><Icon name="copy" size={13} /> Kopieren</button>
          </div>
          <p class="hinweis">Die Datei bleibt, wo sie ist; die App speichert nur den Verweis.</p>
        {/if}
        <div class="feld"><label for="pp-notiz">Notiz</label><textarea id="pp-notiz" rows="2" bind:value={f.notiz}></textarea></div>
      </section>
      </fieldset>

      <div class="fuss">
        {#if ungespeichert && !neu}<p class="hinweis">Ungespeicherte Änderungen</p>{/if}
        {#if fehler.length}<div role="alert">{#each fehler as x (x)}<p class="fehlertext">{x}</p>{/each}</div>{/if}
        {#if warnungen.length}
          <div role="alert">
            {#each warnungen as w (w)}<p class="warntext">⚠ {w}</p>{/each}
            <p class="hinweis">Nochmals «Speichern» bestätigt die Warnung(en).</p>
          </div>
        {/if}
        <div class="knoepfe">
          <button class="btn btn-primary" type="submit" disabled={laeuft || gesperrt}>{warnungen.length ? 'Trotzdem speichern' : neu ? 'Erfassen' : 'Speichern'}</button>
          <button class="btn" type="button" onclick={schliessen}>Schliessen</button>
          {#if p}<button class="btn btn-danger loesch" type="button" onclick={loeschen} disabled={gesperrt}><Icon name="trash" size={14} /> Löschen</button>{/if}
        </div>
        {#if p}<p class="hinweis">Geändert {dt(p.geaendert.slice(0, 10))} · siehe <a href={routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'protokoll' })}>Änderungen</a></p>{/if}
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
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    font-size: var(--fs-sm);
    color: var(--c-text-muted);
  }
  h2 {
    font-size: var(--fs-md);
    margin: 4px 0 0;
    font-family: var(--mono);
  }
  .titel {
    font-family: var(--font, inherit);
    font-weight: 400;
    margin-left: 0.4em;
  }
  .schliessen {
    border: 0;
    background: none;
    color: var(--c-primary);
    cursor: pointer;
    align-self: flex-start;
    padding: 4px;
  }
  .ban {
    margin: var(--sp-3) var(--sp-4) 0;
  }
  section {
    padding: var(--sp-3) var(--sp-4);
    border-bottom: 1px solid var(--c-border);
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
  }
  .formular {
    display: flex;
    flex-direction: column;
  }
  .zwei {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--sp-2);
    align-items: end;
  }
  .aussen {
    border: 0;
    padding: 0;
    margin: 0;
    min-width: 0;
  }
  .arten {
    border: 0;
    padding: 0;
    margin: 0;
    display: flex;
    gap: var(--sp-4);
    flex-wrap: wrap;
  }
  .arten legend {
    font-size: var(--fs-sm);
    font-weight: 600;
    margin-bottom: 4px;
    padding: 0;
  }
  .arten label {
    display: inline-flex;
    gap: 6px;
    align-items: center;
  }
  .reihe {
    display: flex;
    flex-wrap: wrap;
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
