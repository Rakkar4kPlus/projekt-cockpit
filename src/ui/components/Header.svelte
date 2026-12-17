<script lang="ts">
  // Kopfzeile: Home + aktuelles Projekt (nur Anzeige, Auswahl in der Seitenleiste – K2) links, Suche + Kürzel rechts.
  import Icon from './Icon.svelte';
  import { app, type Route } from '../app.svelte';
  import { formatBetrag } from '../format';

  interface Treffer {
    art: string;
    text: string;
    zusatz: string;
    route: Route;
  }

  let suche = $state('');
  let offen = $state(false);
  let aktiv = $state(0);

  const projekt = $derived(app.aktivesProjekt);
  const kuerzel = $derived((app.config?.benutzerKuerzel || '').toUpperCase().slice(0, 3) || '–');

  const treffer = $derived.by((): Treffer[] => {
    const q = suche.trim().toLowerCase();
    if (q.length < 2 || !app.stand) return [];
    const out: Treffer[] = [];
    const lief = new Map(app.stand.lieferanten.lieferanten.map((l) => [l.id, l.name]));
    for (const pd of app.stand.projekte) {
      const p = pd.projekt;
      if (`${p.projektNr} ${p.bezeichnung}`.toLowerCase().includes(q))
        out.push({ art: 'Projekt', text: p.projektNr, zusatz: p.bezeichnung, route: { seite: 'projekt', ordner: pd.ordner, ansicht: 'cockpit' } });
      for (const e of p.elemente)
        if (e.parentId !== null && `${e.nummer} ${e.bezeichnung}`.toLowerCase().includes(q))
          out.push({ art: 'Element', text: e.nummer, zusatz: e.bezeichnung, route: { seite: 'projekt', ordner: pd.ordner, ansicht: 'baum', element: e.id } });
      for (const b of pd.belege.belege) {
        const ln = lief.get(b.lieferantId) ?? '';
        if (`${b.belegNr} ${ln}`.toLowerCase().includes(q))
          out.push({
            art: 'Beleg',
            text: `${b.belegNr} · ${ln}`,
            zusatz: `${p.projektNr} · ${formatBetrag(b.nettoRp)} ${b.waehrung}`,
            route: { seite: 'projekt', ordner: pd.ordner, ansicht: 'belege', beleg: b.id },
          });
      }
      for (const a of pd.planung.aufgaben)
        if (a.art !== 'phase' && `${a.nr} ${a.titel} ${a.quelle ?? ''}`.toLowerCase().includes(q))
          out.push({
            art: 'Aufgabe',
            text: `${a.nr} · ${a.titel}`,
            zusatz: p.projektNr,
            route: { seite: 'projekt', ordner: pd.ordner, ansicht: 'planung', planTab: 'aufgaben', aufgabe: a.id },
          });
    }
    for (const l of app.stand.lieferanten.lieferanten)
      if (l.name.toLowerCase().includes(q)) out.push({ art: 'Lieferant', text: l.name, zusatz: l.uid ?? '', route: { seite: 'lieferanten' } });
    return out.slice(0, 12);
  });

  function waehle(t: Treffer) {
    app.gehe(t.route);
    suche = '';
    offen = false;
  }

  function taste(e: KeyboardEvent) {
    if (!treffer.length) return;
    if (e.key === 'ArrowDown') {
      aktiv = (aktiv + 1) % treffer.length;
      e.preventDefault();
    } else if (e.key === 'ArrowUp') {
      aktiv = (aktiv - 1 + treffer.length) % treffer.length;
      e.preventDefault();
    } else if (e.key === 'Enter') {
      const t = treffer[aktiv];
      if (t) waehle(t);
    } else if (e.key === 'Escape') {
      offen = false;
    }
  }

</script>

