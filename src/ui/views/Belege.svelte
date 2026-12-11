<script lang="ts">
  // Belegliste: Schnellerfassung (eine Zeile), Filter, sortierbare dichte Tabelle.
  import { projektPfad } from '../navigation';
  import KostenTabs from '../components/KostenTabs.svelte';
  import Seitenkopf from '../components/Seitenkopf.svelte';
  import Icon from '../components/Icon.svelte';
  import { SEITE } from '../format';
  import { app, routeZuHash } from '../app.svelte';
  import type { ProjektDaten } from '../../storage/repository';
  import type { Beleg, BelegTyp, Lieferant } from '../../domain/types';
  import { baueIndex, neueId } from '../../domain/struktur';
  import { betraegeAusBrutto, betraegeAusNetto, normalisiere, positionenNachNetto, pruefeBeleg, TYP_TEXT } from '../../domain/beleg';
  import { formatBetrag, formatDatum, formatProzentBp, heuteIso, parseBetrag, parseDatum, summe, zeitstempel } from '../../domain/money';

  let { pd, element }: { pd: ProjektDaten; element?: string } = $props();
  const pp = $derived({ ordner: pd.ordner, projektNr: pd.projekt.projektNr });

  const idx = $derived(baueIndex(pd.projekt.elemente));
  const blaetter = $derived(idx.reihenfolge.filter((e) => idx.istBlatt(e.id)));
  const lieferanten = $derived(app.stand?.lieferanten.lieferanten ?? []);
  const liefName = $derived(new Map(lieferanten.map((l) => [l.id, l.name])));
  const basis = $derived(app.config?.vergleichsbasis ?? 'netto');
  const heute = heuteIso();

  // ------------------------------------------------------------------ Filter + Sortierung
  let fTyp = $state<'' | BelegTyp>('');
  let fLief = $state('');
  // svelte-ignore state_referenced_locally
  let fElement = $state(element ?? '');
  let fVon = $state('');
  let fBis = $state('');
  let fText = $state('');
  let fStatus = $state<'' | 'offen' | 'ueberfaellig' | 'bezahlt'>('');
  let sortSp = $state<'datum' | 'typ' | 'nr' | 'lieferant' | 'netto' | 'brutto' | 'faellig'>('datum');
  let sortAuf = $state(false);

  $effect(() => {
    if (!app.fokusSchnell) return;
    app.fokusSchnell = false;
    queueMicrotask(() => document.getElementById('sb-el')?.focus());
  });

  // QA B8: Route von aussen geändert (z. B. Register «Belege») → Filter übernehmen statt Adresse zurückschreiben
  // svelte-ignore state_referenced_locally
  let letztesProp = element;
  $effect.pre(() => {
    if (element !== letztesProp) {
      letztesProp = element;
      fElement = element ?? '';
    }
  });

  // Elementfilter in der Adresse nachführen (Link teilbar, «Zurück» behält den Filter)
  $effect(() => {
    const el = fElement || undefined;
    if (el !== element) app.ersetze({ seite: 'projekt', ordner: pd.ordner, ansicht: 'belege', ...(el ? { element: el } : {}) });
  });

  function zahlStatus(b: Beleg): { text: string; klasse: string; key: string } {
    if (b.typ === 'bestellung') return b.bestellungErledigt ? { text: 'erledigt', klasse: 'pille-abgeschlossen', key: '' } : { text: 'offen', klasse: 'pille-freigegeben', key: '' };
    if (b.typ === 'offerte') return { text: '–', klasse: '', key: '' };
    if (b.bezahltAm) return { text: `bezahlt ${formatDatum(b.bezahltAm)}`, klasse: 'pille-abgeschlossen', key: 'bezahlt' };
    if (b.faelligAm && b.faelligAm < heute) return { text: 'überfällig', klasse: 'pille-ueber', key: 'ueberfaellig' };
    return { text: 'offen', klasse: 'pille-geplant', key: 'offen' };
  }

  let limit = $state(SEITE);
  const zeilen = $derived.by(() => {
    const von = fVon ? parseDatum(fVon) : null;
    const bis = fBis ? parseDatum(fBis) : null;
    const q = fText.trim().toLowerCase();
    const elIds = fElement ? new Set(idx.teilbaum(fElement).map((e) => e.id)) : null;
    const liste = pd.belege.belege
      .filter((b) => !fTyp || b.typ === fTyp)
      .filter((b) => !fLief || b.lieferantId === fLief)
      .filter((b) => !elIds || b.positionen.some((p) => elIds.has(p.elementId)))
      .filter((b) => (!von || b.datum >= von) && (!bis || b.datum <= bis))
      .filter((b) => !fStatus || (fStatus === 'offen' ? zahlStatus(b).key === 'offen' || zahlStatus(b).key === 'ueberfaellig' : zahlStatus(b).key === fStatus))
      .filter(
        (b) =>
          !q ||
          `${b.belegNr} ${liefName.get(b.lieferantId) ?? ''} ${b.bemerkung ?? ''} ${b.positionen.map((p) => idx.byId.get(p.elementId)?.nummer ?? '').join(' ')}`
            .toLowerCase()
            .includes(q),
      )
      .map((b) => {
        // Bei Elementfilter nur den Anteil auf diesem Teilbaum zählen
        const pos = elIds ? b.positionen.filter((p) => elIds.has(p.elementId)) : b.positionen;
        return {
          b,
          netto: summe(pos.map((p) => p.nettoChfRp)),
          brutto: summe(pos.map((p) => p.bruttoChfRp)),
          lieferant: liefName.get(b.lieferantId) ?? '?',
          elemente: b.positionen.map((p) => idx.byId.get(p.elementId)?.nummer.replace(pd.projekt.projektNr, '') ?? '?'),
          status: zahlStatus(b),
        };
      });
    const dir = sortAuf ? 1 : -1;
    const wert = (z: (typeof liste)[number]): string | number => {
      switch (sortSp) {
        case 'typ':
          return z.b.typ;
        case 'nr':
          return z.b.belegNr;
        case 'lieferant':
          return z.lieferant.toLowerCase();
        case 'netto':
          return z.netto;
        case 'brutto':
          return z.brutto;
        case 'faellig':
          return z.b.faelligAm ?? '';
        default:
          return z.b.datum + z.b.erfasst;
      }
    };
    return liste.sort((a, b) => {
      const x = wert(a);
      const y = wert(b);
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'de-CH', { numeric: true })) * dir;
    });
  });

  const summen = $derived.by(() => {
    const s = { offerte: 0, bestellung: 0, rechnung: 0 };
    for (const z of zeilen) s[z.b.typ] += basis === 'netto' ? z.netto : z.brutto;
    return s;
  });

  function sortiere(sp: typeof sortSp) {
    if (sortSp === sp) sortAuf = !sortAuf;
    else {
      sortSp = sp;
      sortAuf = sp === 'lieferant' || sp === 'nr' || sp === 'typ';
    }
  }
  const ariaSort = (sp: typeof sortSp) => (sortSp === sp ? (sortAuf ? 'ascending' : 'descending') : 'none');
  const filterAktiv = $derived(!!(fTyp || fLief || fElement || fVon || fBis || fText || fStatus));
  function filterLeeren() {
    fTyp = fLief = fElement = fVon = fBis = fText = fStatus = '';
  }

  // ------------------------------------------------------------------ Schnellerfassung
  let sDatum = $state(formatDatum(heuteIso()));
  let sElement = $state('');
  let sText = $state('');
  let sBetrag = $state('');
  let sInkl = $state(true);
  let sSatz = $state((app.config?.mwstSaetze.find((s) => s.standard) ?? app.config?.mwstSaetze[0])?.code ?? '');
  let sLief = $state('');
  let sFehler = $state('');
  /** QA B8: Warnungen anzeigen; zweites Enter/«Trotzdem buchen» bestätigt genau diese Warnungen */
  let sWarnungen = $state<string[]>([]);
  let sBestaetigt = '';
  let sLaeuft = $state(false);
  let datumFeld: HTMLInputElement | undefined = $state();

  function naechsteSbNr(): string {
    let max = 0;
    for (const b of pd.belege.belege) {
      const m = /^SB-(\d+)$/.exec(b.belegNr);
      if (m) max = Math.max(max, Number(m[1]));
    }
    return `SB-${String(max + 1).padStart(4, '0')}`;
  }

  async function schnellBuchen(e: SubmitEvent) {
    e.preventDefault();
    sFehler = '';
    const datum = parseDatum(sDatum);
    const betrag = parseBetrag(sBetrag);
    const satz = app.config?.mwstSaetze.find((s) => s.code === sSatz)?.satzBp;
    if (!datum) return void (sFehler = 'Datum ungültig');
    if (!sElement) return void (sFehler = 'Element wählen');
    if (betrag === null || betrag === 0) return void (sFehler = 'Betrag ungültig');
    if (!sText.trim()) return void (sFehler = 'Buchungstext ist Pflicht');
    if (satz === undefined) return void (sFehler = 'MWST-Satz wählen');

    const name = sLief.trim() || 'Diverse (Schnellbuchung)';
    let lief: Lieferant | undefined = lieferanten.find((l) => normalisiere(l.name) === normalisiere(name));
    const neuerLieferant = lief ? undefined : { id: neueId(), name, stichworte: [name] };
    lief ??= neuerLieferant!;
    const t = sInkl ? betraegeAusBrutto(betrag, satz) : betraegeAusNetto(betrag, satz);
    const jetzt = zeitstempel();
    const b: Beleg = {
      id: neueId(),
      typ: 'rechnung',
      lieferantId: lief.id,
      belegNr: naechsteSbNr(),
      datum,
      waehrung: 'CHF',
      ...t,
      mwstSatzBp: satz,
      positionen: positionenNachNetto({ ...t, waehrung: 'CHF' }, [{ elementId: sElement, nettoBwRp: t.nettoRp }]),
      offerteId: null,
      bestellungId: null,
      bestellungErledigt: false,
      bemerkung: sText.trim(),
      dokument: null,
      erfasst: jetzt,
      geaendert: jetzt,
    };
    const p = pruefeBeleg(b, {
      elemente: pd.projekt.elemente,
      belege: pd.belege.belege,
      alleBelege: app.alleBelege(),
      lieferanten: neuerLieferant ? [...lieferanten, neuerLieferant] : lieferanten,
      config: app.config ?? undefined,
      personal: pd.personal.buchungen,
    });
    if (p.fehler.length) return void (sFehler = p.fehler.join(' · '));
    const schluessel = JSON.stringify(p.warnungen);
    if (p.warnungen.length && schluessel !== sBestaetigt) {
      sWarnungen = p.warnungen;
      sBestaetigt = schluessel;
      return;
    }
    sWarnungen = [];
    sBestaetigt = '';
    sLaeuft = true;
    const ok = await app.belegSpeichern(pd.ordner, b, {
      ...(neuerLieferant ? { neuerLieferant } : {}),
      ...(p.warnungen.length ? { bestaetigteWarnungen: p.warnungen } : {}),
    });
    sLaeuft = false;
    if (ok) {
      sText = '';
      sBetrag = '';
      datumFeld?.focus();
    }
  }
