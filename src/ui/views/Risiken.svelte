<script lang="ts">
  // Modul 4 «Risiken»: Register | Matrix, Detail-Panel rechts (07-risiken.md §5).
  import Seitenkopf from '../components/Seitenkopf.svelte';
  import Icon from '../components/Icon.svelte';
  import RisikoRegister from './RisikoRegister.svelte';
  import RisikoMatrix from './RisikoMatrix.svelte';
  import RisikoPanel from '../components/RisikoPanel.svelte';
  import { app, routeZuHash, type Route } from '../app.svelte';
  import { projektPfad } from '../navigation';
  import type { ProjektDaten } from '../../storage/repository';
  import type { RisTab } from '../routen';
  import type { Skala } from '../../domain/types';
  import { heuteIso } from '../../domain/money';
  import { istOffen, pruefungFaellig, stufe } from '../../domain/risiken';

  let { pd, tab, auswahl }: { pd: ProjektDaten; tab?: RisTab; auswahl?: string } = $props();

  const aktiv = $derived<RisTab>(tab ?? 'register');
  const pp = $derived({ ordner: pd.ordner, projektNr: pd.projekt.projektNr });
  const heute = $derived(heuteIso(app.jetzt));

  const zaehler = $derived.by(() => {
    const offen = pd.risiken.risiken.filter(istOffen);
    return { offen: offen.length, hoch: offen.filter((r) => stufe(r) === 'hoch').length, pruefung: offen.filter((r) => pruefungFaellig(r, heute)).length };
  });

  /** Matrixfeld als Filter für das Register (nicht in der Adresse) */
  let zelle = $state<{ w: Skala; a: Skala } | null>(null);

  function route(t: RisTab, a?: string): Route {
    return { seite: 'projekt', ordner: pd.ordner, ansicht: 'risiken', risTab: t, ...(a ? { auswahl: a } : {}) };
  }
  function darfWechseln(): boolean {
    return !app.dokUngespeichert || confirm('Ungespeicherte Änderungen verwerfen?');
  }
  let zurueck: HTMLElement | null = null;
  function merkeFokus() {
    const el = document.activeElement;
    if (el instanceof HTMLElement && !el.closest('aside.panel')) zurueck = el;
  }
  function oeffne(id: string) {
    if (id === auswahl) return;
    if (!darfWechseln()) return;
    app.dokUngespeichert = false;
    merkeFokus();
    const r = route('register', id);
    if (auswahl && aktiv === 'register') app.ersetze(r);
    else app.gehe(r);
  }
  function neu() {
    if (!darfWechseln()) return;
    app.dokUngespeichert = false;
    merkeFokus();
    app.gehe(route('register', 'neu'));
  }
  function zelleGewaehlt(w: Skala, a: Skala) {
    if (!darfWechseln()) return;
    app.dokUngespeichert = false;
    zelle = { w, a };
    app.gehe(route('register'));
  }
  function schliessen() {
    const id = auswahl;
    app.ersetze(route(aktiv));
    setTimeout(() => {
      const ziel = id ? document.querySelector<HTMLElement>(`[data-zeile="${CSS.escape(id)}"]`) : null;
      (ziel ?? (zurueck?.isConnected ? zurueck : null) ?? document.querySelector<HTMLElement>('.register a.aktiv'))?.focus();
      zurueck = null;
    });
  }

  // wie Dokumente (QA D2 B6): Links ausserhalb der Register fragen bei ungespeicherten Änderungen nach
  function linkKlick(e: MouseEvent) {
    if (!app.dokUngespeichert || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const a = (e.target as Element | null)?.closest?.('a[href^="#"]');
    if (!a || a.closest('.register')) return;
    if (confirm('Ungespeicherte Änderungen verwerfen?')) app.dokUngespeichert = false;
    else {
      e.preventDefault();
      e.stopPropagation();
    }
  }

  const tabs: { id: RisTab; text: string }[] = [
    { id: 'register', text: 'Register' },
    { id: 'matrix', text: 'Matrix' },
  ];
</script>

<svelte:window onclickcapture={linkKlick} />

<Seitenkopf pfad={projektPfad(pp)} titel="Risiken" testdaten={pd.projekt.testdaten}>
  {#snippet aktionen()}
    <button class="btn btn-primary" onclick={neu} disabled={!!pd.risikenFehler}><Icon name="plus" /> Risiko</button>
  {/snippet}
</Seitenkopf>

<div class="riskopf">
  <nav class="register" aria-label="Risiken">
    {#each tabs as t (t.id)}
      <a href={routeZuHash(route(t.id))} onclick={(e) => { if (!darfWechseln()) e.preventDefault(); else app.dokUngespeichert = false; }} class:aktiv={t.id === aktiv} aria-current={t.id === aktiv ? 'page' : undefined}>
        {t.text}{#if t.id === 'register'}<span class="anz">{pd.risiken.risiken.length}</span>{/if}
      </a>
    {/each}
  </nav>
  <div class="zaehler" aria-label="Kennzahlen Risiken">
    <span class="z"><strong>{zaehler.offen}</strong> offen</span>
    {#if zaehler.hoch}<span class="z rot"><Icon name="alert" size={13} /> {zaehler.hoch} hoch</span>{/if}
    {#if zaehler.pruefung}<span class="z gelb"><Icon name="clock" size={13} /> {zaehler.pruefung} Überprüfung fällig</span>{/if}
  </div>
</div>

{#if pd.risikenFehler}
  <div class="banner banner-fehler" role="alert">
    <Icon name="alert" />
    <div><strong>risiken.json ist fehlerhaft – Risiken sind nur lesbar.</strong> {pd.risikenFehler}. Datei im Datenordner korrigieren (oder aus .backup/ wiederherstellen) und neu laden. Kosten, Planung und Dokumente sind davon nicht betroffen.</div>
  </div>
{/if}

<div class="flaeche" class:mit-panel={!!auswahl}>
  <div class="haupt">
    {#if aktiv === 'matrix'}
      <div class="karte matrixkarte"><RisikoMatrix risiken={pd.risiken.risiken} gewaehlt={zelle} onzelle={zelleGewaehlt} /></div>
    {:else}
      {#key pd.ordner}<RisikoRegister {pd} gewaehlt={auswahl} {zelle} onzelleLoeschen={() => (zelle = null)} onoeffne={oeffne} onneu={neu} />{/key}
    {/if}
  </div>
  {#if auswahl}
    {#key auswahl}
      <RisikoPanel {pd} risikoId={auswahl} onschliessen={schliessen} ongeoeffnet={(id) => app.ersetze(route('register', id))} />
    {/key}
  {/if}
</div>

<style>
  .riskopf {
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
  .matrixkarte {
    padding: var(--sp-4);
    display: inline-block;
  }
  .flaeche {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--sp-4);
    align-items: start;
  }
  .flaeche.mit-panel {
    grid-template-columns: minmax(0, 1fr) 420px;
  }
  @media (max-width: 1599px) {
    .flaeche.mit-panel {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
