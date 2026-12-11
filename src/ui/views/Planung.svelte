<script lang="ts">
  // Modul 2 «Planung»: Register Zeitplan (P3) | Aufgaben | Board, Detail-Panel rechts (wie im Kostenbaum).
  import Seitenkopf from '../components/Seitenkopf.svelte';
  import Icon from '../components/Icon.svelte';
  import AufgabePanel from '../components/AufgabePanel.svelte';
  import PlanungListe from './PlanungListe.svelte';
  import PlanungBoard from './PlanungBoard.svelte';
  import { app, routeZuHash, type Route } from '../app.svelte';
  import { projektPfad } from '../navigation';
  import type { ProjektDaten } from '../../storage/repository';
  import type { PlanungTab } from '../routen';
  import type { AufgabeArt } from '../../domain/types';
  import { heuteIso } from '../../domain/money';
  import { STATUS_REIHE, STATUS_TEXT, verzug } from '../../domain/planung';
  import AufgabeStatus from '../components/AufgabeStatus.svelte';

  let { pd, tab, aufgabe }: { pd: ProjektDaten; tab?: PlanungTab; aufgabe?: string } = $props();

  // P2: Zeitplan folgt in P3 – bis dahin öffnet «Planung» die Aufgabenliste.
  const aktiv = $derived<PlanungTab>(tab ?? 'aufgaben');
  const pp = $derived({ ordner: pd.ordner, projektNr: pd.projekt.projektNr });
  const heute = $derived(heuteIso(app.jetzt));
  const aufgaben = $derived(pd.planung.aufgaben.filter((a) => a.art !== 'phase'));
  let neuArt = $state<AufgabeArt>('pendenz');

  const zaehler = $derived.by(() => {
    const z = { offen: 0, inArbeit: 0, wartet: 0, erledigt: 0, verzug: 0, heute: 0 };
    for (const a of aufgaben) {
      z[a.status]++;
      const v = verzug(a, heute);
      if (v?.art === 'heute') z.heute++;
      else if (v) z.verzug++;
    }
    return z;
  });

  function route(t: PlanungTab, auf?: string): Route {
    return { seite: 'projekt', ordner: pd.ordner, ansicht: 'planung', planTab: t, ...(auf ? { aufgabe: auf } : {}) };
  }
  /** QA P2 B1/B2: Panel mit ungespeicherten Änderungen nur nach Rückfrage verlassen. */
  function darfWechseln(): boolean {
    return !app.planungUngespeichert || confirm('Ungespeicherte Änderungen an der Aufgabe verwerfen?');
  }
  function oeffne(id: string | null) {
    if (id === aufgabe) return;
    if (!darfWechseln()) return;
    app.planungUngespeichert = false;
    const r = route(aktiv, id ?? undefined);
    // Panel-Wechsel ohne neuen Verlaufseintrag, Öffnen aus der Liste mit (Zurück schliesst)
    if (aufgabe && id) app.ersetze(r);
    else app.gehe(r);
  }
  function neu(art: AufgabeArt) {
    if (!darfWechseln()) return;
    app.planungUngespeichert = false;
    neuArt = art;
    app.gehe(route(aktiv, 'neu'));
  }

  /** Panel zu: Fokus zurück auf Karte bzw. Zeile der Aufgabe, sonst auf das Register (QA P2 B7). */
  function schliessen() {
    const id = aufgabe;
    app.ersetze(route(aktiv));
    setTimeout(() => {
      const ziel = id ? document.querySelector<HTMLElement>(`[data-karte="${CSS.escape(id)}"], [data-zeile="${CSS.escape(id)}"]`) : null;
      (ziel ?? document.querySelector<HTMLElement>('.register a.aktiv'))?.focus();
    });
  }

  const tabs: { id: PlanungTab; text: string }[] = [
    { id: 'zeitplan', text: 'Zeitplan' },
    { id: 'aufgaben', text: 'Aufgaben' },
    { id: 'board', text: 'Board' },
  ];
</script>

