<script lang="ts">
  // Detail einer Sitzung: Kopf, Teilnehmer, offene Pendenzen mit Stand (F2), Punkte (Info/Beschluss/Pendenz), Notiz.
  // Neue Pendenz-Punkte werden beim Speichern als Pendenz in der Planung angelegt (Quelle = Sitzung).
  import { onMount, tick } from 'svelte';
  import Seitenkopf from './Seitenkopf.svelte';
  import Icon from './Icon.svelte';
  import Faelligkeit from './Faelligkeit.svelte';
  import { app, routeZuHash, type Route } from '../app.svelte';
  import { projektPfad } from '../navigation';
  import type { ProjektDaten } from '../../storage/repository';
  import type { Aufgabe, Sitzung, SitzungsPunktTyp } from '../../domain/types';
  import { formatDatum, heuteIso, parseDatum, zeitstempel } from '../../domain/money';
  import { neueId } from '../../domain/struktur';
  import { STATUS_TEXT as AUFGABE_STATUS } from '../../domain/planung';
  import { artVon, naechsteSitzungNr, neueSitzung, offenePendenzen, pruefeSitzung, PUNKT_TYP_TEXT, PUNKT_TYPEN, SITZUNG_STATUS_TEXT, vorschlagTitel } from '../../domain/sitzungen';
  import { arten, sitzungLoeschen, sitzungSpeichern, verwaist, type PendenzAenderung, type PendenzFelder } from '../sitzungen';

  let { pd, sitzungId, vorlage, onfolge }: { pd: ProjektDaten; sitzungId: string; vorlage: Sitzung | null; onfolge: (s: Sitzung) => void } = $props();

  const heute = $derived(heuteIso(app.jetzt));
  const istNeu = $derived(sitzungId === 'neu');
  const s = $derived(istNeu ? undefined : pd.sitzungen.sitzungen.find((x) => x.id === sitzungId));
  const artenListe = $derived(arten());
  const alleP = $derived(app.stand?.personen.personen ?? []);
  const personNach = $derived(new Map(alleP.map((p) => [p.id, p])));
  const aufgabeNach = $derived(new Map(pd.planung.aufgaben.map((a) => [a.id, a])));
  const pp = $derived({ ordner: pd.ordner, projektNr: pd.projekt.projektNr });

  type Anwesenheit = '' | 'da' | 'entsch';
  type PForm = { id: string; typ: SitzungsPunktTyp; titel: string; notiz: string; pendenzId: string; verantwortlich: string; faelligAm: string; erledigt: boolean };
  type OForm = { stand: string; faelligAm: string; verantwortlich: string; erledigt: boolean };
  type Form = {
    nr: string; art: string; titel: string; datum: string; zeit: string; ort: string;
    anwesenheit: Record<string, Anwesenheit>; extern: { name: string; firma: string }[];
    punkte: PForm[]; offen: Record<string, OForm>; notiz: string;
  };

  const dt = (iso?: string | null) => (iso ? formatDatum(iso) : '');
  function pVon(p: Sitzung['punkte'][number]): PForm {
    const a = p.pendenzId ? aufgabeNach.get(p.pendenzId) : undefined;
    return { id: p.id, typ: p.typ, titel: p.titel, notiz: p.notiz ?? '', pendenzId: p.pendenzId ?? '', verantwortlich: a?.verantwortlich ?? '', faelligAm: dt(a?.faelligAm), erledigt: a?.status === 'erledigt' };
  }
  /** Offene Pendenzen (andere Quellen) + solche mit Stand in dieser Sitzung */
  function offeneListe(x: Sitzung | undefined, punkte: readonly { pendenzId?: string }[]): Aufgabe[] {
    const offene = offenePendenzen(pd.planung.aufgaben, { punkte: punkte.map((p) => ({ id: '', titel: '', typ: 'pendenz' as const, ...(p.pendenzId ? { pendenzId: p.pendenzId } : {}) })) });
    if (x?.status === 'abgeschlossen') return (x.pendenzenStand ?? []).map((e) => aufgabeNach.get(e.aufgabeId)).filter((a): a is Aufgabe => !!a);
    const ids = new Set(offene.map((a) => a.id));
    const zusatz = (x?.pendenzenStand ?? []).map((e) => aufgabeNach.get(e.aufgabeId)).filter((a): a is Aufgabe => !!a && !ids.has(a.id));
    return [...offene, ...zusatz];
  }
  function oVon(a: Aufgabe, x: Sitzung | undefined): OForm {
    return { stand: x?.pendenzenStand?.find((e) => e.aufgabeId === a.id)?.stand ?? '', faelligAm: dt(a.faelligAm), verantwortlich: a.verantwortlich ?? '', erledigt: a.status === 'erledigt' };
  }
  function formVon(x: Sitzung): Form {
    const anwesenheit: Record<string, Anwesenheit> = {};
    for (const id of x.teilnehmer) anwesenheit[id] = 'da';
    for (const id of x.entschuldigt ?? []) anwesenheit[id] = 'entsch';
    const offen: Record<string, OForm> = {};
    for (const a of offeneListe(x, x.punkte)) offen[a.id] = oVon(a, x);
    return {
      nr: x.nr, art: x.art, titel: x.titel ?? '', datum: dt(x.datum), zeit: x.zeit ?? '', ort: x.ort ?? '',
      anwesenheit, extern: (x.extern ?? []).map((e) => ({ name: e.name, firma: e.firma ?? '' })),
      punkte: x.punkte.map(pVon), offen, notiz: x.notiz ?? '',
    };
  }
  function entwurfNeu(): Sitzung {
    if (vorlage) return vorlage;
    const art = artVon(artenListe, artenListe[0]?.key ?? 'jourfixe');
    // Teilnehmer der letzten Sitzung gleicher Art übernehmen [ANNAHME]
    const letzte = [...pd.sitzungen.sitzungen].filter((x) => x.art === art.key).sort((a, b) => b.datum.localeCompare(a.datum))[0];
    const titel = vorschlagTitel(art, heute);
    return neueSitzung(
      {
        id: neueId(), nr: naechsteSitzungNr(pd.sitzungen.sitzungen, art), art: art.key, datum: heute,
        ...(titel ? { titel } : {}),
        ...(letzte ? { teilnehmer: [...letzte.teilnehmer, ...(letzte.entschuldigt ?? [])], ...(letzte.zeit ? { zeit: letzte.zeit } : {}), ...(letzte.ort ? { ort: letzte.ort } : {}) } : {}),
      },
      zeitstempel(),
    );
  }
  // svelte-ignore state_referenced_locally
  const basis: Sitzung | undefined = istNeu ? entwurfNeu() : s;
  // svelte-ignore state_referenced_locally
  const neuId = basis?.id ?? neueId();
  // svelte-ignore state_referenced_locally
  let f = $state<Form>(basis ? formVon(basis) : formVon(neueSitzung({ id: neuId, nr: '', art: 'jourfixe', datum: heute }, zeitstempel())));
  // svelte-ignore state_referenced_locally
  let geladen = $state.raw<string>(JSON.stringify(f));
  // svelte-ignore state_referenced_locally
  let geladenObjekt: Sitzung | undefined = s;
  const ungespeichert = $derived(istNeu || JSON.stringify(f) !== geladen);
  $effect(() => {
    app.sitzungUngespeichert = ungespeichert && (!istNeu || JSON.stringify(f) !== geladen);
  });
  $effect(() => () => (app.sitzungUngespeichert = false));
  $effect(() => {
    const x = s;
    if (!x || x === geladenObjekt) return;
    geladenObjekt = x;
    if (JSON.stringify(f) === geladen) {
      f = formVon(x);
      geladen = JSON.stringify(f);
    }
  });

  const abgeschlossen = $derived(s?.status === 'abgeschlossen');
  const gesperrt = $derived(!!pd.sitzungenFehler || abgeschlossen);
  const offeneIds = $derived(Object.keys(f.offen));
  /** Personen für die Anwesenheit: aktive + bereits eingetragene */
  const personenListe = $derived(alleP.filter((p) => p.aktiv || f.anwesenheit[p.id]));
  const aktivePersonen = $derived(alleP.filter((p) => p.aktiv));

  // ---------------------------------------------------------------- Punkte
  let schnellTyp = $state<SitzungsPunktTyp>('info');
  let schnellTitel = $state('');
  function punktHinzu(e?: Event) {
    e?.preventDefault();
    const t = schnellTitel.trim();
    if (!t) return;
    f.punkte.push({ id: neueId(), typ: schnellTyp, titel: t, notiz: '', pendenzId: '', verantwortlich: '', faelligAm: '', erledigt: false });
    schnellTitel = '';
  }
  function punktWeg(i: number) {
    const p = f.punkte[i];
    if (p?.pendenzId && !confirm('Punkt entfernen? Die Pendenz in der Planung bleibt bestehen.')) return;
    f.punkte.splice(i, 1);
  }
  function punktHoch(i: number) {
    if (i <= 0) return;
    const [p] = f.punkte.splice(i, 1);
    f.punkte.splice(i - 1, 0, p!);
  }

  // ---------------------------------------------------------------- Speichern
  let fehler = $state<string[]>([]);
  let warnungen = $state<string[]>([]);
  let bestaetigt = '';
  let laeuft = $state(false);

  function bauen(status: Sitzung['status']): { sitzung: Sitzung; neue: Map<string, PendenzFelder>; aend: Map<string, PendenzAenderung> } | null {
    const fe: string[] = [];
    const datum = (v: string, name: string): string => {
      if (!v.trim()) return '';
      const p = parseDatum(v);
      if (!p) fe.push(`${name}: Datum im Format TT.MM.JJJJ`);
      return p ?? '';
    };
    const iso = f.datum.trim() ? datum(f.datum, 'Datum') : '';
    const teilnehmer = Object.entries(f.anwesenheit).filter(([, v]) => v === 'da').map(([k]) => k);
    const entschuldigt = Object.entries(f.anwesenheit).filter(([, v]) => v === 'entsch').map(([k]) => k);
    const neue = new Map<string, PendenzFelder>();
    const aend = new Map<string, PendenzAenderung>();
    const punkte = f.punkte.map((p) => {
      const faellig = datum(p.faelligAm, `Punkt «${p.titel}»`);
      if (p.typ === 'pendenz' && !p.pendenzId) neue.set(p.id, { verantwortlich: p.verantwortlich, faelligAm: faellig });
      if (p.pendenzId) aend.set(p.pendenzId, { verantwortlich: p.verantwortlich, faelligAm: faellig, erledigt: p.erledigt });
      return { id: p.id, typ: p.typ, titel: p.titel, ...(p.notiz ? { notiz: p.notiz } : {}), ...(p.pendenzId ? { pendenzId: p.pendenzId } : {}) };
    });
    const stand: { aufgabeId: string; stand: string }[] = [];
    for (const [id, o] of Object.entries(f.offen)) {
      aend.set(id, { verantwortlich: o.verantwortlich, faelligAm: datum(o.faelligAm, `Pendenz ${aufgabeNach.get(id)?.nr ?? ''}`), erledigt: o.erledigt });
      const txt = o.stand.trim() || (o.erledigt && !aufgabeNach.get(id)?.erledigtAm ? 'Erledigt' : '');
      if (txt) stand.push({ aufgabeId: id, stand: txt });
    }
    if (fe.length) {
      fehler = fe;
      return null;
    }
    const sitzung: Sitzung = {
      ...(basis ?? s!),
      ...(s ?? {}),
      id: s?.id ?? neuId,
      nr: f.nr, art: f.art, titel: f.titel, datum: iso, zeit: f.zeit.trim(), ort: f.ort,
      teilnehmer, entschuldigt,
      extern: f.extern.map((e) => ({ name: e.name.trim(), ...(e.firma.trim() ? { firma: e.firma.trim() } : {}) })),
      punkte, pendenzenStand: stand, notiz: f.notiz, status,
    };
    return { sitzung, neue, aend };
  }

  async function speichern(status: Sitzung['status'] = s?.status ?? 'entwurf') {
    if (laeuft || pd.sitzungenFehler) return;
    fehler = [];
    const b = bauen(status);
    if (!b) return;
    const pr = pruefeSitzung(b.sitzung, pd.sitzungen.sitzungen, artenListe);
    if (pr.fehler.length) {
      fehler = pr.fehler;
      warnungen = [];
      return;
    }
    // G1/T2: Warnungen einmal bestätigen (zweiter Klick)
    const sig = pr.warnungen.join('|');
    if (pr.warnungen.length && bestaetigt !== sig) {
      warnungen = pr.warnungen;
      bestaetigt = sig;
      return;
    }
    laeuft = true;
    try {
      const r = await sitzungSpeichern(pd, b.sitzung, b.neue, b.aend, (m) => {
        // QA S2 B1: erzeugte Pendenzen sofort ins Formular, damit ein erneutes Speichern sie nicht doppelt anlegt
        for (const p of f.punkte) {
          const id = m.get(p.id);
          if (id) p.pendenzId = id;
        }
      });
      if (!r) return;
      warnungen = [];
      bestaetigt = '';
      if (istNeu) {
        app.sitzungUngespeichert = false;
        app.ersetze(route(r.id));
        return;
      }
      await tick();
      const gesp = pd.sitzungen.sitzungen.find((x) => x.id === r.id) ?? r;
      geladenObjekt = gesp;
      // Formular nach dem Speichern neu aufbauen (Pendenz-Verweise, offene Liste)
      f = formVon(gesp);
      geladen = JSON.stringify(f);
    } finally {
      laeuft = false;
    }
  }
  async function wiederOeffnen() {
    if (!s || laeuft) return;
    laeuft = true;
    try {
      await sitzungSpeichern(pd, { ...s, status: 'entwurf' });
    } finally {
      laeuft = false;
    }
  }
  async function loeschen() {
    if (!s) return;
    if (await sitzungLoeschen(pd, s.id)) {
      app.sitzungUngespeichert = false;
      app.gehe(route());
    }
  }
  function verwerfen() {
    if (istNeu) {
      if (JSON.stringify(f) !== geladen && !confirm('Neue Sitzung verwerfen?')) return;
      app.sitzungUngespeichert = false;
      app.gehe(route());
      return;
    }
    if (s) {
      f = formVon(s);
      geladen = JSON.stringify(f);
    }
    fehler = [];
    warnungen = [];
  }
  // QA S2 B2: bei neuer Sitzung Nummer und Titel mit der Art neu vorschlagen, solange nicht selbst geändert (N2)
  // svelte-ignore state_referenced_locally
  let vorschlag = { nr: f.nr, titel: f.titel };
  function artGewechselt() {
    if (!istNeu) return;
    const art = artVon(artenListe, f.art);
    const iso = parseDatum(f.datum) ?? heute;
    const neu = { nr: naechsteSitzungNr(pd.sitzungen.sitzungen, art), titel: vorschlagTitel(art, iso) };
    if (f.nr === vorschlag.nr) f.nr = neu.nr;
    if (f.titel === vorschlag.titel) f.titel = neu.titel;
    vorschlag = neu;
  }
  onMount(() => {
    // QA S2 B5: Fokus auf das erste Feld (neue Sitzung) bzw. die Überschrift
    if (istNeu) document.getElementById('sz-art')?.focus();
  });
  function route(a?: string): Route {
    return { seite: 'projekt', ordner: pd.ordner, ansicht: 'sitzungen', ...(a ? { auswahl: a } : {}) };
  }
  function aufgabeRoute(id: string): Route {
    return { seite: 'projekt', ordner: pd.ordner, ansicht: 'planung', planTab: 'aufgaben', aufgabe: id };
  }
  function tasten(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (!gesperrt) void speichern();
    }
  }
  const titelAnzeige = $derived(istNeu ? 'Neue Sitzung' : `${s?.nr ?? ''} ${f.titel || artVon(artenListe, f.art).name}`);
  const pruefPfad = $derived([...projektPfad(pp), { text: 'Sitzungen', href: routeZuHash(route()) }]);
  const nichtGefunden = $derived(!istNeu && !s);
  const name = (id: string) => personNach.get(id)?.name ?? '?';
