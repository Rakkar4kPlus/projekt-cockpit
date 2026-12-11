<script lang="ts">
  // Detail-Panel einer Aufgabe (Planung P2): bearbeiten, neu anlegen, löschen. Gleiches Muster wie das Element-Panel.
  import Icon from './Icon.svelte';
  import AufgabeStatus from './AufgabeStatus.svelte';
  import Dialog from './Dialog.svelte';
  import AufgabeWeitergeben from './AufgabeWeitergeben.svelte';
  import { untrack } from 'svelte';
  import { app, routeZuHash } from '../app.svelte';
  import type { ProjektDaten } from '../../storage/repository';
  import type { Aufgabe, AufgabeArt, AufgabeStatus as Status } from '../../domain/types';
  import { formatDatum, heuteIso, parseDatum, zeitstempel } from '../../domain/money';
  import { neueId } from '../../domain/struktur';
  import {
    ART_TEXT,
    STATUS_REIHE,
    STATUS_TEXT,
    dauerAT,
    gefaehrdetDurch,
    neueAufgabe,
    nummernVorschlag,
    statusVorschlag,
    verzug,
    verzugText,
    vergleicheNr,
  } from '../../domain/planung';
  import { aufgabeLoeschen, aufgabeSpeichern, hatVerschiebungen, pruefe, verschiebeVorschlagFuer, wartetAufVorschlaege } from '../planung';
  import { verschiebt, type Verschiebung } from '../../domain/planung';

  let {
    pd,
    aufgabeId,
    neuArt = 'pendenz',
    onschliessen,
    ongeoeffnet,
  }: { pd: ProjektDaten; aufgabeId: string; neuArt?: AufgabeArt; onschliessen: () => void; ongeoeffnet?: (id: string) => void } = $props();

  const heute = $derived(heuteIso(app.jetzt));
  const alle = $derived(pd.planung.aufgaben);
  const neu = $derived(aufgabeId === 'neu');
  const a = $derived(neu ? undefined : alle.find((x) => x.id === aufgabeId));
  const phasen = $derived(alle.filter((x) => x.art === 'phase').sort((x, y) => vergleicheNr(x.nr, y.nr)));
  const personen = $derived(app.stand?.personen.personen ?? []);
  const blaetterUndAlle = $derived(pd.projekt.elemente);

  // ---- Formular
  let nr = $state('');
  let titel = $state('');
  let art = $state<AufgabeArt>('pendenz');
  let parentId = $state('');
  let verantwortlich = $state('');
  let status = $state<Status>('offen');
  let wartetAuf = $state('');
  let start = $state('');
  let ende = $state('');
  let datum = $state('');
  let faelligAm = $state('');
  let fortschritt = $state('');
  let elementId = $state('');
  let bezugAufgabeId = $state('');
  let quelle = $state('');
  let notiz = $state('');
  let erledigtAm = $state('');
  let vorgaenger = $state<string[]>([]);
  let neuVorg = $state('');
  let fehler = $state<string[]>([]);
  let warnungen = $state<string[]>([]);
  let bestaetigt = '';
  let laeuft = $state(false);
  let geladenFuer: unknown = '';
  let eigeneSpeicherung = false;
  let nrManuell = false;
  let titelFeld: HTMLInputElement | undefined = $state();
  let kopfEl: HTMLElement | undefined = $state();

  const dt = (iso?: string | null) => (iso ? formatDatum(iso) : '');

  // ---- Laden, ungespeicherte Änderungen (QA P2 B1/B2), verwaiste Verweise (B4/B5)
  type Form = Record<'nr' | 'titel' | 'art' | 'parentId' | 'verantwortlich' | 'status' | 'wartetAuf' | 'start' | 'ende' | 'datum' | 'faelligAm' | 'fortschritt' | 'elementId' | 'bezugAufgabeId' | 'quelle' | 'notiz' | 'erledigtAm' | 'vorgaenger', string>;
  const STATUSFELDER = ['status', 'wartetAuf', 'erledigtAm', 'fortschritt'] as const;

  function formVon(x: Aufgabe): Form {
    return {
      nr: x.nr, titel: x.titel, art: x.art, parentId: x.parentId ?? '', verantwortlich: x.verantwortlich ?? '', status: x.status,
      wartetAuf: x.wartetAuf ?? '', start: dt(x.start), ende: dt(x.ende), datum: dt(x.datum), faelligAm: dt(x.faelligAm),
      fortschritt: x.fortschrittBp !== undefined ? String(Math.round(x.fortschrittBp / 100)) : '0',
      elementId: x.elementId ?? '', bezugAufgabeId: x.bezugAufgabeId ?? '', quelle: x.quelle ?? '', notiz: x.notiz ?? '',
      erledigtAm: dt(x.erledigtAm), vorgaenger: (x.vorgaenger ?? []).join(','),
    };
  }
  function formJetzt(): Form {
    return { nr, titel, art, parentId, verantwortlich, status, wartetAuf, start, ende, datum, faelligAm, fortschritt, elementId, bezugAufgabeId, quelle, notiz, erledigtAm, vorgaenger: vorgaenger.join(',') };
  }
  function setze(f: Partial<Form>) {
    if (f.nr !== undefined) nr = f.nr;
    if (f.titel !== undefined) titel = f.titel;
    if (f.art !== undefined) art = f.art as AufgabeArt;
    if (f.parentId !== undefined) parentId = f.parentId;
    if (f.verantwortlich !== undefined) verantwortlich = f.verantwortlich;
    if (f.status !== undefined) status = f.status as Status;
    if (f.wartetAuf !== undefined) wartetAuf = f.wartetAuf;
    if (f.start !== undefined) start = f.start;
    if (f.ende !== undefined) ende = f.ende;
    if (f.datum !== undefined) datum = f.datum;
    if (f.faelligAm !== undefined) faelligAm = f.faelligAm;
    if (f.fortschritt !== undefined) fortschritt = f.fortschritt;
    if (f.elementId !== undefined) elementId = f.elementId;
    if (f.bezugAufgabeId !== undefined) bezugAufgabeId = f.bezugAufgabeId;
    if (f.quelle !== undefined) quelle = f.quelle;
    if (f.notiz !== undefined) notiz = f.notiz;
    if (f.erledigtAm !== undefined) erledigtAm = f.erledigtAm;
    if (f.vorgaenger !== undefined) vorgaenger = f.vorgaenger ? f.vorgaenger.split(',') : [];
  }
  /** Verweise auf Gelöschtes im Formular leeren und melden (Datei bleibt bis zum Speichern unverändert). */
  function bereinigeVerweise(f: Form): { form: Form; hinweise: string[] } {
    const h: string[] = [];
    const n = { ...f };
    if (n.verantwortlich && !personen.some((p) => p.id === n.verantwortlich)) (n.verantwortlich = ''), h.push('verantwortliche Person');
    if (n.elementId && !pd.projekt.elemente.some((e) => e.id === n.elementId)) (n.elementId = ''), h.push('Kostenelement');
    if (n.bezugAufgabeId && !alle.some((x) => x.id === n.bezugAufgabeId)) (n.bezugAufgabeId = ''), h.push('Bezugsaufgabe');
    if (n.parentId && !alle.some((x) => x.id === n.parentId && x.art === 'phase')) (n.parentId = ''), h.push('Phase');
    const vg = n.vorgaenger ? n.vorgaenger.split(',') : [];
    const ok = vg.filter((id) => alle.some((x) => x.id === id && (x.art === 'vorgang' || x.art === 'meilenstein')));
    if (ok.length !== vg.length) (n.vorgaenger = ok.join(',')), h.push('Vorgänger');
    return { form: n, hinweise: h };
  }

  let geladen = $state.raw<Form | null>(null);
  let verwaist = $state<string[]>([]);
  const ungespeichert = $derived(neu ? titel.trim() !== '' : !!geladen && JSON.stringify(formJetzt()) !== JSON.stringify(geladen));

  $effect(() => {
    app.planungUngespeichert = ungespeichert;
  });
  $effect(() => () => (app.planungUngespeichert = false));

  $effect(() => {
    const x = a;
    // Objektreferenz statt Zeitstempel (sekundengenau): jede Änderung ersetzt das Objekt
    const schluessel: unknown = neu ? `neu|${neuArt}` : (x ?? '');
    if (schluessel === geladenFuer) return;
    const gleicheAufgabe = !!x && typeof geladenFuer === 'object' && (geladenFuer as Aufgabe).id === x.id;
    geladenFuer = schluessel;
    fehler = [];
    warnungen = [];
    bestaetigt = '';
    if (neu) {
      art = neuArt;
      parentId = '';
      nr = nummernVorschlag(alle, neuArt, null);
      nrManuell = false;
      titel = verantwortlich = wartetAuf = elementId = bezugAufgabeId = quelle = notiz = erledigtAm = '';
      status = 'offen';
      start = ende = datum = faelligAm = '';
      fortschritt = '0';
      vorgaenger = [];
      geladen = null;
      queueMicrotask(() => titelFeld?.focus());
      return;
    }
    if (!x) return;
    const roh = formVon(x);
    const jetzt = untrack(formJetzt);
    // B1: Aufgabe wurde ausserhalb des Formulars geändert (z. B. Status im Board), Formular hat eigene Änderungen
    if (gleicheAufgabe && !eigeneSpeicherung && geladen && JSON.stringify(jetzt) !== JSON.stringify(geladen) && JSON.stringify(jetzt) !== JSON.stringify(roh)) {
      const neuStatus: Partial<Form> = {};
      for (const k of STATUSFELDER) neuStatus[k] = roh[k];
      setze(neuStatus);
      geladen = roh;
      app.melde('info', `${x.nr}: Status von aussen geändert und übernommen – Ihre übrigen Änderungen sind noch nicht gespeichert.`);
      return;
    }
    eigeneSpeicherung = false;
    nrManuell = true;
    const b = bereinigeVerweise(roh);
    setze(b.form);
    verwaist = b.hinweise;
    geladen = roh;
    if (app.fokusAufgabeKopf) {
      app.fokusAufgabeKopf = false;
      queueMicrotask(() => kopfEl?.focus());
    }
  });

  /** Schliessen mit Rückfrage bei ungespeicherten Änderungen (B2). */
  export function darfVerlassen(): boolean {
    return !ungespeichert || confirm('Ungespeicherte Änderungen an der Aufgabe verwerfen?');
  }
  function schliessen() {
    if (darfVerlassen()) onschliessen();
  }

  /** N2: Vorschlag folgt Art/Phase, solange der Nutzer die Nr. nicht selbst geändert hat. */
  function vorschlagNachfuehren() {
    if (neu && !nrManuell) nr = nummernVorschlag(alle, art, parentId || null);
  }

  // Datum: leer → undefined; ungültig → Text bleibt stehen und wird als Fehler gemeldet
  function datumWert(text: string, name: string, f: string[]): string | undefined {
    if (!text.trim()) return undefined;
    const d = parseDatum(text);
    if (!d) f.push(`${name}: ungültiges Datum (TT.MM.JJJJ)`);
    return d ?? undefined;
  }

  function ausFormular(f: string[]): Aufgabe | null {
    const jetzt = zeitstempel();
    const basis: Aufgabe = a ?? neueAufgabe(art, { id: neueId(), nr, titel }, jetzt);
    let fortschrittBp: number | undefined;
    if (art === 'vorgang') {
      const n = Number(fortschritt.trim() || '0');
      if (!Number.isInteger(n) || n < 0 || n > 100) f.push('% erledigt: ganze Zahl 0–100');
      else fortschrittBp = n * 100;
    }
    const x: Aufgabe = {
      ...basis,
      nr,
      titel,
      art,
      parentId: parentId || null,
      verantwortlich,
      status,
      wartetAuf,
      start: art === 'vorgang' ? datumWert(start, 'Start', f) : undefined,
      ende: art === 'vorgang' ? datumWert(ende, 'Ende', f) : undefined,
      datum: art === 'meilenstein' ? datumWert(datum, 'Datum', f) : undefined,
      faelligAm: art === 'pendenz' ? datumWert(faelligAm, 'Fällig am', f) : undefined,
      ...(fortschrittBp !== undefined ? { fortschrittBp } : {}),
      elementId,
      bezugAufgabeId,
      quelle,
      notiz,
      vorgaenger,
      erledigtAm: status === 'erledigt' ? (datumWert(erledigtAm, 'Erledigt am', f) ?? heute) : null,
    };
    if (status === 'erledigt' && art === 'vorgang') x.fortschrittBp = 10000; // T9
    return f.length ? null : x;
  }

  /** T9: Statuswahl im Formular füllt «erledigt am» bzw. % vor. */
  function statusGewaehlt() {
    if (status === 'erledigt') {
      if (!erledigtAm) erledigtAm = dt(a?.status === 'erledigt' && a.erledigtAm ? a.erledigtAm : heute);
      if (art === 'vorgang') fortschritt = '100';
    } else erledigtAm = '';
  }

  async function speichern(ev: SubmitEvent) {
    ev.preventDefault();
    const f: string[] = [];
    const x = ausFormular(f);
    if (!x) return void (fehler = f);
    const p = pruefe(pd, x);
    fehler = p.fehler;
    if (p.fehler.length) return;
    const schluessel = JSON.stringify(p.warnungen);
    if (p.warnungen.length && schluessel !== bestaetigt) {
      warnungen = p.warnungen;
      bestaetigt = schluessel;
      return;
    }
    // T8/N4: Nachfolger betroffen → Verschiebe-Vorschlag (alle gewählt, einzeln abwählbar)
    const vv = verschiebeVorschlagFuer(pd, x);
    if (hatVerschiebungen(vv)) {
      vDialog = { x, warnungen: p.warnungen };
      fixiert = new Set();
      return;
    }
    const ok = await ausfuehren(x, p.warnungen, []);
    // QA P3 B1 (PL-24): nur Hinweise (erledigte Nachfolger, Zyklus) → als Meldung zeigen
    if (ok && vv.length) app.melde('info', vv.map((v) => v.hinweis).join(' · '));
  }

  // ---- Verschiebe-Dialog (T8, T8a, N4)
  let vDialog = $state<{ x: Aufgabe; warnungen: string[] } | null>(null);
  let fixiert = $state<Set<string>>(new Set());
  const vAlle = $derived(vDialog ? verschiebeVorschlagFuer(pd, vDialog.x) : []);
  const vAktiv = $derived(vDialog ? verschiebeVorschlagFuer(pd, vDialog.x, fixiert) : []);
  const vNach = $derived(new Map(vAktiv.map((v) => [v.aufgabe.id, v])));
  const vAnzahl = $derived(vAktiv.filter(verschiebt).length);
  function umschalten(id: string) {
    const n = new Set(fixiert);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    fixiert = n;
  }
  function termin(x: Aufgabe, v?: Verschiebung): string {
    if (x.art === 'meilenstein') return formatDatum(v?.neuDatum ?? x.datum);
    return `${formatDatum(v?.neuStart ?? x.start)} – ${formatDatum(v?.neuEnde ?? x.ende)}`;
  }
  async function verschiebenAbschliessen(mit: boolean) {
    const d = vDialog;
    if (!d) return;
    const auswahl = mit ? vAktiv : []; // vor dem Schliessen lesen (vAktiv hängt an vDialog)
    vDialog = null;
    await ausfuehren(d.x, d.warnungen, auswahl);
  }

  async function ausfuehren(x: Aufgabe, bestaetigt_: string[], verschiebungen: readonly Verschiebung[]): Promise<boolean> {
    laeuft = true;
    eigeneSpeicherung = true; // eigenes Speichern lädt das Formular vollständig neu (kein Zusammenführen)
    const ok = await aufgabeSpeichern(pd, x, bestaetigt_, verschiebungen);
    eigeneSpeicherung = false;
    laeuft = false;
    if (ok) {
      warnungen = [];
      bestaetigt = '';
      if (neu) {
        app.fokusAufgabeKopf = true; // B7: Fokus auf den Kopf des neuen Panels
        app.planungUngespeichert = false;
        ongeoeffnet?.(x.id);
      }
    }
    return ok;
  }

  async function loeschen() {
    if (!a) return;
    if (await aufgabeLoeschen(pd, a.id)) {
      app.planungUngespeichert = false;
      onschliessen();
    }
  }

  // ---- abgeleitete Anzeigen
  const dauer = $derived.by(() => {
    void app.config?.feiertage;
    const s = parseDatum(start);
    const e = parseDatum(ende);
    if (!s || !e || e < s) return '';
    return `${dauerAT(s, e)} AT`;
  });
  const v = $derived(a ? verzug(a, heute) : null);
  const gefaehrdet = $derived(a ? gefaehrdetDurch(a, alle, heute) : null);
  const vorschlag = $derived(a ? statusVorschlag({ ...a, fortschrittBp: Number(fortschritt) * 100, status }) : null);
  const nachId = $derived(new Map(alle.map((x) => [x.id, x])));
  const nachfolger = $derived(a ? alle.filter((x) => (x.vorgaenger ?? []).includes(a.id)) : []);
  const pendenzenDazu = $derived(a ? alle.filter((x) => x.bezugAufgabeId === a.id) : []);
  const vorgKandidaten = $derived(
    alle.filter((x) => (x.art === 'vorgang' || x.art === 'meilenstein') && x.id !== aufgabeId && !vorgaenger.includes(x.id)).sort((x, y) => vergleicheNr(x.nr, y.nr)),
  );
  const bezugKandidaten = $derived(alle.filter((x) => x.art !== 'phase' && x.id !== aufgabeId).sort((x, y) => vergleicheNr(x.nr, y.nr)));
  const phaseName = $derived(a?.parentId ? nachId.get(a.parentId) : undefined);
  const elementIndex = $derived(new Map(pd.projekt.elemente.map((e) => [e.id, e])));
  const ende_ = (x: Aufgabe) => (x.status === 'erledigt' && x.erledigtAm ? x.erledigtAm : x.art === 'vorgang' ? x.ende : x.datum);