<header class="kopf">
  <div class="links">
    <button class="home" onclick={() => app.gehe({ seite: 'uebersicht' })} aria-label="Projekte (Übersicht)">
      <Icon name="home" size={20} />
    </button>
    {#if projekt}<span class="aktuell" title={projekt.projekt.bezeichnung}>{projekt.projekt.projektNr} · {projekt.projekt.bezeichnung}</span>{/if}
  </div>
  <div></div>
  <div class="rechts">
    <div class="suche" role="combobox" aria-expanded={offen && treffer.length > 0} aria-haspopup="listbox" aria-controls="suchtreffer">
      <Icon name="search" />
      <input
        type="search"
        placeholder="Projekt, Beleg-Nr., Lieferant, Element, Aufgabe …"
        aria-label="Globale Suche"
        aria-autocomplete="list"
        bind:value={suche}
        onfocus={() => (offen = true)}
        oninput={() => {
          offen = true;
          aktiv = 0;
        }}
        onblur={() => setTimeout(() => (offen = false), 150)}
        onkeydown={taste}
      />
      {#if offen && suche.trim().length >= 2}
        <ul class="treffer" id="suchtreffer" role="listbox">
          {#each treffer as t, i (i)}
            <li role="option" aria-selected={i === aktiv}>
              <button class:aktiv={i === aktiv} onmousedown={() => waehle(t)}>
                <span class="art">{t.art}</span>
                <span class="text">{t.text}</span>
                <span class="zusatz">{t.zusatz}</span>
              </button>
            </li>
          {:else}
            <li class="leer">Keine Treffer</li>
          {/each}
        </ul>
      {/if}
    </div>
    <button class="kuerzel" title="Benutzerkürzel (Einstellungen)" onclick={() => app.gehe({ seite: 'einstellungen' })}>{kuerzel}</button>
  </div>
</header>

<style>
  .kopf {
    grid-area: kopf;
    height: var(--h-header);
    background: var(--c-header);
    color: #fff;
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    padding: 0 var(--sp-4);
    gap: var(--sp-4);
  }
  .links,
  .rechts {
    display: flex;
    align-items: center;
    gap: var(--sp-3);
    min-width: 0;
  }
  .rechts {
    justify-content: flex-end;
  }
  .home {
    background: none;
    border: 0;
    color: #fff;
    padding: 6px;
    border-radius: var(--r-md);
    cursor: pointer;
    display: flex;
  }
  .home:hover {
    background: rgba(255, 255, 255, 0.12);
  }
  .home:focus-visible,
  .kuerzel:focus-visible {
    outline-color: var(--c-focus-on-dark);
  }
  .aktuell {
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 480px;
  }
  .suche {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--sp-2);
    background: #fff;
    color: var(--c-text-muted);
    border-radius: var(--r-md);
    padding: 0 var(--sp-2);
    width: min(360px, 30vw);
  }
  .suche input {
    border: 0;
    height: 32px;
    flex: 1;
    padding: 0;
  }
  .suche input:focus-visible {
    outline: none;
  }
  .suche:focus-within {
    outline: 2px solid var(--c-focus-on-dark);
    outline-offset: 2px;
  }
  .treffer {
    position: absolute;
    top: 38px;
    right: 0;
    width: 460px;
    max-height: 420px;
    overflow: auto;
    background: #fff;
    color: var(--c-text);
    list-style: none;
    margin: 0;
    padding: var(--sp-1);
    border: 1px solid var(--c-border);
    border-radius: var(--r-lg);
    box-shadow: var(--shadow-float);
    z-index: 50;
  }
  .treffer button {
    width: 100%;
    display: grid;
    grid-template-columns: 70px 1fr;
    gap: 0 var(--sp-2);
    text-align: left;
    background: none;
    border: 0;
    padding: var(--sp-2);
    border-radius: var(--r-md);
    cursor: pointer;
    font: inherit;
  }
  .treffer button.aktiv,
  .treffer button:hover {
    background: var(--c-primary-soft);
  }
  .art {
    grid-row: span 2;
    font-size: var(--fs-xs);
    color: var(--c-text-muted);
    text-transform: uppercase;
    letter-spacing: 0.5px;
    padding-top: 2px;
  }
  .text {
    font-weight: 600;
  }
  .zusatz {
    font-size: var(--fs-sm);
    color: var(--c-text-muted);
  }
  .leer {
    padding: var(--sp-3);
    color: var(--c-text-muted);
  }
  .kuerzel {
    width: 34px;
    height: 34px;
    border-radius: 50%;
    background: #1e7b3a;
    color: #fff;
    border: 2px solid rgba(255, 255, 255, 0.85);
    font-weight: 700;
    font-size: var(--fs-sm);
    cursor: pointer;
  }
</style>
