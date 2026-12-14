<script lang="ts">
  import { onMount } from 'svelte';
  // Detail-Panel eines C&Q-Dokuments (06-dokumente.md §3, §7): bearbeiten, neu anlegen, Status, Revision, löschen.
  import Icon from './Icon.svelte';
  import DokStatus from './DokStatus.svelte';
  import { app, routeZuHash } from '../app.svelte';
  import { risikoLoeschHinweis, risikoLoeschSperre } from '../risiken';
  import type { ProjektDaten } from '../../storage/repository';
  import type { CqDokument, DokStatus as Status } from '../../domain/types';
  import { formatDatum, heuteIso, parseDatum, zeitstempel } from '../../domain/money';
  import { neueId } from '../../domain/struktur';
  import { ART_TEXT, faelligkeit, sortiereAufgaben } from '../../domain/planung';
  import {
    dokFaelligkeit,
    dokumentLoeschbar,
    dokVerzugTage,
    einstufungText,
    fehlendeVoraussetzungen,
    naechsteRevision,
    naechsterStatus,
    neuesDokument,
    pruefeDokument,
    sortiereSysteme,
    statusListe,
    statusText,
    typVon,
    voraussetzungText,
  } from '../../domain/dokumente';
  import { dokumentLoeschen, dokumentSpeichern } from '../dokumente';
  import { ABW_STATUS_TEXT, KLASSE_TEXT, sortiereAbweichungen } from '../../domain/abweichungen';

  let {
    pd,
    dokumentId,
    vorgabeSystem,
    vorgabeTyp,
    onschliessen,
    ongeoeffnet,
    onabweichung,
    onneueAbweichung,
  }: {
    pd: ProjektDaten;
    dokumentId: string;
    vorgabeSystem?: string;
    vorgabeTyp?: string;
    onschliessen: () => void;
    ongeoeffnet?: (id: string) => void;
    onabweichung?: (id: string) => void;
    onneueAbweichung?: (dokumentId: string) => void;
  } = $props();

  const heute = $derived(heuteIso(app.jetzt));
  const vorlage = $derived(app.dokVorlageFuer(pd));
  const neu = $derived(dokumentId === 'neu');
  const d = $derived(neu ? undefined : pd.cq.dokumente.find((x) => x.id === dokumentId));
  const personen = $derived(app.stand?.personen.personen ?? []);
  const systeme = $derived(sortiereSysteme(pd.cq.systeme));
  const termine = $derived(sortiereAufgaben(pd.planung.aufgaben.filter((a) => a.art !== 'phase')));

  // ---- Formular
  type Form = { typ: string; systemId: string; nr: string; titel: string; revision: string; status: Status; entfaelltGrund: string; verantwortlich: string; aufgabeId: string; faelligAm: string; ablage: string; notiz: string };
  const dt = (iso?: string | null) => (iso ? formatDatum(iso) : '');
  function formVon(x: CqDokument): Form {
    return {
      typ: x.typ, systemId: x.systemId ?? '', nr: x.nr, titel: x.titel ?? '', revision: x.revision, status: x.status, entfaelltGrund: x.entfaelltGrund ?? '',
      verantwortlich: x.verantwortlich ?? '', aufgabeId: x.aufgabeId ?? '', faelligAm: dt(x.faelligAm), ablage: x.ablage ?? '', notiz: x.notiz ?? '',
    };
  }
  function formNeu(): Form {
    const sys = vorgabeSystem && vorgabeSystem !== 'projekt' && pd.cq.systeme.some((s) => s.id === vorgabeSystem) ? vorgabeSystem : '';
    const typ = vorgabeTyp && typVon(vorlage, vorgabeTyp) ? vorgabeTyp : (vorlage.typen[0]?.key ?? '');
    return { typ, systemId: sys, nr: '', titel: '', revision: '01', status: 'entwurf', entfaelltGrund: '', verantwortlich: '', aufgabeId: '', faelligAm: '', ablage: '', notiz: '' };
  }
  // svelte-ignore state_referenced_locally
  let f = $state<Form>(d ? formVon(d) : formNeu());
  // svelte-ignore state_referenced_locally
  let geladen = $state.raw<Form>(d ? formVon(d) : formNeu());
  // svelte-ignore state_referenced_locally
  let geladenObjekt: CqDokument | undefined = d;
  const ungespeichert = $derived(JSON.stringify(f) !== JSON.stringify(geladen));
  $effect(() => {
    app.dokUngespeichert = ungespeichert;
  });
  $effect(() => () => (app.dokUngespeichert = false));
  // Externe Änderung (z. B. neu geladen): Formular nachführen, wenn nichts ungespeichert ist
  $effect(() => {
    const x = d;
    if (!x || x === geladenObjekt) return;
    geladenObjekt = x;
    if (!ungespeichert) {
      f = formVon(x);
      geladen = formVon(x);
    }
  });

  const typ = $derived(typVon(vorlage, f.typ));
  const ablauf = $derived(typ?.ablauf ?? 'dokument');
  const statusOptionen = $derived([...statusListe(ablauf), 'entfaellt'] as Status[]);
  const naechster = $derived(f.status === 'entfaellt' ? null : naechsterStatus(f.status, ablauf));
  const system = $derived(f.systemId ? pd.cq.systeme.find((s) => s.id === f.systemId) : undefined);
  const abw = $derived(d ? sortiereAbweichungen(pd.cq.abweichungen.filter((a) => a.dokumentId === d.id)) : []);

  let fehler = $state<string[]>([]);
  let warnungen = $state<string[]>([]);
  let bestaetigt = '';
  let laeuft = $state(false);

  // Typwechsel: Status, der im neuen Ablauf fehlt, auf Entwurf setzen
  function typGewaehlt() {
    const t = typVon(vorlage, f.typ);
    if (t && f.status !== 'entfaellt' && !statusListe(t.ablauf).includes(f.status)) f.status = 'entwurf';
  }

  /** Formular → Dokument (ohne Speichern); null bei Formatfehlern. */
  function bauen(): CqDokument | null {
    const fe: string[] = [];
    let faellig: string | undefined;
    if (!f.aufgabeId && f.faelligAm.trim()) {
      const p = parseDatum(f.faelligAm);
      if (!p) fe.push('Fälligkeit: Datum im Format TT.MM.JJJJ');
      else faellig = p;
    }
    if (fe.length) {
      fehler = fe;
      return null;
    }
    const jetzt = zeitstempel();
    const basis: CqDokument = d
      ? { ...d }
      : neuesDokument({ id: neueId(), typ: f.typ, systemId: f.systemId || null, revision: f.revision, status: f.status }, heute, jetzt);
    const x: CqDokument = {
      ...basis,
      typ: f.typ,
      systemId: f.systemId || null,
      nr: f.nr,
      titel: f.titel,
      revision: f.revision,
      verantwortlich: f.verantwortlich,
      aufgabeId: f.aufgabeId,
      faelligAm: faellig ?? '',
      ablage: f.ablage,
      notiz: f.notiz,
      entfaelltGrund: f.entfaelltGrund,
    };
    // Status/Revision mit Verlauf
    if (d && (d.status !== f.status || d.revision.trim() !== f.revision.trim())) {
      x.status = f.status;
      x.verlauf = [...d.verlauf, { status: f.status, datum: heute, revision: f.revision.trim() }];
    }
    return x;
  }

  async function speichern(e: SubmitEvent) {
    e.preventDefault();
    if (laeuft) return;
    fehler = [];
    const x = bauen();
    if (!x) return;
    const p = pruefeDokument({ ...x, nr: x.nr.trim(), revision: x.revision.trim(), entfaelltGrund: x.entfaelltGrund?.trim() }, { vorlage, daten: pd.cq, alt: d });
    if (p.fehler.length) {
      fehler = p.fehler;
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
      const ok = await dokumentSpeichern(pd, x, p.warnungen);
      if (ok) {
        warnungen = [];
        bestaetigt = '';
        const gespeichert = app.stand?.projekte.find((q) => q.ordner === pd.ordner)?.cq.dokumente.find((y) => y.id === x.id);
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

  function naechsterSchritt() {
    if (naechster) f.status = naechster;
  }
  function neueRevisionVorbereiten() {
    f.revision = naechsteRevision(f.revision);
    f.status = 'entwurf';
  }

  async function loeschen() {
    if (!d) return;
    // QA D3 B4: Sperre vor der Rückfrage melden
    const l = dokumentLoeschbar(d.id, pd.cq);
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
    if (!confirm(`Dokument «${d.nr || typ?.kurz || d.typ}» löschen?${risikoLoeschHinweis(pd, 'dokument', d.id)}`)) return;
    const ok = await dokumentLoeschen(pd, d.id);
    if (ok) {
      app.dokUngespeichert = false;
      onschliessen();
    }
  }
  function schliessen() {
    if (ungespeichert && !confirm('Ungespeicherte Änderungen verwerfen?')) return;
    app.dokUngespeichert = false;
    onschliessen();
  }

  // Anzeige-Informationen
  const faellig = $derived(d ? dokFaelligkeit(d, pd.planung.aufgaben) : null);
  const verzugTage = $derived(d ? dokVerzugTage(d, ablauf, pd.planung.aufgaben, heute) : 0);
  const vsFehlend = $derived(d ? fehlendeVoraussetzungen(d, pd.cq, vorlage) : []);
  const vsAlle = $derived(
    (typ?.voraussetzungen ?? []).map((v) => ({ v, fehlt: vsFehlend.find((x) => x.typ === v.typ) })),
  );
  const istHttp = $derived(/^https?:\/\//i.test(f.ablage.trim()));
  async function pfadKopieren() {
    try {
      await navigator.clipboard.writeText(f.ablage.trim());
      app.melde('ok', 'Pfad kopiert');
    } catch {
      app.melde('fehler', 'Kopieren nicht möglich');
    }
  }
  const personName = (id?: string) => personen.find((p) => p.id === id)?.kuerzel ?? '–';
  // QA D2 B4: Fokus ins Panel
  let panelEl: HTMLElement | undefined = $state();
  onMount(() => panelEl?.focus({ preventScroll: true }));
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) schliessen(); }} />

<aside class="karte panel" bind:this={panelEl} tabindex="-1" aria-label={neu ? 'Neues Dokument' : `Dokument ${d?.nr ?? ''}`}>
  <div class="kopf">
    <div>
      {#if d}
        <div class="meta">
          <span>{typ?.kurz ?? d.typ}</span>
          <span>· {system ? `${system.nr} ${system.name}` : 'Projekt'}</span>
          <span>· Rev. {d.revision}</span>
        </div>
        <h2>{d.nr || '(ohne Nr.)'}{#if d.titel}<span class="titel"> {d.titel}</span>{/if}</h2>
        <DokStatus status={d.status} {ablauf} />
      {:else if neu}
        <h2>Neues Dokument</h2>
      {:else}
        <h2>Dokument nicht gefunden</h2>
      {/if}
    </div>
    <button class="schliessen" onclick={schliessen} aria-label="Details schliessen"><Icon name="x" /></button>
  </div>

  {#if d && verzugTage > 0}
    <div class="banner banner-fehler ban" role="status"><Icon name="alert" /><div><strong>überfällig {verzugTage} Tage</strong> (fällig {formatDatum(faellig)})</div></div>
  {/if}
  {#if vsFehlend.length}
    <div class="banner banner-warn ban" role="status"><Icon name="alert" /><div><strong>Voraussetzung fehlt</strong><br />{vsFehlend.map((v) => voraussetzungText(v, vorlage)).join('; ')}</div></div>
  {/if}

  {#if neu || d}
    <form class="formular" onsubmit={speichern} novalidate>
      <section>
        <div class="zwei">
          <div class="feld">
            <label for="dp-typ">Dokumenttyp</label>
            <select id="dp-typ" bind:value={f.typ} onchange={typGewaehlt}>
              {#each vorlage.typen as t (t.key)}<option value={t.key}>{t.kurz} – {t.name}</option>{/each}
              {#if !typ}<option value={f.typ}>{f.typ} (unbekannt)</option>{/if}
            </select>
          </div>
          <div class="feld">
            <label for="dp-sys">System</label>
            <select id="dp-sys" bind:value={f.systemId}>
              <option value="">Projekt (projektweit)</option>
              {#each systeme as s (s.id)}<option value={s.id}>{s.nr} {s.name}</option>{/each}
              {#if f.systemId && !system}<option value={f.systemId}>⚠ System fehlt (gelöscht oder unbekannt)</option>{/if}
            </select>
          </div>
        </div>
        <div class="drei">
          <div class="feld"><label for="dp-nr">Dokumentnummer</label><input id="dp-nr" bind:value={f.nr} placeholder="aus dem Firmensystem" /></div>
          <div class="feld"><label for="dp-rev">Revision</label><input id="dp-rev" bind:value={f.revision} /></div>
          <div class="feld"><label for="dp-titel">Titel <span class="hinweis">optional</span></label><input id="dp-titel" bind:value={f.titel} /></div>
        </div>
        {#if system}<p class="hinweis">Einstufung {einstufungText(system)}</p>{/if}
      </section>

      <section>
        <h3>Status</h3>
        <div class="zwei">
          <div class="feld">
            <label for="dp-status">Status <span class="hinweis">Ablauf: {ablauf === 'protokoll' ? 'Protokoll' : 'Dokument'}</span></label>
            <select id="dp-status" bind:value={f.status}>
              {#each statusOptionen as s (s)}<option value={s}>{statusText(s, ablauf)}</option>{/each}
            </select>
          </div>
          <div class="schritt">
            {#if naechster}<button type="button" class="btn btn-sm" onclick={naechsterSchritt}>→ {statusText(naechster, ablauf)}</button>{/if}
            {#if d}<button type="button" class="btn btn-sm" onclick={neueRevisionVorbereiten} title="Revision +1 und Status Entwurf">Neue Revision</button>{/if}
          </div>
        </div>
        {#if f.status === 'entfaellt'}
          <div class="feld"><label for="dp-grund">Begründung <span class="pflicht">Pflicht</span></label><textarea id="dp-grund" rows="2" bind:value={f.entfaelltGrund} aria-required="true" placeholder="z. B. OQ deckt den Routinebetrieb ab"></textarea></div>
        {/if}
      </section>

      <section>
        <h3>Termin und Ablage</h3>
        <div class="zwei">
          <div class="feld">
            <label for="dp-person">Verantwortlich</label>
            <select id="dp-person" bind:value={f.verantwortlich}>
              <option value="">– offen –</option>
              {#each personen.filter((p) => p.aktiv || p.id === f.verantwortlich) as p (p.id)}<option value={p.id}>{p.kuerzel} – {p.name}{p.aktiv ? '' : ' (inaktiv)'}</option>{/each}
            </select>
          </div>
          {#if !f.aufgabeId}
            <div class="feld"><label for="dp-faellig">Fällig am</label><input id="dp-faellig" bind:value={f.faelligAm} placeholder="TT.MM.JJJJ" /></div>
          {/if}
        </div>
        <div class="feld">
          <label for="dp-aufgabe">Termin aus Planung <span class="hinweis">Fälligkeit folgt dem Vorgang / Meilenstein</span></label>
          <select id="dp-aufgabe" bind:value={f.aufgabeId}>
            <option value="">– keiner (eigenes Datum) –</option>
            {#each termine as a (a.id)}<option value={a.id}>{a.nr} {a.titel} ({ART_TEXT[a.art]}{faelligkeit(a) ? `, ${formatDatum(faelligkeit(a))}` : ''})</option>{/each}
            {#if f.aufgabeId && !termine.some((a) => a.id === f.aufgabeId)}<option value={f.aufgabeId}>(Aufgabe gelöscht)</option>{/if}
          </select>
        </div>
        <div class="feld">
          <label for="dp-ablage">Ablage <span class="hinweis">Link oder Pfad, keine Kopie</span></label>
          <div class="mit-knopf">
            <input id="dp-ablage" bind:value={f.ablage} placeholder="https://… oder \\server\pfad" />
            {#if f.ablage.trim() && istHttp}
              <a class="btn btn-sm" href={f.ablage.trim()} target="_blank" rel="noopener noreferrer"><Icon name="link" size={13} /> Öffnen<span class="sr-only"> (neues Fenster)</span></a>
            {:else if f.ablage.trim()}
              <button type="button" class="btn btn-sm" onclick={pfadKopieren}><Icon name="copy" size={13} /> Kopieren</button>
            {/if}
          </div>
        </div>
      </section>

      {#if typ?.rollen || typ?.vorlageNr}
        <section>
          <h3>Aus der Vorlage</h3>
          <dl class="info">
            {#if typ.vorlageNr}<dt>Vorlage</dt><dd>{typ.vorlageNr}</dd>{/if}
            {#if typ.rollen?.autor}<dt>Autor</dt><dd>{typ.rollen.autor}</dd>{/if}
            {#if typ.rollen?.pruefer}<dt>Prüfer</dt><dd>{typ.rollen.pruefer.join(', ')}</dd>{/if}
            {#if typ.rollen?.freigeber}<dt>Freigeber</dt><dd>{typ.rollen.freigeber}</dd>{/if}
          </dl>
        </section>
      {/if}

      {#if vsAlle.length}
        <section>
          <h3>Voraussetzungen</h3>
          <ul class="liste">
            {#each vsAlle as { v, fehlt } (v.typ)}
              {@const vt = typVon(vorlage, v.typ)}
              <li class:warn={!!fehlt}>{#if fehlt}⚠{:else}✔{/if} {vt?.kurz ?? v.typ} «{statusText(v.status, vt?.ablauf ?? 'dokument')}»{#if fehlt}<span class="muted"> – {fehlt.ist ? `ist: ${statusText(fehlt.ist, vt?.ablauf ?? 'dokument')}` : 'nicht angelegt'}</span>{/if}</li>
            {/each}
          </ul>
          <p class="hinweis">Geprüft ab «{statusText(ablauf === 'protokoll' ? 'inAusfuehrung' : 'inPruefung', ablauf)}». Nur Hinweis, keine Sperre.</p>
        </section>
      {/if}

      {#if d}
        <section>
          <div class="h3zeile">
            <h3>Abweichungen ({abw.length})</h3>
            {#if onneueAbweichung}<button type="button" class="btn btn-sm" onclick={() => onneueAbweichung(d.id)}><Icon name="plus" size={13} /> Neue Abweichung</button>{/if}
          </div>
          {#if abw.length}
            <ul class="liste abwliste">
              {#each abw as a (a.id)}
                <li>
                  <button type="button" class="btn-link" onclick={() => onabweichung?.(a.id)}><span class="mono">{a.nr}</span> {a.titel}</button>
                  <span class="muted">· {KLASSE_TEXT[a.klasse]} · {ABW_STATUS_TEXT[a.status]}{a.pruefpunkt ? ` · PP ${a.pruefpunkt}` : ''} · {personName(a.verantwortlich)}</span>
                </li>
              {/each}
            </ul>
          {:else}
            <p class="hinweis">Keine Abweichungen.</p>
          {/if}
        </section>
      {/if}

      <section>
        <div class="feld"><label for="dp-notiz">Notiz</label><textarea id="dp-notiz" rows="3" bind:value={f.notiz}></textarea></div>
      </section>

      {#if d && d.verlauf.length}
        <section>
          <h3>Verlauf</h3>
          <ol class="liste verlauf">
            {#each [...d.verlauf].reverse() as v, i (i)}
              <li><span class="num">{formatDatum(v.datum)}</span> {statusText(v.status, ablauf)} <span class="muted">Rev. {v.revision}</span></li>
            {/each}
          </ol>
        </section>
      {/if}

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
          <button class="btn btn-primary" type="submit" disabled={laeuft}>{warnungen.length ? 'Trotzdem speichern' : neu ? 'Anlegen' : 'Speichern'}</button>
          <button class="btn" type="button" onclick={schliessen}>Schliessen</button>
          {#if d}<button class="btn btn-danger loesch" type="button" onclick={loeschen}><Icon name="trash" size={14} /> Löschen</button>{/if}
        </div>
        {#if d}<p class="hinweis">Erstellt {dt(d.erstellt.slice(0, 10))} · geändert {dt(d.geaendert.slice(0, 10))} · Änderungen im <a href={routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'protokoll' })}>Protokoll</a></p>{/if}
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
    margin: 4px 0 var(--sp-2);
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
  }
  .drei {
    display: grid;
    grid-template-columns: 1.4fr 0.6fr 1fr;
    gap: var(--sp-2);
  }
  .schritt {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-2);
    align-items: flex-end;
  }
  .mit-knopf {
    display: flex;
    gap: var(--sp-2);
  }
  .mit-knopf input {
    flex: 1;
    min-width: 0;
  }
  .pflicht {
    font-size: var(--fs-xs);
    color: var(--c-danger-text);
    font-weight: 600;
  }
  .info {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 2px var(--sp-3);
    margin: 0;
    font-size: var(--fs-sm);
  }
  .info dt {
    color: var(--c-text-muted);
  }
  .info dd {
    margin: 0;
  }
  .liste {
    margin: 0;
    padding-left: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: var(--fs-sm);
  }
  .h3zeile {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--sp-2);
  }
  .liste .warn {
    color: var(--c-warn-text);
  }
  .verlauf .num {
    display: inline-block;
    min-width: 84px;
    font-variant-numeric: tabular-nums;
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
  }
</style>