</script>

<aside class="karte panel" aria-label={neu ? `Neue ${ART_TEXT[art]}` : `Details ${a?.nr ?? ''}`}>
  <div class="kopf">
    <div>
      {#if a}
        <div class="meta">
          <span class="nr">{a.nr}</span>
          <span class="art art-{a.art}">{ART_TEXT[a.art]}</span>
          {#if phaseName}<span>Phase {phaseName.nr} {phaseName.titel}</span>{/if}
          {#if a.quelle}<span>· {a.quelle}</span>{/if}
        </div>
        <h2 tabindex="-1" bind:this={kopfEl}>{a.titel}</h2>
        <AufgabeStatus status={a.status} wartetAuf={a.wartetAuf} />
      {:else if neu}
        <h2>Neue {ART_TEXT[art]}</h2>
      {:else}
        <h2>Aufgabe nicht gefunden</h2>
      {/if}
    </div>
    <button class="schliessen" onclick={schliessen} aria-label="Details schliessen"><Icon name="x" /></button>
  </div>

  {#if a && v && v.art !== 'heute'}
    <div class="banner banner-fehler ban" role="status">
      <Icon name="alert" />
      <div>
        <strong>{verzugText(v)}</strong>{#if a.art === 'vorgang'} · {Math.round((a.fortschrittBp ?? 0) / 100)} % erledigt{/if}
        {#if nachfolger.length}<br />Nachfolger: {nachfolger.map((n) => n.nr).join(', ')}{/if}
      </div>
    </div>
  {:else if gefaehrdet}
    <div class="banner banner-warn ban" role="status"><Icon name="alert" /><div><strong>gefährdet</strong>: Vorgänger {gefaehrdet.nr} {gefaehrdet.titel} ist im Verzug.</div></div>
  {/if}

  {#if verwaist.length}
    <div class="banner banner-warn ban" role="status"><Icon name="alert" /><div>Verweis auf gelöschte Daten entfernt: {verwaist.join(', ')}. Bitte prüfen und speichern.</div></div>
  {/if}

  {#if neu || a}
    <form class="formular" onsubmit={speichern} novalidate>
      <section>
        <div class="feld"><label for="ap-titel">Titel</label><input id="ap-titel" bind:this={titelFeld} bind:value={titel} required /></div>
        <div class="drei">
          <div class="feld">
            <label for="ap-art">Art</label>
            <select id="ap-art" bind:value={art} onchange={vorschlagNachfuehren}>
              {#each ['pendenz', 'vorgang', 'meilenstein'] as const as x (x)}<option value={x}>{ART_TEXT[x]}</option>{/each}
              {#if art === 'phase'}<option value="phase">Phase</option>{/if}
            </select>
          </div>
          <div class="feld"><label for="ap-nr">Nr.</label><input id="ap-nr" bind:value={nr} oninput={() => (nrManuell = true)} /></div>
          {#if art !== 'phase'}
            <div class="feld">
              <label for="ap-phase">Phase</label>
              <select id="ap-phase" bind:value={parentId} onchange={vorschlagNachfuehren}>
                <option value="">– keine –</option>
                {#each phasen as p (p.id)}<option value={p.id}>{p.nr} {p.titel}</option>{/each}
              </select>
            </div>
          {/if}
        </div>
        <div class="zwei">
          <div class="feld">
            <label for="ap-person">Verantwortlich</label>
            <select id="ap-person" bind:value={verantwortlich}>
              <option value="">– offen –</option>
              {#each personen.filter((p) => p.aktiv || p.id === verantwortlich) as p (p.id)}<option value={p.id}>{p.kuerzel} – {p.name}{p.aktiv ? '' : ' (inaktiv)'}</option>{/each}
            </select>
          </div>
          {#if art !== 'phase'}
            <div class="feld">
              <label for="ap-status">Status</label>
              <select id="ap-status" bind:value={status} onchange={statusGewaehlt}>
                {#each STATUS_REIHE as s (s)}<option value={s}>{STATUS_TEXT[s]}</option>{/each}
              </select>
            </div>
          {/if}
        </div>
        {#if status === 'wartet'}
          <div class="feld">
            <label for="ap-wartet">Wartet auf <span class="pflicht">Pflicht</span></label>
            <input id="ap-wartet" bind:value={wartetAuf} list="ap-wartet-liste" placeholder="Person oder Lieferant" aria-required="true" />
            <datalist id="ap-wartet-liste">{#each wartetAufVorschlaege() as n (n)}<option value={n}></option>{/each}</datalist>
          </div>
        {/if}
        {#if status === 'erledigt'}
          <div class="feld halb"><label for="ap-erl">Erledigt am</label><input id="ap-erl" bind:value={erledigtAm} placeholder="TT.MM.JJJJ" /></div>
        {/if}
        {#if vorschlag}
          <p class="hinweis">Vorschlag: Status «{STATUS_TEXT[vorschlag]}»
            <button type="button" class="btn-link" onclick={() => { status = vorschlag!; statusGewaehlt(); }}>übernehmen</button></p>
        {/if}
      </section>

      <section>
        <h3>Termin</h3>
        {#if art === 'vorgang'}
          <div class="drei">
            <div class="feld"><label for="ap-start">Start</label><input id="ap-start" bind:value={start} placeholder="TT.MM.JJJJ" /></div>
            <div class="feld"><label for="ap-ende">Ende</label><input id="ap-ende" bind:value={ende} placeholder="TT.MM.JJJJ" /></div>
            <div class="feld"><span class="label">Dauer</span><output class="ausgabe num" for="ap-start ap-ende">{dauer || '–'}</output></div>
          </div>
          <div class="feld halb"><label for="ap-fs">% erledigt</label><input id="ap-fs" class="num" bind:value={fortschritt} inputmode="numeric" /></div>
        {:else if art === 'meilenstein'}
          <div class="feld halb"><label for="ap-datum">Datum</label><input id="ap-datum" bind:value={datum} placeholder="TT.MM.JJJJ" /></div>
        {:else if art === 'pendenz'}
          <div class="feld halb"><label for="ap-faellig">Fällig am</label><input id="ap-faellig" bind:value={faelligAm} placeholder="TT.MM.JJJJ (optional)" /></div>
        {:else}
          <p class="hinweis">Start, Ende und Fortschritt der Phase ergeben sich aus ihren Aufgaben (Zeitplan).</p>
        {/if}
        <p class="hinweis">Arbeitstage Mo–Fr ohne die gewählten Feiertage (Einstellungen).</p>
      </section>

      <section>
        <h3>Bezug</h3>
        <div class="feld">
          <label for="ap-el">Kostenelement</label>
          <select id="ap-el" bind:value={elementId}>
            <option value="">– kein –</option>
            {#each blaetterUndAlle as e (e.id)}<option value={e.id}>{e.nummer} · {e.bezeichnung}</option>{/each}
          </select>
          {#if elementId && elementIndex.has(elementId)}
            <a class="hinweis" href={routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'baum', element: elementId })}>im Kostenbaum öffnen</a>
          {/if}
        </div>
        {#if art === 'pendenz'}
          <div class="feld">
            <label for="ap-bezug">Bezug auf Aufgabe (z. B. Abweichung aus der OQ)</label>
            <select id="ap-bezug" bind:value={bezugAufgabeId}>
              <option value="">– keiner –</option>
              {#each bezugKandidaten as x (x.id)}<option value={x.id}>{x.nr} {x.titel}</option>{/each}
            </select>
          </div>
        {/if}
        <div class="feld"><label for="ap-quelle">Quelle</label><input id="ap-quelle" bind:value={quelle} placeholder="z. B. Sitzung 11.12.2026" /></div>
      </section>

      {#if art === 'vorgang' || art === 'meilenstein'}
        <section>
          <h3>Vorgänger (Ende → Start)</h3>
          {#if vorgaenger.length}
            <ul class="bez">
              {#each vorgaenger as id (id)}
                {@const x = nachId.get(id)}
                <li>
                  <Icon name="link" size={13} />
                  <span class="mono">{x?.nr ?? '?'}</span> <span class="t">{x?.titel ?? 'nicht vorhanden'}</span>
                  {#if x}<span class="muted">· {x.status === 'erledigt' ? 'erledigt' : 'Ende'} {dt(ende_(x))}</span>{/if}
                  <button type="button" class="mini" aria-label="Vorgänger {x?.nr ?? ''} entfernen" onclick={() => (vorgaenger = vorgaenger.filter((y) => y !== id))}><Icon name="x" size={12} /></button>
                </li>
              {/each}
            </ul>
          {/if}
          <div class="vorg-neu">
            <label class="sr-only" for="ap-vorg">Vorgänger hinzufügen</label>
            <select id="ap-vorg" bind:value={neuVorg}>
              <option value="">Vorgänger hinzufügen …</option>
              {#each vorgKandidaten as x (x.id)}<option value={x.id}>{x.nr} {x.titel}</option>{/each}
            </select>
            <button type="button" class="btn btn-sm" disabled={!neuVorg} onclick={() => { vorgaenger = [...vorgaenger, neuVorg]; neuVorg = ''; }}><Icon name="plus" size={12} /> Hinzufügen</button>
          </div>
          {#if nachfolger.length}
            <h3 class="h3-abstand">Nachfolger</h3>
            <ul class="bez">
              {#each nachfolger as x (x.id)}
                {@const g = gefaehrdetDurch(x, alle, heute)}
                <li>
                  {#if x.art === 'meilenstein'}<Icon name="diamond" size={12} />{:else}<Icon name="chevronRight" size={13} />{/if}
                  <button type="button" class="btn-link mono" onclick={() => darfVerlassen() && ongeoeffnet?.(x.id)}>{x.nr}</button> <span class="t">{x.titel}</span>
                  <span class="muted">· {dt(x.art === 'vorgang' ? x.start : x.datum)}</span>
                  {#if g}<span class="gef"><Icon name="alert" size={12} /> gefährdet</span>{/if}
                </li>
              {/each}
            </ul>
          {/if}
        </section>
      {/if}

      {#if pendenzenDazu.length}
        <section>
          <h3>Pendenzen dazu</h3>
          <ul class="bez">
            {#each pendenzenDazu as x (x.id)}
              <li><button type="button" class="btn-link mono" onclick={() => darfVerlassen() && ongeoeffnet?.(x.id)}>{x.nr}</button> <span class="t">{x.titel}</span> <AufgabeStatus status={x.status} /></li>
            {/each}
          </ul>
        </section>
      {/if}

      <section>
        <div class="feld"><label for="ap-notiz">Notiz</label><textarea id="ap-notiz" rows="3" bind:value={notiz}></textarea></div>
      </section>

      {#if a}<AufgabeWeitergeben {pd} {a} {ungespeichert} />{/if}

      <div class="fuss">
        {#if ungespeichert && !neu}<p class="hinweis">Ungespeicherte Änderungen</p>{/if}
        {#if fehler.length}<div role="alert">{#each fehler as f (f)}<p class="fehlertext">{f}</p>{/each}</div>{/if}
        {#if warnungen.length}
          <div role="alert">
            {#each warnungen as w (w)}<p class="warntext">⚠ {w}</p>{/each}
            <p class="hinweis">Nochmals «Speichern» bestätigt die Warnung(en).</p>
          </div>
        {/if}
        <div class="knoepfe">
          <button class="btn btn-primary" type="submit" disabled={laeuft}>{warnungen.length ? 'Trotzdem speichern' : neu ? 'Anlegen' : 'Speichern'}</button>
          <button class="btn" type="button" onclick={schliessen}>Schliessen</button>
          {#if a}<button class="btn btn-danger loesch" type="button" onclick={loeschen}><Icon name="trash" size={14} /> Löschen</button>{/if}
        </div>
        {#if a}<p class="hinweis">Erstellt {dt(a.erstellt.slice(0, 10))} · geändert {dt(a.geaendert.slice(0, 10))} · Verlauf im <a href={routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'protokoll' })}>Protokoll</a></p>{/if}
      </div>
    </form>
  {/if}
</aside>

<Dialog offen={!!vDialog} titel="Nachfolger verschieben?" onschliessen={() => (vDialog = null)} breite={640}>
  {#if vDialog}
    <p class="v-intro">
      Das neue {vDialog.x.art === 'meilenstein' ? 'Datum' : 'Ende'} von <strong>{vDialog.x.nr} {vDialog.x.titel}</strong> betrifft
      {vAlle.filter(verschiebt).length} Nachfolger. Vorschlag: so verschieben, dass jeder frühestens am Arbeitstag nach seinem Vorgänger beginnt (Dauer bleibt). Abgewählte behalten ihre Daten.
    </p>
    <ul class="v-liste">
      {#each vAlle as v (v.aufgabe.id)}
        {@const akt = vNach.get(v.aufgabe.id)}
        {#if !verschiebt(v)}
          <li class="v-erledigt" class:v-zyklus={v.art === 'zyklus'}><Icon name={v.art === 'zyklus' ? 'alert' : 'checkCircle'} size={14} /> <span>{v.hinweis}{v.art === 'erledigt' ? ' – bleibt unverändert' : ''}</span></li>
        {:else}
          {@const ab = fixiert.has(v.aufgabe.id)}
          <li>
            <label>
              <input type="checkbox" checked={!ab} onchange={() => umschalten(v.aufgabe.id)} />
              <span class="mono">{v.aufgabe.nr}</span> <span class="v-titel">{v.aufgabe.titel}</span>
            </label>
            <span class="v-termin">
              <span class="muted">{termin(v.aufgabe)}</span>
              {#if ab}
                <span class="muted">· bleibt</span>
              {:else if akt && verschiebt(akt)}
                → <strong>{termin(v.aufgabe, akt)}</strong>{#if akt.art === 'nurEnde'} <span class="hinweis">(in Arbeit: nur Ende)</span>{/if}
              {:else}
                <span class="muted">· keine Verschiebung nötig</span>
              {/if}
            </span>
          </li>
        {/if}
      {/each}
    </ul>
  {/if}
  {#snippet fuss()}
    <button class="btn" onclick={() => (vDialog = null)}>Abbrechen</button>
    <button class="btn" onclick={() => verschiebenAbschliessen(false)}>Nur diese Aufgabe speichern</button>
    <button class="btn btn-primary" onclick={() => verschiebenAbschliessen(true)}>Speichern und {vAnzahl} verschieben</button>
  {/snippet}
</Dialog>


<style>
  .v-intro {
    margin: 0 0 var(--sp-3);
  }
  .v-liste {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--sp-2);
  }
  .v-liste li {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 2px var(--sp-3);
    padding: var(--sp-2);
    border: 1px solid var(--c-border);
    border-radius: var(--r-sm);
  }
  .v-liste label {
    display: flex;
    gap: 6px;
    align-items: center;
    font-weight: 600;
  }
  .v-titel {
    font-weight: 400;
  }
  .v-termin {
    font-size: var(--fs-sm);
  }
  .v-zyklus {
    color: var(--c-warn-text) !important;
  }
  .v-erledigt {
    color: var(--c-ok-text);
    justify-content: flex-start !important;
    align-items: center;
  }
  .panel {
    position: sticky;
    top: 0;
    max-height: calc(100vh - var(--h-header) - 48px);
    overflow-y: auto;
  }
  @media (max-width: 1599px) {
    .panel {
      position: fixed;
      top: calc(var(--h-header) + 16px);
      right: 16px;
      width: 380px;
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
    gap: 4px var(--sp-2);
    align-items: center;
    font-size: var(--fs-sm);
    color: var(--c-text-muted);
  }
  .nr {
    font-family: var(--mono);
  }
  h2 {
    font-size: var(--fs-md);
    margin: 4px 0 var(--sp-2);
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
  .h3-abstand {
    margin-top: var(--sp-2);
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
    grid-template-columns: 1fr 1fr 1fr;
    gap: var(--sp-2);
  }
  .halb {
    max-width: 50%;
  }
  .ausgabe {
    display: flex;
    align-items: center;
    height: 32px;
    padding: 0 var(--sp-2);
    background: var(--c-surface-sunken);
    border-radius: var(--r-sm);
  }
  .pflicht {
    font-size: var(--fs-xs);
    color: var(--c-warn-text);
    font-weight: 600;
  }
  .art {
    font-size: var(--fs-xs);
    font-weight: 600;
    border: 1px solid var(--c-border-strong);
    border-radius: var(--r-sm);
    padding: 0 6px;
  }
  .art-vorgang,
  .art-meilenstein {
    color: var(--c-primary);
    border-color: var(--c-primary);
    background: var(--c-primary-soft);
  }
  .bez {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--sp-1);
    font-size: var(--fs-table);
  }
  .bez li {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .t {
    flex: 1;
    min-width: 0;
  }
  .mini {
    border: 0;
    background: none;
    color: var(--c-text-muted);
    cursor: pointer;
    padding: 2px;
  }
  .mini:hover {
    color: var(--c-danger-text);
  }
  .vorg-neu {
    display: flex;
    gap: var(--sp-2);
  }
  .vorg-neu select {
    flex: 1;
    min-width: 0;
  }
  .gef {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    font-size: var(--fs-xs);
    font-weight: 700;
    color: var(--c-warn-text);
    background: var(--c-warn-soft);
    border-radius: 999px;
    padding: 0 6px;
  }
  .fuss {
    padding: var(--sp-3) var(--sp-4) var(--sp-4);
    display: flex;
    flex-direction: column;
    gap: var(--sp-2);
  }
  .knoepfe {
    display: flex;
    gap: var(--sp-2);
    flex-wrap: wrap;
  }
  .loesch {
    margin-left: auto;
  }
  .warntext {
    color: var(--c-warn-text);
    margin: 0;
  }
  textarea {
    resize: vertical;
  }
</style>
