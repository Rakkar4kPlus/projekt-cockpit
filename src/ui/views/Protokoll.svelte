<script lang="ts">
  import { dokumentName } from '../../domain/dokumente';
  // Änderungsprotokoll (nur lesen): Projekt-Protokoll und globales Stammdaten-Protokoll (H1). Neueste zuerst.
  import { projektPfad } from '../navigation';
  import Seitenkopf from '../components/Seitenkopf.svelte';
  import Icon from '../components/Icon.svelte';
  import { SEITE } from '../format';
  import { app, routeZuHash } from '../app.svelte';
  import type { ProjektDaten } from '../../storage/repository';
  import type { ProtokollEintrag, ProtokollObjekt } from '../../domain/types';

  let { pd }: { pd: ProjektDaten } = $props();
  const pp = $derived({ ordner: pd.ordner, projektNr: pd.projekt.projektNr });

  type Quelle = 'projekt' | 'stamm';
  let quelle = $state<Quelle>('projekt');
  let eintraege = $state<ProtokollEintrag[]>([]);
  let laedt = $state(true);
  let fehler = $state('');
  let objekt = $state<'' | ProtokollObjekt>('');
  let suche = $state('');

  const OBJEKT_TEXT: Record<ProtokollObjekt, string> = {
    beleg: 'Beleg',
    element: 'Element',
    budget: 'Budget',
    projekt: 'Projekt',
    personalkosten: 'Personalkosten',
    person: 'Person',
    lieferant: 'Lieferant',
    aufgabe: 'Aufgabe',
    system: 'System',
    dokument: 'Dokument',
    abweichung: 'Abweichung',
    risiko: 'Risiko',
    sitzung: 'Sitzung',
    punch: 'Punchpunkt',
  };
  const AKTION_TEXT: Record<string, string> = {
    erstellt: 'erstellt',
    geaendert: 'geändert',
    geloescht: 'gelöscht',
    verschoben: 'verschoben',
    'budget-geaendert': 'Budget geändert',
    'budget-nachtrag': 'Nachtrag',
  };

  // Neu laden bei Quellenwechsel und nach jedem Speichern
  $effect(() => {
    const q = quelle;
    void app.zuletztGespeichert;
    void pd;
    laden(q);
  });

  async function laden(q: Quelle) {
    if (!app.repo) return;
    laedt = true;
    fehler = '';
    try {
      const p = q === 'projekt' ? await app.repo.ladeProtokoll(pd.ordner) : await app.repo.ladeStammProtokoll();
      if (q === quelle) eintraege = [...p.eintraege].reverse();
    } catch (e) {
      fehler = `Protokoll konnte nicht gelesen werden: ${(e as Error).message}`;
      eintraege = [];
    }
    laedt = false;
  }

  /** Lesbare Bezeichnung des Objekts (aktueller Stand; gelöschte Objekte zeigen die ID). */
  /** QA D2 B10: Stand eines gelöschten Objekts – aus diesem Eintrag oder einem anderen Eintrag desselben Objekts mit «nr». */
  function altStand(e: ProtokollEintrag): Record<string, unknown> | undefined {
    const hatNr = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && typeof (x as { nr?: unknown }).nr === 'string';
    if (hatNr(e.alt)) return e.alt;
    if (hatNr(e.neu)) return e.neu;
    for (const x of eintraege) if (x.objektId === e.objektId && x.objekt === e.objekt && (hatNr(x.alt) || hatNr(x.neu))) return hatNr(x.alt) ? x.alt : (x.neu as Record<string, unknown>);
    return undefined;
  }

  function objektName(e: ProtokollEintrag): { text: string; href?: string } {
    switch (e.objekt) {
      case 'beleg': {
        const b = pd.belege.belege.find((x) => x.id === e.objektId);
        return b ? { text: b.belegNr, href: routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'belege', beleg: b.id }) } : { text: e.objektId };
      }
      case 'element':
      case 'budget': {
        const el = pd.projekt.elemente.find((x) => x.id === e.objektId);
        return el ? { text: `${el.nummer} ${el.bezeichnung}`, href: routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'baum', element: el.id }) } : { text: e.objektId };
      }
      case 'person': {
        const p = app.stand?.personen.personen.find((x) => x.id === e.objektId);
        return p ? { text: `${p.kuerzel} · ${p.name}`, href: routeZuHash({ seite: 'personen', person: p.id }) } : { text: e.objektId };
      }
      case 'lieferant': {
        const l = app.stand?.lieferanten.lieferanten.find((x) => x.id === e.objektId);
        return { text: l?.name ?? e.objektId };
      }
      case 'aufgabe': {
        const a = pd.planung.aufgaben.find((x) => x.id === e.objektId);
        if (a) return { text: `${a.nr} ${a.titel}`, href: routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'planung', planTab: 'aufgaben', aufgabe: a.id }) };
        const alt = (e.alt ?? e.neu) as { nr?: string; titel?: string } | undefined;
        return { text: alt?.nr ? `${alt.nr} ${alt.titel ?? ''}` : e.objektId };
      }
      case 'system': {
        const s = pd.cq.systeme.find((x) => x.id === e.objektId);
        if (s) return { text: `${s.nr} ${s.name}`, href: routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'dokumente', dokTab: 'systeme', auswahl: s.id }) };
        const alt = altStand(e) as { nr?: string; name?: string } | undefined;
        return { text: alt?.nr ? `${alt.nr} ${alt.name ?? ''}` : e.objektId };
      }
      case 'dokument': {
        const d = pd.cq.dokumente.find((x) => x.id === e.objektId);
        const v = app.dokVorlageFuer(pd);
        if (d) return { text: dokumentName(d, v, pd.cq.systeme), href: routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'dokumente', dokTab: 'liste', auswahl: d.id }) };
        const alt = altStand(e) as { nr?: string; typ?: string } | undefined;
        return { text: alt?.nr || alt?.typ || e.objektId };
      }
      case 'abweichung': {
        const a = pd.cq.abweichungen.find((x) => x.id === e.objektId);
        if (a) return { text: `${a.nr} ${a.titel}`, href: routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'dokumente', dokTab: 'abweichungen', auswahl: a.id }) };
        const alt = altStand(e) as { nr?: string; titel?: string } | undefined;
        return { text: alt?.nr ? `${alt.nr} ${alt.titel ?? ''}` : e.objektId };
      }
      case 'punch': {
        const x = pd.cq.punch.find((y) => y.id === e.objektId);
        if (x) return { text: `${x.nr} ${x.titel}`, href: routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'dokumente', dokTab: 'punchliste', auswahl: x.id }) };
        const alt = altStand(e) as { nr?: string; titel?: string } | undefined;
        return { text: alt?.nr ? `${alt.nr} ${alt.titel ?? ''}` : e.objektId };
      }
      case 'risiko': {
        const r = pd.risiken.risiken.find((x) => x.id === e.objektId);
        if (r) return { text: `${r.nr} ${r.titel}`, href: routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'risiken', risTab: 'register', auswahl: r.id }) };
        const alt = altStand(e) as { nr?: string; titel?: string } | undefined;
        return { text: alt?.nr ? `${alt.nr} ${alt.titel ?? ''}` : e.objektId };
      }
      case 'sitzung': {
        const z = pd.sitzungen.sitzungen.find((x) => x.id === e.objektId);
        if (z) return { text: `${z.nr} ${z.titel ?? ''}`.trim(), href: routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'sitzungen', auswahl: z.id }) };
        const alt = altStand(e) as { nr?: string; titel?: string } | undefined;
        return { text: alt?.nr ? `${alt.nr} ${alt.titel ?? ''}`.trim() : e.objektId };
      }
      default:
        return { text: e.objektId };
    }
  }

  const kurz = (v: unknown) => {
    const t = v === undefined ? '–' : typeof v === 'string' ? v : JSON.stringify(v);
    return t.length > 120 ? `${t.slice(0, 117)}…` : t;
  };

  /** Feldweise Änderungen (alt → neu) für die Detailanzeige. */
  function felder(e: ProtokollEintrag): { feld: string; alt: string; neu: string }[] {
    const a = (e.alt && typeof e.alt === 'object' ? e.alt : {}) as Record<string, unknown>;
    const n = (e.neu && typeof e.neu === 'object' ? e.neu : {}) as Record<string, unknown>;
    if (typeof e.alt !== 'object' && typeof e.neu !== 'object') return e.alt === undefined && e.neu === undefined ? [] : [{ feld: 'Wert', alt: kurz(e.alt), neu: kurz(e.neu) }];
    return [...new Set([...Object.keys(a), ...Object.keys(n)])].map((f) => ({ feld: f, alt: kurz(a[f]), neu: kurz(n[f]) }));
  }

  const zeit = (ts: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(ts);
    return m ? `${m[3]}.${m[2]}.${m[1]} ${m[4]}:${m[5]}` : ts;
  };

  let limit = $state(SEITE);
  const gefiltert = $derived.by(() => {
    const q = suche.trim().toLowerCase();
    return eintraege.filter((e) => {
      if (objekt && e.objekt !== objekt) return false;
      if (!q) return true;
      return `${objektName(e).text} ${e.objektId} ${e.aktion} ${e.benutzer} ${JSON.stringify(e.alt ?? '')} ${JSON.stringify(e.neu ?? '')} ${(e.bestaetigteWarnungen ?? []).join(' ')}`.toLowerCase().includes(q);
    });
  });
  const objekteVorhanden = $derived([...new Set(eintraege.map((e) => e.objekt))]);
