<script lang="ts">
  // Personalkosten je Monat (Ist, D2/D3): Pensum × Sollstunden × Stundensatz auf ein Blattelement.
  import { projektPfad } from '../navigation';
  import KostenTabs from '../components/KostenTabs.svelte';
  import Seitenkopf from '../components/Seitenkopf.svelte';
  import Icon from '../components/Icon.svelte';
  import { app, routeZuHash } from '../app.svelte';
  import type { ProjektDaten } from '../../storage/repository';
  import type { Personalbuchung } from '../../domain/types';
  import { baueIndex, neueId } from '../../domain/struktur';
  import { formatBetrag, formatProzentBp, heuteIso, parseBetrag, parseProzentBp, summe, zeitstempel } from '../../domain/money';
  import {
    buchungDiff,
    formatMonat,
    formatStunden,
    istMonat,
    monatPlus,
    monatVon,
    parseMonat,
    personalBetrag,
    pruefeBuchung,
    satzFuerMonat,
    vormonatUebernehmen,
  } from '../../domain/personal';

  let { pd, monat: monatRoute }: { pd: ProjektDaten; monat?: string } = $props();
  const pp = $derived({ ordner: pd.ordner, projektNr: pd.projekt.projektNr });

  const heuteMonat = monatVon(heuteIso());
  const buchungen = $derived(pd.personal.buchungen);
  const monat = $derived.by(() => {
    if (monatRoute && istMonat(monatRoute)) return monatRoute;
    // Vorgabe: letzter Monat mit Buchungen, sonst aktueller Monat
    const letzte = buchungen.map((b) => b.monat).sort().at(-1);
    return letzte ?? heuteMonat;
  });
  const idx = $derived(baueIndex(pd.projekt.elemente));
  const blaetter = $derived(idx.reihenfolge.filter((e) => idx.istBlatt(e.id)));
  const personen = $derived(app.stand?.personen.personen ?? []);
  const personById = $derived(new Map(personen.map((p) => [p.id, p])));
  const waehlbarePersonen = $derived(personen.filter((p) => p.aktiv || p.id === personId).sort((a, b) => a.name.localeCompare(b.name, 'de-CH')));

  const imMonat = $derived(
    buchungen
      .filter((b) => b.monat === monat)
      .sort((a, b) => (personById.get(a.personId)?.name ?? '').localeCompare(personById.get(b.personId)?.name ?? '', 'de-CH') || a.elementId.localeCompare(b.elementId)),
  );
  const monatsSumme = $derived(summe(imMonat.map((b) => b.betragRp)));
  const uebersicht = $derived.by(() => {
    const m = new Map<string, { rp: number; n: number; personen: Set<string> }>();
    for (const b of buchungen) {
      const x = m.get(b.monat) ?? { rp: 0, n: 0, personen: new Set<string>() };
      x.rp += b.betragRp;
      x.n += 1;
      x.personen.add(b.personId);
      m.set(b.monat, x);
    }
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  });
  const total = $derived(summe(buchungen.map((b) => b.betragRp)));

  function gehe(m: string) {
    app.gehe({ seite: 'projekt', ordner: pd.ordner, ansicht: 'personal', monat: m });
  }

  // ------------------------------------------------------------------ Erfassen / Bearbeiten
  let bearbeiteId = $state<string | null>(null);
  let personId = $state('');
  let elementId = $state('');
  let pensum = $state('');
  let soll = $state('');
  let bemerkung = $state('');
  let fehler = $state<string[]>([]);
  let warnungen = $state<string[]>([]);
  let warnBestaetigt = $state('');
  let laeuft = $state(false);
  let personFeld: HTMLSelectElement | undefined = $state();

  const person = $derived(personById.get(personId));
  const satz = $derived.by(() => {
    if (bearbeiteId) {
      const alt = buchungen.find((b) => b.id === bearbeiteId);
      // Satz der Buchung bleibt, solange Person und Monat gleich sind (Momentaufnahme)
      if (alt && alt.personId === personId && alt.monat === monat) return alt.satzRp;
    }
    return person ? (satzFuerMonat(person, monat)?.satzRp ?? null) : null;
  });
  const pensumBp = $derived(parseProzentBp(pensum));
  const sollH = $derived(parseBetrag(soll));
  const betrag = $derived(
    pensumBp !== null && sollH !== null && satz !== null && Number.isSafeInteger(sollH) ? personalBetrag(pensumBp, sollH, satz) : null,
  );

  function personGewaehlt() {
    const p = person;
    if (!p) return;
    if (!bearbeiteId) soll = formatStunden(p.sollstundenMonat);
    // letztes Element dieser Person im Projekt vorschlagen
    if (!elementId) {
      const letzte = buchungen.filter((b) => b.personId === p.id).sort((a, b) => a.monat.localeCompare(b.monat)).at(-1);
      if (letzte) elementId = letzte.elementId;
    }
  }

  function leeren() {
    bearbeiteId = null;
    personId = '';
    elementId = '';
    pensum = '';
    soll = '';
    bemerkung = '';
    fehler = [];
    warnungen = [];
    warnBestaetigt = '';
  }

  function bearbeiten(b: Personalbuchung) {
    bearbeiteId = b.id;
    personId = b.personId;
    elementId = b.elementId;
    pensum = formatProzentBp(b.pensumBp, 2).replace(/\s?%/, '');
    soll = formatStunden(b.sollstundenMonat);
    bemerkung = b.bemerkung ?? '';
    fehler = [];
    warnungen = [];
    warnBestaetigt = '';
    personFeld?.focus();
  }

  async function speichern(e: SubmitEvent) {
    e.preventDefault();
    const eingabe: string[] = [];
    if (!person) eingabe.push('Person wählen');
    if (!elementId) eingabe.push('Element wählen');
    if (pensumBp === null) eingabe.push('Pensum ungültig (z. B. 20 oder 12.5)');
    if (sollH === null) eingabe.push('Sollstunden ungültig (z. B. 182.00)');
    if (person && satz === null) eingabe.push(`Für ${person.name} gibt es keinen Stundensatz für ${formatMonat(monat)} – unter «Personen» erfassen`);
    if (eingabe.length || !person || pensumBp === null || sollH === null || satz === null) return void ((fehler = eingabe), (warnungen = []));

    const alt = bearbeiteId ? buchungen.find((b) => b.id === bearbeiteId) : undefined;
    const jetzt = zeitstempel();
    const b: Personalbuchung = {
      id: alt?.id ?? neueId(),
      personId: person.id,
      monat,
      elementId,
      pensumBp,
      sollstundenMonat: sollH,
      satzRp: satz,
      betragRp: personalBetrag(pensumBp, sollH, satz),
      erfasst: alt?.erfasst ?? jetzt,
      geaendert: jetzt,
    };
    if (bemerkung.trim()) b.bemerkung = bemerkung.trim();
    if (alt?.testdaten) b.testdaten = true;

    const r = pruefeBuchung(b, {
      elemente: pd.projekt.elemente,
      personen,
      buchungen,
      alleBuchungen: app.alleBuchungen(),
      heuteMonat,
      config: app.config ?? undefined,
      belege: pd.belege.belege,
    });
    fehler = r.fehler;
    warnungen = r.warnungen;
    if (r.fehler.length) return;
    // G1: Warnungen einmal bestätigen; Bestätigung ins Protokoll
    const k = JSON.stringify(r.warnungen);
    if (r.warnungen.length && k !== warnBestaetigt) return void (warnBestaetigt = k);
    const bestaetigt = r.warnungen.length ? { bestaetigteWarnungen: r.warnungen } : {};

    laeuft = true;
    const neu = alt ? buchungen.map((x) => (x.id === b.id ? b : x)) : [...buchungen, b];
    const ok = await app.personalSchreiben(
      pd.ordner,
      neu,
      [
        alt
          ? { objekt: 'personalkosten', objektId: b.id, aktion: 'geaendert', ...buchungDiff(alt, b), ...bestaetigt }
          : { objekt: 'personalkosten', objektId: b.id, aktion: 'erstellt', neu: b, ...bestaetigt },
      ],
      `${person.kuerzel} ${formatMonat(monat)}: ${formatBetrag(b.betragRp)} CHF ${alt ? 'geändert' : 'gebucht'}`,
    );
    laeuft = false;
    if (ok) {
      leeren();
      personFeld?.focus();
    }
  }

  async function loeschen(b: Personalbuchung) {
    const p = personById.get(b.personId);
    if (!confirm(`Personalkosten ${p?.name ?? ''} ${formatMonat(b.monat)} (${formatBetrag(b.betragRp)} CHF) löschen? Der Vorgang wird protokolliert.`)) return;
    const ok = await app.personalSchreiben(
      pd.ordner,
      buchungen.filter((x) => x.id !== b.id),
      [{ objekt: 'personalkosten', objektId: b.id, aktion: 'geloescht', alt: b }],
      'Personalkosten gelöscht',
    );
    if (ok && bearbeiteId === b.id) leeren();
  }

  async function vormonat() {
    const { neu, ausgelassen } = vormonatUebernehmen(buchungen, personen, monat, neueId, zeitstempel());
    if (!neu.length) {
      app.melde('info', `Nichts zu übernehmen aus ${formatMonat(monatPlus(monat, -1))}${ausgelassen.length ? ` (${ausgelassen.join('; ')})` : ''}`);
      return;
    }
    // Jede neue Buchung prüfen (Fehler sperren; Warnungen werden angezeigt und protokolliert)
    const ctx = { elemente: pd.projekt.elemente, personen, buchungen: [...buchungen, ...neu], alleBuchungen: [...app.alleBuchungen(), ...neu.map((b) => ({ projektNr: pd.projekt.projektNr, buchung: b }))], heuteMonat, config: app.config ?? undefined, belege: pd.belege.belege };
    const pruef = neu.map((b) => ({ b, r: pruefeBuchung(b, ctx) }));
    const gesperrt = pruef.filter((x) => x.r.fehler.length);
    if (gesperrt.length) return void (fehler = gesperrt.flatMap((x) => x.r.fehler));
    const alleWarn = [...new Set(pruef.flatMap((x) => x.r.warnungen))];
    const summeNeu = summe(neu.map((b) => b.betragRp));
    const text =
      `${neu.length} Buchung(en) aus ${formatMonat(monatPlus(monat, -1))} nach ${formatMonat(monat)} übernehmen (${formatBetrag(summeNeu)} CHF, Sätze gültig ab ${formatMonat(monat)})?` +
      (alleWarn.length ? `\n\nWarnungen:\n– ${alleWarn.join('\n– ')}` : '') +
      (ausgelassen.length ? `\n\nNicht übernommen:\n– ${ausgelassen.join('\n– ')}` : '');
    if (!confirm(text)) return;
    await app.personalSchreiben(
      pd.ordner,
      [...buchungen, ...neu],
      pruef.map(({ b, r }) => ({ objekt: 'personalkosten' as const, objektId: b.id, aktion: 'erstellt' as const, neu: b, ...(r.warnungen.length ? { bestaetigteWarnungen: r.warnungen } : {}) })),
      `${neu.length} Buchung(en) aus Vormonat übernommen`,
    );
  }
