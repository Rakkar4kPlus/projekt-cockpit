<script lang="ts">
  // Detail-Panel eines Risikos (07-risiken.md §5): erfassen, bewerten, Massnahmen (mit Pendenz, RR5), Bezug, weitergeben.
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';
  import RisikoStufe from './RisikoStufe.svelte';
  import { app, routeZuHash, type Route } from '../app.svelte';
  import type { ProjektDaten } from '../../storage/repository';
  import type { Massnahme, Risiko, RisikoBezug, RisikoKategorie, RisikoStatus, RisikoStrategie, Skala } from '../../domain/types';
  import { formatDatum, heuteIso, parseDatum, zeitstempel } from '../../domain/money';
  import { neueId } from '../../domain/struktur';
  import { dokumentName, sortiereSysteme } from '../../domain/dokumente';
  import { sortiereAufgaben, STATUS_TEXT as AUFGABE_STATUS } from '../../domain/planung';
  import { mailtoLink, teamsAdresse, teamsChatLink } from '../../domain/benachrichtigung';
  import {
    A_TEXT,
    KATEGORIEN,
    KATEGORIE_TEXT,
    RISIKO_STATUS,
    RISIKO_STATUS_TEXT,
    SKALA,
    STRATEGIEN,
    STRATEGIE_TEXT,
    W_TEXT,
    erledigtVorschlag,
    massnahmeVerzugTage,
    naechsteRisikoNr,
    neuesRisiko,
    pruefeRisiko,
    pruefungFaellig,
    risikoNachricht,
  } from '../../domain/risiken';
  import { massnahmeErledigt, pendenzAusMassnahmeErzeugen, risikoLoeschen, risikoSpeichern } from '../risiken';

  let {
    pd,
    risikoId,
    onschliessen,
    ongeoeffnet,
  }: { pd: ProjektDaten; risikoId: string; onschliessen: () => void; ongeoeffnet?: (id: string) => void } = $props();

  const heute = $derived(heuteIso(app.jetzt));
  const neu = $derived(risikoId === 'neu');
  const r = $derived(neu ? undefined : pd.risiken.risiken.find((x) => x.id === risikoId));
  const personen = $derived(app.stand?.personen.personen ?? []);
  const vorlage = $derived(app.dokVorlageFuer(pd));
  const gesperrt = $derived(!!pd.risikenFehler);

  /** Bezug-Auswahl: «art:id» */
  const bezugGruppen = $derived([
    { label: 'Systeme', art: 'system' as const, items: sortiereSysteme(pd.cq.systeme).map((s) => ({ id: s.id, name: `${s.nr} ${s.name}` })) },
    { label: 'Dokumente', art: 'dokument' as const, items: pd.cq.dokumente.map((d) => ({ id: d.id, name: `${dokumentName(d, vorlage, pd.cq.systeme)}${d.titel ? ` – ${d.titel}` : ''}` })) },
    { label: 'Planung', art: 'aufgabe' as const, items: sortiereAufgaben(pd.planung.aufgaben).map((a) => ({ id: a.id, name: `${a.nr} ${a.titel}` })) },
  ].filter((g) => g.items.length));

  type MForm = { id: string; text: string; verantwortlich: string; faelligAm: string; erledigt: boolean; erledigtAm: string; pendenzId: string };
  type Form = {
    nr: string; titel: string; kategorie: RisikoKategorie; ursache: string; auswirkung: string; w: Skala; a: Skala;
    strategie: RisikoStrategie; status: RisikoStatus; verantwortlich: string; naechstePruefung: string; bezug: string; notiz: string; massnahmen: MForm[];
  };
  const dt = (iso?: string | null) => (iso ? formatDatum(iso) : '');
  const mVon = (m: Massnahme): MForm => ({ id: m.id, text: m.text, verantwortlich: m.verantwortlich ?? '', faelligAm: dt(m.faelligAm), erledigt: !!m.erledigtAm, erledigtAm: m.erledigtAm ?? '', pendenzId: m.pendenzId ?? '' });
  function formVon(x: Risiko): Form {
    return {
      nr: x.nr, titel: x.titel, kategorie: x.kategorie, ursache: x.ursache ?? '', auswirkung: x.auswirkung ?? '', w: x.w, a: x.a,
      strategie: x.strategie, status: x.status, verantwortlich: x.verantwortlich ?? '', naechstePruefung: dt(x.naechstePruefung),
      bezug: x.bezug ? `${x.bezug.art}:${x.bezug.id}` : '', notiz: x.notiz ?? '', massnahmen: x.massnahmen.map(mVon),
    };
  }
  function formNeu(): Form {
    return {
      nr: naechsteRisikoNr(pd.risiken.risiken), titel: '', kategorie: 'termin', ursache: '', auswirkung: '', w: 2, a: 2,
      strategie: 'vermindern', status: 'offen', verantwortlich: '', naechstePruefung: '', bezug: '', notiz: '', massnahmen: [],
    };
  }
  // svelte-ignore state_referenced_locally
  let f = $state<Form>(r ? formVon(r) : formNeu());
  // svelte-ignore state_referenced_locally
  let geladen = $state.raw<Form>(r ? formVon(r) : formNeu());
  // svelte-ignore state_referenced_locally
  let geladenObjekt: Risiko | undefined = r;
  const ungespeichert = $derived(JSON.stringify(f) !== JSON.stringify(geladen));
  // gleicher Schutz wie im Modul Dokumente (Seitenwechsel fragt nach)
  $effect(() => {
    app.dokUngespeichert = ungespeichert;
  });
  $effect(() => () => (app.dokUngespeichert = false));
  $effect(() => {
    const x = r;
    if (!x || x === geladenObjekt) return;
    geladenObjekt = x;
    if (!ungespeichert) {
      f = formVon(x);
      geladen = formVon(x);
    }
  });

  const vorschau = $derived(f.w * f.a);

  function massnahmeNeu() {
    f.massnahmen.push({ id: neueId(), text: '', verantwortlich: '', faelligAm: '', erledigt: false, erledigtAm: '', pendenzId: '' });
    setTimeout(() => document.querySelector<HTMLInputElement>(`#rm-text-${f.massnahmen.length - 1}`)?.focus());
  }
  function massnahmeWeg(i: number) {
    const m = f.massnahmen[i];
    if (m?.pendenzId && !confirm('Massnahme entfernen? Die verknüpfte Pendenz in der Planung bleibt bestehen.')) return;
    f.massnahmen.splice(i, 1);
  }

  let fehler = $state<string[]>([]);
  let warnungen = $state<string[]>([]);
  let bestaetigt = '';
  let laeuft = $state(false);

  function bauen(): Risiko | null {
    const fe: string[] = [];
    const datum = (s: string, name: string): string | undefined => {
      if (!s.trim()) return undefined;
      const p = parseDatum(s);
      if (!p) fe.push(`${name}: Datum im Format TT.MM.JJJJ`);
      return p ?? undefined;
    };
    const pruefung = datum(f.naechstePruefung, 'Nächste Überprüfung');
    const massnahmen: Massnahme[] = f.massnahmen.map((m, i) => ({
      id: m.id,
      text: m.text,
      verantwortlich: m.verantwortlich,
      faelligAm: datum(m.faelligAm, `Massnahme ${i + 1}, fällig am`) ?? '',
      erledigtAm: m.erledigt ? m.erledigtAm || heute : null,
      pendenzId: m.pendenzId,
    }));
    if (fe.length) {
      fehler = fe;
      return null;
    }
    const [art, id] = f.bezug ? (f.bezug.split(/:(.*)/s) as [RisikoBezug['art'], string]) : [];
    const basis: Risiko = r ?? neuesRisiko({ id: neueId(), nr: f.nr, titel: f.titel }, heute, zeitstempel());
    const x: Risiko = {
      ...basis,
      nr: f.nr.trim(),
      titel: f.titel.trim(),
      kategorie: f.kategorie,
      ursache: f.ursache,
      auswirkung: f.auswirkung,
      w: f.w,
      a: f.a,
      strategie: f.strategie,
      status: f.status,
      verantwortlich: f.verantwortlich,
      naechstePruefung: pruefung ?? '',
      notiz: f.notiz,
      massnahmen,
    };
    if (art && id) x.bezug = { art, id };
    else delete x.bezug;
    return x;
  }

  async function speichern(e: SubmitEvent) {
    e.preventDefault();
    if (laeuft) return;
    fehler = [];
    const x = bauen();
    if (!x) return;
    const p = pruefeRisiko(x, pd.risiken.risiken);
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
      if (await risikoSpeichern(pd, x, p.warnungen)) {
        warnungen = [];
        bestaetigt = '';
        const gespeichert = app.stand?.projekte.find((q) => q.ordner === pd.ordner)?.risiken.risiken.find((y) => y.id === x.id);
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
    if (!r) return;
    const n = r.massnahmen.filter((m) => m.pendenzId).length;
    const zusatz = n ? `\n\n${n} verknüpfte Pendenz${n === 1 ? '' : 'en'} in der Planung bleiben bestehen.` : '';
    if (!confirm(`Risiko «${r.nr}» löschen?${zusatz}`)) return;
    if (await risikoLoeschen(pd, r.id)) {
      app.dokUngespeichert = false;
      onschliessen();
    }
  }
  function schliessen() {
    if (ungespeichert && !confirm('Ungespeicherte Änderungen verwerfen?')) return;
    app.dokUngespeichert = false;
    onschliessen();
  }
  function gehe(ziel: Route) {
    if (ungespeichert && !confirm('Ungespeicherte Änderungen verwerfen?')) return;
    app.dokUngespeichert = false;
    app.gehe(ziel);
  }

  // ---- Massnahmen ↔ Pendenz (RR5)
  const pendenzVon = (id: string) => (id ? pd.planung.aufgaben.find((x) => x.id === id) : undefined);
  const gespeicherteMassnahme = (id: string) => r?.massnahmen.find((m) => m.id === id);
  async function pendenzAnlegen(mId: string) {
    if (!r || laeuft) return;
    if (ungespeichert) {
      app.melde('fehler', 'Zuerst speichern – die Pendenz übernimmt den gespeicherten Stand');
      return;
    }
    laeuft = true;
    try {
      await pendenzAusMassnahmeErzeugen(pd, r.id, mId);
    } finally {
      laeuft = false;
    }
  }
  async function erledigtUebernehmen(mId: string, datum: string) {
    if (!r || laeuft) return;
    if (ungespeichert) {
      app.melde('fehler', 'Zuerst speichern oder Änderungen verwerfen');
      return;
    }
    laeuft = true;
    try {
      await massnahmeErledigt(pd, r.id, mId, datum || heute);
    } finally {
      laeuft = false;
    }
  }

  // ---- Bezug
  function bezugRoute(b: RisikoBezug): Route {
    if (b.art === 'system') return { seite: 'projekt', ordner: pd.ordner, ansicht: 'dokumente', dokTab: 'systeme', auswahl: b.id };
    if (b.art === 'dokument') return { seite: 'projekt', ordner: pd.ordner, ansicht: 'dokumente', dokTab: 'liste', auswahl: b.id };
    return { seite: 'projekt', ordner: pd.ordner, ansicht: 'planung', planTab: 'aufgaben', aufgabe: b.id };
  }
  const bezugFehlt = $derived(!!r?.bezug && !bezugGruppen.find((g) => g.art === r.bezug!.art)?.items.some((i) => i.id === r.bezug!.id));

  // ---- Weitergeben (wie A5)
  const person = $derived(r?.verantwortlich ? personen.find((p) => p.id === r.verantwortlich) : undefined);
  const nachricht = $derived(r ? risikoNachricht(r, { projektNr: pd.projekt.projektNr, projektBezeichnung: pd.projekt.bezeichnung, personen }) : null);
  const mail = $derived(nachricht ? mailtoLink(person?.email ? [person.email] : [], nachricht.betreff, nachricht.text) : null);
  const teamsAn = $derived(teamsAdresse(person));
  const teams = $derived(nachricht && teamsAn ? teamsChatLink([teamsAn], `${nachricht.betreff}\n\n${nachricht.text}`) : null);

  let panel: HTMLElement | undefined = $state();
  onMount(() => panel?.focus({ preventScroll: true }));
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) schliessen(); }} />

