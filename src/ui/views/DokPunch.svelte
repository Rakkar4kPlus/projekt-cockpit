<script lang="ts">
  // Punchliste (09 Teil B, S3): Schnellerfassung oben (Enter = nächster Punkt, System/Quelle bleiben), Filter, Tabelle.
  import Icon from '../components/Icon.svelte';
  import { app } from '../app.svelte';
  import type { ProjektDaten } from '../../storage/repository';
  import { formatDatum, heuteIso, parseDatum } from '../../domain/money';
  import { sortiereSysteme } from '../../domain/dokumente';
  import { PUNCH_ARTEN, PUNCH_ART_TEXT, PUNCH_QUELLEN, PUNCH_STATUS, PUNCH_STATUS_TEXT, punchOffen, punchVerzugTage, sortierePunch } from '../../domain/punch';
  import type { PunchArt, PunchStatus } from '../../domain/types';
  import { punchSchnell } from '../dokumente';

  let { pd, gewaehlt, onoeffne, onneu }: { pd: ProjektDaten; gewaehlt?: string; onoeffne: (id: string) => void; onneu: () => void } = $props();

  const heute = $derived(heuteIso(app.jetzt));
  const personen = $derived(app.stand?.personen.personen ?? []);
  const personNach = $derived(new Map(personen.map((p) => [p.id, p])));
  const lieferanten = $derived([...(app.stand?.lieferanten.lieferanten ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'de-CH')));
  const lieferantNach = $derived(new Map(lieferanten.map((l) => [l.id, l])));
  const systeme = $derived(sortiereSysteme(pd.cq.systeme));
  const systemNach = $derived(new Map(pd.cq.systeme.map((s) => [s.id, s])));
  const gesperrt = $derived(!!pd.cqFehler);

  // ---- Filter
  let fArt = $state<'' | PunchArt>('');
  let fStatus = $state<'' | 'offen' | PunchStatus>('offen');
  let fSystem = $state('');
  let fVer = $state('');
  let fLief = $state('');
  let fQuelle = $state('');
  let fVerzug = $state(false);
  let fText = $state('');
  const filterAktiv = $derived(!!(fArt || fStatus !== 'offen' || fSystem || fVer || fLief || fQuelle || fVerzug || fText));
  function filterLeeren() {
    fArt = '';
    fStatus = 'offen';
    fSystem = fVer = fLief = fQuelle = fText = '';
    fVerzug = false;
  }
  const quellen = $derived([...new Set([...PUNCH_QUELLEN, ...pd.cq.punch.map((p) => p.quelle).filter((q): q is string => !!q)])]);
  const quellenVorhanden = $derived([...new Set(pd.cq.punch.map((p) => p.quelle).filter((q): q is string => !!q))].sort());

  const zeilen = $derived.by(() => {
    const q = fText.trim().toLowerCase();
    return sortierePunch(pd.cq.punch)
      .map((p) => ({ p, verzug: punchVerzugTage(p, heute) }))
      .filter(({ p, verzug }) => {
        if (fArt && p.art !== fArt) return false;
        // «offen» = noch zu tun (Aktion/Frage) + Informationen (immer sichtbar, ohne Status)
        if (fStatus === 'offen' ? !(punchOffen(p) || p.art === 'information') : fStatus && (p.art === 'information' || p.status !== fStatus)) return false;
        if (fSystem && (fSystem === 'ohne' ? !!p.systemId : p.systemId !== fSystem)) return false;
        if (fVer && p.verantwortlich !== fVer) return false;
        if (fLief && p.lieferantId !== fLief) return false;
        if (fQuelle && p.quelle !== fQuelle) return false;
        if (fVerzug && !verzug) return false;
        if (q && !`${p.nr} ${p.titel} ${p.ort ?? ''} ${p.antwort ?? ''} ${p.notiz ?? ''} ${p.quelle ?? ''}`.toLowerCase().includes(q)) return false;
        return true;
      });
  });

  // ---- Schnellerfassung (bleibt: Art, System, Quelle, Lieferant)
  let sArt = $state<PunchArt>('aktion');
  let sSystem = $state('');
  let sQuelle = $state('');
  let sLief = $state('');
  let sTitel = $state('');
  let sOrt = $state('');
  let sFaellig = $state('');
  let sFehler = $state('');
  let sBestaetigt = '';
  let laeuft = $state(false);
  let titelFeld: HTMLInputElement | undefined = $state();
  async function schnell(e?: Event) {
    e?.preventDefault();
    if (laeuft || gesperrt) return;
    sFehler = '';
    const titel = sTitel.trim();
    if (!titel) return void (sFehler = 'Beschreibung fehlt');
    let faellig = '';
    if (sFaellig.trim() && sArt !== 'information') {
      const p = parseDatum(sFaellig);
      if (!p) return void (sFehler = 'Fällig: Datum im Format TT.MM.JJJJ');
      faellig = p;
      // QA S3 B5: vergangenes Datum einmal bestätigen (G1)
      if (p < heute && sBestaetigt !== p) {
        sBestaetigt = p;
        return void (sFehler = 'Fällig liegt in der Vergangenheit – nochmals Enter bestätigt');
      }
    }
    sBestaetigt = '';
    laeuft = true;
    try {
      const p = await punchSchnell(pd, {
        art: sArt,
        titel,
        ...(sSystem ? { systemId: sSystem } : {}),
        ...(sQuelle.trim() ? { quelle: sQuelle.trim() } : {}),
        ...(sLief ? { lieferantId: sLief } : {}),
        ...(sOrt.trim() ? { ort: sOrt.trim() } : {}),
        ...(faellig ? { faelligAm: faellig } : {}),
      });
      if (p) {
        sTitel = sOrt = sFaellig = '';
        titelFeld?.focus();
      }
    } finally {
      laeuft = false;
    }
  }
  const name = (id?: string) => (id ? personNach.get(id) : undefined);
