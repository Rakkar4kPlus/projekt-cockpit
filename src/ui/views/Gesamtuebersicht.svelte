<script lang="ts">
  // Seite «Projekte» (E1): Lage aller Projekte (Modul 5, 08-uebersicht.md) mit Projektverwaltung
  // (Neues Projekt, Projekte hinzufügen, Testprojekt, Entfernen). Die Auswertung selbst ändert keine Daten.
  import Seitenkopf from '../components/Seitenkopf.svelte';
  import AmpelIcon from '../components/AmpelIcon.svelte';
  import RisikoStufe from '../components/RisikoStufe.svelte';
  import Icon from '../components/Icon.svelte';
  import ProjektVerwaltung from '../components/ProjektVerwaltung.svelte';
  import { app, routeZuHash, type Route } from '../app.svelte';
  import { formatBetrag, STATUS_TEXT } from '../format';
  import { formatDatum, heuteIso } from '../../domain/money';
  import { baueIndex, effektiverStatus } from '../../domain/struktur';
  import type { Kennzahlen } from '../../domain/kennzahlen';
  import { ART_TEXT } from '../../domain/planung';
  import {
    filtereLagen,
    kopfzahlen,
    lageProjekt,
    naechsteMeilensteine,
    risikenHoch,
    ueberfaelliges,
    type LageAmpel,
    type ListenProjekt,
    type ProjektLage,
  } from '../../domain/uebersicht';

  const heute = $derived(heuteIso(app.jetzt));
  const projekte = $derived(app.stand?.projekte ?? []);
  const personen = $derived(app.stand?.personen.personen ?? []);
  const personNach = $derived(new Map(personen.map((p) => [p.id, p])));

  let verwaltung: ProjektVerwaltung | undefined = $state();
  const hatTestprojekt = $derived(projekte.some((p) => p.projekt.testdaten));
  const pdNach = $derived(new Map(projekte.map((p) => [p.ordner, p])));

  let abgeschlossene = $state(false);
  let nurNichtImSoll = $state(false);
  let fPerson = $state('');

  const basis = $derived(
    projekte.map((pd) => {
      const wurzel = pd.projekt.elemente.find((e) => e.parentId === null);
      const kosten = wurzel ? app.kennzahlen(pd).get(wurzel.id) : undefined;
      const status = wurzel ? effektiverStatus(baueIndex(pd.projekt.elemente), wurzel.id) : pd.projekt.status;
      const vorlage = app.dokVorlageFuer(pd);
      const lage = lageProjekt(
        {
          ordner: pd.ordner,
          projektNr: pd.projekt.projektNr,
          bezeichnung: pd.projekt.bezeichnung,
          status,
          ...(pd.projekt.testdaten ? { testdaten: true } : {}),
          ...(kosten ? { kosten } : {}),
          aufgaben: pd.planung.aufgaben,
          cq: pd.cq,
          ...(pd.cqFehler ? { cqFehler: pd.cqFehler } : {}),
          vorlage,
          risiken: pd.risiken,
          ...(pd.risikenFehler ? { risikenFehler: pd.risikenFehler } : {}),
        },
        heute,
      );
      const liste: ListenProjekt = { ordner: pd.ordner, projektNr: pd.projekt.projektNr, aufgaben: pd.planung.aufgaben, cq: pd.cq, vorlage, risiken: pd.risiken };
      return { lage, kosten, liste };
    }),
  );
  const kostenNach = $derived(new Map<string, Kennzahlen | undefined>(basis.map((b) => [b.lage.ordner, b.kosten])));
  const alleLagen = $derived(basis.map((b) => b.lage));
  const anzahlAbgeschlossen = $derived(alleLagen.filter((l) => l.status === 'abgeschlossen').length);
  const lagen = $derived(filtereLagen(alleLagen, { abgeschlossene, nurNichtImSoll }));
  /** Listen über die Projekte, die nach «abgeschlossene zeigen» sichtbar sind (ohne «nur nicht im Soll»). */
  const listenProjekte = $derived.by(() => {
    const sichtbar = new Set(filtereLagen(alleLagen, { abgeschlossene, nurNichtImSoll: false }).map((l) => l.ordner));
    return basis.filter((b) => sichtbar.has(b.lage.ordner)).map((b) => b.liste);
  });
  const kz = $derived(kopfzahlen(lagen, kostenNach));
  const totalObligo = $derived(lagen.reduce((t, l) => t + (kostenNach.get(l.ordner)?.obligo ?? 0), 0));

  const passt = (v: string | undefined) => !fPerson || v === fPerson;
  const meilensteine = $derived(naechsteMeilensteine(listenProjekte, heute).filter((z) => passt(z.aufgabe.verantwortlich)));
  const ueberfaellig = $derived(ueberfaelliges(listenProjekte, heute).filter((z) => passt(z.verantwortlich)));
  const hoch = $derived(risikenHoch(listenProjekte).filter((z) => passt(z.verantwortlich)));

  const LAGE_TEXT: Record<LageAmpel, string> = { gruen: 'in Ordnung', orange: 'Achtung', rot: 'kritisch', neutral: 'nichts zu bewerten', fehler: 'Datei fehlerhaft' };

  const ziel = (l: ProjektLage, bereich: 'kosten' | 'termine' | 'dokumente' | 'risiken'): Route => {
    const o = l.ordner;
    switch (bereich) {
      case 'kosten':
        return { seite: 'projekt', ordner: o, ansicht: 'baum' };
      case 'termine':
        return { seite: 'projekt', ordner: o, ansicht: 'planung', planTab: 'aufgaben' };
      case 'dokumente':
        return { seite: 'projekt', ordner: o, ansicht: 'dokumente', dokTab: l.dokumente.abwKritisch || l.dokumente.abwMajorUeberfaellig ? 'abweichungen' : 'liste' };
      default:
        return { seite: 'projekt', ordner: o, ansicht: 'risiken', risTab: 'register' };
    }
  };
  const kuerzel = (id: string | undefined) => (id ? (personNach.get(id)?.kuerzel ?? '') : '');
  /** QA B5g: Jahr nur weglassen, wenn es das laufende ist */
  const kurzDatum = (iso: string) => (iso.slice(0, 4) === heute.slice(0, 4) ? formatDatum(iso).slice(0, 6) : formatDatum(iso));
  const grenzen = $derived({ orange: Math.round((app.config?.ampel.orangeAbBp ?? 8000) / 100), rot: Math.round((app.config?.ampel.rotUeberBp ?? 10000) / 100) });
