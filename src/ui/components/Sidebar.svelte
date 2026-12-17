<script lang="ts">
  // Seitenleiste (K1/K2, E1/E2): Projekte (Übersicht) → Projektblock (Cockpit, Kosten, Planung, Änderungen); Stammdaten; Einstellungen unten.
  import Icon from './Icon.svelte';
  import { app, routeZuHash, type Route } from '../app.svelte';
  import { vorMinuten } from '../format';
  import { heuteIso } from '../../domain/money';
  import { anzahlUeberfaellig } from '../../domain/planung';
  import { anzahlDokUeberfaellig } from '../../domain/dokumente';
  import { punchUeberfaellig } from '../../domain/punch';
  import { anzahlRisikoHinweise } from '../../domain/risiken';

  /** Ab dieser Anzahl werden in der Leiste nur noch das gewählte Projekt und «Übersicht» gezeigt. */
  const MAX_IN_LEISTE = 6;

  const r = $derived(app.route);
  const projekte = $derived(app.stand?.projekte ?? []);
  const gewaehlt = $derived(app.aktivesProjekt ?? app.letztesProjekt);
  const sichtbar = $derived(projekte.length <= MAX_IN_LEISTE ? projekte : projekte.filter((p) => p.ordner === gewaehlt?.ordner));
  const ansicht = $derived(r.seite === 'projekt' ? r.ansicht : null);

  interface Punkt {
    text: string;
    icon: string;
    route: Route;
    badge?: number;
    /** Warn-Badge (rot, mit Text für Screenreader) */
    alarm?: { anzahl: number; text: string };
    aktiv: boolean;
    geplant?: boolean;
    /** E2: selten gebraucht, kleiner dargestellt */
    dezent?: boolean;
  }

  const heute = $derived(heuteIso(app.jetzt));

  const projektPunkte = (o: string): Punkt[] => {
    const hier = r.seite === 'projekt' && r.ordner === o;
    const pd = projekte.find((p) => p.ordner === o);
    const verzug = pd ? anzahlUeberfaellig(pd.planung.aufgaben, heute) : 0;
    const dokVerzug = pd ? anzahlDokUeberfaellig(pd, app.dokVorlageFuer(pd), heute) + punchUeberfaellig(pd.cq.punch, heute).length : 0;
    const risHinweis = pd ? anzahlRisikoHinweise(pd.risiken.risiken, heute) : 0;
    return [
      { text: 'Cockpit', icon: 'gauge', route: { seite: 'projekt', ordner: o, ansicht: 'cockpit' }, aktiv: hier && ansicht === 'cockpit' },
      { text: 'Kosten', icon: 'tree', route: { seite: 'projekt', ordner: o, ansicht: 'baum' }, aktiv: hier && (ansicht === 'baum' || ansicht === 'belege' || ansicht === 'personal') },
      { text: 'Planung', icon: 'calendar', route: { seite: 'projekt', ordner: o, ansicht: 'planung' }, aktiv: hier && ansicht === 'planung', ...(verzug ? { alarm: { anzahl: verzug, text: `${verzug} im Verzug` } } : {}) },
      { text: 'Sitzungen', icon: 'users', route: { seite: 'projekt', ordner: o, ansicht: 'sitzungen' }, aktiv: hier && ansicht === 'sitzungen' },
      { text: 'Dokumente', icon: 'folder', route: { seite: 'projekt', ordner: o, ansicht: 'dokumente' }, aktiv: hier && ansicht === 'dokumente', ...(dokVerzug ? { alarm: { anzahl: dokVerzug, text: `${dokVerzug} überfällig (Dokumente, Punchpunkte)` } } : {}) },
      { text: 'Risiken', icon: 'alert', route: { seite: 'projekt', ordner: o, ansicht: 'risiken' }, aktiv: hier && ansicht === 'risiken', ...(risHinweis ? { alarm: { anzahl: risHinweis, text: `${risHinweis} Risik${risHinweis === 1 ? 'o' : 'en'} hoch oder Überprüfung fällig` } } : {}) },
      { text: 'Änderungen', icon: 'shield', route: { seite: 'projekt', ordner: o, ansicht: 'protokoll' }, aktiv: hier && ansicht === 'protokoll', dezent: true },
    ];
  };

  const stammdaten = $derived<Punkt[]>([
    { text: 'Personen', icon: 'users', route: { seite: 'personen' }, aktiv: r.seite === 'personen', badge: app.stand?.personen.personen.length },
    { text: 'Lieferanten', icon: 'truck', route: { seite: 'lieferanten' }, aktiv: r.seite === 'lieferanten', badge: app.stand?.lieferanten.lieferanten.length },
  ]);

  const unten = $derived<Punkt[]>([
    { text: 'Einstellungen', icon: 'gear', route: { seite: 'einstellungen' }, aktiv: r.seite === 'einstellungen' },
    { text: 'Kurzanleitung', icon: 'help', route: { seite: 'hilfe' }, aktiv: r.seite === 'hilfe' },
  ]);

</script>

