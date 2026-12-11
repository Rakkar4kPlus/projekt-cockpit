<script lang="ts">
  // Planung P3 – Zeitplan: links Tabelle (Nr, Titel, Start, Ende, AT, %) = zugängliche Alternative,
  // rechts Balken nach Kalenderwochen (M5), Zoom Monate, Heute-Linie, Meilensteine als Raute, Abhängigkeitspfeile.
  import { onMount, tick, untrack } from 'svelte';
  import Icon from '../components/Icon.svelte';
  import Dialog from '../components/Dialog.svelte';
  import { kalenderHerunterladen } from '../benachrichtigung';
  import { app } from '../app.svelte';
  import type { ProjektDaten } from '../../storage/repository';
  import type { Aufgabe } from '../../domain/types';
  import { formatDatum, heuteIso } from '../../domain/money';
  import {
    STATUS_TEXT,
    dauerAT,
    gefaehrdetDurch,
    istImVerzug,
    kalenderwoche,
    keinArbeitstagGrund,
    phasenWerte,
    plusTage,
    tageZwischen,
    vergleicheNr,
    wochentag,
  } from '../../domain/planung';

  let {
    pd,
    gewaehlt,
    onoeffne,
    onvorlage,
    onneu,
  }: {
    pd: ProjektDaten;
    gewaehlt?: string;
    onoeffne: (id: string) => void;
    onvorlage: (modus: 'anwenden' | 'speichern') => void;
    onneu: () => void;
  } = $props();

  type Zoom = 'wochen' | 'monate';
  const ZOOM_KEY = 'pc.zeitplan.zoom';
  const PX: Record<Zoom, number> = { wochen: 20, monate: 5 };
  const H = 32; // Zeilenhöhe (links und rechts gleich)
  const KOPF = 44; // zwei Kopfzeilen à 22 px

  let zoom = $state<Zoom>((localStorage.getItem(ZOOM_KEY) as Zoom | null) === 'monate' ? 'monate' : 'wochen');
  let zu = $state<Set<string>>(new Set());
  let kompakt = $state(false);
  let achse: HTMLDivElement | undefined = $state();

  const heute = $derived(heuteIso(app.jetzt));
  const alle = $derived(pd.planung.aufgaben);
  const plan = $derived(alle.filter((a) => a.art !== 'pendenz'));
  const anzahlPendenzen = $derived(alle.length - plan.length);
  const px = $derived(PX[zoom]);

  interface Zeile {
    a: Aufgabe;
    ebene: 0 | 1;
    start: string | null;
    ende: string | null;
    fortschrittBp: number | null;
    kinder: number;
  }

  const zeilen = $derived.by((): Zeile[] => {
    void app.config?.feiertage; // Q1: Dauern neu zählen, wenn die Feiertage ändern
    const phasen = plan.filter((a) => a.art === 'phase');
    const phasenIds = new Set(phasen.map((p) => p.id));
    const oben = plan.filter((a) => a.art === 'phase' || !a.parentId || !phasenIds.has(a.parentId)).sort((x, y) => vergleicheNr(x.nr, y.nr));
    const r: Zeile[] = [];
    const termin = (a: Aufgabe, ebene: 0 | 1): Zeile => ({
      a,
      ebene,
      start: a.art === 'vorgang' ? (a.start ?? null) : (a.datum ?? null),
      ende: a.art === 'vorgang' ? (a.ende ?? null) : (a.datum ?? null),
      fortschrittBp: a.art === 'vorgang' ? (a.status === 'erledigt' ? 10000 : (a.fortschrittBp ?? 0)) : null,
      kinder: 0,
    });
    for (const a of oben) {
      if (a.art !== 'phase') {
        r.push(termin(a, 0));
        continue;
      }
      const kinder = plan.filter((k) => k.parentId === a.id).sort((x, y) => vergleicheNr(x.nr, y.nr));
      const w = phasenWerte(a, alle);
      r.push({ a, ebene: 0, start: w.start, ende: w.ende, fortschrittBp: w.fortschrittBp, kinder: kinder.length });
      if (!zu.has(a.id)) for (const k of kinder) r.push(termin(k, 1));
    }
    return r;
  });

  // ---- Zeitraum: kleinste/grösste Daten aller Aufgaben + heute, mit Rand; Wochen ab Montag, Monate ab dem 1.
  const bereich = $derived.by(() => {
    let min = heute;
    let max = heute;
    for (const a of plan)
      for (const d of [a.start, a.ende, a.datum])
        if (d) {
          if (d < min) min = d;
          if (d > max) max = d;
        }
    let von = plusTage(min, -7);
    let bis = plusTage(max, 21);
    if (zoom === 'wochen') {
      von = plusTage(von, -((wochentag(von) + 6) % 7));
      bis = plusTage(bis, (7 - wochentag(bis)) % 7);
    } else {
      von = `${von.slice(0, 8)}01`;
      const [j, m] = bis.split('-').map(Number) as [number, number];
      bis = plusTage(m === 12 ? `${j + 1}-01-01` : `${j}-${String(m + 1).padStart(2, '0')}-01`, -1);
    }
    return { von, bis, tage: tageZwischen(von, bis) + 1 };
  });
  const breite = $derived(bereich.tage * px);
  const x = (d: string) => tageZwischen(bereich.von, d) * px;

  const MONATE = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
  const kopf = $derived.by(() => {
    const monate: { text: string; x: number; w: number }[] = [];
    const wochen: { text: string; x: number; w: number }[] = [];
    for (let i = 0; i < bereich.tage; i++) {
      const d = plusTage(bereich.von, i);
      if (i === 0 || d.endsWith('-01')) monate.push({ text: `${MONATE[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`, x: i * px, w: 0 });
      if (i === 0 || wochentag(d) === 1) {
        const kw = kalenderwoche(d).woche;
        wochen.push({ text: zoom === 'wochen' ? `KW ${kw}` : String(kw), x: i * px, w: 0 });
      }
    }
    const fertig = (l: { x: number; w: number }[]) => l.forEach((s, i) => (s.w = (l[i + 1]?.x ?? breite) - s.x));
    fertig(monate);
    fertig(wochen);
    return { monate, wochen };
  });

  /** Q1: Feiertage (Mo–Fr) im sichtbaren Bereich – schattiert wie das Wochenende. */
  const freieTage = $derived.by(() => {
    void app.config?.feiertage;
    const r: { x: number; text: string }[] = [];
    for (let i = 0; i < bereich.tage; i++) {
      const d = plusTage(bereich.von, i);
      const w = wochentag(d);
      if (w === 0 || w === 6) continue;
      const g = keinArbeitstagGrund(d);
      if (g) r.push({ x: i * px, text: `${formatDatum(d)} ${g}` });
    }
    return r;
  });

  const zeileVon = $derived(new Map(zeilen.map((z, i) => [z.a.id, i])));

  // ---- Balken
  function balken(z: Zeile): { left: number; width: number } | null {
    if (!z.start || !z.ende || z.ende < z.start) return null;
    return { left: x(z.start), width: (tageZwischen(z.start, z.ende) + 1) * px };
  }
  function zustand(a: Aufgabe): 'erledigt' | 'verzug' | 'gefaehrdet' | 'normal' {
    if (a.status === 'erledigt') return 'erledigt';
    if (a.art !== 'phase' && istImVerzug(a, heute)) return 'verzug';
    if (a.art === 'meilenstein' && gefaehrdetDurch(a, alle, heute)) return 'gefaehrdet';
    return 'normal';
  }
  const ZUSTAND_TEXT = { erledigt: 'erledigt', verzug: 'im Verzug', gefaehrdet: 'gefährdet', normal: '' } as const;
  function tipp(z: Zeile): string {
    const t = z.start ? (z.a.art === 'meilenstein' ? formatDatum(z.start) : `${formatDatum(z.start)} – ${formatDatum(z.ende)}`) : 'ohne Termin';
    const zs = ZUSTAND_TEXT[zustand(z.a)];
    return `${z.a.nr} ${z.a.titel} · ${t}${z.fortschrittBp !== null ? ` · ${Math.round(z.fortschrittBp / 100)} %` : ''}${z.a.art !== 'phase' ? ` · ${STATUS_TEXT[z.a.status]}` : ''}${zs ? ` · ${zs}` : ''}`;
  }

  // ---- Pfeile Ende → Start
  const pfeile = $derived.by(() => {
    const r: { d: string; aktiv: boolean; key: string }[] = [];
    const g = 6;
    for (const z of zeilen) {
      for (const vid of z.a.vorgaenger ?? []) {
        const i = zeileVon.get(vid);
        const j = zeileVon.get(z.a.id);
        if (i === undefined || j === undefined) continue;
        const p = zeilen[i]!;
        if (!p.ende || !z.start) continue;
        const x1 = p.a.art === 'meilenstein' ? x(p.ende) + px / 2 + 7 : x(p.ende) + px;
        const x2 = z.a.art === 'meilenstein' ? x(z.start) + px / 2 - 7 : x(z.start);
        const y1 = i * H + H / 2;
        const y2 = j * H + H / 2;
        let d: string;
        if (x2 >= x1 + 2 * g) d = `M${x1} ${y1} H${x1 + g} V${y2} H${x2 - 1}`;
        else {
          const ym = y2 > y1 ? j * H : (j + 1) * H;
          d = `M${x1} ${y1} H${x1 + g} V${ym} H${x2 - g} V${y2} H${x2 - 1}`;
        }
        r.push({ d, aktiv: vid === gewaehlt || z.a.id === gewaehlt, key: `${vid}>${z.a.id}` });
      }
    }
    return r;
  });

  function fmt(d: string | null): string {
    return d ? formatDatum(d).slice(0, 6) + formatDatum(d).slice(8) : '–';
  }
  function dauer(z: Zeile): string {
    if (z.a.art === 'meilenstein' || !z.start || !z.ende || z.ende < z.start) return z.a.art === 'meilenstein' ? '◆' : '–';
    return String(dauerAT(z.start, z.ende));
  }

  function umschalten(id: string) {
    const n = new Set(zu);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    zu = n;
  }
  const allePhasen = $derived(plan.filter((a) => a.art === 'phase').map((a) => a.id));
  function alleZu(z: boolean) {
    zu = z ? new Set(allePhasen) : new Set();
  }

  function setzeZoom(z: Zoom) {
    zoom = z;
    localStorage.setItem(ZOOM_KEY, z);
    void tick().then(zuHeute);
  }
  function zuHeute() {
    if (achse) achse.scrollLeft = Math.max(0, x(heute) - achse.clientWidth / 4);
  }
  /** Beim Öffnen: heute; liegt der erste offene Termin weit in der Zukunft (> 4 Wochen), dorthin. */
  function zuBeginn() {
    if (!achse) return;
    const offen = plan.filter((a) => a.art !== 'phase' && a.status !== 'erledigt').map((a) => a.start ?? a.datum).filter((d): d is string => !!d).sort()[0];
    const ziel = offen && offen > plusTage(heute, 28) ? plusTage(offen, -7) : heute;
    achse.scrollLeft = Math.max(0, x(ziel) - achse.clientWidth / 4);
  }
  onMount(zuBeginn);
  // Nach «Vorlage anwenden» (leer → Plan) neu ausrichten
  let warLeer = untrack(() => !plan.length);
  $effect(() => {
    const leer = !plan.length;
    if (warLeer && !leer) void tick().then(zuBeginn);
    warLeer = leer;
  });

  // ---- Kalender-Export (.ics, D5 Stufe 1)
  let exportOffen = $state(false);
  let exMeilensteine = $state(true);
  let exVorgaenge = $state(false);
  let exPendenzen = $state(false);
  let exNurOffen = $state(true);
  const exAuswahl = $derived(
    alle.filter(
      (a) =>
        ((a.art === 'meilenstein' && exMeilensteine) || (a.art === 'vorgang' && exVorgaenge) || (a.art === 'pendenz' && exPendenzen && !!a.faelligAm)) &&
        (!exNurOffen || a.status !== 'erledigt'),
    ),
  );
  function exportieren() {
    if (kalenderHerunterladen(pd, exAuswahl, 'Planung')) exportOffen = false;
  }

  /** Tastatur in der Tabelle: ↑/↓ zur nächsten Zeile, ←/→ Phase zu-/aufklappen. */
  function taste(e: KeyboardEvent) {
    const ziel = e.target as HTMLElement;
    const id = ziel.dataset.zeile;
    if (!id) return;
    const i = zeileVon.get(id);
    if (i === undefined) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const n = zeilen[i + (e.key === 'ArrowDown' ? 1 : -1)];
      if (n) {
        e.preventDefault();
        document.querySelector<HTMLElement>(`[data-zeile="${CSS.escape(n.a.id)}"]`)?.focus();
      }
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && zeilen[i]!.a.art === 'phase') {
      const istZu = zu.has(id);
      if ((e.key === 'ArrowLeft') !== istZu) {
        e.preventDefault();
        umschalten(id);
      }
    } else if (e.key === 'ArrowLeft' && zeilen[i]!.ebene === 1) {
      const p = zeilen[i]!.a.parentId;
      if (p) {
        e.preventDefault();
        document.querySelector<HTMLElement>(`[data-zeile="${CSS.escape(p)}"]`)?.focus();
      }
    }
  }