<Seitenkopf pfad={projektPfad(pp)} titel="Planung" testdaten={pd.projekt.testdaten}>
  {#snippet aktionen()}
    <button class="btn" onclick={() => neu('vorgang')}><Icon name="plus" /> Vorgang / Meilenstein</button>
    <button class="btn btn-primary" onclick={() => neu('pendenz')}><Icon name="plus" /> Pendenz</button>
  {/snippet}
</Seitenkopf>

<div class="planungskopf">
  <nav class="register" aria-label="Planung">
    {#each tabs as t (t.id)}
      <a href={routeZuHash(route(t.id))} onclick={(e) => { if (!darfWechseln()) e.preventDefault(); else app.planungUngespeichert = false; }} class:aktiv={t.id === aktiv} aria-current={t.id === aktiv ? 'page' : undefined}>
        {t.text}{#if t.id === 'aufgaben'}<span class="anz">{aufgaben.length}</span>{/if}
      </a>
    {/each}
  </nav>
  <div class="zaehler" aria-label="Aufgaben nach Status">
    {#each STATUS_REIHE as s (s)}
      <span class="z"><AufgabeStatus status={s} /> <strong>{zaehler[s]}</strong><span class="sr-only"> {STATUS_TEXT[s]}</span></span>
    {/each}
    {#if zaehler.verzug}<span class="z rot"><Icon name="alert" size={13} /> {zaehler.verzug} im Verzug</span>{/if}
    {#if zaehler.heute}<span class="z gelb"><Icon name="clock" size={13} /> {zaehler.heute} heute fällig</span>{/if}
  </div>
</div>

<div class="flaeche" class:mit-panel={!!aufgabe}>
  <div class="haupt">
    {#if aktiv === 'zeitplan'}
      <div class="karte box">
        <span class="pille pille-geplant">folgt</span>
        <p>Der Zeitplan (Balken nach Kalenderwochen, Abhängigkeiten, Verschiebe-Vorschlag, Vorlage C&amp;Q) folgt im nächsten Schritt (P3).</p>
        <p>Vorgänge und Meilensteine lassen sich bereits jetzt unter <a href={routeZuHash(route('aufgaben'))}>Aufgaben</a> erfassen.</p>
      </div>
    {:else if aktiv === 'aufgaben'}
      {#key pd.ordner}<PlanungListe {pd} gewaehlt={aufgabe} onoeffne={oeffne} />{/key}
    {:else}
      {#key pd.ordner}<PlanungBoard {pd} gewaehlt={aufgabe} onoeffne={oeffne} />{/key}
    {/if}
  </div>
  {#if aufgabe}
    {#key aufgabe}
      <AufgabePanel {pd} aufgabeId={aufgabe} {neuArt} onschliessen={schliessen} ongeoeffnet={(id) => app.ersetze(route(aktiv, id))} />
    {/key}
  {/if}
</div>

<style>
  .planungskopf {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--sp-2) var(--sp-6);
    border-bottom: 1px solid var(--c-border);
    margin: calc(-1 * var(--sp-2)) 0 var(--sp-4);
  }
  .register {
    display: flex;
    gap: var(--sp-1);
  }
  .register a {
    display: inline-flex;
    align-items: center;
    gap: var(--sp-2);
    padding: var(--sp-2) var(--sp-3);
    color: var(--c-text-muted);
    text-decoration: none;
    font-weight: 600;
    border-bottom: 3px solid transparent;
    margin-bottom: -1px;
  }
  .register a:hover {
    color: var(--c-text);
  }
  .register a.aktiv {
    color: var(--c-primary);
    border-bottom-color: var(--c-primary);
  }
  .anz {
    font-size: var(--fs-xs);
    background: var(--c-surface-sunken);
    color: var(--c-text-muted);
    border-radius: 999px;
    padding: 0 6px;
  }
  .zaehler {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-1) var(--sp-4);
    align-items: center;
    padding-bottom: var(--sp-2);
    font-size: var(--fs-sm);
  }
  .z {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .rot {
    color: var(--c-danger-text);
    font-weight: 600;
  }
  .gelb {
    color: var(--c-warn-text);
    font-weight: 600;
  }
  .flaeche {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--sp-4);
    align-items: start;
  }
  .flaeche.mit-panel {
    grid-template-columns: minmax(0, 1fr) 380px;
  }
  @media (max-width: 1599px) {
    /* E5: unter 1600 px schwebt das Panel */
    .flaeche.mit-panel {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .box {
    padding: var(--sp-8);
    max-width: 640px;
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
    align-items: flex-start;
  }
  .box p {
    margin: 0;
    color: var(--c-text-muted);
  }
</style>