</script>

<svelte:window onkeydown={tasten} />

<Seitenkopf pfad={pruefPfad} titel={nichtGefunden ? 'Sitzung nicht gefunden' : titelAnzeige} testdaten={pd.projekt.testdaten}>
  {#snippet aktionen()}
    {#if s && !istNeu}
      <button class="btn" onclick={() => onfolge(s)} disabled={!!pd.sitzungenFehler}>Folgesitzung</button>
      {#if abgeschlossen}
        <button class="btn" onclick={wiederOeffnen} disabled={laeuft || !!pd.sitzungenFehler}>Wieder öffnen</button>
      {/if}
      <button class="btn btn-danger" onclick={loeschen} disabled={!!pd.sitzungenFehler} aria-label="Sitzung löschen"><Icon name="trash" /></button>
    {/if}
  {/snippet}
</Seitenkopf>

{#if nichtGefunden}
  <div class="karte leer"><p>Diese Sitzung gibt es nicht (mehr).</p><a href={routeZuHash(route())}>Zu allen Sitzungen</a></div>
{:else}
  {#if pd.sitzungenFehler}
    <div class="banner banner-fehler" role="alert"><Icon name="alert" /><div><strong>sitzungen.json ist fehlerhaft – nur lesbar.</strong> {pd.sitzungenFehler}</div></div>
  {:else if abgeschlossen}
    <div class="banner banner-info"><Icon name="check" /><div><strong>Abgeschlossen</strong>{#if s?.abgeschlossenAm}&nbsp;am {formatDatum(s.abgeschlossenAm)}{/if} – nur lesbar. Für Korrekturen «Wieder öffnen».</div></div>
  {/if}

  <form class="sitzung" onsubmit={(e) => { e.preventDefault(); void speichern(); }}>
    <fieldset disabled={gesperrt}>
      <legend class="sr-only">Sitzung</legend>
      <section class="karte block">
        <h2>Kopf</h2>
        <div class="raster">
          <div class="feld"><label for="sz-art">Art</label>
            <select id="sz-art" bind:value={f.art} onchange={artGewechselt}>
              {#each artenListe as a (a.key)}<option value={a.key}>{a.name}</option>{/each}
              {#if !artenListe.some((a) => a.key === f.art)}<option value={f.art}>{f.art} (entfernt)</option>{/if}
            </select>
          </div>
          <div class="feld"><label for="sz-nr">Nummer</label><input id="sz-nr" bind:value={f.nr} class="mono" /></div>
          <div class="feld breit"><label for="sz-titel">Titel <span class="hinweis">optional</span></label><input id="sz-titel" bind:value={f.titel} placeholder={artVon(artenListe, f.art).name} /></div>
          <div class="feld"><label for="sz-datum">Datum</label><input id="sz-datum" bind:value={f.datum} placeholder="TT.MM.JJJJ" /></div>
          <div class="feld"><label for="sz-zeit">Zeit <span class="hinweis">optional</span></label><input id="sz-zeit" bind:value={f.zeit} placeholder="HH:MM" /></div>
          <div class="feld breit"><label for="sz-ort">Ort <span class="hinweis">optional</span></label><input id="sz-ort" bind:value={f.ort} placeholder="z. B. Teams, Sitzungszimmer" /></div>
        </div>
      </section>

      <section class="karte block">
        <h2>Teilnehmer</h2>
        {#if !personenListe.length}
          <p class="muted">Noch keine Personen erfasst (Einstellungen → Personen). Externe unten eintragen.</p>
        {:else}
          <ul class="personen">
            {#each personenListe as p (p.id)}
              <li>
                <label for="sz-anw-{p.id}">{p.name}{#if !p.aktiv}<span class="muted">&nbsp;(inaktiv)</span>{/if}</label>
                <select id="sz-anw-{p.id}" value={f.anwesenheit[p.id] ?? ''} onchange={(e) => { const v = e.currentTarget.value as Anwesenheit; if (v) f.anwesenheit[p.id] = v; else delete f.anwesenheit[p.id]; }}>
                  <option value="">–</option>
                  <option value="da">anwesend</option>
                  <option value="entsch">entschuldigt</option>
                </select>
              </li>
            {/each}
          </ul>
        {/if}
        <h3>Externe</h3>
        {#each f.extern as e, i (i)}
          <div class="extern">
            <input aria-label="Name extern {i + 1}" bind:value={e.name} placeholder="Name" />
            <input aria-label="Firma extern {i + 1}" bind:value={e.firma} placeholder="Firma (optional)" />
            <button type="button" class="btn btn-sm" onclick={() => f.extern.splice(i, 1)} aria-label="Externe Person {e.name} entfernen"><Icon name="x" /></button>
          </div>
        {/each}
        <button type="button" class="btn btn-sm" onclick={() => f.extern.push({ name: '', firma: '' })}><Icon name="plus" /> Externe Person</button>
      </section>

      {#if offeneIds.length}
        <section class="karte block">
          <h2>{abgeschlossen ? 'Pendenzen (Stand)' : 'Offene Pendenzen'} <span class="muted anz">{offeneIds.length}</span></h2>
          <p class="hinweis">Aus früheren Sitzungen und der Planung. Stand wird in dieser Sitzung festgehalten; «erledigt» und Termin werden in der Planung nachgeführt.</p>
          <table class="daten pend">
            <thead><tr><th>Nr.</th><th>Pendenz</th><th>Verantwortlich</th><th>Fällig</th><th>Stand</th><th>Erledigt</th></tr></thead>
            <tbody>
              {#each offeneIds as id (id)}
                {@const a = aufgabeNach.get(id)}
                {@const o = f.offen[id]!}
                {#if a}
                  <tr>
                    <td class="mono"><a href={routeZuHash(aufgabeRoute(id))}>{a.nr}</a></td>
                    <td>{a.titel}{#if a.quelle}<div class="muted klein">{a.quelle}</div>{/if}<div class="klein"><Faelligkeit {a} alle={pd.planung.aufgaben} {heute} kurz /></div></td>
                    <td><select aria-label="Verantwortlich {a.nr}" bind:value={o.verantwortlich}><option value="">–</option>{#each aktivePersonen as p (p.id)}<option value={p.id}>{p.kuerzel || p.name}</option>{/each}{#if o.verantwortlich && !aktivePersonen.some((p) => p.id === o.verantwortlich)}<option value={o.verantwortlich}>{name(o.verantwortlich)}</option>{/if}</select></td>
                    <td><input class="datum" aria-label="Fällig {a.nr}" bind:value={o.faelligAm} placeholder="TT.MM.JJJJ" /></td>
                    <td><input class="stand" aria-label="Stand {a.nr}" bind:value={o.stand} placeholder="Stand" /></td>
                    <td class="mitte"><input type="checkbox" aria-label="{a.nr} erledigt" bind:checked={o.erledigt} disabled={a.status === 'erledigt'} /></td>
                  </tr>
                {/if}
              {/each}
            </tbody>
          </table>
        </section>
      {/if}

      <section class="karte block">
        <h2>Punkte <span class="muted anz">{f.punkte.length}</span></h2>
        {#if f.punkte.length}
          <ol class="punkte">
            {#each f.punkte as p, i (p.id)}
              {@const a = p.pendenzId ? aufgabeNach.get(p.pendenzId) : undefined}
              {@const weg = !a && (!!p.pendenzId || verwaist(s?.punkte.find((x) => x.id === p.id)))}
              <li class="punkt typ-{p.typ}">
                <div class="pkopf">
                  <span class="nr" aria-hidden="true">{i + 1}.</span>
                  <select aria-label="Typ Punkt {i + 1}" bind:value={p.typ} disabled={!!p.pendenzId}>
                    {#each PUNKT_TYPEN as t (t)}<option value={t}>{PUNKT_TYP_TEXT[t]}</option>{/each}
                  </select>
                  <input class="ptitel" aria-label="Titel Punkt {i + 1}" bind:value={p.titel} />
                  <button type="button" class="btn btn-sm" onclick={() => punktHoch(i)} disabled={i === 0} aria-label="Punkt {i + 1} nach oben">↑</button>
                  <button type="button" class="btn btn-sm" onclick={() => punktWeg(i)} aria-label="Punkt {i + 1} entfernen"><Icon name="x" /></button>
                </div>
                <textarea aria-label="Notiz Punkt {i + 1}" rows="1" bind:value={p.notiz} placeholder="Notiz (optional)"></textarea>
                {#if p.typ === 'pendenz'}
                  <div class="pfuss">
                    {#if a}
                      <a class="mono" href={routeZuHash(aufgabeRoute(a.id))}>{a.nr}</a>
                      <span class="muted">{AUFGABE_STATUS[a.status]}</span>
                    {:else if weg}
                      <span class="muted">Pendenz in der Planung gelöscht</span>
                    {:else}
                      <span class="muted">wird beim Speichern als Pendenz in der Planung erfasst</span>
                    {/if}
                    {#if !weg}
                    <label>Verantwortlich
                      <select bind:value={p.verantwortlich}><option value="">–</option>{#each aktivePersonen as pe (pe.id)}<option value={pe.id}>{pe.kuerzel || pe.name}</option>{/each}{#if p.verantwortlich && !aktivePersonen.some((x) => x.id === p.verantwortlich)}<option value={p.verantwortlich}>{name(p.verantwortlich)}</option>{/if}</select>
                    </label>
                    <label>Fällig <input class="datum" bind:value={p.faelligAm} placeholder="TT.MM.JJJJ" /></label>
                    {/if}
                    {#if a}<label class="cb"><input type="checkbox" bind:checked={p.erledigt} disabled={a.status === 'erledigt'} /> erledigt</label>{/if}
                  </div>
                {/if}
              </li>
            {/each}
          </ol>
        {:else}
          <p class="muted">Noch keine Punkte.</p>
        {/if}
        <div class="schnell" role="group" aria-label="Punkt hinzufügen">
          <select aria-label="Typ neuer Punkt" bind:value={schnellTyp}>
            {#each PUNKT_TYPEN as t (t)}<option value={t}>{PUNKT_TYP_TEXT[t]}</option>{/each}
          </select>
          <input aria-label="Titel neuer Punkt" bind:value={schnellTitel} placeholder="Neuer Punkt – Enter fügt hinzu" onkeydown={(e) => { if (e.key === 'Enter') punktHinzu(e); }} />
          <button type="button" class="btn btn-sm" onclick={() => punktHinzu()} disabled={!schnellTitel.trim()}><Icon name="plus" /> Punkt</button>
        </div>
      </section>

      <section class="karte block">
        <div class="feld"><label for="sz-notiz"><strong>Notiz</strong> <span class="hinweis">optional</span></label><textarea id="sz-notiz" rows="3" bind:value={f.notiz}></textarea></div>
      </section>
    </fieldset>

    {#if fehler.length}
      <div class="banner banner-fehler" role="alert"><Icon name="alert" /><div>{#each fehler as x (x)}<div>{x}</div>{/each}</div></div>
    {/if}
    {#if warnungen.length}
      <div class="banner banner-warn" role="alert"><Icon name="alert" /><div>{#each warnungen as x (x)}<div>{x}</div>{/each}<div><strong>Erneut klicken, um trotzdem zu speichern.</strong></div></div></div>
    {/if}

    {#if !gesperrt}
      <div class="fuss">
        <button type="submit" class="btn btn-primary" disabled={laeuft}>{istNeu ? 'Sitzung anlegen' : 'Speichern'}</button>
        <button type="button" class="btn" onclick={() => speichern('abgeschlossen')} disabled={laeuft} title="Speichern und als abgeschlossen markieren (danach nur lesbar)"><Icon name="check" /> Speichern & abschliessen</button>
        <button type="button" class="btn btn-link" onclick={verwerfen} disabled={laeuft}>{istNeu ? 'Abbrechen' : 'Verwerfen'}</button>
        <span class="muted klein">{SITZUNG_STATUS_TEXT[s?.status ?? 'entwurf']}{#if ungespeichert && !istNeu} · ungespeicherte Änderungen{/if} · Ctrl+S speichert</span>
      </div>
    {/if}
  </form>
{/if}

<style>
  .sitzung fieldset {
    border: 0;
    padding: 0;
    margin: 0;
    min-width: 0;
  }
  .block {
    padding: var(--sp-4);
    margin-bottom: var(--sp-4);
  }
  h2 {
    font-size: var(--fs-md, 1rem);
    margin: 0 0 var(--sp-3);
  }
  h3 {
    font-size: var(--fs-sm);
    margin: var(--sp-4) 0 var(--sp-2);
    color: var(--c-text-muted);
  }
  .anz {
    font-weight: 400;
    font-size: var(--fs-sm);
  }
  .raster {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
    gap: var(--sp-3);
  }
  .raster .breit {
    grid-column: span 2;
  }
  .personen {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: var(--sp-2) var(--sp-4);
  }
  .personen li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--sp-2);
  }
  .extern {
    display: flex;
    gap: var(--sp-2);
    margin-bottom: var(--sp-2);
    max-width: 640px;
  }
  .extern input {
    flex: 1;
  }
  .pend input.stand {
    width: 100%;
    min-width: 18ch;
  }
  input.datum {
    width: 11ch;
  }
  .mitte {
    text-align: center;
  }
  .klein {
    font-size: var(--fs-sm);
  }
  .punkte {
    list-style: none;
    padding: 0;
    margin: 0 0 var(--sp-3);
    display: grid;
    gap: var(--sp-2);
  }
  .punkt {
    border: 1px solid var(--c-border);
    border-left: 4px solid var(--c-border);
    border-radius: var(--r-md, 6px);
    padding: var(--sp-2) var(--sp-3);
    display: grid;
    gap: var(--sp-2);
  }
  .punkt.typ-beschluss {
    border-left-color: var(--c-primary);
  }
  .punkt.typ-pendenz {
    border-left-color: var(--c-warn, #b26a00);
  }
  .pkopf {
    display: flex;
    gap: var(--sp-2);
    align-items: center;
  }
  .pkopf .nr {
    color: var(--c-text-muted);
    min-width: 2ch;
  }
  .ptitel {
    flex: 1;
    font-weight: 600;
  }
  .punkt textarea {
    width: 100%;
    resize: vertical;
  }
  .pfuss {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-2) var(--sp-4);
    align-items: center;
    font-size: var(--fs-sm);
  }
  .pfuss label {
    display: inline-flex;
    gap: var(--sp-1);
    align-items: center;
  }
  .schnell {
    display: flex;
    gap: var(--sp-2);
    align-items: center;
  }
  .schnell input {
    flex: 1;
  }
  .fuss {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-2) var(--sp-3);
    align-items: center;
    position: sticky;
    bottom: 0;
    background: var(--c-bg, var(--c-surface));
    padding: var(--sp-3) 0;
    border-top: 1px solid var(--c-border);
  }
  .leer {
    padding: var(--sp-6);
  }
  .feld textarea {
    width: 100%;
  }
</style>