<aside class="karte panel" bind:this={panel} tabindex="-1" aria-label={neu ? 'Neues Risiko' : `Risiko ${r?.nr ?? ''}`}>
  <div class="kopf">
    <div>
      {#if r}
        <div class="meta"><span>Risiko</span><span>· {KATEGORIE_TEXT[r.kategorie]}</span><span>· {RISIKO_STATUS_TEXT[r.status]}</span></div>
        <h2>{r.nr}<span class="titel">{r.titel}</span></h2>
        <div class="stufe-kopf"><RisikoStufe k={r.w * r.a} /> <span class="muted klein">W {r.w} × A {r.a}</span></div>
      {:else if neu}
        <h2>Neues Risiko</h2>
      {:else}
        <h2>Risiko nicht gefunden</h2>
      {/if}
    </div>
    <button class="schliessen" onclick={schliessen} aria-label="Details schliessen"><Icon name="x" /></button>
  </div>

  {#if r && pruefungFaellig(r, heute)}
    <div class="banner banner-warn ban" role="status"><Icon name="alert" /><div><strong>Überprüfung fällig</strong> (seit {formatDatum(r.naechstePruefung)})</div></div>
  {/if}

  {#if neu || r}
    <form class="formular" onsubmit={speichern} novalidate>
      <section>
        <div class="zwei">
          <div class="feld"><label for="rp-nr">Nummer</label><input id="rp-nr" bind:value={f.nr} /></div>
          <div class="feld"><label for="rp-kat">Kategorie</label>
            <select id="rp-kat" bind:value={f.kategorie}>{#each KATEGORIEN as k (k)}<option value={k}>{KATEGORIE_TEXT[k]}</option>{/each}</select>
          </div>
        </div>
        <div class="feld"><label for="rp-titel">Titel</label><input id="rp-titel" bind:value={f.titel} placeholder="z. B. Liefertermin Rührwerk verzögert sich" /></div>
        <div class="feld"><label for="rp-ursache">Ursache <span class="hinweis">optional</span></label><textarea id="rp-ursache" rows="2" bind:value={f.ursache}></textarea></div>
        <div class="feld"><label for="rp-auswirkung">Auswirkung <span class="hinweis">optional</span></label><textarea id="rp-auswirkung" rows="2" bind:value={f.auswirkung}></textarea></div>
      </section>

      <section aria-labelledby="rp-bew">
        <h3 id="rp-bew">Bewertung</h3>
        <div class="zwei">
          <div class="feld"><label for="rp-w">Wahrscheinlichkeit</label>
            <select id="rp-w" bind:value={f.w}>{#each SKALA as s (s)}<option value={s}>{s} – {W_TEXT[s]}</option>{/each}</select>
          </div>
          <div class="feld"><label for="rp-a">Auswirkung</label>
            <select id="rp-a" bind:value={f.a}>{#each SKALA as s (s)}<option value={s}>{s} – {A_TEXT[s]}</option>{/each}</select>
          </div>
        </div>
        <p class="vorschau" aria-live="polite">Kennzahl {f.w} × {f.a} = <RisikoStufe k={vorschau} /></p>
        <div class="zwei">
          <div class="feld"><label for="rp-strat">Strategie</label>
            <select id="rp-strat" bind:value={f.strategie}>{#each STRATEGIEN as s (s)}<option value={s}>{STRATEGIE_TEXT[s]}</option>{/each}</select>
          </div>
          <div class="feld"><label for="rp-status">Status</label>
            <select id="rp-status" bind:value={f.status}>{#each RISIKO_STATUS as s (s)}<option value={s}>{RISIKO_STATUS_TEXT[s]}</option>{/each}</select>
          </div>
        </div>
        <div class="zwei">
          <div class="feld"><label for="rp-person">Verantwortlich</label>
            <select id="rp-person" bind:value={f.verantwortlich}>
              <option value="">– offen –</option>
              {#each personen as p (p.id)}<option value={p.id}>{p.kuerzel} – {p.name}</option>{/each}
            </select>
          </div>
          <div class="feld"><label for="rp-pruef">Nächste Überprüfung</label><input id="rp-pruef" bind:value={f.naechstePruefung} placeholder="TT.MM.JJJJ" /></div>
        </div>
        {#if r?.geschlossenAm}<p class="hinweis">Geschlossen am {formatDatum(r.geschlossenAm)} · erfasst am {formatDatum(r.erfasstAm)}</p>{:else if r}<p class="hinweis">Erfasst am {formatDatum(r.erfasstAm)}</p>{/if}
      </section>

      <section aria-labelledby="rp-mn">
        <h3 id="rp-mn">Massnahmen</h3>
        {#each f.massnahmen as m, i (m.id)}
          {@const gesp = gespeicherteMassnahme(m.id)}
          {@const pz = pendenzVon(m.pendenzId)}
          {@const vorschlag = gesp ? erledigtVorschlag(gesp, pd.planung.aufgaben) : null}
          {@const vz = gesp ? massnahmeVerzugTage(gesp, heute) : 0}
          <div class="massnahme" class:erledigt={m.erledigt}>
            <div class="m-kopf">
              <label class="check"><input type="checkbox" bind:checked={m.erledigt} aria-label="Massnahme {i + 1} erledigt" /></label>
              <div class="feld grow"><label for="rm-text-{i}" class="sr-only">Massnahme {i + 1}</label><input id="rm-text-{i}" bind:value={m.text} placeholder="Massnahme" /></div>
              <button type="button" class="icon-btn" onclick={() => massnahmeWeg(i)} aria-label="Massnahme {i + 1} entfernen"><Icon name="trash" size={14} /></button>
            </div>
            <div class="zwei">
              <div class="feld"><label for="rm-p-{i}">Verantwortlich</label>
                <select id="rm-p-{i}" bind:value={m.verantwortlich}>
                  <option value="">– wie Risiko –</option>
                  {#each personen as p (p.id)}<option value={p.id}>{p.kuerzel} – {p.name}</option>{/each}
                </select>
              </div>
              <div class="feld"><label for="rm-f-{i}">Fällig am</label><input id="rm-f-{i}" bind:value={m.faelligAm} placeholder="TT.MM.JJJJ" /></div>
            </div>
            <div class="m-fuss">
              {#if vz > 0}<span class="rot"><Icon name="alert" size={12} /> überfällig {vz} {vz === 1 ? 'Tag' : 'Tage'}</span>{/if}
              {#if m.erledigt && m.erledigtAm}<span class="muted">erledigt {formatDatum(m.erledigtAm)}</span>{/if}
              {#if pz}
                <span>Pendenz <button type="button" class="btn-link mono" onclick={() => gehe({ seite: 'projekt', ordner: pd.ordner, ansicht: 'planung', planTab: 'aufgaben', aufgabe: pz.id })}>{pz.nr}</button> <span class="muted">· {AUFGABE_STATUS[pz.status]}</span></span>
              {:else if gesp}
                {#if m.pendenzId}<span class="muted">Pendenz gelöscht</span>{/if}
                <button type="button" class="btn btn-sm" disabled={laeuft || gesperrt} onclick={() => pendenzAnlegen(m.id)}><Icon name="plus" size={12} /> Pendenz erzeugen</button>
              {/if}
              {#if vorschlag !== null && !m.erledigt}
                <button type="button" class="btn btn-sm" disabled={laeuft || gesperrt} onclick={() => erledigtUebernehmen(m.id, vorschlag)}><Icon name="check" size={12} /> erledigt (Planung) übernehmen</button>
              {/if}
            </div>
          </div>
        {:else}
          <p class="hinweis">Noch keine Massnahmen.</p>
        {/each}
        <div><button type="button" class="btn btn-sm" onclick={massnahmeNeu}><Icon name="plus" size={12} /> Massnahme</button></div>
        <p class="hinweis">«Pendenz erzeugen» legt in der Planung eine Pendenz «{f.nr || 'R-…'}: …» mit Quelle «Risiko {f.nr || 'R-…'}» an (nur für gespeicherte Massnahmen).</p>
      </section>

      <section>
        <div class="feld">
          <label for="rp-bezug">Bezug <span class="hinweis">optional</span></label>
          <select id="rp-bezug" bind:value={f.bezug}>
            <option value="">– kein Bezug –</option>
            {#if bezugFehlt && r?.bezug}<option value="{r.bezug.art}:{r.bezug.id}">⚠ Bezug fehlt (gelöscht)</option>{/if}
            {#each bezugGruppen as g (g.art)}
              <optgroup label={g.label}>{#each g.items as it (it.id)}<option value="{g.art}:{it.id}">{it.name}</option>{/each}</optgroup>
            {/each}
          </select>
          {#if r?.bezug && !bezugFehlt}<button type="button" class="btn-link klein" onclick={() => gehe(bezugRoute(r.bezug!))}>Bezug öffnen</button>{/if}
        </div>
        <div class="feld"><label for="rp-notiz">Notiz</label><textarea id="rp-notiz" rows="2" bind:value={f.notiz}></textarea></div>
      </section>

      {#if r}
        <section aria-labelledby="rp-wg">
          <h3 id="rp-wg">Weitergeben</h3>
          <div class="reihe">
            {#if mail}<a class="btn btn-sm" href={mail.link}><Icon name="doc" size={13} /> Per Mail</a>{/if}
            {#if teams}
              <a class="btn btn-sm" href={teams.link} target="_blank" rel="noopener noreferrer"><Icon name="users" size={13} /> Teams-Chat<span class="sr-only"> (öffnet neues Fenster)</span></a>
            {:else}
              <button type="button" class="btn btn-sm" disabled aria-describedby="rp-wg-h"><Icon name="users" size={13} /> Teams-Chat</button>
            {/if}
          </div>
          <p class="hinweis" id="rp-wg-h">
            {#if !person}Ohne Verantwortliche: Mail ohne Empfänger, Teams nicht möglich.{:else}An {person.name}.{/if}
            Outlook bzw. Teams öffnet sich mit vorbereitetem Text; gesendet wird erst mit Ihrem Klick.
            {#if ungespeichert}<strong>Es gilt der gespeicherte Stand.</strong>{/if}
          </p>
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
          <button class="btn btn-primary" type="submit" disabled={laeuft || gesperrt}>{warnungen.length ? 'Trotzdem speichern' : neu ? 'Erfassen' : 'Speichern'}</button>
          <button class="btn" type="button" onclick={schliessen}>Schliessen</button>
          {#if r}<button class="btn btn-danger loesch" type="button" onclick={loeschen} disabled={gesperrt}><Icon name="trash" size={14} /> Löschen</button>{/if}
        </div>
        {#if r}<p class="hinweis">Geändert {dt(r.geaendert.slice(0, 10))} · Änderungen im <a href={routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'protokoll' })}>Protokoll</a></p>{/if}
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
      width: 420px;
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
  .stufe-kopf {
    margin-top: var(--sp-2);
    display: flex;
    gap: var(--sp-2);
    align-items: center;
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
  .zwei select {
    width: 100%;
    min-width: 0;
  }
  .vorschau {
    margin: 0;
    font-size: var(--fs-sm);
    display: flex;
    gap: var(--sp-2);
    align-items: center;
  }
  .massnahme {
    border: 1px solid var(--c-border);
    border-radius: var(--radius, 6px);
    padding: var(--sp-2) var(--sp-3);
    display: flex;
    flex-direction: column;
    gap: var(--sp-2);
  }
  .massnahme.erledigt input:not([type='checkbox']) {
    color: var(--c-text-muted);
    text-decoration: line-through;
  }
  .m-kopf {
    display: flex;
    gap: var(--sp-2);
    align-items: center;
  }
  .grow {
    flex: 1;
  }
  .grow input {
    width: 100%;
  }
  .m-fuss {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-2);
    align-items: center;
    font-size: var(--fs-sm);
  }
  .m-fuss:empty {
    display: none;
  }
  .icon-btn {
    border: 0;
    background: none;
    color: var(--c-text-muted);
    cursor: pointer;
    padding: 4px;
  }
  .icon-btn:hover {
    color: var(--c-danger-text);
  }
  .check {
    display: inline-flex;
    gap: 6px;
    align-items: center;
  }
  .klein {
    font-size: var(--fs-xs);
    align-self: flex-start;
  }
  .rot {
    color: var(--c-danger-text);
    font-weight: 600;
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
