<script lang="ts">
  // Planung P2 – Aufgabenliste: Filter, Schnellerfassung Pendenz (Enter speichert, Fokus bleibt), Tabelle.
  import Icon from '../components/Icon.svelte';
  import AufgabeStatus from '../components/AufgabeStatus.svelte';
  import Faelligkeit from '../components/Faelligkeit.svelte';
  import { app } from '../app.svelte';
  import type { ProjektDaten } from '../../storage/repository';
  import type { Aufgabe, AufgabeArt, AufgabeStatus as Status } from '../../domain/types';
  import { heuteIso, parseDatum, zeitstempel } from '../../domain/money';
  import { neueId } from '../../domain/struktur';
  import { ART_TEXT, STATUS_REIHE, STATUS_TEXT, faelligkeit, istImVerzug, neueAufgabe, nummernVorschlag, sortiereAufgaben } from '../../domain/planung';
  import { aufgabeSpeichern, pruefe } from '../planung';
  import { mailtoLink, pendenzenListe } from '../../domain/benachrichtigung';
  import { textKontext } from '../benachrichtigung';

  let { pd, gewaehlt, onoeffne }: { pd: ProjektDaten; gewaehlt?: string; onoeffne: (id: string) => void } = $props();

  const SEITE = 200;
  const heute = $derived(heuteIso(app.jetzt));
  const alle = $derived(pd.planung.aufgaben);
  const personen = $derived(app.stand?.personen.personen ?? []);
  const personNach = $derived(new Map(personen.map((p) => [p.id, p])));
  const elementNach = $derived(new Map(pd.projekt.elemente.map((e) => [e.id, e])));
  const projektNr = $derived(pd.projekt.projektNr);

  // ---- Filter
  let fPerson = $state('');
  let fStatus = $state<'' | 'nichtErledigt' | Status>('');
  let fArt = $state<'' | AufgabeArt>('');
  let fBis = $state('');
  let fVerzug = $state(false);
  let fText = $state('');
  let limit = $state(SEITE);
  const filterAktiv = $derived(!!(fPerson || fStatus || fArt || fBis || fVerzug || fText));
  function filterLeeren() {
    fPerson = fStatus = fArt = fBis = fText = '';
    fVerzug = false;
  }

  const zeilen = $derived.by(() => {
    const bis = fBis.trim() ? parseDatum(fBis) : null;
    const q = fText.trim().toLowerCase();
    const l = alle.filter((a) => {
      if (a.art === 'phase') return false;
      if (fPerson && (fPerson === '-' ? !!a.verantwortlich : a.verantwortlich !== fPerson)) return false;
      if (fStatus === 'nichtErledigt' ? a.status === 'erledigt' : fStatus && a.status !== fStatus) return false;
      if (fArt && a.art !== fArt) return false;
      if (bis) {
        const f = faelligkeit(a);
        if (!f || f > bis) return false;
      }
      if (fVerzug && !istImVerzug(a, heute)) return false;
      if (q && !`${a.nr} ${a.titel} ${a.quelle ?? ''} ${a.notiz ?? ''} ${a.wartetAuf ?? ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
    // Offene zuerst nach Fälligkeit, Erledigte am Schluss
    const s = sortiereAufgaben(l);
    return [...s.filter((a) => a.status !== 'erledigt'), ...s.filter((a) => a.status === 'erledigt')];
  });
  /** D5 Stufe 1: offene Aufgaben der gefilterten Person per Mail */
  const listenMail = $derived.by(() => {
    const p = fPerson && fPerson !== '-' ? personNach.get(fPerson) : undefined;
    if (!p) return null;
    const l = pendenzenListe(p.id, textKontext(pd));
    return { person: p, anzahl: l.anzahl, ...mailtoLink(p.email ? [p.email] : [], l.betreff, l.text) };
  });
  const anzahlVerzug = $derived(zeilen.filter((a) => istImVerzug(a, heute)).length);

  function kurzElement(id?: string): string {
    const e = id ? elementNach.get(id) : undefined;
    if (!e) return '';
    return e.nummer.startsWith(projektNr) ? e.nummer.slice(projektNr.length) : e.nummer; // K3: Kurznummer
  }

  // ---- Schnellerfassung Pendenz
  let sTitel = $state('');
  let sPerson = $state('');
  let sFaellig = $state('');
  let sElement = $state('');
  let sQuelle = $state('');
  let sFehler = $state('');
  let sWarnungen = $state<string[]>([]);
  let sBestaetigt = '';
  let sLaeuft = $state(false);
  let titelFeld: HTMLInputElement | undefined = $state();

  $effect(() => {
    if (app.fokusSchnellPlanung) {
      app.fokusSchnellPlanung = false;
      titelFeld?.focus();
    }
  });

  async function hinzufuegen(e: SubmitEvent) {
    e.preventDefault();
    sFehler = '';
    if (!sTitel.trim()) return void (sFehler = 'Titel eingeben');
    const faellig = sFaellig.trim() ? parseDatum(sFaellig) : undefined;
    if (faellig === null) return void (sFehler = 'Fällig: ungültiges Datum (TT.MM.JJJJ)');
    const a: Aufgabe = neueAufgabe(
      'pendenz',
      {
        id: neueId(),
        nr: nummernVorschlag(alle, 'pendenz'),
        titel: sTitel,
        ...(sPerson ? { verantwortlich: sPerson } : {}),
        ...(faellig ? { faelligAm: faellig } : {}),
        ...(sElement ? { elementId: sElement } : {}),
        ...(sQuelle.trim() ? { quelle: sQuelle } : {}),
      },
      zeitstempel(),
    );
    const p = pruefe(pd, a);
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
    const ok = await aufgabeSpeichern(pd, a, p.warnungen);
    sLaeuft = false;
    if (ok) {
      sTitel = ''; // Person, Fälligkeit, Bezug, Quelle bleiben (Sitzung)
      titelFeld?.focus();
    }
  }
</script>

<div class="filter karte" role="search" aria-label="Aufgaben filtern">
  <div class="feld"><label for="pf-person">Person</label>
    <select id="pf-person" bind:value={fPerson}>
      <option value="">Alle</option>
      {#each personen.filter((p) => p.aktiv || alle.some((a) => a.verantwortlich === p.id)) as p (p.id)}<option value={p.id}>{p.kuerzel} – {p.name}</option>{/each}
      <option value="-">ohne Verantwortliche</option>
    </select>
  </div>
  <div class="feld"><label for="pf-status">Status</label>
    <select id="pf-status" bind:value={fStatus}>
      <option value="">Alle</option>
      <option value="nichtErledigt">nicht erledigt</option>
      {#each STATUS_REIHE as s (s)}<option value={s}>{STATUS_TEXT[s]}</option>{/each}
    </select>
  </div>
  <div class="feld"><label for="pf-art">Art</label>
    <select id="pf-art" bind:value={fArt}>
      <option value="">Alle</option>
      {#each ['pendenz', 'vorgang', 'meilenstein'] as const as x (x)}<option value={x}>{ART_TEXT[x]}</option>{/each}
    </select>
  </div>
  <div class="feld datum"><label for="pf-bis">fällig bis</label><input id="pf-bis" bind:value={fBis} placeholder="TT.MM.JJJJ" /></div>
  <label class="check"><input type="checkbox" bind:checked={fVerzug} /> nur im Verzug</label>
  <div class="feld text"><label for="pf-text">Text</label><input id="pf-text" type="search" bind:value={fText} placeholder="Titel, Quelle, Nr. …" /></div>
  {#if listenMail}<a class="btn btn-sm" href={listenMail.link} title={listenMail.person.email ? `An ${listenMail.person.email}` : 'Keine E-Mail hinterlegt – Empfänger in Outlook eintragen'}><Icon name="doc" size={12} /> Offene ({listenMail.anzahl}) per Mail an {listenMail.person.kuerzel}{#if !listenMail.person.email}<span class="hinweis"> (ohne E-Mail)</span>{/if}</a>{/if}
  {#if filterAktiv}<button class="btn btn-sm" onclick={filterLeeren}><Icon name="x" size={12} /> Zurücksetzen</button>{/if}
  <span class="hinweis anzahl">{zeilen.length} von {alle.filter((a) => a.art !== 'phase').length}{#if anzahlVerzug} · <span class="rot"><Icon name="alert" size={12} /> {anzahlVerzug} im Verzug</span>{/if}</span>
</div>

<form class="karte schnell" onsubmit={hinzufuegen} aria-label="Neue Pendenz">
  <div class="schnell-zeile">
    <div class="schnell-titel"><Icon name="plus" size={14} /> <strong>Neue Pendenz</strong></div>
    <div class="feld s-titel"><label for="sp-titel">Titel <span class="hinweis">Enter speichert, Fokus bleibt hier</span></label><input id="sp-titel" bind:this={titelFeld} bind:value={sTitel} placeholder="Was ist zu tun? z. B. «Wartungsvertrag klären»" /></div>
    <div class="feld"><label for="sp-person">Verantwortlich</label>
      <select id="sp-person" bind:value={sPerson}>
        <option value="">– offen –</option>
        {#each personen.filter((p) => p.aktiv) as p (p.id)}<option value={p.id}>{p.kuerzel} – {p.name}</option>{/each}
      </select>
    </div>
    <div class="feld s-datum"><label for="sp-faellig">Fällig</label><input id="sp-faellig" bind:value={sFaellig} placeholder="TT.MM.JJJJ" /></div>
    <div class="feld"><label for="sp-el">Bezug Kostenelement</label>
      <select id="sp-el" bind:value={sElement}>
        <option value="">– kein –</option>
        {#each pd.projekt.elemente as e (e.id)}<option value={e.id}>{e.nummer} · {e.bezeichnung}</option>{/each}
      </select>
    </div>
    <div class="feld"><label for="sp-quelle">Quelle</label><input id="sp-quelle" bind:value={sQuelle} placeholder="z. B. Sitzung 11.12.2026" /></div>
    <button class="btn btn-primary" type="submit" disabled={sLaeuft}><Icon name="plus" size={14} /> {sWarnungen.length ? 'Trotzdem hinzufügen' : 'Hinzufügen'}</button>
  </div>
  {#if sFehler}<p class="fehlertext" role="alert">{sFehler}</p>{/if}
  {#if sWarnungen.length}
    <div role="alert">
      {#each sWarnungen as w (w)}<p class="warntext">⚠ {w}</p>{/each}
      <p class="hinweis">Nochmals Enter bestätigt die Warnung(en).</p>
    </div>
  {/if}
</form>

<div class="karte tabelle">
  <table class="daten">
    <thead>
      <tr>
        <th>Nr.</th>
        <th>Titel</th>
        <th>Art</th>
        <th><abbr title="Verantwortlich">Verantw.</abbr></th>
        <th aria-sort="ascending">Fällig</th>
        <th>Status</th>
        <th>Bezug</th>
        <th>Quelle</th>
      </tr>
    </thead>
    <tbody>
      {#each zeilen.slice(0, limit) as a (a.id)}
        {@const p = a.verantwortlich ? personNach.get(a.verantwortlich) : undefined}
        <tr class:gewaehlt={a.id === gewaehlt} class:erledigt={a.status === 'erledigt'} onclick={() => onoeffne(a.id)}>
          <td class="mono nr">{a.nr}</td>
          <td class="titel">
            <button class="zeilenlink" data-zeile={a.id} onclick={(e) => { e.stopPropagation(); onoeffne(a.id); }}>{a.titel}</button>
            {#if a.art === 'vorgang'}<span class="muted klein">· {Math.round((a.fortschrittBp ?? 0) / 100)} %</span>{/if}
          </td>
          <td><span class="art art-{a.art}">{#if a.art === 'meilenstein'}<Icon name="diamond" size={10} />{/if}{ART_TEXT[a.art]}</span></td>
          <td>{#if p}<span class="kuerzel" title={p.name}>{p.kuerzel}</span>{:else}<span class="muted">–</span>{/if}</td>
          <td><Faelligkeit {a} {alle} {heute} /></td>
          <td class="status"><AufgabeStatus status={a.status} wartetAuf={a.wartetAuf} /></td>
          <td class="mono muted" title={a.elementId ? `${elementNach.get(a.elementId)?.nummer ?? ''} ${elementNach.get(a.elementId)?.bezeichnung ?? 'Element fehlt'}` : ''}>{kurzElement(a.elementId) || '–'}</td>
          <td class="muted quelle">{a.quelle ?? ''}</td>
        </tr>
      {:else}
        <tr><td colspan="8" class="muted leer">{alle.some((a) => a.art !== 'phase') ? 'Keine Aufgaben für diesen Filter.' : 'Noch keine Aufgaben. Oben eine Pendenz erfassen oder «Vorgang / Meilenstein» wählen.'}</td></tr>
      {/each}
    </tbody>
  </table>
  {#if zeilen.length > limit}
    <div class="mehr">
      <span class="hinweis">{limit} von {zeilen.length} angezeigt</span>
      <button class="btn btn-sm" onclick={() => (limit += SEITE)}>Weitere anzeigen</button>
      <button class="btn btn-sm" onclick={() => (limit = zeilen.length)}>Alle anzeigen</button>
    </div>
  {/if}
</div>

<style>
  .filter {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-2) var(--sp-3);
    align-items: flex-end;
    padding: var(--sp-3) var(--sp-4);
    margin-bottom: var(--sp-3);
  }
  .filter .feld select {
    min-width: 130px;
  }
  .datum input {
    width: 120px;
  }
  .text input {
    width: 200px;
  }
  .check {
    display: flex;
    gap: 6px;
    align-items: center;
    height: 32px;
  }
  .anzahl {
    margin-left: auto;
    align-self: center;
  }
  .rot {
    color: var(--c-danger-text);
    font-weight: 600;
  }
  .schnell {
    padding: var(--sp-3) var(--sp-4);
    margin-bottom: var(--sp-4);
  }
  .schnell-zeile {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-2);
    align-items: flex-end;
  }
  .schnell-zeile > .feld {
    flex: 1 1 150px;
    min-width: 0;
  }
  .schnell-zeile > .s-titel {
    flex: 3 1 280px;
  }
  .schnell-zeile > .s-datum {
    flex: 0 0 120px;
  }
  .schnell-titel {
    display: flex;
    align-items: center;
    gap: 4px;
    height: 32px;
  }
  .warntext {
    color: var(--c-warn-text);
    margin: var(--sp-2) 0 0;
  }
  .tabelle {
    overflow: auto;
  }
  tbody tr {
    cursor: pointer;
  }
  tr.gewaehlt td {
    background: var(--c-primary-soft);
  }
  tr.gewaehlt td:first-child {
    box-shadow: inset 3px 0 0 var(--c-primary);
  }
  tr.erledigt .titel,
  tr.erledigt .nr {
    color: var(--c-text-muted);
  }
  .nr {
    white-space: nowrap;
  }
  .titel {
    min-width: 220px;
  }
  .zeilenlink {
    border: 0;
    background: none;
    padding: 0;
    font: inherit;
    font-weight: 600;
    color: inherit;
    cursor: pointer;
    text-align: left;
  }
  tr.erledigt .zeilenlink {
    font-weight: 400;
  }
  .zeilenlink:hover {
    text-decoration: underline;
  }
  .klein {
    font-size: var(--fs-xs);
  }
  .art {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-size: var(--fs-xs);
    font-weight: 600;
    border: 1px solid var(--c-border-strong);
    border-radius: var(--r-sm);
    padding: 0 6px;
    white-space: nowrap;
  }
  .art-vorgang,
  .art-meilenstein {
    color: var(--c-primary);
    border-color: var(--c-primary);
    background: var(--c-primary-soft);
  }
  .kuerzel {
    display: inline-block;
    font-size: var(--fs-xs);
    font-weight: 700;
    background: var(--c-surface-sunken);
    border-radius: 999px;
    padding: 1px 7px;
  }
  .status {
    white-space: nowrap;
  }
  .quelle {
    white-space: nowrap;
    max-width: 180px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .leer {
    padding: var(--sp-6) var(--sp-2);
  }
  .mehr {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
    padding: var(--sp-3);
  }
</style>