</script>

<Seitenkopf pfad={projektPfad(pp, 'kosten')} titel="Belege" testdaten={pd.projekt.testdaten}>
  {#snippet aktionen()}
    <a class="btn btn-primary" href={routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'belege', beleg: 'neu' })}><Icon name="plus" /> Beleg erfassen (PDF)</a>
  {/snippet}
</Seitenkopf>
<KostenTabs {pd} aktiv="belege" />

<form class="karte schnell" onsubmit={schnellBuchen} aria-label="Schnellerfassung">
  <div class="schnell-titel"><strong>Schnellerfassung</strong><span class="hinweis">Rechnung ohne PDF, z. B. Spesen · Enter = buchen</span></div>
  <div class="schnell-zeile">
    <div class="feld"><label for="sb-datum">Datum</label><input id="sb-datum" bind:this={datumFeld} bind:value={sDatum} placeholder="TT.MM.JJJJ" /></div>
    <div class="feld el">
      <label for="sb-el">Element</label>
      <select id="sb-el" bind:value={sElement}>
        <option value="">– wählen –</option>
        {#each blaetter as e (e.id)}<option value={e.id}>{e.nummer} · {e.bezeichnung}</option>{/each}
      </select>
    </div>
    <div class="feld txt"><label for="sb-text">Buchungstext</label><input id="sb-text" bind:value={sText} placeholder="z. B. Spesen Abnahme FAT" /></div>
    <div class="feld"><label for="sb-lief">Lieferant (optional)</label><input id="sb-lief" bind:value={sLief} list="sb-lieferanten" placeholder="Diverse" /></div>
    <datalist id="sb-lieferanten">{#each lieferanten as l (l.id)}<option value={l.name}></option>{/each}</datalist>
    <div class="feld betrag"><label for="sb-betrag">Betrag CHF</label><input id="sb-betrag" class="num" bind:value={sBetrag} inputmode="decimal" placeholder="0.00" /></div>
    <div class="feld">
      <label for="sb-inkl">Betrag ist</label>
      <select id="sb-inkl" bind:value={sInkl}><option value={true}>inkl. MWST</option><option value={false}>exkl. MWST</option></select>
    </div>
    <div class="feld">
      <label for="sb-satz">MWST</label>
      <select id="sb-satz" bind:value={sSatz}>
        {#each app.config?.mwstSaetze ?? [] as s (s.code)}<option value={s.code}>{formatProzentBp(s.satzBp, 1)}</option>{/each}
      </select>
    </div>
    <button class="btn btn-primary buchen" type="submit" disabled={sLaeuft}>{sWarnungen.length ? 'Trotzdem buchen' : 'Buchen'}</button>
  </div>
  {#if sFehler}<p class="fehlertext" role="alert">{sFehler}</p>{/if}
  {#if sWarnungen.length}
    <div role="alert">
      {#each sWarnungen as w}<p class="warntext">⚠ {w}</p>{/each}
      <p class="hinweis">Nochmals Enter oder «Trotzdem buchen» bestätigt die Warnung(en).</p>
    </div>
  {/if}
</form>

<div class="filter" role="search" aria-label="Belege filtern">
  <select bind:value={fTyp} aria-label="Typ">
    <option value="">Alle Typen</option>
    <option value="offerte">Offerten</option>
    <option value="bestellung">Bestellungen</option>
    <option value="rechnung">Rechnungen</option>
  </select>
  <select bind:value={fLief} aria-label="Lieferant">
    <option value="">Alle Lieferanten</option>
    {#each lieferanten.filter((l) => pd.belege.belege.some((b) => b.lieferantId === l.id)) as l (l.id)}<option value={l.id}>{l.name}</option>{/each}
  </select>
  <select bind:value={fElement} aria-label="Element" class="el-filter">
    <option value="">Alle Elemente</option>
    {#each idx.reihenfolge as e (e.id)}<option value={e.id}>{'  '.repeat(idx.ebene(e.id))}{e.nummer} · {e.bezeichnung}</option>{/each}
  </select>
  <select bind:value={fStatus} aria-label="Zahlstatus">
    <option value="">Alle Status</option>
    <option value="offen">offen (inkl. überfällig)</option>
    <option value="ueberfaellig">überfällig</option>
    <option value="bezahlt">bezahlt</option>
  </select>
  <input bind:value={fVon} placeholder="von TT.MM.JJJJ" aria-label="Datum von" class="datum" />
  <input bind:value={fBis} placeholder="bis TT.MM.JJJJ" aria-label="Datum bis" class="datum" />
  <input type="search" bind:value={fText} placeholder="Text, Nr., Lieferant …" aria-label="Textsuche" />
  {#if filterAktiv}<button class="btn btn-sm" onclick={filterLeeren}><Icon name="x" size={12} /> Filter leeren</button>{/if}
  <span class="hinweis anzahl">{zeilen.length} von {pd.belege.belege.length}</span>
</div>

<div class="karte tabelle">
  <table class="daten">
    <thead>
      <tr>
        <th aria-sort={ariaSort('datum')}><button class="sort" onclick={() => sortiere('datum')}>Datum</button></th>
        <th aria-sort={ariaSort('typ')}><button class="sort" onclick={() => sortiere('typ')}>Typ</button></th>
        <th aria-sort={ariaSort('nr')}><button class="sort" onclick={() => sortiere('nr')}>Beleg-Nr.</button></th>
        <th aria-sort={ariaSort('lieferant')}><button class="sort" onclick={() => sortiere('lieferant')}>Lieferant</button></th>
        <th>Element</th>
        <th class="num" aria-sort={ariaSort('netto')}><button class="sort" onclick={() => sortiere('netto')}>Netto CHF</button></th>
        <th class="num" aria-sort={ariaSort('brutto')}><button class="sort" onclick={() => sortiere('brutto')}>Brutto CHF</button></th>
        <th aria-sort={ariaSort('faellig')}><button class="sort" onclick={() => sortiere('faellig')}>Fällig</button></th>
        <th>Status</th>
        <th><span class="sr-only">PDF</span></th>
      </tr>
    </thead>
    <tbody>
      {#each zeilen.slice(0, limit) as z (z.b.id)}
        <tr onclick={() => app.gehe({ seite: 'projekt', ordner: pd.ordner, ansicht: 'belege', beleg: z.b.id })}>
          <td class="num-l">{formatDatum(z.b.datum)}</td>
          <td><span class="typ typ-{z.b.typ}">{TYP_TEXT[z.b.typ]}</span></td>
          <td><a class="mono" href={routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'belege', beleg: z.b.id })} onclick={(e) => e.stopPropagation()}>{z.b.belegNr}</a></td>
          <td>{z.lieferant}</td>
          <td class="muted el-spalte" title={z.elemente.join(', ')}>{z.elemente.join(', ')}</td>
          <td class="num" class:neg={z.netto < 0}>{formatBetrag(z.netto)}</td>
          <td class="num" class:neg={z.brutto < 0}>{formatBetrag(z.brutto)}{z.b.waehrung !== 'CHF' ? ' *' : ''}</td>
          <td class="num-l">{formatDatum(z.b.faelligAm)}</td>
          <td>{#if z.status.klasse}<span class="pille {z.status.klasse}">{z.status.text}</span>{:else}<span class="muted">–</span>{/if}</td>
          <td>{#if z.b.dokument}<span title={z.b.dokument}><Icon name="doc" size={14} /><span class="sr-only">PDF vorhanden</span></span>{/if}</td>
        </tr>
      {:else}
        <tr><td colspan="10" class="muted leer">{pd.belege.belege.length ? 'Keine Belege für diesen Filter.' : 'Noch keine Belege. Oben per Schnellerfassung buchen oder «Beleg erfassen (PDF)».'}</td></tr>
      {/each}
    </tbody>
    {#if zeilen.length}
      <tfoot>
        <tr>
          <td colspan="5">Summe gefiltert ({basis}){fElement ? ' – nur Anteil des gewählten Elements' : ''}</td>
          <td colspan="5" class="summen">
            {#if summen.rechnung}<span>Rechnungen <strong>{formatBetrag(summen.rechnung)}</strong></span>{/if}
            {#if summen.bestellung}<span>Bestellungen <strong>{formatBetrag(summen.bestellung)}</strong></span>{/if}
            {#if summen.offerte}<span>Offerten <strong>{formatBetrag(summen.offerte)}</strong></span>{/if}
          </td>
        </tr>
      </tfoot>
    {/if}
  </table>
{#if zeilen.length > limit}
    <div class="mehr">
      <span class="hinweis">{limit} von {zeilen.length} angezeigt</span>
      <button class="btn btn-sm" onclick={() => (limit += SEITE)}>Weitere {Math.min(SEITE, zeilen.length - limit)} anzeigen</button>
      <button class="btn btn-sm" onclick={() => (limit = zeilen.length)}>Alle anzeigen</button>
    </div>
  {/if}
  {#if zeilen.some((z) => z.b.waehrung !== 'CHF')}<p class="hinweis fussnote">* Fremdwährung, umgerechnet zum erfassten Kurs</p>{/if}
</div>

<style>
  .mehr {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
    padding: var(--sp-3);
  }

  .schnell {
    padding: var(--sp-3) var(--sp-4);
    margin-bottom: var(--sp-4);
  }
  .schnell-titel {
    display: flex;
    gap: var(--sp-3);
    align-items: baseline;
    margin-bottom: var(--sp-2);
  }
  .schnell-zeile {
    display: grid;
    grid-template-columns: 110px minmax(200px, 1.6fr) minmax(160px, 1.4fr) minmax(130px, 1fr) 110px 125px 85px auto;
    gap: var(--sp-2);
    align-items: end;
  }
  /* 1280–1600 px: zwei Zeilen statt Überlauf */
  @media (max-width: 1600px) {
    .schnell-zeile {
      grid-template-columns: 120px minmax(180px, 1.6fr) minmax(160px, 1.4fr) minmax(130px, 1fr);
    }
  }
  td a.mono {
    white-space: nowrap;
  }
  .filter {
    display: flex;
    gap: var(--sp-2);
    align-items: center;
    flex-wrap: wrap;
    margin-bottom: var(--sp-3);
  }
  .filter select,
  .filter input {
    height: 32px;
  }
  .el-filter {
    max-width: 260px;
  }
  .datum {
    width: 130px;
  }
  .anzahl {
    margin-left: auto;
  }
  .tabelle {
    overflow: auto;
  }
  tbody tr {
    cursor: pointer;
  }
  .sort {
    border: 0;
    background: none;
    font: inherit;
    color: inherit;
    cursor: pointer;
    padding: 0;
    font-weight: 600;
  }
  th[aria-sort='ascending'] .sort::after {
    content: ' ▲';
  }
  th[aria-sort='descending'] .sort::after {
    content: ' ▼';
  }
  .num-l {
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .el-spalte {
    max-width: 180px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .typ {
    font-size: var(--fs-xs);
    font-weight: 600;
    border: 1px solid var(--c-border-strong);
    border-radius: var(--r-sm);
    padding: 0 6px;
    white-space: nowrap;
  }
  .typ-bestellung {
    background: var(--c-primary-soft);
    color: var(--c-primary);
    border-color: var(--c-primary);
  }
  .typ-rechnung {
    background: var(--c-surface-sunken);
  }
  :global(.pille-ueber) {
    background: var(--c-danger-soft);
    color: var(--c-danger-text);
  }
  tfoot td {
    padding: var(--sp-2);
    font-weight: 600;
    background: var(--c-surface-alt);
    border-top: 2px solid var(--c-border-strong);
  }
  .summen {
    text-align: right;
  }
  .summen span {
    margin-left: var(--sp-4);
    font-variant-numeric: tabular-nums;
  }
  .leer {
    padding: var(--sp-6) var(--sp-2);
  }
  .fussnote {
    padding: var(--sp-2) var(--sp-3);
    margin: 0;
  }
</style>