</script>

{#if !plan.length}
  <div class="karte leer">
    <h2>Noch kein Zeitplan</h2>
    <p>Starte mit der Vorlage <strong>C&amp;Q erweitert</strong> (Engineering → Lieferung/FAT → Inbetriebnahme/SAT → IQ → OQ → PQ → Übergabe) ab einem Startdatum, oder erfasse Vorgänge und Meilensteine einzeln.</p>
    <div class="knoepfe">
      <button class="btn btn-primary" onclick={() => onvorlage('anwenden')}><Icon name="copy" /> Vorlage anwenden …</button>
      <button class="btn" onclick={onneu}><Icon name="plus" /> Vorgang / Meilenstein</button>
    </div>
    {#if anzahlPendenzen}<p class="hinweis">{anzahlPendenzen} Pendenz(en) bleiben bestehen – sie erscheinen unter «Aufgaben» und «Board».</p>{/if}
  </div>
{:else}
  <div class="werkzeug">
    <div class="segment" role="group" aria-label="Zoom">
      <button class="btn btn-sm" aria-pressed={zoom === 'wochen'} onclick={() => setzeZoom('wochen')}>Wochen</button>
      <button class="btn btn-sm" aria-pressed={zoom === 'monate'} onclick={() => setzeZoom('monate')}>Monate</button>
    </div>
    <button class="btn btn-sm" onclick={zuHeute}><Icon name="clock" size={13} /> Heute</button>
    <button class="btn btn-sm" onclick={() => alleZu(zu.size < allePhasen.length)} disabled={!allePhasen.length}>
      {zu.size < allePhasen.length ? 'Alle Phasen zuklappen' : 'Alle Phasen aufklappen'}
    </button>
    <button class="btn btn-sm" aria-pressed={kompakt} onclick={() => (kompakt = !kompakt)} title="Spalten Start, Ende, AT und % aus-/einblenden">Nur Titel</button>
    <span class="legende" aria-hidden="true">
      <span><i class="lg lg-normal"></i>geplant</span>
      <span><i class="lg lg-erledigt"></i>erledigt</span>
      <span><i class="lg lg-verzug"></i>Verzug</span>
      <span><i class="lg-raute"></i>Meilenstein</span>
      <span><i class="lg-raute gef"></i>gefährdet</span>
      <span><i class="lg lg-frei"></i>Wochenende/Feiertag</span>
    </span>
    <span class="rechts">
      <button class="btn btn-sm" onclick={() => (exportOffen = true)}><Icon name="calendar" size={13} /> Kalender (.ics) …</button>
      <button class="btn btn-sm" onclick={() => onvorlage('speichern')}><Icon name="copy" size={13} /> Als Vorlage speichern …</button>
    </span>
  </div>

  <div class="karte zeitplan" style="--h: {H}px; --kopf: {KOPF}px">
    <table class="links" class:kompakt>
      <caption class="sr-only">Zeitplan: Phasen, Vorgänge und Meilensteine mit Terminen</caption>
      <colgroup>
        <col style="width: 46px" /><col />
        {#if !kompakt}<col style="width: 80px" /><col style="width: 80px" /><col style="width: 36px" /><col style="width: 40px" />{/if}
      </colgroup>
      <thead>
        <tr>
          <th scope="col">Nr.</th>
          <th scope="col">Titel</th>
          {#if !kompakt}
            <th scope="col">Start</th>
            <th scope="col">Ende</th>
            <th scope="col" class="r"><abbr title="Dauer in Arbeitstagen">AT</abbr></th>
            <th scope="col" class="r">%</th>
          {/if}
        </tr>
      </thead>
      <tbody>
        {#each zeilen as z (z.a.id)}
          {@const zs = zustand(z.a)}
          <tr class:phase={z.a.art === 'phase'} class:gewaehlt={z.a.id === gewaehlt} class:erledigt={zs === 'erledigt'}>
            <td class="mono nr">{z.a.nr}</td>
            <td class="titel"><div class="tz" class:einzug={z.ebene === 1}>
              {#if z.a.art === 'phase'}
                <button class="klapp" aria-expanded={!zu.has(z.a.id)} aria-label="{zu.has(z.a.id) ? 'Aufklappen' : 'Zuklappen'}: Phase {z.a.nr}" onclick={() => umschalten(z.a.id)} tabindex="-1">
                  <Icon name={zu.has(z.a.id) ? 'chevronRight' : 'chevronDown'} size={13} />
                </button>
              {:else if z.a.art === 'meilenstein'}
                <span class="raute-klein zs-{zs}" aria-hidden="true"></span>
              {/if}
              <button
                class="zeilenlink"
                data-zeile={z.a.id}
                aria-expanded={z.a.art === 'phase' ? !zu.has(z.a.id) : undefined}
                onclick={() => onoeffne(z.a.id)}
                onkeydown={taste}
                title={tipp(z)}
              >{z.a.titel}</button>
              {#if zs === 'verzug'}<span class="zs rot" title="im Verzug"><Icon name="alert" size={12} /><span class="sr-only">im Verzug</span></span>
              {:else if zs === 'gefaehrdet'}<span class="zs orange" title="gefährdet"><Icon name="alert" size={12} /><span class="sr-only">gefährdet</span></span>
              {:else if zs === 'erledigt' && z.a.art !== 'phase'}<span class="zs gruen"><Icon name="checkCircle" size={12} /><span class="sr-only">erledigt</span></span>{/if}
              {#if z.a.art === 'phase' && zu.has(z.a.id)}<span class="muted klein">({z.kinder})</span>{/if}
            </div></td>
            {#if !kompakt}
              <td class="mono">{fmt(z.start)}</td>
              <td class="mono">{z.a.art === 'meilenstein' ? '' : fmt(z.ende)}</td>
              <td class="mono r">{dauer(z)}</td>
              <td class="mono r">{z.fortschrittBp === null ? '' : Math.round(z.fortschrittBp / 100)}</td>
            {/if}
          </tr>
        {/each}
      </tbody>
    </table>

    <div class="achse" bind:this={achse} aria-hidden="true">
      <div class="innen" style="width: {breite}px">
        <div class="kopf">
          <div class="kopfzeile">
            {#each kopf.monate as m (m.x)}<span style="left: {m.x}px; width: {m.w}px">{m.w >= 50 ? m.text : ''}</span>{/each}
          </div>
          <div class="kopfzeile">
            {#each kopf.wochen as w (w.x)}<span class:klein={zoom === 'monate'} style="left: {w.x}px; width: {w.w}px">{w.w >= 14 ? w.text : ''}</span>{/each}
          </div>
        </div>
        <div
          class="koerper"
          class:wochen={zoom === 'wochen'}
          style="height: {zeilen.length * H}px; --tag: {px}px"
        >
          {#each freieTage as f (f.x)}<i class="feiertag" style="left: {f.x}px; width: {px}px" title={f.text}></i>{/each}
          {#each kopf.monate as m (m.x)}<i class="monatslinie" style="left: {m.x}px"></i>{/each}
          {#if zoom === 'monate'}{#each kopf.wochen as w (w.x)}<i class="wochenlinie" style="left: {w.x}px"></i>{/each}{/if}
          {#each zeilen as z, i (z.a.id)}
            {@const b = balken(z)}
            {@const zs = zustand(z.a)}
            <div class="zeile" class:gewaehlt={z.a.id === gewaehlt} style="top: {i * H}px">
              {#if b}
                {#if z.a.art === 'phase'}
                  <button type="button" tabindex="-1" class="sammel" style="left: {b.left}px; width: {b.width}px" title={tipp(z)} onclick={() => onoeffne(z.a.id)}>
                    <span class="fuell" style="width: {(z.fortschrittBp ?? 0) / 100}%"></span>
                  </button>
                {:else if z.a.art === 'meilenstein'}
                  <button type="button" tabindex="-1" class="raute zs-{zs}" style="left: {b.left + px / 2 - 7}px" title={tipp(z)} onclick={() => onoeffne(z.a.id)}></button>
                  {#if zoom === 'wochen'}<span class="ms-text" style="left: {b.left + px / 2 + 10}px">{z.a.titel}</span>{/if}
                {:else}
                  <button type="button" tabindex="-1" class="balken zs-{zs}" style="left: {b.left}px; width: {b.width}px" title={tipp(z)} onclick={() => onoeffne(z.a.id)}>
                    <span class="fuell" style="width: {(z.fortschrittBp ?? 0) / 100}%"></span>
                  </button>
                {/if}
              {/if}
            </div>
          {/each}
          <svg class="pfeile" width={breite} height={zeilen.length * H}>
            <defs>
              <marker id="pf-n" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L8 4 L0 8 z" class="pf-kopf" /></marker>
              <marker id="pf-a" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L8 4 L0 8 z" class="pf-kopf aktiv" /></marker>
            </defs>
            {#each pfeile as p (p.key)}<path d={p.d} class="pf" class:aktiv={p.aktiv} marker-end="url(#{p.aktiv ? 'pf-a' : 'pf-n'})" />{/each}
          </svg>
          {#if heute >= bereich.von && heute <= bereich.bis}
            <i class="heute" style="left: {x(heute) + px / 2}px"><span>Heute</span></i>
          {/if}
        </div>
      </div>
    </div>
  </div>
  <p class="hinweis fuss">
    Klick auf Titel oder Balken öffnet die Details. Tastatur: ↑/↓ Zeile, ←/→ Phase zu/auf, Enter öffnen.
    {#if anzahlPendenzen}Pendenzen ({anzahlPendenzen}) stehen unter «Aufgaben» und «Board».{/if}
  </p>
{/if}

<Dialog offen={exportOffen} titel="Termine als Kalenderdatei (.ics)" onschliessen={() => (exportOffen = false)} breite={480}>
  <fieldset class="ex">
    <legend class="sr-only">Welche Termine</legend>
    <label><input type="checkbox" bind:checked={exMeilensteine} /> Meilensteine</label>
    <label><input type="checkbox" bind:checked={exVorgaenge} /> Vorgänge (ganztägig über die Dauer)</label>
    <label><input type="checkbox" bind:checked={exPendenzen} /> Pendenzen mit Fälligkeit</label>
    <label><input type="checkbox" bind:checked={exNurOffen} /> nur nicht erledigte</label>
  </fieldset>
  <p class="hinweis" aria-live="polite">{exAuswahl.length === 1 ? '1 Eintrag' : `${exAuswahl.length} Einträge`}. Die Datei in Outlook öffnen (Doppelklick) und übernehmen; Outlook erinnert dann selbst. Nach einem erneuten Export kann Outlook Einträge doppelt anlegen – ältere Einträge dann dort löschen.</p>
  {#snippet fuss()}
    <button class="btn" onclick={() => (exportOffen = false)}>Abbrechen</button>
    <button class="btn btn-primary" onclick={exportieren} disabled={!exAuswahl.length}>Herunterladen</button>
  {/snippet}
</Dialog>

<style>
  .ex {
    border: 0;
    margin: 0 0 var(--sp-3);
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--sp-2);
  }
  .ex label {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .leer {
    padding: var(--sp-8);
    max-width: 680px;
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
  }
  .leer h2,
  .leer p {
    margin: 0;
  }
  .knoepfe {
    display: flex;
    gap: var(--sp-2);
    flex-wrap: wrap;
  }
  .werkzeug {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--sp-2) var(--sp-3);
    margin-bottom: var(--sp-3);
  }
  .segment {
    display: inline-flex;
  }
  .segment .btn {
    border-radius: 0;
  }
  .segment .btn:first-child {
    border-radius: var(--r-sm) 0 0 var(--r-sm);
  }
  .segment .btn:last-child {
    border-radius: 0 var(--r-sm) var(--r-sm) 0;
    margin-left: -1px;
  }
  .btn[aria-pressed='true'] {
    background: var(--c-primary-soft);
    border-color: var(--c-primary);
    color: var(--c-primary);
  }
  .legende {
    display: inline-flex;
    flex-wrap: wrap;
    gap: var(--sp-3);
    font-size: var(--fs-xs);
    color: var(--c-text-muted);
  }
  .legende span {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .lg {
    display: inline-block;
    width: 18px;
    height: 9px;
    border-radius: 2px;
  }
  .lg-raute {
    display: inline-block;
    width: 8px;
    height: 8px;
    transform: rotate(45deg);
    background: var(--c-primary);
  }
  .lg-raute.gef {
    background: var(--c-warn);
  }
  .rechts {
    margin-left: auto;
  }

  .zeitplan {
    display: flex;
    overflow: hidden;
    padding: 0;
  }
  .links {
    flex: 0 0 auto;
    width: 500px;
    table-layout: fixed;
    border-collapse: collapse;
    font-size: var(--fs-table);
    border-right: 1px solid var(--c-border-strong);
  }
  .links.kompakt {
    width: 280px;
  }
  .links thead tr {
    height: var(--kopf);
  }
  .links th {
    text-align: left;
    font-size: var(--fs-xs);
    font-weight: 600;
    color: var(--c-text-muted);
    padding: 0 6px;
    vertical-align: bottom;
    padding-bottom: 6px;
    border-bottom: 1px solid var(--c-border);
    background: var(--c-surface-alt);
  }
  .links tbody tr {
    height: var(--h);
  }
  .links td {
    padding: 0 6px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    border-bottom: 1px solid var(--c-border);
  }
  .r {
    text-align: right !important;
  }
  .nr {
    color: var(--c-text-muted);
  }
  tr.phase td {
    background: var(--c-surface-alt);
    font-weight: 700;
  }
  tr.phase .nr {
    color: var(--c-text);
  }
  tr.gewaehlt td {
    background: var(--c-primary-soft);
  }
  tr.gewaehlt td:first-child {
    box-shadow: inset 3px 0 0 var(--c-primary);
  }
  tr.erledigt td {
    color: var(--c-text-muted);
  }
  .tz {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }
  .tz.einzug {
    padding-left: 22px;
  }
  .klapp {
    border: 0;
    background: none;
    padding: 0;
    width: 16px;
    display: inline-flex;
    color: var(--c-text-muted);
    cursor: pointer;
  }
  .zeilenlink {
    border: 0;
    background: none;
    padding: 0;
    font: inherit;
    color: inherit;
    cursor: pointer;
    text-align: left;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }
  .zeilenlink:hover {
    text-decoration: underline;
  }
  .zs {
    display: inline-flex;
    flex: 0 0 auto;
  }
  .rot {
    color: var(--c-danger-text);
  }
  .orange {
    color: var(--c-warn-text);
  }
  .gruen {
    color: var(--c-ok-text);
  }
  .klein {
    font-size: var(--fs-xs);
  }
  .raute-klein {
    flex: 0 0 auto;
    width: 8px;
    height: 8px;
    margin: 0 3px;
    transform: rotate(45deg);
    background: var(--c-primary);
  }

  .achse {
    flex: 1 1 auto;
    min-width: 0;
    overflow-x: auto;
    overflow-y: hidden;
  }
  .innen {
    position: relative;
  }
  .kopf {
    height: var(--kopf);
    background: var(--c-surface-alt);
    border-bottom: 1px solid var(--c-border);
  }
  .kopfzeile {
    position: relative;
    height: 22px;
  }
  .kopfzeile span {
    position: absolute;
    top: 0;
    height: 22px;
    line-height: 22px;
    padding-left: 4px;
    font-size: var(--fs-xs);
    color: var(--c-text-muted);
    border-left: 1px solid var(--c-border);
    white-space: nowrap;
    overflow: hidden;
    box-sizing: border-box;
  }
  .kopfzeile:first-child span {
    font-weight: 600;
    color: var(--c-text);
  }
  .kopfzeile span.klein {
    padding-left: 2px;
    font-size: 10px;
  }
  .koerper {
    position: relative;
  }
  .koerper.wochen {
    /* Wochenende schattiert: Bereich beginnt immer an einem Montag */
    background-image: repeating-linear-gradient(
      to right,
      transparent 0,
      transparent calc(var(--tag) * 5),
      var(--c-surface-sunken) calc(var(--tag) * 5),
      var(--c-surface-sunken) calc(var(--tag) * 7)
    );
    background-color: var(--c-surface);
  }
  .feiertag {
    position: absolute;
    top: 0;
    bottom: 0;
    background: var(--c-surface-sunken);
  }
  .monatslinie,
  .wochenlinie {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 0;
    border-left: 1px solid var(--c-border);
  }
  .wochenlinie {
    border-left-style: dotted;
  }
  .zeile {
    position: absolute;
    left: 0;
    right: 0;
    height: var(--h);
    border-bottom: 1px solid var(--c-border);
    box-sizing: border-box;
  }
  .zeile.gewaehlt {
    background: color-mix(in srgb, var(--c-primary-soft) 70%, transparent);
  }
  .balken,
  .sammel,
  .raute {
    position: absolute;
    padding: 0;
    cursor: pointer;
    z-index: 2;
  }
  .balken {
    top: 8px;
    height: 16px;
    border: 1px solid var(--c-primary);
    background: var(--c-primary-soft);
    border-radius: 3px;
    overflow: hidden;
    min-width: 4px;
  }
  .balken .fuell {
    display: block;
    height: 100%;
    background: var(--c-primary);
    opacity: 0.55;
  }
  .balken.zs-erledigt {
    border-color: var(--c-ok);
    background: var(--c-ok-soft);
  }
  .balken.zs-erledigt .fuell {
    background: var(--c-ok);
  }
  .balken.zs-verzug {
    border: 2px solid var(--c-danger);
    background: var(--c-danger-soft);
  }
  .sammel {
    top: 11px;
    height: 10px;
    border: 0;
    border-radius: 2px;
    background: var(--c-border-strong);
    overflow: hidden;
  }
  .sammel .fuell {
    display: block;
    height: 100%;
    background: var(--c-text);
  }
  .raute {
    top: 9px;
    width: 14px;
    height: 14px;
    border: 2px solid var(--c-surface);
    background: var(--c-primary);
    transform: rotate(45deg);
  }
  .zs-erledigt.raute,
  .zs-erledigt.raute-klein {
    background: var(--c-ok);
  }
  .zs-gefaehrdet.raute,
  .zs-gefaehrdet.raute-klein {
    background: var(--c-warn);
  }
  .zs-verzug.raute,
  .zs-verzug.raute-klein {
    background: var(--c-danger);
  }
  .ms-text {
    position: absolute;
    top: 0;
    line-height: var(--h);
    font-size: var(--fs-xs);
    color: var(--c-text-muted);
    white-space: nowrap;
    pointer-events: none;
    z-index: 1;
  }
  .lg-normal {
    border: 1px solid var(--c-primary);
    background: linear-gradient(to right, color-mix(in srgb, var(--c-primary) 55%, white) 50%, var(--c-primary-soft) 50%);
  }
  .lg-erledigt {
    border: 1px solid var(--c-ok);
    background: color-mix(in srgb, var(--c-ok) 55%, white);
  }
  .lg-frei {
    background: var(--c-surface-sunken);
    border: 1px solid var(--c-border);
  }
  .lg-verzug {
    border: 2px solid var(--c-danger);
    background: var(--c-danger-soft);
  }
  .pfeile {
    position: absolute;
    top: 0;
    left: 0;
    pointer-events: none;
    z-index: 1;
    overflow: visible;
  }
  .pf {
    fill: none;
    stroke: var(--c-border-strong);
    stroke-width: 1.25;
  }
  .pf.aktiv {
    stroke: var(--c-primary);
    stroke-width: 2;
  }
  .pf-kopf {
    fill: var(--c-border-strong);
  }
  .pf-kopf.aktiv {
    fill: var(--c-primary);
  }
  .heute {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 0;
    border-left: 2px solid var(--c-danger);
    z-index: 3;
    pointer-events: none;
  }
  .heute span {
    position: absolute;
    top: -18px;
    left: -18px;
    font-size: 10px;
    font-weight: 700;
    color: var(--c-surface);
    background: var(--c-danger);
    border-radius: 3px;
    padding: 0 4px;
    line-height: 16px;
    font-style: normal;
  }
  .fuss {
    margin-top: var(--sp-2);
  }
</style>