</script>

<form class="karte schnell" onsubmit={schnell} aria-label="Punchpunkt schnell erfassen">
  <div class="kopfzeile">
    <strong>Schnellerfassung</strong>
    <span class="hinweis">Enter erfasst den Punkt; Art, System, Quelle und Lieferant bleiben für den nächsten Punkt stehen (Beschreibung, Ort und Fällig werden geleert). Details danach in der Zeile.</span>
  </div>
  <fieldset disabled={gesperrt}>
    <legend class="sr-only">Neuer Punchpunkt</legend>
    <div class="feld"><label for="ps-art">Art</label>
      <select id="ps-art" bind:value={sArt}>{#each PUNCH_ARTEN as a (a)}<option value={a}>{PUNCH_ART_TEXT[a]}</option>{/each}</select>
    </div>
    <div class="feld"><label for="ps-sys">System</label>
      <select id="ps-sys" bind:value={sSystem}><option value="">–</option>{#each systeme as s (s.id)}<option value={s.id}>{s.nr}</option>{/each}</select>
    </div>
    <div class="feld"><label for="ps-quelle">Quelle</label>
      <input id="ps-quelle" bind:value={sQuelle} list="ps-quellen" placeholder="z. B. Begehung" size="12" />
      <datalist id="ps-quellen">{#each quellen as q (q)}<option value={q}></option>{/each}</datalist>
    </div>
    <div class="feld"><label for="ps-lief">Lieferant</label>
      <select id="ps-lief" bind:value={sLief}><option value="">–</option>{#each lieferanten as l (l.id)}<option value={l.id}>{l.name}</option>{/each}</select>
    </div>
    <div class="feld breit"><label for="ps-titel">Beschreibung</label><input id="ps-titel" bind:this={titelFeld} bind:value={sTitel} placeholder="Was ist zu tun / zu klären?" /></div>
    <div class="feld"><label for="ps-ort">Ort / Tag <span class="hinweis">opt.</span></label><input id="ps-ort" bind:value={sOrt} size="10" /></div>
    {#if sArt !== 'information'}
      <div class="feld"><label for="ps-faellig">Fällig <span class="hinweis">opt.</span></label><input id="ps-faellig" bind:value={sFaellig} placeholder="TT.MM.JJJJ" size="10" /></div>
    {/if}
    <button type="submit" class="btn btn-primary" disabled={laeuft}><Icon name="plus" /> Erfassen</button>
  </fieldset>
  {#if sFehler}<p class="fehlertext" role="alert">{sFehler}</p>{/if}
</form>

<div class="karte filter" role="search" aria-label="Filter Punchliste">
  <div class="feld"><label for="pf-art">Art</label>
    <select id="pf-art" bind:value={fArt}><option value="">Alle</option>{#each PUNCH_ARTEN as a (a)}<option value={a}>{PUNCH_ART_TEXT[a]}</option>{/each}</select>
  </div>
  <div class="feld"><label for="pf-status">Status</label>
    <select id="pf-status" bind:value={fStatus}>
      <option value="">Alle</option>
      <option value="offen">nicht erledigt</option>
      {#each PUNCH_STATUS as s (s)}<option value={s}>{PUNCH_STATUS_TEXT[s]}</option>{/each}
    </select>
  </div>
  <div class="feld"><label for="pf-sys">System</label>
    <select id="pf-sys" bind:value={fSystem}><option value="">Alle</option><option value="ohne">ohne System</option>{#each systeme as s (s.id)}<option value={s.id}>{s.nr} {s.name}</option>{/each}</select>
  </div>
  <div class="feld"><label for="pf-ver">Verantwortlich</label>
    <select id="pf-ver" bind:value={fVer}><option value="">Alle</option>{#each personen as p (p.id)}<option value={p.id}>{p.name}</option>{/each}</select>
  </div>
  <div class="feld"><label for="pf-lief">Lieferant</label>
    <select id="pf-lief" bind:value={fLief}><option value="">Alle</option>{#each lieferanten as l (l.id)}<option value={l.id}>{l.name}</option>{/each}</select>
  </div>
  {#if quellenVorhanden.length}
    <div class="feld"><label for="pf-quelle">Quelle</label>
      <select id="pf-quelle" bind:value={fQuelle}><option value="">Alle</option>{#each quellenVorhanden as q (q)}<option value={q}>{q}</option>{/each}</select>
    </div>
  {/if}
  <label class="check"><input type="checkbox" bind:checked={fVerzug} /> nur überfällig</label>
  <div class="feld text"><label for="pf-text">Text</label><input id="pf-text" type="search" bind:value={fText} placeholder="Nr., Beschreibung, Ort …" /></div>
  {#if filterAktiv}<button class="btn btn-sm" onclick={filterLeeren}><Icon name="x" size={12} /> Zurücksetzen</button>{/if}
  <span class="hinweis anzahl">{zeilen.length} von {pd.cq.punch.length}</span>
  {#if pd.cq.punch.length}
    <span class="export" role="group" aria-label="Punchliste exportieren (alle Punkte)">
      <button class="btn btn-sm" onclick={() => app.exportieren(pd, 'punch', 'csv')}><Icon name="download" size={12} /> CSV</button>
      <button class="btn btn-sm" onclick={() => app.exportieren(pd, 'punch', 'xlsx')}><Icon name="download" size={12} /> Excel</button>
    </span>
  {/if}
</div>

<div class="karte tabelle">
  <table class="daten">
    <thead>
      <tr>
        <th>Nr.</th>
        <th>Art</th>
        <th>Beschreibung</th>
        <th>System · Ort</th>
        <th><abbr title="Verantwortlich">Verantw.</abbr> · Lieferant</th>
        <th>Status</th>
        <th>Fällig</th>
        <th>Quelle</th>
      </tr>
    </thead>
    <tbody>
      {#each zeilen as { p, verzug } (p.id)}
        {@const pe = name(p.verantwortlich)}
        {@const li = p.lieferantId ? lieferantNach.get(p.lieferantId) : undefined}
        {@const sy = p.systemId ? systemNach.get(p.systemId) : undefined}
        <tr class:gewaehlt={p.id === gewaehlt} class:erledigt={p.art !== 'information' && p.status === 'erledigt'} onclick={() => onoeffne(p.id)}>
          <td class="mono nr"><button class="zeilenlink" data-zeile={p.id} onclick={(e) => { e.stopPropagation(); onoeffne(p.id); }}>{p.nr}</button></td>
          <td><span class="art a-{p.art}">{PUNCH_ART_TEXT[p.art]}</span></td>
          <td>{p.titel}{#if p.art === 'frage' && p.antwort}<div class="muted klein">Antwort: {p.antwort}</div>{/if}{#if p.verweis}<span class="muted klein" title={p.verweis}>&nbsp;<Icon name="link" size={12} /><span class="sr-only"> mit Verweis</span></span>{/if}</td>
          <td>{#if sy}<span class="mono">{sy.nr}</span>{/if}{#if p.ort}<span class="muted klein">{sy ? '\u00a0· ' : ''}{p.ort}</span>{/if}{#if !sy && !p.ort}<span class="muted">–</span>{/if}</td>
          <td>{#if pe}<span class="kuerzel" title={pe.name}>{pe.kuerzel}</span>{/if}{#if li}<span class="klein">{pe ? '\u00a0· ' : ''}{li.name}</span>{/if}{#if !pe && !li}<span class="muted">–</span>{/if}</td>
          <td>{#if p.art === 'information'}<span class="muted">zur Kenntnis</span>{:else if p.status === 'erledigt'}✔ {PUNCH_STATUS_TEXT.erledigt}{#if p.erledigtAm}<span class="muted klein">&nbsp;{formatDatum(p.erledigtAm)}</span>{/if}{:else}{PUNCH_STATUS_TEXT[p.status]}{/if}</td>
          <td class="faellig" class:rot={verzug > 0}>
            {#if p.faelligAm}{#if verzug}<Icon name="alert" size={13} /> {/if}{formatDatum(p.faelligAm)}{#if verzug}<span>&nbsp;· überfällig {verzug} Tg.</span>{/if}{:else}<span class="muted">–</span>{/if}
          </td>
          <td class="klein">{p.quelle ?? ''}</td>
        </tr>
      {:else}
        <tr><td colspan="8" class="muted leer">
          {#if pd.cq.punch.length}Keine Punchpunkte für diesen Filter.
          {:else}Noch keine Punchpunkte. Oben schnell erfassen oder <button class="btn btn-sm" onclick={onneu}><Icon name="plus" size={12} /> mit allen Feldern</button>{/if}
        </td></tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .schnell {
    padding: var(--sp-3) var(--sp-4);
    margin-bottom: var(--sp-3);
  }
  .kopfzeile {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-1) var(--sp-3);
    align-items: baseline;
    margin-bottom: var(--sp-2);
  }
  .schnell fieldset {
    border: 0;
    padding: 0;
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-2);
    align-items: flex-end;
  }
  .schnell .breit {
    flex: 1 1 260px;
  }
  .schnell .breit input {
    width: 100%;
  }
  .filter {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-2) var(--sp-3);
    align-items: flex-end;
    padding: var(--sp-3) var(--sp-4);
    margin-bottom: var(--sp-3);
  }
  .filter .text {
    flex: 1 1 180px;
  }
  .filter .text input {
    width: 100%;
  }
  .check {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    height: 32px;
  }
  .anzahl {
    margin-left: auto;
    align-self: center;
  }
  .export {
    display: inline-flex;
    gap: var(--sp-1);
    align-self: center;
  }
  .tabelle {
    overflow-x: auto;
  }
  tr {
    cursor: pointer;
  }
  tr.gewaehlt {
    background: var(--c-primary-soft);
  }
  tr.erledigt td {
    color: var(--c-text-muted);
  }
  .nr {
    white-space: nowrap;
  }
  .zeilenlink {
    border: 0;
    background: none;
    padding: 0;
    font: inherit;
    color: var(--c-primary);
    text-decoration: underline;
    cursor: pointer;
  }
  .art {
    font-size: var(--fs-sm);
    font-weight: 600;
    white-space: nowrap;
  }
  .a-frage {
    color: var(--c-primary);
  }
  .a-information {
    color: var(--c-text-muted);
    font-weight: 400;
  }
  .klein {
    font-size: var(--fs-sm);
  }
  .faellig {
    white-space: nowrap;
  }
  .faellig.rot {
    color: var(--c-danger-text);
    font-weight: 600;
  }
  .kuerzel {
    font-weight: 600;
  }
  .leer {
    padding: var(--sp-4);
  }
  td {
    vertical-align: top;
    padding-top: 6px !important;
    padding-bottom: 6px !important;
  }
</style>
