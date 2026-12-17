<script lang="ts">
  // Modul 3 «Dokumente»: Register Matrix | Liste | Abweichungen | Systeme, Detail-Panel rechts (06-dokumente.md §7).
  import Seitenkopf from '../components/Seitenkopf.svelte';
  import Icon from '../components/Icon.svelte';
  import DokMatrix from './DokMatrix.svelte';
  import DokListe from './DokListe.svelte';
  import DokSysteme from './DokSysteme.svelte';
  import DokAbweichungen from './DokAbweichungen.svelte';
  import DokPunch from './DokPunch.svelte';
  import PunchPanel from '../components/PunchPanel.svelte';
  import AbweichungPanel from '../components/AbweichungPanel.svelte';
  import DokumentPanel from '../components/DokumentPanel.svelte';
  import SystemPanel from '../components/SystemPanel.svelte';
  import { app, routeZuHash, type Route } from '../app.svelte';
  import { projektPfad } from '../navigation';
  import type { ProjektDaten } from '../../storage/repository';
  import type { DokTab } from '../routen';
  import { heuteIso } from '../../domain/money';
  import { ablaufVon, dokVerzugTage, istErledigt } from '../../domain/dokumente';
  import { punchZaehler } from '../../domain/punch';

  let { pd, tab, auswahl, system, typ, dok }: { pd: ProjektDaten; tab?: DokTab; auswahl?: string; system?: string; typ?: string; dok?: string } = $props();

  const aktiv = $derived<DokTab>(tab ?? 'matrix');
  const pp = $derived({ ordner: pd.ordner, projektNr: pd.projekt.projektNr });
  const heute = $derived(heuteIso(app.jetzt));
  const vorlage = $derived(app.dokVorlageFuer(pd));

  const zaehler = $derived.by(() => {
    let offen = 0;
    let verzug = 0;
    for (const d of pd.cq.dokumente) {
      const ab = ablaufVon(vorlage, d);
      if (!istErledigt(d.status, ab)) offen++;
      if (dokVerzugTage(d, ab, pd.planung.aufgaben, heute) > 0) verzug++;
    }
    const abw = pd.cq.abweichungen.filter((a) => a.status !== 'geschlossen').length;
    const pz = punchZaehler(pd.cq.punch, heute);
    return { total: pd.cq.dokumente.length, offen, verzug, abw, punch: pz.offen, punchVerzug: pz.ueberfaellig };
  });

  function route(t: DokTab, a?: string, vorbelegung?: { system?: string; typ?: string; dok?: string }): Route {
    return { seite: 'projekt', ordner: pd.ordner, ansicht: 'dokumente', dokTab: t, ...(a ? { auswahl: a } : {}), ...(a === 'neu' ? vorbelegung : {}) };
  }
  function darfWechseln(): boolean {
    return !app.dokUngespeichert || confirm('Ungespeicherte Änderungen verwerfen?');
  }
  /** QA D2 B4: Element, das das Panel geöffnet hat – bekommt beim Schliessen den Fokus zurück */
  let zurueck: HTMLElement | null = null;
  function merkeFokus() {
    const el = document.activeElement;
    if (el instanceof HTMLElement && !el.closest('aside.panel')) zurueck = el;
  }
  function oeffne(id: string | null, t: DokTab = aktiv) {
    if (id === auswahl && t === aktiv) return;
    if (!darfWechseln()) return;
    app.dokUngespeichert = false;
    merkeFokus();
    const r = route(t, id ?? undefined);
    if (auswahl && id && t === aktiv) app.ersetze(r);
    else app.gehe(r);
  }
  function neu(vorbelegung: { system?: string; typ?: string } = {}, t: DokTab = aktiv === 'systeme' || aktiv === 'abweichungen' || aktiv === 'punchliste' ? 'liste' : aktiv) {
    if (!darfWechseln()) return;
    app.dokUngespeichert = false;
    merkeFokus();
    app.gehe(route(t, 'neu', vorbelegung));
  }
  function neueAbweichung(dokumentId?: string) {
    if (!darfWechseln()) return;
    app.dokUngespeichert = false;
    merkeFokus();
    app.gehe(route('abweichungen', 'neu', dokumentId ? { dok: dokumentId } : {}));
  }
  function neuerPunch() {
    if (!darfWechseln()) return;
    app.dokUngespeichert = false;
    merkeFokus();
    app.gehe(route('punchliste', 'neu'));
  }
  function neuesSystem() {
    if (!darfWechseln()) return;
    app.dokUngespeichert = false;
    app.gehe(route('systeme', 'neu'));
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

  // QA D2 B6: Links ausserhalb der Register (Seitenleiste, Protokoll-Link …) fragen bei ungespeicherten Änderungen nach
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

  const tabs: { id: DokTab; text: string }[] = [
    { id: 'matrix', text: 'Matrix' },
    { id: 'liste', text: 'Liste' },
    { id: 'abweichungen', text: 'Abweichungen' },
    { id: 'punchliste', text: 'Punchliste' },
    { id: 'systeme', text: 'Systeme' },
  ];
</script>

<svelte:window onclickcapture={linkKlick} />

<Seitenkopf pfad={projektPfad(pp)} titel="Dokumente" testdaten={pd.projekt.testdaten}>
  {#snippet aktionen()}
    <button class="btn" onclick={neuesSystem}><Icon name="plus" /> System</button>
    <button class="btn" onclick={neuerPunch}><Icon name="plus" /> Punchpunkt</button>
    <button class="btn" onclick={() => neueAbweichung()} disabled={!pd.cq.dokumente.length} title={pd.cq.dokumente.length ? undefined : 'Zuerst ein Dokument anlegen'}><Icon name="plus" /> Abweichung</button>
    <button class="btn btn-primary" onclick={() => neu()}><Icon name="plus" /> Dokument</button>
  {/snippet}
</Seitenkopf>

<div class="dokkopf">
  <nav class="register" aria-label="Dokumente">
    {#each tabs as t (t.id)}
      <a href={routeZuHash(route(t.id))} onclick={(e) => { if (!darfWechseln()) e.preventDefault(); else app.dokUngespeichert = false; }} class:aktiv={t.id === aktiv} aria-current={t.id === aktiv ? 'page' : undefined}>
        {t.text}{#if t.id === 'liste'}<span class="anz">{zaehler.total}</span>{:else if t.id === 'abweichungen'}<span class="anz">{zaehler.abw}<span class="sr-only"> offen</span></span>{:else if t.id === 'punchliste'}<span class="anz">{zaehler.punch}<span class="sr-only"> offen</span></span>{:else if t.id === 'systeme'}<span class="anz">{pd.cq.systeme.length}</span>{/if}
      </a>
    {/each}
  </nav>
  <div class="zaehler" aria-label="Kennzahlen Dokumente">
    <span class="z"><strong>{zaehler.offen}</strong>&nbsp;Dokumente offen</span>
    {#if zaehler.verzug}<span class="z rot"><Icon name="alert" size={13} /> {zaehler.verzug} Dokument{zaehler.verzug === 1 ? '' : 'e'} überfällig</span>{/if}
    {#if zaehler.abw}<span class="z gelb"><Icon name="alert" size={13} /> {zaehler.abw} offene Abweichung{zaehler.abw === 1 ? '' : 'en'}</span>{/if}
    {#if zaehler.punchVerzug}<span class="z gelb"><Icon name="alert" size={13} /> {zaehler.punchVerzug} Punchpunkt{zaehler.punchVerzug === 1 ? '' : 'e'} überfällig</span>{/if}
    <span class="z muted">Vorlage: {vorlage.bezeichnung}</span>
  </div>
</div>

{#if pd.cqFehler}
  <div class="banner banner-fehler" role="alert">
    <Icon name="alert" />
    <div><strong>dokumente.json ist fehlerhaft – Dokumente sind nur lesbar.</strong> {pd.cqFehler}. Datei im Datenordner korrigieren (oder aus .backup/ wiederherstellen) und neu laden. Kosten und Planung sind davon nicht betroffen.</div>
  </div>
{/if}

<div class="flaeche" class:mit-panel={!!auswahl}>
  <div class="haupt">
    {#if aktiv === 'matrix'}
      {#key pd.ordner}<DokMatrix {pd} gewaehlt={auswahl} onoeffne={(id) => oeffne(id)} onneu={(s, t) => neu({ system: s, typ: t })} onsystem={neuesSystem} />{/key}
    {:else if aktiv === 'liste'}
      {#key pd.ordner}<DokListe {pd} gewaehlt={auswahl} onoeffne={(id) => oeffne(id)} />{/key}
    {:else if aktiv === 'punchliste'}
      {#key pd.ordner}<DokPunch {pd} gewaehlt={auswahl} onoeffne={(id) => oeffne(id)} onneu={neuerPunch} />{/key}
    {:else if aktiv === 'abweichungen'}
      {#key pd.ordner}<DokAbweichungen {pd} gewaehlt={auswahl} onoeffne={(id) => oeffne(id)} onneu={() => neueAbweichung()} />{/key}
    {:else}
      {#key pd.ordner}<DokSysteme {pd} gewaehlt={auswahl} onoeffne={(id) => oeffne(id)} onneu={neuesSystem} />{/key}
    {/if}
  </div>
  {#if auswahl}
    {#key `${aktiv}|${auswahl}`}
      {#if aktiv === 'systeme'}
        <SystemPanel {pd} systemId={auswahl} onschliessen={schliessen} ongeoeffnet={(id) => app.ersetze(route('systeme', id))} onneuesDokument={(s) => neu({ system: s }, 'matrix')} />
      {:else if aktiv === 'punchliste'}
        <PunchPanel {pd} punchId={auswahl} onschliessen={schliessen} ongeoeffnet={(id) => app.ersetze(route('punchliste', id))} />
      {:else if aktiv === 'abweichungen'}
        <AbweichungPanel {pd} abweichungId={auswahl} vorgabeDokument={dok} onschliessen={schliessen} ongeoeffnet={(id) => app.ersetze(route('abweichungen', id))} ondokument={(id) => app.gehe(route('liste', id))} />
      {:else}
        <DokumentPanel
          {pd}
          dokumentId={auswahl}
          vorgabeSystem={system}
          vorgabeTyp={typ}
          onschliessen={schliessen}
          ongeoeffnet={(id) => app.ersetze(route(aktiv, id))}
          onabweichung={(id) => oeffne(id, 'abweichungen')}
          onneueAbweichung={(id) => neueAbweichung(id)}
        />
      {/if}
    {/key}
  {/if}
</div>

<style>
  .dokkopf {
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
    grid-template-columns: minmax(0, 1fr) 400px;
  }
  @media (max-width: 1599px) {
    .flaeche.mit-panel {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
