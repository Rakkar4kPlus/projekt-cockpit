<script lang="ts">
  // Projekt-Cockpit: KPI-Kacheln, Kostenverlauf, Top-Lieferanten, offene Rechnungen, Export.
  import { projektPfad } from '../navigation';
  import Seitenkopf from '../components/Seitenkopf.svelte';
  import AmpelIcon from '../components/AmpelIcon.svelte';
  import Icon from '../components/Icon.svelte';
  import Kostenverlauf from '../components/Kostenverlauf.svelte';
  import { app, routeZuHash, type ExportArt } from '../app.svelte';
  import { formatBetrag, formatDatum, formatQuote } from '../format';
  import { formatProzentBp, heuteIso, summe } from '../../domain/money';
  import { kostenJeMonat, offenePosten, topLieferanten } from '../../domain/cockpit';
  import type { ProjektDaten } from '../../storage/repository';
  import Faelligkeit from '../components/Faelligkeit.svelte';
  import AufgabeStatus from '../components/AufgabeStatus.svelte';
  import { gefaehrdetDurch, istImVerzug, kalenderwoche, sortiereAufgaben, tageZwischen, verzug } from '../../domain/planung';
  import DokStatus from '../components/DokStatus.svelte';
  import { ablaufVon, dokFaelligkeit, dokVerzugTage, dokumentName, typVon } from '../../domain/dokumente';
  import { ABW_STATUS_TEXT, KLASSE_TEXT, abwVerzugTage, offeneNachSchwere } from '../../domain/abweichungen';
  import RisikoStufe from '../components/RisikoStufe.svelte';
  import RisikoMatrix from './RisikoMatrix.svelte';
  import { KATEGORIE_TEXT, RISIKO_STATUS_TEXT, istOffen as risikoOffen, kennzahl, pruefungFaellig, topRisiken } from '../../domain/risiken';

  let { pd }: { pd: ProjektDaten } = $props();
  const pp = $derived({ ordner: pd.ordner, projektNr: pd.projekt.projektNr });

  const basis = $derived(app.config?.vergleichsbasis ?? 'netto');
  const wurzel = $derived(pd.projekt.elemente.find((e) => e.parentId === null));
  const k = $derived(wurzel ? app.kennzahlen(pd).get(wurzel.id) : undefined);
  const personal = $derived(summe(pd.personal.buchungen.map((b) => b.betragRp)));
  const monate = $derived(kostenJeMonat(pd.belege.belege, pd.personal.buchungen, basis));
  const top = $derived(topLieferanten(pd.belege.belege, basis, 5));
  const topMax = $derived(Math.max(1, ...top.map((t) => Math.max(0, t.ist) + Math.max(0, t.obligo))));
  const heute = $derived(heuteIso(app.jetzt));
  const op = $derived(offenePosten(pd.belege.belege, heute));
  const lieferantName = (id: string) => app.stand?.lieferanten.lieferanten.find((l) => l.id === id)?.name ?? id;
  const brutto = (b: (typeof op.offen)[number]) => summe(b.positionen.map((p) => p.bruttoChfRp));
  const belegLink = (id: string) => routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'belege', beleg: id });
  const pct = (wert: number) => `${Math.max(0, Math.min(100, (wert / topMax) * 100))}%`;

  // Planung (Modul 2): nächste Meilensteine, überfällige Pendenzen
  const aufgaben = $derived(pd.planung.aufgaben);
  const meilensteine = $derived(sortiereAufgaben(aufgaben.filter((a) => a.art === 'meilenstein' && a.status !== 'erledigt')).slice(0, 5));
  const pendenzenVerzug = $derived(sortiereAufgaben(aufgaben.filter((a) => a.art === 'pendenz' && istImVerzug(a, heute))));
  const heuteFaellig = $derived(aufgaben.filter((a) => verzug(a, heute)?.art === 'heute'));
  const vorgaengeVerzug = $derived(sortiereAufgaben(aufgaben.filter((a) => a.art === 'vorgang' && istImVerzug(a, heute))));
  const personKz = (id?: string) => (id ? app.stand?.personen.personen.find((p) => p.id === id)?.kuerzel : undefined);
  const planLink = (tab: 'zeitplan' | 'aufgaben' | 'board', aufgabe?: string) =>
    routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'planung', planTab: tab, ...(aufgabe ? { aufgabe } : {}) });

  // Dokumente (Modul 3, D3): überfällige Dokumente, offene Abweichungen (Major/Kritisch zuerst)
  const vorlage = $derived(app.dokVorlageFuer(pd));
  const dokVerzug = $derived(
    pd.cq.dokumente
      .map((d) => ({ d, ablauf: ablaufVon(vorlage, d), tage: dokVerzugTage(d, ablaufVon(vorlage, d), aufgaben, heute), faellig: dokFaelligkeit(d, aufgaben) }))
      .filter((x) => x.tage > 0)
      .sort((a, b) => b.tage - a.tage),
  );
  const abwOffen = $derived(offeneNachSchwere(pd.cq.abweichungen));
  const risTop = $derived(topRisiken(pd.risiken.risiken));
  const risOffen = $derived(pd.risiken.risiken.filter(risikoOffen).length);
  const risLink = (auswahl?: string) => routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'risiken', ...(auswahl ? { risTab: 'register' as const, auswahl } : {}) });
  const dokName = (id: string) => {
    const d = pd.cq.dokumente.find((x) => x.id === id);
    return d ? dokumentName(d, vorlage, pd.cq.systeme) : '?';
  };
  const dokLink = (tab: 'matrix' | 'liste' | 'abweichungen', auswahl?: string) =>
    routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'dokumente', dokTab: tab, ...(auswahl ? { auswahl } : {}) });

  const EXPORTE: { art: Exclude<ExportArt, 'alles'>; name: string; text: string }[] = [
    { art: 'struktur', name: 'Strukturbaum', text: 'Elemente mit Budget, Offeriert, Obligo, Ist, Rest, Ausschöpfung' },
    { art: 'belege', name: 'Belege', text: 'eine Zeile je Position, inkl. Fremdwährung und Kurs' },
    { art: 'personal', name: 'Personalkosten', text: 'Buchungen je Person und Monat' },
    { art: 'punch', name: 'Punchliste', text: 'alle Punchpunkte mit Art, Status, Termin, Antwort und Verweis' },
    { art: 'protokoll', name: 'Änderungsprotokoll', text: 'alle Änderungen dieses Projekts' },
  ];
  let laeuft = $state<string | null>(null);
  async function exportieren(art: ExportArt, format: 'csv' | 'xlsx') {
    laeuft = `${art}-${format}`;
    await app.exportieren(pd, art, format);
    laeuft = null;
  }
