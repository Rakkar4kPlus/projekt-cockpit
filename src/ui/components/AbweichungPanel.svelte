<script lang="ts">
  // Detail-Panel einer Abweichung (06-dokumente.md §5): erfassen, bearbeiten, Pendenz erzeugen (A3), weitergeben (A5).
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';
  import { app, routeZuHash } from '../app.svelte';
  import type { ProjektDaten } from '../../storage/repository';
  import type { AbwKlasse, AbwStatus, Abweichung } from '../../domain/types';
  import { formatDatum, heuteIso, parseDatum, zeitstempel } from '../../domain/money';
  import { neueId } from '../../domain/struktur';
  import { dokumentName, sortiereSysteme } from '../../domain/dokumente';
  import { mailtoLink, teamsAdresse, teamsChatLink } from '../../domain/benachrichtigung';
  import { STATUS_TEXT as AUFGABE_STATUS } from '../../domain/planung';
  import {
    ABW_KLASSEN,
    ABW_STATUS,
    ABW_STATUS_TEXT,
    KLASSE_TEXT,
    abwNachricht,
    abwVerzugTage,
    naechsteAbwNr,
    neueAbweichung,
    pruefeAbweichung,
    retestVorbelegung,
  } from '../../domain/abweichungen';
  import { abweichungLoeschen, abweichungSpeichern, pendenzErzeugen } from '../dokumente';

  let {
    pd,
    abweichungId,
    vorgabeDokument,
    onschliessen,
    ongeoeffnet,
    ondokument,
  }: {
    pd: ProjektDaten;
    abweichungId: string;
    vorgabeDokument?: string;
    onschliessen: () => void;
    ongeoeffnet?: (id: string) => void;
    ondokument?: (id: string) => void;
  } = $props();

  const heute = $derived(heuteIso(app.jetzt));
  const vorlage = $derived(app.dokVorlageFuer(pd));
  const neu = $derived(abweichungId === 'neu');
  const a = $derived(neu ? undefined : pd.cq.abweichungen.find((x) => x.id === abweichungId));
  const personen = $derived(app.stand?.personen.personen ?? []);
  /** Dokumente gruppiert: Projekt, dann Systeme */
  const dokGruppen = $derived.by(() => {
    const gruppen = [{ label: 'Projekt', id: null as string | null }, ...sortiereSysteme(pd.cq.systeme).map((s) => ({ label: `${s.nr} ${s.name}`, id: s.id as string | null }))];
    return gruppen
      .map((g) => ({ label: g.label, docs: pd.cq.dokumente.filter((d) => d.systemId === g.id).map((d) => ({ id: d.id, name: `${dokumentName(d, vorlage, pd.cq.systeme)}${d.titel ? ` – ${d.titel}` : ''}` })) }))
      .filter((g) => g.docs.length);
  });

  type Form = { nr: string; dokumentId: string; pruefpunkt: string; titel: string; klasse: AbwKlasse; status: AbwStatus; retest: boolean; retestErledigtAm: string; qualityRecord: string; verantwortlich: string; faelligAm: string; notiz: string };
  const dt = (iso?: string | null) => (iso ? formatDatum(iso) : '');
  function formVon(x: Abweichung): Form {
    return {
      nr: x.nr, dokumentId: x.dokumentId, pruefpunkt: x.pruefpunkt ?? '', titel: x.titel, klasse: x.klasse, status: x.status, retest: x.retest,
      retestErledigtAm: dt(x.retestErledigtAm), qualityRecord: x.qualityRecord ?? '', verantwortlich: x.verantwortlich ?? '', faelligAm: dt(x.faelligAm), notiz: x.notiz ?? '',
    };
  }
  function formNeu(): Form {
    const dok = vorgabeDokument && pd.cq.dokumente.some((d) => d.id === vorgabeDokument) ? vorgabeDokument : '';
    return { nr: naechsteAbwNr(pd.cq.abweichungen), dokumentId: dok, pruefpunkt: '', titel: '', klasse: 'minor', status: 'offen', retest: false, retestErledigtAm: '', qualityRecord: '', verantwortlich: '', faelligAm: '', notiz: '' };
  }
  // svelte-ignore state_referenced_locally
  let f = $state<Form>(a ? formVon(a) : formNeu());
  // svelte-ignore state_referenced_locally
  let geladen = $state.raw<Form>(a ? formVon(a) : formNeu());
  // svelte-ignore state_referenced_locally
  let geladenObjekt: Abweichung | undefined = a;
  const ungespeichert = $derived(JSON.stringify(f) !== JSON.stringify(geladen));
  $effect(() => {
    app.dokUngespeichert = ungespeichert;
  });
  $effect(() => () => (app.dokUngespeichert = false));
  $effect(() => {
    const x = a;
    if (!x || x === geladenObjekt) return;
    geladenObjekt = x;
    if (!ungespeichert) {
      f = formVon(x);
      geladen = formVon(x);
    }
  });

  // A1: Klassenwechsel belegt Retest vor (solange Retest nicht schon erledigt ist)
  function klasseGewaehlt() {
    if (!f.retestErledigtAm) f.retest = retestVorbelegung(f.klasse);
  }

  let fehler = $state<string[]>([]);
  let warnungen = $state<string[]>([]);
  let bestaetigt = '';
  let laeuft = $state(false);

  function bauen(): Abweichung | null {
    const fe: string[] = [];
    const datum = (s: string, name: string): string | undefined => {
      if (!s.trim()) return undefined;
      const p = parseDatum(s);
      if (!p) fe.push(`${name}: Datum im Format TT.MM.JJJJ`);
      return p ?? undefined;
    };
    const faellig = datum(f.faelligAm, 'Fällig am');
    const retestAm = f.retest ? datum(f.retestErledigtAm, 'Retest erledigt am') : undefined;
    if (fe.length) {
      fehler = fe;
      return null;
    }
    const basis: Abweichung = a ?? neueAbweichung({ id: neueId(), nr: f.nr, dokumentId: f.dokumentId, titel: f.titel, klasse: f.klasse }, heute, zeitstempel());
    return {
      ...basis,
      nr: f.nr.trim(),
      dokumentId: f.dokumentId,
      pruefpunkt: f.pruefpunkt,
      titel: f.titel.trim(),
      klasse: f.klasse,
      status: f.status,
      retest: f.retest,
      retestErledigtAm: retestAm ?? null,
      qualityRecord: f.qualityRecord,
      verantwortlich: f.verantwortlich,
      faelligAm: faellig ?? '',
      notiz: f.notiz,
    };
  }

  async function speichern(e: SubmitEvent) {
    e.preventDefault();
    if (laeuft) return;
    fehler = [];
    const x = bauen();
    if (!x) return;
    const p = pruefeAbweichung(x, pd.cq);
    if (p.fehler.length) {
      fehler = p.fehler;
      warnungen = [];
      return;
    }
    const schluessel = JSON.stringify(p.warnungen);
    if (p.warnungen.length && schluessel !== bestaetigt) {
      warnungen = p.warnungen;
      bestaetigt = schluessel;
      return;
    }
    laeuft = true;
    try {
      if (await abweichungSpeichern(pd, x, p.warnungen)) {
        warnungen = [];
        bestaetigt = '';
        const gespeichert = app.stand?.projekte.find((q) => q.ordner === pd.ordner)?.cq.abweichungen.find((y) => y.id === x.id);
        if (gespeichert) {
          geladenObjekt = gespeichert;
          f = formVon(gespeichert);
          geladen = formVon(gespeichert);
        }
        app.dokUngespeichert = false;
        if (neu) ongeoeffnet?.(x.id);
      }
    } finally {
      laeuft = false;
    }
  }

  async function loeschen() {
    if (!a) return;
    const zusatz = pendenz ? `\n\nDie Pendenz ${pendenz.nr} in der Planung bleibt bestehen.` : '';
    if (!confirm(`Abweichung «${a.nr}» löschen?${zusatz}`)) return;
    if (await abweichungLoeschen(pd, a.id)) {
      app.dokUngespeichert = false;
      onschliessen();
    }
  }
  function schliessen() {
    if (ungespeichert && !confirm('Ungespeicherte Änderungen verwerfen?')) return;
    app.dokUngespeichert = false;
    onschliessen();
  }

  // ---- Pendenz (A3)
  const pendenz = $derived(a?.pendenzId ? pd.planung.aufgaben.find((x) => x.id === a.pendenzId) : undefined);
  function pendenzRoute(id: string) {
    return { seite: 'projekt' as const, ordner: pd.ordner, ansicht: 'planung' as const, planTab: 'aufgaben' as const, aufgabe: id };
  }
  function zurPendenz(id: string) {
    if (ungespeichert && !confirm('Ungespeicherte Änderungen verwerfen?')) return;
    app.dokUngespeichert = false;
    app.gehe(pendenzRoute(id));
  }
  async function pendenzAnlegen() {
    if (!a || laeuft) return;
    if (ungespeichert) {
      app.melde('fehler', 'Zuerst speichern – die Pendenz übernimmt den gespeicherten Stand');
      return;
    }
    laeuft = true;
    try {
      await pendenzErzeugen(pd, a);
    } finally {
      laeuft = false;
    }
  }

  function zumDokument(id: string) {
    if (ungespeichert && !confirm('Ungespeicherte Änderungen verwerfen?')) return;
    app.dokUngespeichert = false;
    ondokument?.(id);
  }

  // ---- Weitergeben (A5)
  const person = $derived(a?.verantwortlich ? personen.find((p) => p.id === a.verantwortlich) : undefined);
  const nachricht = $derived(a ? abwNachricht(a, { projektNr: pd.projekt.projektNr, projektBezeichnung: pd.projekt.bezeichnung, personen, daten: pd.cq, vorlage, heute }) : null);
  const mail = $derived(nachricht ? mailtoLink(person?.email ? [person.email] : [], nachricht.betreff, nachricht.text) : null);
  const teamsAn = $derived(teamsAdresse(person));
  const teams = $derived(nachricht && teamsAn ? teamsChatLink([teamsAn], `${nachricht.betreff}\n\n${nachricht.text}`) : null);

  const verzug = $derived(a ? abwVerzugTage(a, heute) : 0);
  const dok = $derived(pd.cq.dokumente.find((d) => d.id === f.dokumentId));

  // QA D2 B4: Fokus ins Panel
  let panel: HTMLElement | undefined = $state();
  onMount(() => panel?.focus({ preventScroll: true }));
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) schliessen(); }} />

