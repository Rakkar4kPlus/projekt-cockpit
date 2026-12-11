<script lang="ts">
  // Detail-Panel eines Strukturelements: Kennzahlen, Stammdaten, Budget/Nachträge bzw. Vorgabe,
  // Strukturänderungen (Unterelement, Verschieben, Löschen) und zugehörige Belege.
  import Icon from './Icon.svelte';
  import Dialog from './Dialog.svelte';
  import AmpelIcon from './AmpelIcon.svelte';
  import { app, routeZuHash } from '../app.svelte';
  import type { ProjektDaten } from '../../storage/repository';
  import {
    baueIndex,
    budgetAktuell,
    elementAendern,
    statusVererben,
    elementHinzufuegen,
    elementLoeschen,
    elementVerschieben,
    nachtragEntfernen,
    nachtragHinzufuegen,
    neueId,
  } from '../../domain/struktur';
  import { formatBetrag, parseBetrag, parseDatum, formatDatum, heuteIso, formatProzentBp, zeitstempel } from '../../domain/money';
  import { aufgabenAufElementen, elementBezugEntfernen } from '../../domain/planung';
  import { formatQuote, STATUS_TEXT } from '../format';
  import type { Status } from '../../domain/types';

  let { pd, elementId, onschliessen }: { pd: ProjektDaten; elementId: string; onschliessen: () => void } = $props();

  const idx = $derived(baueIndex(pd.projekt.elemente));
  const e = $derived(idx.byId.get(elementId)!);
  const blatt = $derived(idx.istBlatt(elementId));
  const k = $derived(app.kennzahlen(pd).get(elementId)!);
  const belegeAuf = $derived(app.belegeAuf(pd));
  const anzBelege = $derived(belegeAuf(elementId));
  const lief = $derived(new Map((app.stand?.lieferanten.lieferanten ?? []).map((l) => [l.id, l.name])));
  const belege = $derived(pd.belege.belege.filter((b) => b.positionen.some((p) => p.elementId === elementId)));
  const personal = $derived(pd.personal.buchungen.filter((b) => b.elementId === elementId));
  const personalSumme = $derived(personal.reduce((s, b) => s + b.betragRp, 0));

  // ---- Stammdaten
  let nummer = $state('');
  let bezeichnung = $state('');
  let status = $state<Status>('eroeffnet');
  let budgetText = $state('');
  let vorgabeText = $state('');
  let fehler = $state('');
  let geladenFuer = '';

  $effect(() => {
    // Formular bei Elementwechsel bzw. nach dem Speichern aus den Daten füllen
    const el = e;
    const schluessel = `${el.id}|${el.nummer}|${el.bezeichnung}|${el.status}|${el.budgetOriginalRp}|${el.budgetVorgabeRp}`;
    if (schluessel === geladenFuer) return;
    geladenFuer = schluessel;
    nummer = el.nummer;
    bezeichnung = el.bezeichnung;
    status = el.status;
    budgetText = el.budgetOriginalRp !== undefined ? formatBetrag(el.budgetOriginalRp) : '';
    vorgabeText = el.budgetVorgabeRp !== undefined ? formatBetrag(el.budgetVorgabeRp) : '';
    fehler = '';
  });

  const budgetRp = $derived(parseBetrag(budgetText));
  const vorgabeRp = $derived(vorgabeText.trim() === '' ? null : parseBetrag(vorgabeText));
  const geaendert = $derived(
    nummer.trim() !== e.nummer ||
      bezeichnung.trim() !== e.bezeichnung ||
      status !== e.status ||
      (blatt && budgetRp !== null && budgetRp !== (e.budgetOriginalRp ?? 0)) ||
      (!blatt && vorgabeRp !== (e.budgetVorgabeRp ?? null)),
  );

  async function speichern(ev: SubmitEvent) {
    ev.preventDefault();
    fehler = '';
    if (blatt && budgetRp === null) return void (fehler = 'Budget: ungültiger Betrag (z. B. 145\'000.00)');
    if (!blatt && vorgabeText.trim() !== '' && vorgabeRp === null) return void (fehler = 'Vorgabe: ungültiger Betrag');
    const alt = { nummer: e.nummer, bezeichnung: e.bezeichnung, status: e.status, budgetOriginalRp: e.budgetOriginalRp, budgetVorgabeRp: e.budgetVorgabeRp };
    const aenderung = {
      nummer,
      bezeichnung,
      status,
      ...(blatt ? { budgetOriginalRp: budgetRp! } : { budgetVorgabeRp: vorgabeRp }),
    };
    const budgetGeaendert = blatt ? budgetRp !== e.budgetOriginalRp : vorgabeRp !== (e.budgetVorgabeRp ?? null);
    await app.aendereProjekt(
      pd.ordner,
      (p) => {
        const el = elementAendern(p.elemente, elementId, aenderung);
        // QA B1: Statuswechsel oben gilt für den ganzen Teilbaum
        return { ...p, elemente: !blatt && status !== e.status ? statusVererben(el, elementId, status) : el };
      },
      [{ objekt: budgetGeaendert ? 'budget' : 'element', objektId: elementId, aktion: budgetGeaendert ? 'budget-geaendert' : 'geaendert', alt, neu: aenderung }],
      'Gespeichert',
    );
  }

  // ---- Nachträge
  let ntDatum = $state(formatDatum(heuteIso()));
  let ntBetrag = $state('');
  let ntGrund = $state('');
  let ntFehler = $state('');

  async function nachtragErfassen(ev: SubmitEvent) {
    ev.preventDefault();
    ntFehler = '';
    const datum = parseDatum(ntDatum);
    const betrag = parseBetrag(ntBetrag);
    if (!datum) return void (ntFehler = 'Datum ungültig (TT.MM.JJJJ)');
    if (betrag === null || betrag === 0) return void (ntFehler = 'Betrag ungültig (negativ = Kürzung)');
    if (!ntGrund.trim()) return void (ntFehler = 'Begründung ist Pflicht');
    const nid = neueId();
    const ok = await app.aendereProjekt(
      pd.ordner,
      (p) => ({ ...p, elemente: nachtragHinzufuegen(p.elemente, elementId, { datum, betragRp: betrag, begruendung: ntGrund }, nid) }),
      [{ objekt: 'budget', objektId: elementId, aktion: 'budget-nachtrag', neu: { id: nid, datum, betragRp: betrag, begruendung: ntGrund.trim() } }],
      'Nachtrag erfasst',
    );
    if (ok) {
      ntBetrag = '';
      ntGrund = '';
    }
  }

  async function nachtragLoeschen(nid: string) {
    const n = e.nachtraege?.find((x) => x.id === nid);
    if (!n || !confirm(`Nachtrag ${formatBetrag(n.betragRp)} vom ${formatDatum(n.datum)} löschen?`)) return;
    await app.aendereProjekt(
      pd.ordner,
      (p) => ({ ...p, elemente: nachtragEntfernen(p.elemente, elementId, nid) }),
      [{ objekt: 'budget', objektId: elementId, aktion: 'geloescht', alt: n }],
      'Nachtrag gelöscht',
    );
  }

  // ---- Unterelement
  let neuOffen = $state(false);
  let neuNr = $state('');
  let neuBez = $state('');
  let neuBudget = $state('');
  let neuFehler = $state('');

  function neuOeffnen() {
    neuNr = e.nummer + '.';
    neuBez = '';
    neuBudget = '';
    neuFehler = '';
    neuOffen = true;
  }

  async function neuAnlegen(ev: SubmitEvent) {
    ev.preventDefault();
    neuFehler = '';
    const b = neuBudget.trim() === '' ? 0 : parseBetrag(neuBudget);
    if (b === null || b < 0) return void (neuFehler = 'Budget ungültig');
    const nid = neueId();
    let uebertragen = false;
    const ok = await app.aendereProjekt(
      pd.ordner,
      (p) => {
        const r = elementHinzufuegen(p.elemente, elementId, { nummer: neuNr, bezeichnung: neuBez, budgetOriginalRp: b }, belegeAuf, nid);
        uebertragen = r.budgetUebertragen;
        return { ...p, elemente: r.elemente };
      },
      [{ objekt: 'element', objektId: nid, aktion: 'erstellt', neu: { parentId: elementId, nummer: neuNr.trim(), bezeichnung: neuBez.trim(), budgetOriginalRp: b } }],
    );
    if (ok) {
      neuOffen = false;
      app.melde('ok', uebertragen ? `Element angelegt. Budget von ${e.nummer} wurde auf das neue Element übertragen.` : 'Element angelegt');
      app.gehe({ seite: 'projekt', ordner: pd.ordner, ansicht: 'baum', element: nid });
    }
  }

  // ---- Verschieben
  let verschOffen = $state(false);
  let verschZiel = $state('');
  const ziele = $derived.by(() => {
    const ausgeschlossen = new Set(idx.teilbaum(elementId).map((x) => x.id));
    return idx.reihenfolge.filter((x) => !ausgeschlossen.has(x.id) && x.id !== e.parentId);
  });

  async function verschieben(ev: SubmitEvent) {
    ev.preventDefault();
    if (!verschZiel) return;
    const ok = await app.aendereProjekt(
      pd.ordner,
      (p) => ({ ...p, elemente: elementVerschieben(p.elemente, elementId, verschZiel, belegeAuf) }),
      [{ objekt: 'element', objektId: elementId, aktion: 'verschoben', alt: { parentId: e.parentId }, neu: { parentId: verschZiel } }],
      'Element verschoben',
    );
    if (ok) verschOffen = false;
  }

  // ---- Löschen
  async function loeschen() {
    const tb = idx.teilbaum(elementId);
    const wirdBlatt = e.parentId !== null && (idx.kinder.get(e.parentId)?.length ?? 0) === 1;
    const text =
      (tb.length > 1 ? `«${e.nummer}» und ${tb.length - 1} Unterelement(e) löschen?` : `«${e.nummer} ${e.bezeichnung}» löschen?`) +
      (wirdBlatt ? `\n\nDas übergeordnete Element wird dadurch zum Blatt mit Budget 0.00.` : '') +
      (aufgabenBezug.length
        ? `\n\n${aufgabenBezug.length} Aufgabe(n) der Planung verweisen darauf (${aufgabenBezug.map((a) => a.nr).join(', ')}). Der Bezug wird entfernt.`
        : '');
    if (!confirm(text)) return;
    const bezug = aufgabenBezug;
    const tbIds = tb.map((x) => x.id);
    // QA P2 B5: zuerst den Bezug in planung.json entfernen – scheitert das, bleibt das Element bestehen
    // (nie ein Verweis ins Leere). Scheitert danach das Löschen, fehlt nur der Bezug (protokolliert).
    if (bezug.length) {
      const jetzt = zeitstempel();
      const ok1 = await app.planungSchreiben(
        pd.ordner,
        elementBezugEntfernen(tbIds, pd.planung.aufgaben, jetzt),
        bezug.map((a) => ({ objekt: 'aufgabe' as const, objektId: a.id, aktion: 'geaendert' as const, alt: { elementId: a.elementId }, neu: { elementId: null } })),
      );
      if (!ok1) return;
    }
    let geloescht: unknown[] = [];
    const parent = e.parentId;
    const ok = await app.aendereProjekt(
      pd.ordner,
      (p) => {
        const r = elementLoeschen(p.elemente, elementId, belegeAuf);
        geloescht = r.geloescht;
        return { ...p, elemente: r.elemente };
      },
      () => [{ objekt: 'element', objektId: elementId, aktion: 'geloescht', alt: geloescht }],
      'Element gelöscht',
    );
    if (!ok && bezug.length) app.melde('info', `Element nicht gelöscht; der Aufgabenbezug (${bezug.map((a) => a.nr).join(', ')}) wurde bereits entfernt.`);
    if (ok) {
      const parentWirdBlatt = parent !== null && (idx.kinder.get(parent)?.length ?? 0) === 1;
      if (parentWirdBlatt)
        app.melde('info', `«${idx.byId.get(parent)?.nummer}» ist jetzt ein Blatt mit Budget 0.00 – bitte Budget neu erfassen.`);
      app.gehe({ seite: 'projekt', ordner: pd.ordner, ansicht: 'baum', element: parent ?? undefined });
    }
  }

  const aufgabenBezug = $derived(aufgabenAufElementen(idx.teilbaum(elementId).map((x) => x.id), pd.planung.aufgaben));
  const tbBelege = $derived(idx.teilbaum(elementId).reduce((s, x) => s + belegeAuf(x.id), 0));