</script>

<Seitenkopf pfad={projektPfad(pp)} titel="Änderungen" testdaten={pd.projekt.testdaten}>
  {#snippet aktionen()}
    <button class="btn" onclick={() => app.exportieren(pd, quelle === 'projekt' ? 'protokoll' : 'stammprotokoll', 'csv')}><Icon name="download" /> CSV</button>
    <button class="btn" onclick={() => app.exportieren(pd, quelle === 'projekt' ? 'protokoll' : 'stammprotokoll', 'xlsx')}><Icon name="download" /> Excel</button>
  {/snippet}
</Seitenkopf>

<div class="karte">
  <div class="karte-kopf leiste">
    <div class="tabs" role="radiogroup" aria-label="Protokoll">
      <label class:aktiv={quelle === 'projekt'}><input type="radio" bind:group={quelle} value="projekt" /> Projekt {pd.projekt.projektNr}</label>
      <label class:aktiv={quelle === 'stamm'}><input type="radio" bind:group={quelle} value="stamm" /> Stammdaten (Personen, Lieferanten)</label>
    </div>
    <div class="filter">
      <label class="sr-only" for="pr-objekt">Objekt</label>
      <select id="pr-objekt" bind:value={objekt}>
        <option value="">Alle Objekte</option>
        {#each objekteVorhanden as o (o)}<option value={o}>{OBJEKT_TEXT[o]}</option>{/each}
      </select>
      <label class="sr-only" for="pr-suche">Suche in den Änderungen</label>
      <input id="pr-suche" type="search" placeholder="Suche (Nummer, Feld, Wert …)" bind:value={suche} />
    </div>
  </div>

  {#if fehler}
    <p class="karte-inhalt fehlertext" role="alert">{fehler}</p>
  {:else if laedt && !eintraege.length}
    <p class="karte-inhalt muted">Protokoll wird gelesen …</p>
  {:else if !gefiltert.length}
    <p class="karte-inhalt muted">{eintraege.length ? 'Keine Einträge zum Filter.' : 'Noch keine Einträge.'}</p>
  {:else}
    <p class="hinweis anzahl" aria-live="polite">{gefiltert.length} von {eintraege.length} Einträgen · neueste zuerst · nur lesen</p>
    <table class="daten">
      <thead><tr><th>Zeitpunkt</th><th>Objekt</th><th>Bezeichnung</th><th>Aktion</th><th>Änderungen</th></tr></thead>
      <tbody>
        {#each gefiltert.slice(0, limit) as e, i (`${e.ts}|${e.objektId}|${i}`)}
          {@const on = objektName(e)}
          {@const f = felder(e)}
          <tr>
            <td class="num zeit">{zeit(e.ts)}</td>
            <td>{OBJEKT_TEXT[e.objekt] ?? e.objekt}</td>
            <td>{#if on.href}<a href={on.href}>{on.text}</a>{:else}{on.text}{/if}</td>
            <td>{AKTION_TEXT[e.aktion] ?? e.aktion}</td>
            <td class="aend">
              {#if e.bestaetigteWarnungen?.length}
                <div class="warn"><Icon name="alert" size={14} /> bestätigt: {e.bestaetigteWarnungen.join(' · ')}</div>
              {/if}
              {#if f.length === 0}
                <span class="muted">–</span>
              {:else if e.aktion === 'geaendert' || e.aktion === 'budget-geaendert' || e.aktion === 'verschoben'}
                <ul class="felder">
                  {#each f.slice(0, 6) as x (x.feld)}<li><span class="feld">{x.feld}</span> <span class="alt">{x.alt}</span> → <span>{x.neu}</span></li>{/each}
                  {#if f.length > 6}<li class="muted">… {f.length - 6} weitere Felder (siehe Export)</li>{/if}
                </ul>
              {:else}
                <details>
                  <summary>{f.length} Feld{f.length === 1 ? '' : 'er'}</summary>
                  <ul class="felder">
                    {#each f as x (x.feld)}<li><span class="feld">{x.feld}</span> {e.aktion === 'geloescht' ? x.alt : x.neu}</li>{/each}
                  </ul>
                </details>
              {/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if gefiltert.length > limit}
      <div class="mehr">
        <span class="hinweis">{limit} von {gefiltert.length} angezeigt</span>
        <button class="btn btn-sm" onclick={() => (limit += SEITE)}>Weitere {Math.min(SEITE, gefiltert.length - limit)} anzeigen</button>
        <button class="btn btn-sm" onclick={() => (limit = gefiltert.length)}>Alle anzeigen</button>
      </div>
    {/if}
  {/if}
</div>

<style>
  .mehr {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
    padding: var(--sp-3);
  }

  .leiste {
    flex-wrap: wrap;
  }
  .tabs {
    display: flex;
    gap: var(--sp-1);
    background: var(--c-surface-sunken);
    border-radius: var(--r-md);
    padding: 3px;
  }
  .tabs label {
    padding: 4px var(--sp-3);
    border-radius: var(--r-sm);
    cursor: pointer;
    font-size: var(--fs-table);
  }
  .tabs label.aktiv {
    background: var(--c-surface);
    font-weight: 600;
    box-shadow: 0 1px 2px rgba(26, 36, 51, 0.12);
  }
  .tabs input {
    position: absolute;
    opacity: 0;
    width: 1px;
    height: 1px;
  }
  .tabs label:has(input:focus-visible) {
    outline: 2px solid var(--c-focus);
  }
  .filter {
    display: flex;
    gap: var(--sp-2);
  }
  .filter input {
    width: 260px;
  }
  .anzahl {
    padding: var(--sp-2) var(--sp-4) 0;
    margin: 0 0 var(--sp-2);
  }
  td {
    vertical-align: top;
    padding-top: 7px !important;
    padding-bottom: 7px !important;
    height: auto !important;
  }
  .zeit {
    white-space: nowrap;
    text-align: left;
  }
  .aend {
    font-size: var(--fs-sm);
    max-width: 640px;
  }
  .felder {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    word-break: break-word;
  }
  .feld {
    font-family: var(--mono);
    color: var(--c-text-muted);
  }
  .alt {
    text-decoration: line-through;
    color: var(--c-text-muted);
  }
  .warn {
    color: var(--c-warn-text);
    display: flex;
    align-items: center;
    gap: 4px;
    margin-bottom: 2px;
  }
  summary {
    cursor: pointer;
    color: var(--c-primary);
  }
</style>