</script>

<Seitenkopf pfad={projektPfad(pp, 'kosten')} titel="Personalkosten" testdaten={pd.projekt.testdaten}>
  {#snippet aktionen()}
    <div class="monatwahl" role="group" aria-label="Monat">
      <button class="btn btn-sm" onclick={() => gehe(monatPlus(monat, -1))} aria-label="Vormonat"><Icon name="chevronRight" size={14} /></button>
      <input
        class="monat"
        value={formatMonat(monat)}
        onchange={(e) => {
          const m = parseMonat(e.currentTarget.value);
          if (m) gehe(m);
          else e.currentTarget.value = formatMonat(monat);
        }}
        placeholder="MM.JJJJ"
        aria-label="Monat (MM.JJJJ)"
      />
      <button class="btn btn-sm" onclick={() => gehe(monatPlus(monat, 1))} aria-label="Folgemonat"><Icon name="chevronRight" size={14} /></button>
    </div>
    <button class="btn" onclick={vormonat} title="Buchungen des Vormonats mit aktuellem Satz übernehmen"><Icon name="copy" size={14} /> Vormonat übernehmen</button>
  {/snippet}
</Seitenkopf>
<KostenTabs {pd} aktiv="personal" />

{#if personen.length === 0}
  <div class="banner banner-info">
    Noch keine Personen erfasst. <a href={routeZuHash({ seite: 'personen' })}>Personen anlegen</a> (Name, Kürzel, Sollstunden, Stundensatz) – danach hier buchen.
  </div>
{/if}

<div class="geteilt">
  <div>
    <form class="karte erfassen" onsubmit={speichern} aria-label="Personalkosten erfassen">
      <div class="kopf">
        <strong>{bearbeiteId ? 'Buchung ändern' : 'Buchen'} · {formatMonat(monat)}</strong>
        <span class="hinweis">Betrag = Pensum × Sollstunden × Satz · Satz aus «Personen», gültig im Monat</span>
      </div>
      <div class="zeile">
        <div class="feld">
          <label for="pk-person">Person</label>
          <select id="pk-person" bind:this={personFeld} bind:value={personId} onchange={personGewaehlt}>
            <option value="">– wählen –</option>
            {#each waehlbarePersonen as p (p.id)}<option value={p.id}>{p.kuerzel} · {p.name}{p.aktiv ? '' : ' (inaktiv)'}</option>{/each}
          </select>
        </div>
        <div class="feld el">
          <label for="pk-el">Element</label>
          <select id="pk-el" bind:value={elementId}>
            <option value="">– Blattelement wählen –</option>
            {#each blaetter as e (e.id)}<option value={e.id}>{e.nummer} · {e.bezeichnung}</option>{/each}
          </select>
        </div>
        <div class="feld kurz"><label for="pk-pensum">Pensum %</label><input id="pk-pensum" class="num" bind:value={pensum} inputmode="decimal" placeholder="z. B. 20" /></div>
        <div class="feld kurz"><label for="pk-soll">Soll h (100 %)</label><input id="pk-soll" class="num" bind:value={soll} inputmode="decimal" placeholder="182.00" /></div>
        <div class="feld kurz">
          <span class="label" id="pk-satz-l">Satz CHF/h</span>
          <output class="wert" for="pk-person" aria-labelledby="pk-satz-l">{satz !== null ? formatBetrag(satz) : '–'}</output>
        </div>
        <div class="feld kurz">
          <span class="label" id="pk-betrag-l">Betrag CHF</span>
          <output class="wert betrag" for="pk-pensum pk-soll" aria-labelledby="pk-betrag-l" aria-live="polite">{betrag !== null ? formatBetrag(betrag) : '–'}</output>
        </div>
      </div>
      <div class="zeile2">
        <div class="feld"><label for="pk-bem">Bemerkung</label><input id="pk-bem" bind:value={bemerkung} placeholder="optional" /></div>
        {#if bearbeiteId}<button type="button" class="btn" onclick={leeren}>Abbrechen</button>{/if}
        <button class="btn btn-primary" type="submit" disabled={laeuft}>{warnungen.length && warnBestaetigt ? 'Trotzdem buchen' : bearbeiteId ? 'Änderung speichern' : 'Buchen'}</button>
      </div>
      {#each fehler as f}<p class="fehlertext" role="alert">✕ {f}</p>{/each}
      {#if warnungen.length}
        <div role="alert">
          {#each warnungen as w}<p class="warntext">⚠ {w}</p>{/each}
          <p class="hinweis">Nochmals «Buchen» bestätigt die Warnung(en); die Bestätigung wird protokolliert.</p>
        </div>
      {/if}
    </form>

    <section class="karte">
      <table class="daten">
        <caption class="sr-only">Personalkosten {formatMonat(monat)}</caption>
        <thead>
          <tr>
            <th>Person</th>
            <th>Element</th>
            <th class="num">Pensum</th>
            <th class="num">Soll h</th>
            <th class="num">Satz</th>
            <th class="num">Betrag CHF</th>
            <th>Bemerkung</th>
            <th><span class="sr-only">Aktionen</span></th>
          </tr>
        </thead>
        <tbody>
          {#each imMonat as b (b.id)}
            {@const p = personById.get(b.personId)}
            {@const e = idx.byId.get(b.elementId)}
            <tr class:aktiv={bearbeiteId === b.id}>
              <td><span class="mono">{p?.kuerzel ?? '?'}</span> {p?.name ?? 'unbekannte Person'}</td>
              <td title={e?.bezeichnung}>{e?.nummer ?? '?'}</td>
              <td class="num">{formatProzentBp(b.pensumBp, 2)}</td>
              <td class="num">{formatStunden(b.sollstundenMonat)}</td>
              <td class="num">{formatBetrag(b.satzRp)}</td>
              <td class="num">{formatBetrag(b.betragRp)}</td>
              <td class="muted">{b.bemerkung ?? ''}</td>
              <td class="aktionen">
                <button class="btn btn-sm" onclick={() => bearbeiten(b)} aria-label="Buchung {p?.kuerzel} {e?.nummer} bearbeiten"><Icon name="edit" size={12} /></button>
                <button class="btn btn-sm" onclick={() => loeschen(b)} aria-label="Buchung {p?.kuerzel} {e?.nummer} löschen"><Icon name="trash" size={12} /></button>
              </td>
            </tr>
          {:else}
            <tr><td colspan="8" class="muted leer">Keine Personalkosten im {formatMonat(monat)}. Oben buchen oder «Vormonat übernehmen».</td></tr>
          {/each}
        </tbody>
        {#if imMonat.length}
          <tfoot>
            <tr><td colspan="5">Summe {formatMonat(monat)}</td><td class="num">{formatBetrag(monatsSumme)}</td><td colspan="2"></td></tr>
          </tfoot>
        {/if}
      </table>
    </section>
  </div>

  <aside class="karte monate" aria-label="Personalkosten je Monat">
    <h3>Je Monat (Ist)</h3>
    {#if uebersicht.length === 0}
      <p class="hinweis">Noch keine Buchungen.</p>
    {:else}
      <table class="daten">
        <thead><tr><th>Monat</th><th class="num">Pers.</th><th class="num">CHF</th></tr></thead>
        <tbody>
          {#each uebersicht as [m, x] (m)}
            <tr class:aktiv={m === monat}>
              <td><a href={routeZuHash({ seite: 'projekt', ordner: pd.ordner, ansicht: 'personal', monat: m })} aria-current={m === monat ? 'true' : undefined}>{formatMonat(m)}</a></td>
              <td class="num">{x.personen.size}</td>
              <td class="num">{formatBetrag(x.rp)}</td>
            </tr>
          {/each}
        </tbody>
        <tfoot><tr><td colspan="2">Total</td><td class="num">{formatBetrag(total)}</td></tr></tfoot>
      </table>
    {/if}
    <p class="hinweis">Personalkosten zählen im Strukturbaum als Ist (ohne MWST).</p>
  </aside>
</div>

<style>
  .monatwahl {
    display: inline-flex;
    gap: var(--sp-1);
    align-items: center;
  }
  .monatwahl button:first-child :global(svg) {
    transform: rotate(180deg);
  }
  .monatwahl input {
    height: 30px;
    width: 90px;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  .geteilt {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 280px;
    gap: var(--sp-4);
    align-items: start;
  }
  .erfassen {
    padding: var(--sp-3) var(--sp-4);
    margin-bottom: var(--sp-4);
  }
  .kopf {
    display: flex;
    gap: var(--sp-3);
    align-items: baseline;
    margin-bottom: var(--sp-2);
    flex-wrap: wrap;
  }
  .zeile {
    display: grid;
    grid-template-columns: minmax(160px, 1.2fr) minmax(200px, 1.6fr) 90px 100px 100px 120px;
    gap: var(--sp-2);
    align-items: end;
  }
  .zeile2 {
    display: flex;
    gap: var(--sp-2);
    align-items: end;
    margin-top: var(--sp-2);
  }
  .zeile2 .feld {
    flex: 1;
  }
  .wert {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    height: 34px;
    padding: 0 var(--sp-2);
    background: var(--c-surface-sunken);
    border-radius: var(--r-md);
    font-variant-numeric: tabular-nums;
  }
  .betrag {
    font-weight: 600;
  }
  tr.aktiv td {
    background: var(--c-primary-soft);
  }
  .aktionen {
    white-space: nowrap;
    text-align: right;
  }
  tfoot td {
    padding: var(--sp-2);
    font-weight: 600;
    background: var(--c-surface-alt);
    border-top: 2px solid var(--c-border-strong);
  }
  .monate {
    padding: var(--sp-3);
    position: sticky;
    top: 0;
  }
  .monate h3 {
    margin: 0 0 var(--sp-2);
  }
  .leer {
    padding: var(--sp-6) var(--sp-2);
  }
  @media (max-width: 1280px) {
    .geteilt {
      grid-template-columns: minmax(0, 1fr);
    }
    .zeile {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
</style>