</script>

<aside class="karte panel" aria-label="Details {e.nummer}">
  <div class="kopf">
    <div>
      <div class="nr">{e.nummer}</div>
      <h2>{e.bezeichnung}</h2>
      <div class="pillen">
        <span class="pille pille-{e.status}">{STATUS_TEXT[e.status]}</span>
        <AmpelIcon ampel={k.ampel} mitText />
        <span class="hinweis">{blatt ? 'Blattelement' : 'Summenelement'}</span>
      </div>
    </div>
    <button class="schliessen" onclick={onschliessen} aria-label="Details schliessen"><Icon name="x" /></button>
  </div>

  <section>
    <h3>Kennzahlen ({app.config?.vergleichsbasis} CHF)</h3>
    <dl class="kz">
      <dt>Budget</dt><dd class="num">{formatBetrag(k.budget)}</dd>
      {#if k.vorgabe !== undefined}
        <dt>Vorgabe</dt><dd class="num">{formatBetrag(k.vorgabe)}</dd>
        <dt>Abweichung</dt><dd class="num" class:warn={k.abweichung !== 0}>{(k.abweichung ?? 0) > 0 ? '+' : ''}{formatBetrag(k.abweichung ?? 0)}</dd>
      {/if}
      <dt>Obligo</dt><dd class="num">{formatBetrag(k.obligo)}</dd>
      <dt>Ist</dt><dd class="num">{formatBetrag(k.ist)}</dd>
      <dt class="linie">Rest</dt><dd class="num linie" class:neg={k.rest < 0}>{formatBetrag(k.rest)}</dd>
      <dt>Ausschöpfung</dt><dd class="num">{formatQuote(k)}</dd>
      <dt>Ist-Quote</dt><dd class="num">{k.istQuoteBp === null ? '–' : formatProzentBp(k.istQuoteBp)}</dd>
      <dt class="muted">offeriert (Info)</dt><dd class="num muted">{formatBetrag(k.offeriert)}</dd>
    </dl>
  </section>

  <section>
    <h3>Element bearbeiten</h3>
    <form class="formular" onsubmit={speichern}>
      <div class="zwei">
        <div class="feld"><label for="dp-nr">Nummer</label><input id="dp-nr" bind:value={nummer} /></div>
        <div class="feld">
          <label for="dp-status">Status</label>
          <select id="dp-status" bind:value={status}>
            {#each Object.entries(STATUS_TEXT) as [wert, text] (wert)}<option value={wert}>{text}</option>{/each}
          </select>
          {#if !blatt}<span class="hinweis">gilt für alle Unterelemente</span>{/if}
        </div>
      </div>
      <div class="feld"><label for="dp-bez">Bezeichnung</label><input id="dp-bez" bind:value={bezeichnung} /></div>
      {#if blatt}
        <div class="feld">
          <label for="dp-budget">Originalbudget CHF</label>
          <input id="dp-budget" class="num" bind:value={budgetText} aria-invalid={budgetRp === null} inputmode="decimal" />
        </div>
      {:else}
        <div class="feld">
          <label for="dp-vorgabe">Budget-Vorgabe CHF (optional)</label>
          <input id="dp-vorgabe" class="num" bind:value={vorgabeText} placeholder="leer = keine Vorgabe" aria-invalid={vorgabeText.trim() !== '' && vorgabeRp === null} inputmode="decimal" />
          <span class="hinweis">Vergleichswert, z. B. genehmigtes Budget. Abweichung zur Summe ({formatBetrag(k.budget)}) wird markiert.</span>
        </div>
      {/if}
      {#if fehler}<p class="fehlertext" role="alert">{fehler}</p>{/if}
      <div><button class="btn btn-primary btn-sm" type="submit" disabled={!geaendert}>Speichern</button></div>
    </form>
  </section>

  {#if blatt}
    <section>
      <h3>Budget & Nachträge</h3>
      <dl class="kz">
        <dt>Originalbudget</dt><dd class="num">{formatBetrag(e.budgetOriginalRp ?? 0)}</dd>
        {#each e.nachtraege ?? [] as n (n.id)}
          <dt class="nt">
            Nachtrag {formatDatum(n.datum)}
            <span class="hinweis">{n.begruendung}</span>
          </dt>
          <dd class="num nt-betrag">
            {n.betragRp > 0 ? '+' : ''}{formatBetrag(n.betragRp)}
            <button class="mini" onclick={() => nachtragLoeschen(n.id)} aria-label="Nachtrag {formatDatum(n.datum)} löschen"><Icon name="x" size={12} /></button>
          </dd>
        {/each}
        <dt class="linie"><strong>Budget aktuell</strong></dt><dd class="num linie"><strong>{formatBetrag(budgetAktuell(e))}</strong></dd>
      </dl>
      <form class="formular nachtrag" onsubmit={nachtragErfassen}>
        <div class="zwei">
          <div class="feld"><label for="nt-datum">Datum</label><input id="nt-datum" bind:value={ntDatum} placeholder="TT.MM.JJJJ" /></div>
          <div class="feld"><label for="nt-betrag">Betrag CHF (±)</label><input id="nt-betrag" class="num" bind:value={ntBetrag} placeholder="5'000.00" inputmode="decimal" /></div>
        </div>
        <div class="feld"><label for="nt-grund">Begründung</label><input id="nt-grund" bind:value={ntGrund} placeholder="z. B. Zusatzpumpe gem. Offerte" /></div>
        {#if ntFehler}<p class="fehlertext" role="alert">{ntFehler}</p>{/if}
        <div><button class="btn btn-sm" type="submit"><Icon name="plus" size={14} /> Nachtrag erfassen</button></div>
      </form>
    </section>
  {/if}

  <section>
    <h3>Struktur</h3>
    <div class="knoepfe">
      <button class="btn btn-sm" onclick={neuOeffnen} disabled={blatt && anzBelege > 0} title={blatt && anzBelege > 0 ? 'Element hat Buchungen und muss Blatt bleiben' : ''}>
        <Icon name="plus" size={14} /> Unterelement
      </button>
      {#if e.parentId !== null}
        <button class="btn btn-sm" onclick={() => { verschZiel = ''; verschOffen = true; }}><Icon name="move" size={14} /> Verschieben</button>
        <button class="btn btn-sm btn-danger" onclick={loeschen} disabled={tbBelege > 0} title={tbBelege > 0 ? `Löschen nicht möglich: ${tbBelege} Buchung(en)` : ''}>
          <Icon name="trash" size={14} /> Löschen
        </button>
      {/if}
    </div>
    {#if tbBelege > 0 && e.parentId !== null}<p class="hinweis">Löschen gesperrt: {tbBelege} Buchung(en) (Belege, Personalkosten) im Teilbaum.</p>{/if}
  </section>

  <section>
    <div class="belege-kopf">
      <h3>Belege ({belege.length})</h3>
      <button class="btn btn-sm" onclick={() => app.gehe({ seite: 'projekt', ordner: pd.ordner, ansicht: 'belege', element: elementId })} title="Belegliste mit diesem Element (inkl. Unterelemente) gefiltert öffnen">
        <Icon name="list" size={14} /> In Belegliste
      </button>
      {#if blatt}
        <a class="btn btn-sm" href={routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'belege', beleg: 'neu', element: elementId })} title="Neuen Beleg auf dieses Element erfassen">
          <Icon name="plus" size={14} /> Beleg erfassen
        </a>
      {/if}
    </div>
    {#if belege.length === 0}
      <p class="hinweis">Keine Belege direkt auf diesem Element.</p>
    {:else}
      <ul class="belege">
        {#each belege as b (b.id)}
          {@const summe = b.positionen.filter((p) => p.elementId === elementId).reduce((s, p) => s + (app.config?.vergleichsbasis === 'brutto' ? p.bruttoChfRp : p.nettoChfRp), 0)}
          <li>
            <span class="typ typ-{b.typ}">{b.typ === 'offerte' ? 'Offerte' : b.typ === 'bestellung' ? 'Bestellung' : 'Rechnung'}</span>
            <a class="mono" href={routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'belege', beleg: b.id })}>{b.belegNr}</a>
            <span class="num">{formatBetrag(summe)}</span>
            <span class="hinweis zeile2">{formatDatum(b.datum)} · {lief.get(b.lieferantId) ?? '?'}{b.waehrung !== 'CHF' ? ` · ${b.waehrung}` : ''}</span>
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  {#if personal.length}
    <section>
      <div class="belege-kopf">
        <h3>Personalkosten ({personal.length})</h3>
        <a class="btn btn-sm" href={routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'personal' })}><Icon name="clock" size={14} /> Öffnen</a>
      </div>
      <p class="hinweis">Ist {formatBetrag(personalSumme)} CHF · {[...new Set(personal.map((b) => b.monat))].length} Monat(e) · im Ist oben enthalten</p>
    </section>
  {/if}
</aside>

<Dialog offen={neuOffen} titel="Unterelement zu {e.nummer}" onschliessen={() => (neuOffen = false)}>
  <form id="neu-el" class="formular" onsubmit={neuAnlegen}>
    {#if blatt}
      <div class="banner banner-info"><Icon name="alert" /><div>«{e.nummer}» ist bisher ein Blatt. Sein Budget ({formatBetrag(budgetAktuell(e))}) und seine Nachträge werden auf das neue Element übertragen.</div></div>
    {/if}
    <div class="feld"><label for="ne-nr">Nummer</label><input id="ne-nr" bind:value={neuNr} /></div>
    <div class="feld"><label for="ne-bez">Bezeichnung</label><input id="ne-bez" bind:value={neuBez} /></div>
    {#if !(blatt && budgetAktuell(e) !== 0)}
      <div class="feld"><label for="ne-budget">Budget CHF</label><input id="ne-budget" class="num" bind:value={neuBudget} placeholder="0.00" inputmode="decimal" /></div>
    {/if}
    {#if neuFehler}<p class="fehlertext" role="alert">{neuFehler}</p>{/if}
  </form>
  {#snippet fuss()}
    <button class="btn" type="button" onclick={() => (neuOffen = false)}>Abbrechen</button>
    <button class="btn btn-primary" type="submit" form="neu-el">Anlegen</button>
  {/snippet}
</Dialog>

<Dialog offen={verschOffen} titel="«{e.nummer}» verschieben" onschliessen={() => (verschOffen = false)}>
  <form id="versch" class="formular" onsubmit={verschieben}>
    <div class="feld">
      <label for="v-ziel">Neues übergeordnetes Element</label>
      <select id="v-ziel" bind:value={verschZiel} size="10" class="liste">
        {#each ziele as z (z.id)}
          <option value={z.id}>{'  '.repeat(idx.ebene(z.id))}{z.nummer} – {z.bezeichnung}</option>
        {/each}
      </select>
      <span class="hinweis">Die Nummer wird nicht automatisch angepasst – bei Bedarf danach ändern.</span>
    </div>
  </form>
  {#snippet fuss()}
    <button class="btn" type="button" onclick={() => (verschOffen = false)}>Abbrechen</button>
    <button class="btn btn-primary" type="submit" form="versch" disabled={!verschZiel}>Verschieben</button>
  {/snippet}
</Dialog>

<style>
  .panel {
    position: sticky;
    top: 0;
    max-height: calc(100vh - var(--h-header) - 48px);
    overflow-y: auto;
  }
  @media (max-width: 1599px) {
    .panel {
      position: fixed;
      top: calc(var(--h-header) + 16px);
      right: 16px;
      width: 360px;
      max-height: calc(100vh - var(--h-header) - 32px);
      box-shadow: var(--shadow-float);
      z-index: 20;
    }
  }
  .kopf {
    display: flex;
    justify-content: space-between;
    gap: var(--sp-2);
    padding: var(--sp-4);
    border-bottom: 1px solid var(--c-border);
  }
  .nr {
    font-family: var(--mono);
    font-size: var(--fs-sm);
    color: var(--c-text-muted);
  }
  h2 {
    font-size: var(--fs-md);
    margin: 2px 0 var(--sp-2);
  }
  .pillen {
    display: flex;
    gap: var(--sp-2);
    align-items: center;
    flex-wrap: wrap;
  }
  .schliessen {
    border: 0;
    background: none;
    color: var(--c-primary);
    cursor: pointer;
    align-self: flex-start;
    padding: 4px;
  }
  section {
    padding: var(--sp-4);
    border-bottom: 1px solid var(--c-border);
  }
  section:last-child {
    border-bottom: 0;
  }
  h3 {
    font-size: var(--fs-xs);
    letter-spacing: 0.9px;
    text-transform: uppercase;
    color: var(--c-text-muted);
    margin-bottom: var(--sp-3);
  }
  .kz {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 4px var(--sp-3);
    margin: 0;
    font-size: var(--fs-table);
  }
  dd {
    margin: 0;
  }
  .linie {
    border-top: 1px solid var(--c-border);
    padding-top: 4px;
  }
  .warn {
    color: var(--c-warn-text);
    font-weight: 700;
  }
  .nt {
    display: flex;
    flex-direction: column;
  }
  .nt-betrag {
    display: flex;
    gap: 4px;
    align-items: flex-start;
    justify-content: flex-end;
  }
  .mini {
    border: 0;
    background: none;
    color: var(--c-text-muted);
    cursor: pointer;
    padding: 2px;
  }
  .mini:hover {
    color: var(--c-danger-text);
  }
  .formular {
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
  }
  .nachtrag {
    margin-top: var(--sp-4);
    padding-top: var(--sp-3);
    border-top: 1px dashed var(--c-border);
  }
  .zwei {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--sp-2);
  }
  .knoepfe {
    display: flex;
    gap: var(--sp-2);
    flex-wrap: wrap;
  }
  .belege-kopf h3 {
    flex: 1;
  }
  .belege-kopf {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--sp-2);
  }
  .belege {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--sp-2);
    font-size: var(--fs-table);
  }
  .belege li {
    display: grid;
    grid-template-columns: auto 1fr auto;
    gap: 2px var(--sp-2);
    align-items: center;
  }
  .zeile2 {
    grid-column: 2 / 4;
  }
  .typ {
    font-size: var(--fs-xs);
    font-weight: 600;
    border: 1px solid var(--c-border-strong);
    border-radius: var(--r-sm);
    padding: 0 6px;
  }
  .typ-bestellung {
    background: var(--c-primary-soft);
    color: var(--c-primary);
    border-color: var(--c-primary);
  }
  .typ-rechnung {
    background: var(--c-surface-sunken);
  }
  .liste {
    height: auto;
    padding: var(--sp-1);
    font-family: var(--mono);
    font-size: var(--fs-sm);
  }
</style>