{#snippet punkt(p: Punkt, unter = false)}
  <li>
    <a href={routeZuHash(p.route)} class="punkt" class:unter class:dezent={p.dezent} class:aktiv={p.aktiv} class:geplant={p.geplant} aria-current={p.aktiv ? 'page' : undefined}>
      <Icon name={p.icon} />
      <span class="t">{p.text}</span>
      {#if p.badge !== undefined}<span class="badge">{p.badge}</span>{/if}
      {#if p.alarm}<span class="badge alarm" title={p.alarm.text}>{p.alarm.anzahl}<span aria-hidden="true">!</span><span class="sr-only"> {p.alarm.text}</span></span>{/if}
      {#if p.geplant}<span class="pille-geplant-nav">geplant</span>{/if}
    </a>
  </li>
{/snippet}

<nav class="leiste" aria-label="Hauptnavigation">
  <div class="app">
    <div class="app-titel">Projekt-Cockpit</div>
    <div class="app-sub">Budget · Kosten · Planung · Dokumente · Risiken</div>
  </div>

  <div class="gruppe">PROJEKTE</div>
  <ul>
    {@render punkt({ text: 'Übersicht', icon: 'grid', route: { seite: 'uebersicht' }, aktiv: r.seite === 'uebersicht', badge: projekte.length })}
    {#each sichtbar as pd (pd.ordner)}
      {@const offen = pd.ordner === gewaehlt?.ordner}
      <li class="projekt" class:offen>
        <a
          href={routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'cockpit' })}
          class="punkt projekt-kopf"
          title="{pd.projekt.projektNr} · {pd.projekt.bezeichnung}"
          aria-expanded={offen}
        >
          <Icon name="folder" />
          <span class="t"><span class="p-nr">{pd.projekt.projektNr}</span> <span class="p-bez">{pd.projekt.bezeichnung}</span></span>
        </a>
        {#if offen}
          <ul class="unterliste" aria-label="Projekt {pd.projekt.projektNr}">
            {#each projektPunkte(pd.ordner) as p (p.text)}{@render punkt(p, true)}{/each}
          </ul>
        {/if}
      </li>
    {/each}
  </ul>

  <div class="gruppe">STAMMDATEN</div>
  <ul>{#each stammdaten as p (p.text)}{@render punkt(p)}{/each}</ul>

  <ul class="unten">{#each unten as p (p.text)}{@render punkt(p)}{/each}</ul>

  <div class="fuss" aria-live="polite">
    <div class="status">
      <span class="punktstatus" class:speichert={app.speichertGerade}></span>
      {app.speichertGerade ? 'speichert …' : vorMinuten(app.zuletztGespeichert, app.jetzt)}
    </div>
    <div class="quelle" title="Lokaler Datenordner">Daten: {app.ordnerName || '–'}</div>
  </div>
</nav>

<style>
  .punkt.dezent {
    font-size: var(--fs-sm);
    opacity: 0.8;
  }
  .leiste {
    grid-area: leiste;
    background: var(--c-sidebar);
    color: var(--c-sidebar-text);
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    padding: var(--sp-4) var(--sp-2) 0;
  }
  .app {
    padding: 0 var(--sp-3) var(--sp-4);
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    margin-bottom: var(--sp-2);
  }
  .app-titel {
    font-weight: 700;
    font-size: var(--fs-md);
    color: #fff;
  }
  .app-sub {
    font-size: var(--fs-sm);
    color: var(--c-sidebar-muted);
  }
  .gruppe {
    font-size: var(--fs-xs);
    letter-spacing: 0.9px;
    color: var(--c-sidebar-muted);
    font-weight: 600;
    padding: var(--sp-4) var(--sp-3) var(--sp-2);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .punkt {
    display: flex;
    align-items: center;
    gap: var(--sp-3);
    padding: 7px var(--sp-3);
    border-radius: var(--r-md);
    color: var(--c-sidebar-text);
    text-decoration: none;
  }
  .punkt:hover {
    background: var(--c-sidebar-hover);
  }
  .punkt:focus-visible {
    outline-color: var(--c-focus-on-dark);
  }
  .punkt.aktiv {
    background: var(--c-sidebar-active);
    color: #fff;
    font-weight: 600;
  }
  .projekt.offen .projekt-kopf {
    color: #fff;
    font-weight: 600;
  }
  .p-nr {
    font-variant-numeric: tabular-nums;
  }
  .p-bez {
    color: var(--c-sidebar-muted);
    font-weight: 400;
  }
  .unterliste {
    margin: 2px 0 var(--sp-2) 18px;
    padding-left: var(--sp-2);
    border-left: 1px solid rgba(255, 255, 255, 0.12);
  }
  .punkt.unter {
    padding-top: 5px;
    padding-bottom: 5px;
  }
  .unten {
    margin-top: auto;
    padding-top: var(--sp-4);
  }
  .t {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .badge.alarm {
    background: #f2b8b5;
    color: #5c0f0a;
    font-weight: 700;
  }
  .badge {
    background: var(--c-sidebar-active);
    color: var(--c-sidebar-text);
    font-size: var(--fs-xs);
    padding: 1px 7px;
    border-radius: 999px;
    font-variant-numeric: tabular-nums;
  }
  .aktiv .badge {
    background: rgba(255, 255, 255, 0.18);
    color: #fff;
  }
  .geplant {
    color: var(--c-sidebar-muted);
  }
  .pille-geplant-nav {
    font-size: 10px;
    font-style: italic;
    border: 1px solid var(--c-sidebar-muted);
    border-radius: 999px;
    padding: 0 6px;
  }
  .fuss {
    padding: var(--sp-4) var(--sp-3);
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    font-size: var(--fs-sm);
  }
  .status {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
    color: #fff;
  }
  .punktstatus {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #4caf6a;
  }
  .punktstatus.speichert {
    background: #f0b429;
  }
  .quelle {
    color: var(--c-sidebar-muted);
    margin-top: 2px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