<aside class="karte panel" bind:this={panel} tabindex="-1" aria-label={neu ? 'Neue Abweichung' : `Abweichung ${a?.nr ?? ''}`}>
  <div class="kopf">
    <div>
      {#if a}
        <div class="meta"><span>Abweichung</span><span>· {KLASSE_TEXT[a.klasse]}</span><span>· {ABW_STATUS_TEXT[a.status]}</span></div>
        <h2>{a.nr}<span class="titel"> {a.titel}</span></h2>
      {:else if neu}
        <h2>Neue Abweichung</h2>
      {:else}
        <h2>Abweichung nicht gefunden</h2>
      {/if}
    </div>
    <button class="schliessen" onclick={schliessen} aria-label="Details schliessen"><Icon name="x" /></button>
  </div>

  {#if a && verzug > 0}
    <div class="banner banner-fehler ban" role="status"><Icon name="alert" /><div><strong>überfällig {verzug} {verzug === 1 ? 'Tag' : 'Tage'}</strong> (fällig {formatDatum(a.faelligAm)})</div></div>
  {/if}

  {#if neu || a}
    <form class="formular" onsubmit={speichern} novalidate>
      <section>
        <div class="zwei">
          <div class="feld"><label for="ap-nr">Nummer</label><input id="ap-nr" bind:value={f.nr} /></div>
          <div class="feld"><label for="ap-pp">Prüfpunkt <span class="hinweis">optional</span></label><input id="ap-pp" bind:value={f.pruefpunkt} placeholder="z. B. 5.3.2" /></div>
        </div>
        <div class="feld">
          <label for="ap-dok">Dokument</label>
          <select id="ap-dok" bind:value={f.dokumentId}>
            <option value="" disabled>– wählen –</option>
            {#each dokGruppen as g (g.label)}
              <optgroup label={g.label}>{#each g.docs as d (d.id)}<option value={d.id}>{d.name}</option>{/each}</optgroup>
            {/each}
          </select>
          {#if dok && ondokument}<button type="button" class="btn-link klein" onclick={() => zumDokument(dok.id)}>Dokument öffnen</button>{/if}
        </div>
        <div class="feld"><label for="ap-titel">Beschreibung</label><textarea id="ap-titel" rows="2" bind:value={f.titel}></textarea></div>
        <fieldset class="klassen">
          <legend>Klasse</legend>
          {#each ABW_KLASSEN as k (k)}
            <label><input type="radio" name="ap-klasse" value={k} bind:group={f.klasse} onchange={klasseGewaehlt} /> {KLASSE_TEXT[k]}</label>
          {/each}
        </fieldset>
        <p class="hinweis">Minor: kein Retest · Major: Retest nach Abschluss der Massnahmen · Kritisch: Qualitätsdatensatz im operativen Abweichungsprozess.</p>
      </section>

      <section>
        <div class="zwei">
          <div class="feld">
            <label for="ap-status">Status</label>
            <select id="ap-status" bind:value={f.status}>{#each ABW_STATUS as s (s)}<option value={s}>{ABW_STATUS_TEXT[s]}</option>{/each}</select>
          </div>
          <div class="feld">
            <label for="ap-person">Verantwortlich</label>
            <select id="ap-person" bind:value={f.verantwortlich}>
              <option value="">– offen –</option>
              {#each personen as p (p.id)}<option value={p.id}>{p.kuerzel} – {p.name}</option>{/each}
            </select>
          </div>
        </div>
        <div class="zwei">
          <div class="feld"><label for="ap-faellig">Fällig am</label><input id="ap-faellig" bind:value={f.faelligAm} placeholder="TT.MM.JJJJ" /></div>
          {#if f.klasse === 'kritisch' || f.qualityRecord}
            <div class="feld"><label for="ap-qr">Qualitätsdatensatz Nr.</label><input id="ap-qr" bind:value={f.qualityRecord} /></div>
          {/if}
        </div>
        <div class="zwei">
          <label class="check"><input type="checkbox" bind:checked={f.retest} /> Retest nötig</label>
          {#if f.retest}
            <div class="feld"><label for="ap-retest">Retest erledigt am</label><input id="ap-retest" bind:value={f.retestErledigtAm} placeholder="TT.MM.JJJJ" /></div>
          {/if}
        </div>
        {#if a?.geschlossenAm}<p class="hinweis">Geschlossen am {formatDatum(a.geschlossenAm)} · erfasst am {formatDatum(a.erfasstAm)}</p>{:else if a}<p class="hinweis">Erfasst am {formatDatum(a.erfasstAm)}</p>{/if}
      </section>

      {#if a}
        <section aria-labelledby="ap-pz">
          <h3 id="ap-pz">Pendenz</h3>
          {#if pendenz}
            <p class="zeile"><button type="button" class="btn-link mono" onclick={() => zurPendenz(pendenz.id)}>{pendenz.nr}</button> {pendenz.titel} <span class="muted">· {AUFGABE_STATUS[pendenz.status]}</span></p>
            {#if a.status === 'geschlossen' && pendenz.status !== 'erledigt'}<p class="warntext">⚠ Abweichung geschlossen, Pendenz {pendenz.nr} noch nicht erledigt.</p>{/if}
          {:else}
            {#if a.pendenzId}<p class="hinweis">Die verknüpfte Pendenz wurde gelöscht.</p>{/if}
            <div><button type="button" class="btn btn-sm" disabled={laeuft || !!pd.cqFehler} onclick={pendenzAnlegen}><Icon name="plus" size={13} /> Pendenz erzeugen</button></div>
            <p class="hinweis">Legt in der Planung eine Pendenz «{a.nr}: …» mit Verantwortlichem, Fälligkeit und Quelle an.</p>
          {/if}
        </section>

        <section aria-labelledby="ap-wg">
          <h3 id="ap-wg">Weitergeben</h3>
          <div class="reihe">
            {#if mail}<a class="btn btn-sm" href={mail.link}><Icon name="doc" size={13} /> Per Mail</a>{/if}
            {#if teams}
              <a class="btn btn-sm" href={teams.link} target="_blank" rel="noopener noreferrer"><Icon name="users" size={13} /> Teams-Chat<span class="sr-only"> (öffnet neues Fenster)</span></a>
            {:else}
              <button type="button" class="btn btn-sm" disabled aria-describedby="ap-wg-h"><Icon name="users" size={13} /> Teams-Chat</button>
            {/if}
          </div>
          <p class="hinweis" id="ap-wg-h">
            {#if !person}Ohne Verantwortliche: Mail ohne Empfänger, Teams nicht möglich.{:else}An {person.name}.{/if}
            Outlook bzw. Teams öffnet sich mit vorbereitetem Text; gesendet wird erst mit Ihrem Klick.
            {#if ungespeichert}<strong>Es gilt der gespeicherte Stand.</strong>{/if}
          </p>
        </section>
      {/if}

      <section>
        <div class="feld"><label for="ap-notiz">Notiz / Massnahmen</label><textarea id="ap-notiz" rows="3" bind:value={f.notiz}></textarea></div>
      </section>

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
          <button class="btn btn-primary" type="submit" disabled={laeuft}>{warnungen.length ? 'Trotzdem speichern' : neu ? 'Erfassen' : 'Speichern'}</button>
          <button class="btn" type="button" onclick={schliessen}>Schliessen</button>
          {#if a}<button class="btn btn-danger loesch" type="button" onclick={loeschen}><Icon name="trash" size={14} /> Löschen</button>{/if}
        </div>
        {#if a}<p class="hinweis">Geändert {dt(a.geaendert.slice(0, 10))} · Änderungen im <a href={routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'protokoll' })}>Protokoll</a></p>{/if}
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
  h3 {
    font-size: var(--fs-xs);
    letter-spacing: 0.9px;
    text-transform: uppercase;
    color: var(--c-text-muted);
    margin: 0;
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
  .klassen {
    border: 0;
    padding: 0;
    margin: 0;
    display: flex;
    gap: var(--sp-4);
    flex-wrap: wrap;
  }
  .klassen legend {
    font-size: var(--fs-sm);
    font-weight: 600;
    margin-bottom: 4px;
    padding: 0;
  }
  .klassen label,
  .check {
    display: inline-flex;
    gap: 6px;
    align-items: center;
  }
  .check {
    height: 32px;
  }
  .klein {
    font-size: var(--fs-xs);
    align-self: flex-start;
  }
  .zeile {
    margin: 0;
    font-size: var(--fs-sm);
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