</script>

{#snippet zelle(l: ProjektLage, bereich: 'kosten' | 'termine' | 'dokumente' | 'risiken')}
  {@const b = l[bereich]}
  {@const weitere = bereich === 'kosten' ? [] : b.gruende.filter((g) => g !== b.text)}
  <a class="lage lage-{b.ampel}" href={routeZuHash(ziel(l, bereich))}>
    {#if b.ampel === 'fehler'}
      <span class="fehler-i" aria-hidden="true"><Icon name="alert" /></span>
    {:else}
      <AmpelIcon ampel={b.ampel} label={LAGE_TEXT[b.ampel]} />
    {/if}
    <span class="lage-t">{b.text}</span>
  </a>
  {#if weitere.length}
    <ul class="gruende">
      {#each weitere as g (g)}<li>{g}</li>{/each}
    </ul>
  {/if}
  {#if bereich === 'termine' && l.termine.naechsterMeilenstein}
    {@const m = l.termine.naechsterMeilenstein}
    <div class="hinweis nm" title="nächster Meilenstein: {m.nr} {m.titel}, {formatDatum(m.datum)}">◆&nbsp;{kurzDatum(m.datum!)} {m.titel}</div>
    {#if l.termine.naechsterGefaehrdet}<div class="warn-t ge"><Icon name="alert" />gefährdet</div>{/if}
  {/if}
{/snippet}

<Seitenkopf pfad={['Projekte']} titel="Übersicht">
  {#snippet aktionen()}
    {#if !hatTestprojekt}
      <button class="btn" onclick={() => app.testprojektAnlegen()}>Testprojekt laden</button>
    {/if}
    <button class="btn" onclick={() => verwaltung?.zipWaehlen()} title="ZIP mit Projektordnern (projekte/&lt;Nr&gt;/…) – bestehende Projekte bleiben unverändert"><Icon name="upload" /> Projekte hinzufügen (ZIP)</button>
    <button class="btn btn-primary" onclick={() => verwaltung?.neu()}><Icon name="plus" /> Neues Projekt</button>
  {/snippet}
</Seitenkopf>

<ProjektVerwaltung bind:this={verwaltung} />

{#if projekte.length === 0}
  <div class="karte leer">
    <h2>Noch keine Projekte</h2>
    <p class="muted">Legen Sie ein Projekt aus einer Vorlage an, lesen Sie Projekte aus einem ZIP ein – oder laden Sie das Testprojekt mit fiktiven Daten, um das Tool kennenzulernen. Danach zeigt diese Seite, welche Projekte im Soll sind und wo es brennt.</p>
    <div class="knoepfe">
      <button class="btn btn-primary" onclick={() => verwaltung?.neu()}><Icon name="plus" /> Neues Projekt</button>
      <button class="btn" onclick={() => verwaltung?.zipWaehlen()}><Icon name="upload" /> Projekte hinzufügen (ZIP)</button>
      <button class="btn" onclick={() => app.testprojektAnlegen()}>Testprojekt laden</button>
    </div>
  </div>
{:else}
  <ul class="kpis" aria-label="Kopfkennzahlen der angezeigten Projekte">
    <li class="karte kpi">
      <span class="kpi-l">Projekte</span>
      <span class="kpi-w">{kz.projekte}</span>
      <span class="hinweis" class:warn-t={kz.imSoll < kz.projekte}>davon {kz.imSoll} im Soll</span>
    </li>
    <li class="karte kpi">
      <span class="kpi-l">Budget</span>
      <span class="kpi-w num">{formatBetrag(kz.budget)}</span>
      <span class="hinweis">CHF {app.config?.vergleichsbasis}</span>
    </li>
    <li class="karte kpi">
      <span class="kpi-l">Ist · Rest</span>
      <span class="kpi-w num">{formatBetrag(kz.ist)}</span>
      <span class="hinweis">Rest <span class="num" class:neg={kz.rest < 0}>{formatBetrag(kz.rest)}</span></span>
    </li>
    <li class="karte kpi" class:warn={kz.pendenzenUeberfaellig > 0}>
      <span class="kpi-l">{#if kz.pendenzenUeberfaellig}<Icon name="alert" />{/if}Pendenzen überfällig</span>
      <span class="kpi-w">{kz.pendenzenUeberfaellig}</span>
    </li>
    <li class="karte kpi" class:warn={kz.meilensteineGefaehrdet > 0}>
      <span class="kpi-l">{#if kz.meilensteineGefaehrdet}<Icon name="alert" />{/if}Meilensteine in Gefahr</span>
      <span class="kpi-w">{kz.meilensteineGefaehrdet}</span>
      <span class="hinweis">gefährdet oder im Verzug</span>
    </li>
    <li class="karte kpi" class:rot={kz.risikenHoch > 0}>
      <span class="kpi-l">{#if kz.risikenHoch}<Icon name="alert" />{/if}Risiken «hoch»</span>
      <span class="kpi-w">{kz.risikenHoch}</span>
    </li>
  </ul>

  <div class="filter" role="group" aria-label="Filter">
    <label><input type="checkbox" bind:checked={abgeschlossene} /> abgeschlossene zeigen{#if anzahlAbgeschlossen}&nbsp;({anzahlAbgeschlossen}){/if}</label>
    <label><input type="checkbox" bind:checked={nurNichtImSoll} /> nur nicht im Soll</label>
  </div>

  <div class="karte tabelle-karte">
    <table class="daten lagen">
      <caption class="sr-only">Lage je Projekt: Teilampeln, im Soll, Budget, Obligo, Ist und Rest in CHF</caption>
      <thead>
        <tr>
          <th>Projekt</th>
          <th>Kosten</th>
          <th>Termine</th>
          <th>Dokumente</th>
          <th>Risiken</th>
          <th>im Soll</th>
          <th class="num">Budget</th>
          <th class="num">Obligo</th>
          <th class="num">Ist</th>
          <th class="num">Rest</th>
        </tr>
      </thead>
      <tbody>
        {#each lagen as l (l.ordner)}
          {@const k = kostenNach.get(l.ordner)}
          <tr>
            <td>
              <a class="projekt" href={routeZuHash({ seite: 'projekt', ordner: l.ordner, ansicht: 'cockpit' })}>
                <span class="nr">{l.projektNr}</span>
                <span class="bez">{l.bezeichnung}</span>
              </a>
              <div class="pillen">
                <span class="pille pille-{l.status}">{STATUS_TEXT[l.status]}</span>
                {#if l.testdaten}<span class="pille pille-test">Testdaten</span>{/if}
                {#if pdNach.get(l.ordner)}
                  <button class="btn btn-sm entfernen" onclick={() => verwaltung?.entfernenOeffnen(pdNach.get(l.ordner)!)} aria-label="Projekt {l.projektNr} entfernen" title="Projekt entfernen"><Icon name="trash" size={12} /></button>
                {/if}
              </div>
            </td>
            <td>{@render zelle(l, 'kosten')}</td>
            <td>{@render zelle(l, 'termine')}</td>
            <td>{@render zelle(l, 'dokumente')}</td>
            <td>{@render zelle(l, 'risiken')}</td>
            <td class="soll">
              {#if l.imSoll}
                <span class="soll-ja"><AmpelIcon ampel="gruen" label="im Soll" /> ja</span>
              {:else}
                <span class="soll-nein" title={l.gruendeRot.join(' · ')}><AmpelIcon ampel="rot" label="nicht im Soll" /> nein</span>
                <span class="sr-only">: {l.gruendeRot.join(', ')}</span>
              {/if}
            </td>
            {#if k}
              <td class="num">{formatBetrag(k.budget)}</td>
              <td class="num">{formatBetrag(k.obligo)}</td>
              <td class="num">{formatBetrag(k.ist)}</td>
              <td class="num" class:neg={k.rest < 0}>{formatBetrag(k.rest)}</td>
            {:else}
              <td colspan="4" class="muted">keine Struktur</td>
            {/if}
          </tr>
        {:else}
          <tr><td colspan="10" class="muted">{nurNichtImSoll ? 'Alle angezeigten Projekte sind im Soll.' : 'Keine Projekte (abgeschlossene ausgeblendet).'}</td></tr>
        {/each}
      </tbody>
      {#if lagen.length > 1}
        <tfoot>
          <tr>
            <th scope="row" colspan="6">Total {lagen.length} angezeigte Projekte</th>
            <td class="num">{formatBetrag(kz.budget)}</td>
            <td class="num">{formatBetrag(totalObligo)}</td>
            <td class="num">{formatBetrag(kz.ist)}</td>
            <td class="num" class:neg={kz.rest < 0}>{formatBetrag(kz.rest)}</td>
          </tr>
        </tfoot>
      {/if}
    </table>
    <p class="hinweis legende">
      «im Soll» = kein Bereich rot. Rot: Ausschöpfung (Obligo + Ist) / Budget &gt; {grenzen.rot}&nbsp;% oder Element über Budget · Vorgang/Meilenstein im Verzug · kritische Abweichung offen · Risiko «hoch» offen. Orange: Ausschöpfung ab {grenzen.orange}&nbsp;%, Pendenz, Dokument oder Punchpunkt überfällig, Meilenstein gefährdet, Überprüfung fällig. «Datei fehlerhaft» zählt nicht gegen «im Soll». Klick auf eine Ampel öffnet das Modul. Beträge CHF {app.config?.vergleichsbasis}.
    </p>
  </div>

  <div class="listen-kopf">
    <h2>Über alle Projekte</h2>
    <label class="person">
      Verantwortlich
      <select bind:value={fPerson}>
        <option value="">alle</option>
        {#each personen as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
      </select>
    </label>
  </div>

  <div class="listen">
    <section class="karte liste" aria-labelledby="l-ms">
      <h3 id="l-ms">Nächste Meilensteine (30 Tage) <span class="anz">{meilensteine.length}</span></h3>
      {#if meilensteine.length}
        <ul>
          {#each meilensteine as z (z.ordner + z.aufgabe.id)}
            <li>
              <span class="d num" title={formatDatum(z.datum)}>{kurzDatum(z.datum)}</span>
              <a href={routeZuHash({ seite: 'projekt', ordner: z.ordner, ansicht: 'planung', planTab: 'aufgaben', aufgabe: z.aufgabe.id })}>
                <span class="pnr">{z.projektNr}</span> {z.aufgabe.nr} {z.aufgabe.titel}
              </a>
              {#if z.gefaehrdet}<span class="warn-t ge"><Icon name="alert" />gefährdet</span>{/if}
              <span class="hinweis rechts">{z.inTagen === 0 ? 'heute' : `in ${z.inTagen} T`}{kuerzel(z.aufgabe.verantwortlich) ? ` · ${kuerzel(z.aufgabe.verantwortlich)}` : ''}</span>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="muted">Keine offenen Meilensteine in den nächsten 30 Tagen.</p>
      {/if}
    </section>

    <section class="karte liste" aria-labelledby="l-ue">
      <h3 id="l-ue">Überfällig (Aufgaben, Dokumente, Punch) <span class="anz">{ueberfaellig.length}</span></h3>
      {#if ueberfaellig.length}
        <ul>
          {#each ueberfaellig as z (z.ordner + z.art + z.id)}
            <li>
              <span class="d num" title="fällig {formatDatum(z.faellig)}">{kurzDatum(z.faellig)}</span>
              <a
                href={routeZuHash(
                  z.art === 'dokument'
                    ? { seite: 'projekt', ordner: z.ordner, ansicht: 'dokumente', dokTab: 'liste', auswahl: z.id }
                    : z.art === 'punch'
                    ? { seite: 'projekt', ordner: z.ordner, ansicht: 'dokumente', dokTab: 'punchliste', auswahl: z.id }
                    : { seite: 'projekt', ordner: z.ordner, ansicht: 'planung', planTab: 'aufgaben', aufgabe: z.id },
                )}
              >
                <span class="pnr">{z.projektNr}</span> {z.nr} {z.titel}
              </a>
              <span class="hinweis rechts"><span class="art">{z.art === 'dokument' ? 'Dokument' : z.art === 'punch' ? 'Punchpunkt' : ART_TEXT[z.aufgabeArt ?? 'pendenz']}</span> · <span class="rot-t">{z.text}</span>{kuerzel(z.verantwortlich) ? ` · ${kuerzel(z.verantwortlich)}` : ''}</span>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="muted">Nichts überfällig.</p>
      {/if}
    </section>

    <section class="karte liste" aria-labelledby="l-ri">
      <h3 id="l-ri">Risiken «hoch» <span class="anz">{hoch.length}</span></h3>
      {#if hoch.length}
        <ul>
          {#each hoch as z (z.ordner + z.id)}
            <li>
              <RisikoStufe k={z.kennzahl} />
              <a href={routeZuHash({ seite: 'projekt', ordner: z.ordner, ansicht: 'risiken', risTab: 'register', auswahl: z.id })}>
                <span class="pnr">{z.projektNr}</span> {z.nr} {z.titel}
              </a>
              {#if kuerzel(z.verantwortlich)}<span class="hinweis rechts">{kuerzel(z.verantwortlich)}</span>{/if}
            </li>
          {/each}
        </ul>
      {:else}
        <p class="muted">Keine offenen Risiken «hoch».</p>
      {/if}
    </section>
  </div>
{/if}

<style>
  .kpis {
    list-style: none;
    margin: 0 0 var(--sp-3);
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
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
    font-size: clamp(16px, 1.55vw, var(--fs-xl));
    font-weight: 700;
    overflow-wrap: anywhere;
    line-height: 1.2;
  }
  .kpi.warn .kpi-l,
  .warn-t {
    color: var(--c-warn-text);
  }
  .kpi.rot .kpi-l,
  .rot-t {
    color: var(--c-danger-text);
  }
  .filter {
    display: flex;
    gap: var(--sp-4);
    flex-wrap: wrap;
    margin: 0 0 var(--sp-3);
    font-size: var(--fs-sm);
  }
  .filter label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .tabelle-karte {
    overflow-x: auto;
  }
  .lagen td {
    vertical-align: top;
  }
  .lagen td {
    padding-block: 6px;
  }
  .projekt {
    display: inline-flex;
    flex-direction: column;
    text-decoration: none;
    color: inherit;
  }
  .pillen {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
    align-items: center;
    margin-top: 2px;
  }
  .entfernen {
    margin-left: auto;
    padding: 0 6px;
    min-height: 22px;
  }
  .projekt .nr {
    font-weight: 700;
    white-space: nowrap;
  }
  .projekt .bez {
    font-size: var(--fs-sm);
    color: var(--c-text-muted);
  }
  .projekt:hover .nr {
    text-decoration: underline;
  }
  .lage {
    display: inline-flex;
    align-items: flex-start;
    gap: 6px;
    color: inherit;
    text-decoration: none;
    max-width: 14ch;
    font-size: var(--fs-sm);
  }
  .lage :global(.ampel) {
    margin-top: 2px;
  }
  .lage:hover .lage-t {
    text-decoration: underline;
  }
  .lage-rot .lage-t {
    color: var(--c-danger-text);
    font-weight: 600;
  }
  .lage-orange .lage-t {
    color: var(--c-warn-text);
  }
  .lage-neutral .lage-t {
    color: var(--c-text-muted);
  }
  .lage-fehler .lage-t,
  .fehler-i {
    color: var(--c-danger-text);
  }
  .nm {
    max-width: 14ch;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .soll-ja,
  .soll-nein {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    white-space: nowrap;
    font-weight: 600;
  }
  .soll-ja {
    color: var(--c-ok-text);
  }
  .soll-nein {
    color: var(--c-danger-text);
  }
  .lagen td > .gruende {
    max-width: 14ch;
  }
  .gruende {
    margin: 2px 0 0;
    padding-left: 1.1em;
    font-size: var(--fs-sm);
    color: var(--c-text-muted);
  }
  .neg {
    color: var(--c-danger-text);
  }
  .legende {
    margin: var(--sp-2) 0 0;
  }
  .listen-kopf {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--sp-3);
    flex-wrap: wrap;
    margin: var(--sp-5) 0 var(--sp-2);
  }
  .listen-kopf h2 {
    margin: 0;
    font-size: var(--fs-md);
  }
  .person {
    font-size: var(--fs-sm);
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .listen {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
    gap: var(--sp-3);
  }
  .liste {
    padding: var(--sp-3) var(--sp-4);
  }
  .liste h3 {
    margin: 0 0 var(--sp-2);
    font-size: var(--fs-base);
    display: flex;
    align-items: center;
    gap: var(--sp-2);
  }
  .anz {
    font-size: var(--fs-sm);
    font-weight: 600;
    color: var(--c-text-muted);
    background: var(--c-surface-sunken);
    border-radius: 999px;
    padding: 0 8px;
  }
  .liste ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .liste li {
    display: flex;
    align-items: baseline;
    gap: var(--sp-2);
    flex-wrap: wrap;
    padding: 6px 0;
    border-top: 1px solid var(--c-border);
    font-size: var(--fs-sm);
  }
  .liste li:first-child {
    border-top: 0;
  }
  .d {
    min-width: 6ch;
    color: var(--c-text-muted);
  }
  .pnr {
    font-weight: 600;
    white-space: nowrap;
  }
  .ge {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }
  .rechts {
    margin-left: auto;
    white-space: nowrap;
  }
  .knoepfe {
    display: flex;
    gap: var(--sp-2);
    flex-wrap: wrap;
  }
  .leer {
    padding: var(--sp-5);
  }
</style>
