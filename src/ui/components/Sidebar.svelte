<script lang="ts">
  // Seitenleiste im Stil 3D-Druck-Cockpit: Gruppen in Versalien, Zähler-Badges, Fusszeile mit Status.
  import Icon from './Icon.svelte';
  import { app, routeZuHash, type Route } from '../app.svelte';
  import { vorMinuten } from '../format';

  const pd = $derived(app.aktivesProjekt);
  const r = $derived(app.route);

  interface Punkt {
    text: string;
    icon: string;
    route: Route | null;
    badge?: number;
    aktiv: boolean;
    hinweis?: string;
  }

  const projektPunkte = $derived.by((): Punkt[] => {
    const o = pd?.ordner;
    const ansicht = r.seite === 'projekt' ? r.ansicht : null;
    return [
      { text: 'Übersicht', icon: 'grid', route: { seite: 'uebersicht' }, aktiv: r.seite === 'uebersicht', badge: app.stand?.projekte.length },
      { text: 'Cockpit', icon: 'gauge', route: o ? { seite: 'projekt', ordner: o, ansicht: 'cockpit' } : null, aktiv: ansicht === 'cockpit', hinweis: 'Projekt wählen' },
      { text: 'Strukturbaum', icon: 'tree', route: o ? { seite: 'projekt', ordner: o, ansicht: 'baum' } : null, aktiv: ansicht === 'baum', hinweis: 'Projekt wählen' },
      { text: 'Belege', icon: 'doc', route: o ? { seite: 'projekt', ordner: o, ansicht: 'belege' } : null, aktiv: ansicht === 'belege', badge: pd?.belege.belege.length, hinweis: 'Projekt wählen' },
      { text: 'Personalkosten', icon: 'clock', route: o ? { seite: 'projekt', ordner: o, ansicht: 'personal' } : null, aktiv: ansicht === 'personal', badge: pd?.personal.buchungen.length, hinweis: 'Projekt wählen' },
      { text: 'Protokoll', icon: 'shield', route: o ? { seite: 'projekt', ordner: o, ansicht: 'protokoll' } : null, aktiv: ansicht === 'protokoll', hinweis: 'Projekt wählen' },
    ];
  });

  const verwaltung = $derived<Punkt[]>([
    { text: 'Personen', icon: 'users', route: { seite: 'personen' }, aktiv: r.seite === 'personen', badge: app.stand?.personen.personen.length },
    { text: 'Lieferanten', icon: 'truck', route: { seite: 'lieferanten' }, aktiv: r.seite === 'lieferanten', badge: app.stand?.lieferanten.lieferanten.length },
    { text: 'Vorlagen', icon: 'copy', route: { seite: 'vorlagen' }, aktiv: r.seite === 'vorlagen', badge: app.stand?.vorlagen.length },
    { text: 'Einstellungen', icon: 'gear', route: { seite: 'einstellungen' }, aktiv: r.seite === 'einstellungen' },
    { text: 'Kurzanleitung', icon: 'help', route: { seite: 'hilfe' }, aktiv: r.seite === 'hilfe' },
  ]);

  const geplant = [
    { text: 'Termine', icon: 'calendar' },
    { text: 'Aufgaben/Pendenzen', icon: 'list' },
    { text: 'Dokumente', icon: 'folder' },
    { text: 'Risiken', icon: 'shield' },
  ];
</script>

{#snippet punkt(p: Punkt)}
  <li>
    {#if p.route}
      <a href={routeZuHash(p.route)} class="punkt" class:aktiv={p.aktiv} aria-current={p.aktiv ? 'page' : undefined}>
        <Icon name={p.icon} />
        <span class="t">{p.text}</span>
        {#if p.badge !== undefined}<span class="badge">{p.badge}</span>{/if}
      </a>
    {:else}
      <span class="punkt inaktiv" title={p.hinweis} aria-disabled="true">
        <Icon name={p.icon} />
        <span class="t">{p.text}</span>
      </span>
    {/if}
  </li>
{/snippet}

<nav class="leiste" aria-label="Hauptnavigation">
  <div class="app">
    <div class="app-titel">Projekt-Cockpit</div>
    <div class="app-sub">{pd ? `${pd.projekt.projektNr} · Budget · Belege` : 'Budget · Kosten · Belege'}</div>
  </div>

  <div class="gruppe">PROJEKT</div>
  <ul>{#each projektPunkte as p (p.text)}{@render punkt(p)}{/each}</ul>

  <div class="gruppe">VERWALTUNG</div>
  <ul>{#each verwaltung as p (p.text)}{@render punkt(p)}{/each}</ul>

  <div class="gruppe">GEPLANT</div>
  <ul>
    {#each geplant as g (g.text)}
      <li>
        <a href={`#/geplant/${encodeURIComponent(g.text)}`} class="punkt geplant" class:aktiv={r.seite === 'geplant' && r.modul === g.text}>
          <Icon name={g.icon} />
          <span class="t">{g.text}</span>
          <span class="pille-geplant-nav">geplant</span>
        </a>
      </li>
    {/each}
  </ul>

  <div class="fuss" aria-live="polite">
    <div class="status">
      <span class="punktstatus" class:speichert={app.speichertGerade}></span>
      {app.speichertGerade ? 'speichert …' : vorMinuten(app.zuletztGespeichert, app.jetzt)}
    </div>
    <div class="quelle" title="Lokaler Datenordner">Daten: {app.ordnerName || '–'}</div>
  </div>
</nav>

<style>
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
  .punkt.inaktiv {
    color: var(--c-sidebar-muted);
    cursor: default;
  }
  .punkt.inaktiv:hover {
    background: none;
  }
  .t {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
    margin-top: auto;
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