</script>

<Seitenkopf pfad={projektPfad(pp)} titel={`${pd.projekt.projektNr} · ${pd.projekt.bezeichnung}`} testdaten={pd.projekt.testdaten}>
  {#snippet aktionen()}
    <a class="btn" href={routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'baum' })}><Icon name="tree" /> Kosten</a>
    <a class="btn" href={routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'planung' })}><Icon name="calendar" /> Planung</a>
    <button class="btn" onclick={() => app.schnellerfassung(pd.ordner)} title="Rechnung ohne PDF, z. B. Spesen">Schnellerfassung</button>
    <a class="btn btn-primary" href={routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'belege', beleg: 'neu' })} title="Taste B"><Icon name="plus" /> Beleg erfassen</a>
  {/snippet}
</Seitenkopf>

{#if k && k.roteBlaetter > 0}
  <p class="achtung" role="status">
    <Icon name="alert" />
    <span><strong>Achtung:</strong> {k.roteBlaetter} {k.roteBlaetter === 1 ? 'Element liegt' : 'Elemente liegen'} über Budget.</span>
    <a href={routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'baum' })}>In der Kostenstruktur ansehen</a>
  </p>
{/if}

{#if k}
  <ul class="kpis" aria-label="Kennzahlen Projekt, CHF {basis}">
    <li class="karte kpi">
      <span class="kpi-l">Budget aktuell</span>
      <span class="kpi-w num">{formatBetrag(k.budget)}</span>
      <span class="hinweis">CHF {basis} · Original + Nachträge</span>
    </li>
    <li class="karte kpi">
      <span class="kpi-l">Obligo</span>
      <span class="kpi-w num">{formatBetrag(k.obligo)}</span>
      <span class="hinweis">offene Bestellungen</span>
    </li>
    <li class="karte kpi">
      <span class="kpi-l">Ist</span>
      <span class="kpi-w num">{formatBetrag(k.ist)}</span>
      <span class="hinweis">davon Personal <span class="num">{formatBetrag(personal)}</span></span>
    </li>
    <li class="karte kpi">
      <span class="kpi-l">Rest</span>
      <span class="kpi-w num" class:neg={k.rest < 0}>{formatBetrag(k.rest)}</span>
      <span class="hinweis">Budget − Obligo − Ist</span>
    </li>
    <li class="karte kpi kpi-quote">
      <span class="kpi-l">Ausschöpfung</span>
      <span class="kpi-w num">{formatQuote(k)} <AmpelIcon ampel={k.ampel} mitText /></span>
      <div class="balken" role="img" aria-label="Ist {k.istQuoteBp === null ? '–' : formatProzentBp(k.istQuoteBp)}, Obligo und Ist {formatQuote(k)} des Budgets">
        <div class="b-ist" style="width: {k.budget > 0 ? Math.min(100, Math.max(0, (k.ist / k.budget) * 100)) : 0}%"></div>
        <div class="b-obligo" style="width: {k.budget > 0 ? Math.max(0, Math.min(100 - Math.max(0, (k.ist / k.budget) * 100), (k.obligo / k.budget) * 100)) : 0}%"></div>
      </div>
      <span class="hinweis">(Obligo + Ist) / Budget · Ist-Quote {k.istQuoteBp === null ? '–' : formatProzentBp(k.istQuoteBp)}</span>
    </li>
    <li class="karte kpi">
      <span class="kpi-l">Offeriert</span>
      <span class="kpi-w num">{formatBetrag(k.offeriert)}</span>
      <span class="hinweis">Info, keine Kosten</span>
    </li>
  </ul>
{/if}

{#if aufgaben.length}
  <div class="raster">
    <section class="karte" aria-labelledby="ms-titel">
      <div class="karte-kopf">
        <h2 id="ms-titel">Nächste Meilensteine</h2>
        <a class="btn btn-sm" href={planLink('aufgaben')}>Alle Aufgaben</a>
      </div>
      {#if meilensteine.length}
        <table class="daten">
          <thead><tr><th>Meilenstein</th><th>Datum</th><th class="num">in</th><th>Lage</th></tr></thead>
          <tbody>
            {#each meilensteine as m (m.id)}
              {@const g = gefaehrdetDurch(m, aufgaben, heute)}
              {@const v = verzug(m, heute)}
              <tr>
                <td><a href={planLink('zeitplan', m.id)}><Icon name="diamond" size={11} /> {m.titel}</a> <span class="hinweis">· {m.nr}{personKz(m.verantwortlich) ? ` · ${personKz(m.verantwortlich)}` : ''}</span></td>
                <td class="nw">{formatDatum(m.datum)} <span class="hinweis">KW {kalenderwoche(m.datum!).woche}</span></td>
                <td class="num nw">{m.datum! >= heute ? `${tageZwischen(heute, m.datum!)} T.` : '–'}</td>
                <td>
                  {#if v && v.art !== 'heute'}<Faelligkeit a={m} alle={aufgaben} {heute} kurz />
                  {:else if g}<span class="gef"><Icon name="alert" size={13} /> gefährdet</span> <span class="hinweis">Vorgänger {g.nr} im Verzug</span>
                  {:else}<span class="implan"><Icon name="checkCircle" size={13} /> im Plan</span>{/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      {:else}
        <p class="karte-inhalt muted">Keine offenen Meilensteine.</p>
      {/if}
    </section>

    <section class="karte" aria-labelledby="pv-titel">
      <div class="karte-kopf">
        <h2 id="pv-titel">Überfällige Pendenzen</h2>
        <a class="btn btn-sm" href={planLink('board')}>Board</a>
      </div>
      {#if pendenzenVerzug.length}
        <table class="daten">
          <thead><tr><th>Nr.</th><th>Pendenz</th><th><abbr title="Verantwortlich">Verantw.</abbr></th><th>Fällig</th><th>Status</th></tr></thead>
          <tbody>
            {#each pendenzenVerzug.slice(0, 6) as a (a.id)}
              <tr>
                <td class="mono nw">{a.nr}</td>
                <td><a href={planLink('aufgaben', a.id)}>{a.titel}</a>{#if a.quelle}<br /><span class="hinweis">{a.quelle}</span>{/if}</td>
                <td>{personKz(a.verantwortlich) ?? '–'}</td>
                <td><Faelligkeit {a} alle={aufgaben} {heute} kurz /></td>
                <td><AufgabeStatus status={a.status} wartetAuf={a.wartetAuf} /></td>
              </tr>
            {/each}
          </tbody>
        </table>
        {#if pendenzenVerzug.length > 6}<p class="hinweis mehr">… und {pendenzenVerzug.length - 6} weitere</p>{/if}
      {:else}
        <p class="karte-inhalt muted"><Icon name="checkCircle" size={14} /> Keine überfälligen Pendenzen.</p>
      {/if}
      {#if heuteFaellig.length || vorgaengeVerzug.length}
        <p class="hinweis mehr plan-fuss">
          {#if heuteFaellig.length}<span class="gelb"><Icon name="clock" size={12} /> heute fällig:</span> {#each heuteFaellig as a, i (a.id)}{i ? ', ' : ''}<a href={planLink('aufgaben', a.id)}>{a.nr}</a>{/each}{/if}
          {#if heuteFaellig.length && vorgaengeVerzug.length} · {/if}
          {#if vorgaengeVerzug.length}<span class="rot"><Icon name="alert" size={12} /> Vorgang im Verzug:</span> {#each vorgaengeVerzug as a, i (a.id)}{i ? ', ' : ''}<a href={planLink('aufgaben', a.id)}>{a.nr} {a.titel}</a>{/each}{/if}
        </p>
      {/if}
    </section>
  </div>
{/if}

{#if pd.cq.dokumente.length}
  <div class="raster">
    <section class="karte" aria-labelledby="dv-titel">
      <div class="karte-kopf">
        <h2 id="dv-titel">Dokumente überfällig</h2>
        <a class="btn btn-sm" href={dokLink('matrix')}>Matrix</a>
      </div>
      {#if dokVerzug.length}
        <table class="daten">
          <thead><tr><th>Dokument</th><th>Status</th><th><abbr title="Verantwortlich">Verantw.</abbr></th><th>Fällig</th></tr></thead>
          <tbody>
            {#each dokVerzug.slice(0, 6) as x (x.d.id)}
              <tr>
                <td><a href={dokLink('liste', x.d.id)}>{dokumentName(x.d, vorlage, pd.cq.systeme)}</a> <span class="hinweis">· {typVon(vorlage, x.d.typ)?.kurz ?? x.d.typ}</span></td>
                <td><DokStatus status={x.d.status} ablauf={x.ablauf} kurz /></td>
                <td>{personKz(x.d.verantwortlich) ?? '–'}</td>
                <td class="nw rot"><Icon name="alert" size={12} /> {formatDatum(x.faellig)} <span class="hinweis">· {x.tage} T.</span></td>
              </tr>
            {/each}
          </tbody>
        </table>
        {#if dokVerzug.length > 6}<p class="hinweis mehr">… und {dokVerzug.length - 6} weitere</p>{/if}
      {:else}
        <p class="karte-inhalt muted"><Icon name="checkCircle" size={14} /> Keine überfälligen Dokumente.</p>
      {/if}
    </section>

    <section class="karte" aria-labelledby="ab-titel">
      <div class="karte-kopf">
        <h2 id="ab-titel">Offene Abweichungen <span class="hinweis">· Major/Kritisch zuerst</span></h2>
        <a class="btn btn-sm" href={dokLink('abweichungen')}>Alle</a>
      </div>
      {#if abwOffen.length}
        <table class="daten">
          <thead><tr><th>Nr.</th><th>Abweichung</th><th>Klasse</th><th>Status</th><th>Fällig</th></tr></thead>
          <tbody>
            {#each abwOffen.slice(0, 6) as a (a.id)}
              {@const vz = abwVerzugTage(a, heute)}
              <tr>
                <td class="mono nw">{a.nr}</td>
                <td><a href={dokLink('abweichungen', a.id)}>{a.titel}</a><br /><span class="hinweis">{dokName(a.dokumentId)}{a.pruefpunkt ? ` · PP ${a.pruefpunkt}` : ''}</span></td>
                <td class="nw" class:rot={a.klasse === 'kritisch'} class:gelb={a.klasse === 'major'}>{#if a.klasse !== 'minor'}<Icon name="alert" size={12} /> {/if}{KLASSE_TEXT[a.klasse]}</td>
                <td>{ABW_STATUS_TEXT[a.status]}</td>
                <td class="nw" class:rot={vz > 0}>{#if a.faelligAm}{formatDatum(a.faelligAm)}{#if vz}<span class="hinweis"> · {vz} T. überfällig</span>{/if}{:else}–{/if}</td>
              </tr>
            {/each}
          </tbody>
        </table>
        {#if abwOffen.length > 6}<p class="hinweis mehr">… und {abwOffen.length - 6} weitere</p>{/if}
      {:else}
        <p class="karte-inhalt muted"><Icon name="checkCircle" size={14} /> Keine offenen Abweichungen.</p>
      {/if}
    </section>
  </div>
{/if}

{#if pd.risiken.risiken.length}
  <div class="raster">
    <section class="karte" aria-labelledby="rk-titel">
      <div class="karte-kopf">
        <h2 id="rk-titel">Top-Risiken <span class="hinweis">· {risOffen} offen, höchste Kennzahl zuerst</span></h2>
        <a class="btn btn-sm" href={risLink()}>Alle</a>
      </div>
      {#if risTop.length}
        <div class="ris-inhalt">
          <table class="daten">
            <thead><tr><th>Nr.</th><th>Risiko</th><th>Stufe</th><th>Überprüfung</th><th>Status</th></tr></thead>
            <tbody>
              {#each risTop as r (r.id)}
                {@const pf = pruefungFaellig(r, heute)}
                <tr>
                  <td class="mono nw">{r.nr}</td>
                  <td><a href={risLink(r.id)}>{r.titel}</a><br /><span class="hinweis">{KATEGORIE_TEXT[r.kategorie]}</span></td>
                  <td><RisikoStufe k={kennzahl(r)} kompakt /></td>
                  <td class="nw" class:rot={pf}>{#if r.naechstePruefung}{#if pf}<Icon name="alert" size={12} />&nbsp;{/if}{formatDatum(r.naechstePruefung)}{#if pf}<span class="hinweis">&nbsp;· fällig</span>{/if}{:else}–{/if}</td>
                  <td>{RISIKO_STATUS_TEXT[r.status]}</td>
                </tr>
              {/each}
            </tbody>
          </table>
          <div class="ris-matrix"><RisikoMatrix risiken={pd.risiken.risiken} kompakt /></div>
        </div>
        {#if risOffen > risTop.length}<p class="hinweis mehr">… und {risOffen - risTop.length} weitere</p>{/if}
      {:else}
        <p class="karte-inhalt muted"><Icon name="checkCircle" size={14} /> Keine offenen Risiken.</p>
      {/if}
    </section>
  </div>
{/if}

<Kostenverlauf daten={monate} budget={k?.budget ?? 0} {basis} />

<div class="raster">
  <section class="karte" aria-labelledby="tl-titel">
    <div class="karte-kopf">
      <h2 id="tl-titel">Top-Lieferanten <span class="hinweis">· Ist + Obligo, CHF {basis}</span></h2>
      <span class="legende hinweis"><span class="l-ist"></span>Ist <span class="l-obligo"></span>Obligo</span>
    </div>
    {#if top.length === 0}
      <p class="karte-inhalt muted">Noch keine Belege erfasst.</p>
    {:else}
      <table class="daten">
        <thead><tr><th>Lieferant</th><th class="num">Ist</th><th class="num">Obligo</th><th class="num">Total</th><th class="anteil"><span class="sr-only">Anteil</span></th><th class="num">Offeriert</th></tr></thead>
        <tbody>
          {#each top as t (t.lieferantId)}
            <tr>
              <td>{lieferantName(t.lieferantId)} <span class="hinweis">({t.anzahlBelege})</span></td>
              <td class="num">{formatBetrag(t.ist)}</td>
              <td class="num">{formatBetrag(t.obligo)}</td>
              <td class="num"><b>{formatBetrag(t.total)}</b></td>
              <td class="anteil" aria-hidden="true">
                <div class="mini"><div class="b-ist" style="width:{pct(t.ist)}"></div><div class="b-obligo" style="width:{pct(t.obligo)}"></div></div>
              </td>
              <td class="num muted">{formatBetrag(t.offeriert)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  </section>

  <section class="karte" aria-labelledby="op-titel">
    <div class="karte-kopf">
      <h2 id="op-titel">Offene Rechnungen <span class="hinweis">· brutto CHF</span></h2>
      <a class="btn btn-sm" href={routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'belege' })}>Belegliste</a>
    </div>
    <div class="op-summe">
      <div><span class="kpi-l">Offen</span><span class="num op-w">{formatBetrag(op.summeOffenBrutto)}</span><span class="hinweis">{op.offen.length} Rechnung{op.offen.length === 1 ? '' : 'en'}</span></div>
      <div class:ueber={op.ueberfaellig.length > 0}>
        <span class="kpi-l">{#if op.ueberfaellig.length}<Icon name="alert" size={14} />{/if} Überfällig</span>
        <span class="num op-w">{formatBetrag(op.summeUeberfaelligBrutto)}</span>
        <span class="hinweis">{op.ueberfaellig.length} Rechnung{op.ueberfaellig.length === 1 ? '' : 'en'}</span>
      </div>
    </div>
    {#if op.offen.length}
      <table class="daten">
        <thead><tr><th>Beleg-Nr.</th><th>Lieferant</th><th>Fällig</th><th class="num">Betrag</th></tr></thead>
        <tbody>
          {#each op.offen.slice(0, 8) as b (b.id)}
            {@const ueber = b.faelligAm !== undefined && b.faelligAm < heute}
            <tr>
              <td><a href={belegLink(b.id)}>{b.belegNr}</a></td>
              <td>{lieferantName(b.lieferantId)}</td>
              <td class:ueber-t={ueber}>{b.faelligAm ? formatDatum(b.faelligAm) : '–'}{#if ueber} <span class="pille pille-warn">überfällig</span>{/if}</td>
              <td class="num">{formatBetrag(brutto(b))}</td>
            </tr>
          {/each}
        </tbody>
      </table>
      {#if op.offen.length > 8}<p class="hinweis mehr">… und {op.offen.length - 8} weitere in der Belegliste</p>{/if}
    {:else}
      <p class="karte-inhalt muted">Keine offenen Rechnungen.</p>
    {/if}
  </section>
</div>

<section class="karte export" aria-labelledby="ex-titel">
  <div class="karte-kopf">
    <h2 id="ex-titel">Export</h2>
    <button class="btn btn-primary" onclick={() => exportieren('alles', 'xlsx')} disabled={laeuft !== null}><Icon name="download" /> Alles als Excel</button>
  </div>
  <ul class="ex-liste">
    {#each EXPORTE as e (e.art)}
      <li>
        <div><b>{e.name}</b><span class="hinweis">{e.text}</span></div>
        <div class="ex-knoepfe">
          <button class="btn btn-sm" onclick={() => exportieren(e.art, 'csv')} disabled={laeuft !== null} aria-label="{e.name} als CSV">CSV</button>
          <button class="btn btn-sm" onclick={() => exportieren(e.art, 'xlsx')} disabled={laeuft !== null} aria-label="{e.name} als Excel">Excel</button>
        </div>
      </li>
    {/each}
  </ul>
  <p class="hinweis ex-hinweis">Dateien werden lokal im Browser erzeugt, es werden keine Daten übertragen. CSV: Semikolon, UTF-8, Beträge mit Punkt als Dezimalzeichen. Excel: Beträge als Zahlen.</p>
</section>

<style>
  .achtung {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
    margin: 0 0 var(--sp-4);
    padding: var(--sp-2) var(--sp-3);
    border-radius: var(--r-md);
    background: var(--c-danger-soft);
    color: var(--c-danger-text);
    border: 1px solid var(--c-danger-text);
  }
  .achtung a {
    margin-left: auto;
    color: var(--c-danger-text);
    font-weight: 600;
  }
  .kpis {
    list-style: none;
    margin: 0 0 var(--sp-4);
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
    gap: var(--sp-3);
  }
  .kpi {
    padding: var(--sp-3) var(--sp-4);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .kpi-l {
    font-size: var(--fs-sm);
    color: var(--c-text-muted);
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .kpi-w {
    font-size: var(--fs-kpi);
    font-weight: 700;
    line-height: 1.2;
    display: flex;
    align-items: center;
    gap: var(--sp-2);
    flex-wrap: wrap;
  }
  .kpi-w :global(.ampel) {
    font-size: var(--fs-sm);
    font-weight: 400;
  }
  .balken,
  .mini {
    height: 8px;
    border-radius: 4px;
    background: var(--c-surface-sunken);
    display: flex;
    overflow: hidden;
    margin: 4px 0 2px;
  }
  .mini {
    margin: 0;
    width: 100%;
    min-width: 72px;
  }
  .b-ist,
  .l-ist {
    background: var(--c-primary);
  }
  .b-obligo,
  .l-obligo {
    background: repeating-linear-gradient(45deg, #7fa3d6 0 3px, #b9cde9 3px 6px);
  }
  .b-ist + .b-obligo {
    margin-left: 2px;
  }
  .legende {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .l-ist,
  .l-obligo {
    width: 10px;
    height: 10px;
    border-radius: 2px;
    display: inline-block;
  }
  .l-obligo {
    margin-left: 6px;
  }
  h2 .hinweis {
    font-weight: 400;
  }
  .raster {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(520px, 1fr));
    gap: var(--sp-4);
    margin: var(--sp-4) 0;
  }
  .raster .karte {
    overflow-x: auto;
  }
  .ris-inhalt {
    display: flex;
    gap: var(--sp-4);
    align-items: flex-start;
  }
  .ris-inhalt .daten {
    flex: 1;
  }
  .ris-matrix {
    padding: var(--sp-2) var(--sp-4) var(--sp-2) 0;
  }
  th.anteil,
  td.anteil {
    width: 90px;
  }
  .op-summe {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--sp-3);
    padding: var(--sp-3) var(--sp-4);
  }
  .op-summe > div {
    display: flex;
    flex-direction: column;
  }
  .op-w {
    text-align: left;
    font-size: var(--fs-xl);
    font-weight: 700;
  }
  .ueber .kpi-l,
  .ueber .op-w,
  .ueber-t {
    color: var(--c-danger-text);
  }
  .mehr {
    padding: var(--sp-2) var(--sp-4);
    margin: 0;
  }
  .ex-liste {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .ex-liste li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--sp-3);
    padding: var(--sp-2) var(--sp-4);
    border-bottom: 1px solid var(--c-border);
  }
  .ex-liste li > div:first-child {
    display: flex;
    flex-direction: column;
  }
  .ex-knoepfe {
    display: flex;
    gap: var(--sp-2);
  }
  .nw {
    white-space: nowrap;
  }
  .gef {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-weight: 700;
    color: var(--c-warn-text);
  }
  .implan {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    color: var(--c-ok-text);
  }
  .plan-fuss {
    border-top: 1px solid var(--c-border);
  }
  .rot {
    color: var(--c-danger-text);
    font-weight: 600;
  }
  .gelb {
    color: var(--c-warn-text);
    font-weight: 600;
  }
  .ex-hinweis {
    padding: var(--sp-3) var(--sp-4);
    margin: 0;
  }
</style>
