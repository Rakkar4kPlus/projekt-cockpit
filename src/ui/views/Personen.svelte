<script lang="ts">
  // Globale Personenliste (D5): Personalkosten jetzt, Aufgaben später. Stundensätze mit Gültigkeit ab Monat.
  import { KRUME_PROJEKTE } from '../navigation';
  import Seitenkopf from '../components/Seitenkopf.svelte';
  import Dialog from '../components/Dialog.svelte';
  import Icon from '../components/Icon.svelte';
  import { app } from '../app.svelte';
  import type { Person } from '../../domain/types';
  import { neueId } from '../../domain/struktur';
  import { formatBetrag, heuteIso, parseBetrag } from '../../domain/money';
  import { formatMonat, formatStunden, monatVon, parseMonat, pruefePerson, pruefePersonLoeschen, satzFuerMonat } from '../../domain/personal';

  const heuteMonat = monatVon(heuteIso());
  let nurAktive = $state(false);
  const personen = $derived(app.stand?.personen.personen ?? []);
  const liste = $derived([...personen].filter((p) => !nurAktive || p.aktiv).sort((a, b) => a.name.localeCompare(b.name, 'de-CH')));
  const buchungen = $derived(app.alleBuchungen());
  const anzahl = $derived.by(() => {
    const m = new Map<string, { n: number; rp: number }>();
    for (const { buchung: b } of buchungen) {
      const x = m.get(b.personId) ?? { n: 0, rp: 0 };
      m.set(b.personId, { n: x.n + 1, rp: x.rp + b.betragRp });
    }
    return m;
  });

  // ------------------------------------------------------------------ Bearbeiten
  let offen = $state(false);
  let id = $state('');
  let name = $state('');
  let kuerzel = $state('');
  let rolle = $state('');
  let email = $state('');
  let teams = $state('');
  let soll = $state('182.00');
  let aktiv = $state(true);
  let saetze = $state<{ ab: string; satz: string }[]>([]);
  let fehler = $state<string[]>([]);
  let warnungen = $state<string[]>([]);
  let warnBestaetigt = $state('');
  let laeuft = $state(false);
  let istNeu = $state(true);

  function oeffnen(p?: Person) {
    istNeu = !p;
    id = p?.id ?? neueId();
    name = p?.name ?? '';
    kuerzel = p?.kuerzel ?? '';
    rolle = p?.rolle ?? '';
    email = p?.email ?? '';
    teams = p?.teamsUpn ?? '';
    soll = formatStunden(p?.sollstundenMonat ?? 18_200);
    aktiv = p?.aktiv ?? true;
    saetze = (p?.stundensaetze ?? [{ abMonat: heuteMonat, satzRp: 0 }])
      .slice()
      .sort((a, b) => a.abMonat.localeCompare(b.abMonat))
      .map((s) => ({ ab: formatMonat(s.abMonat), satz: s.satzRp ? formatBetrag(s.satzRp) : '' }));
    fehler = [];
    warnungen = [];
    warnBestaetigt = '';
    offen = true;
  }

  function bauePerson(): { p: Person | null; eingabe: string[] } {
    const eingabe: string[] = [];
    const sollH = parseBetrag(soll);
    if (sollH === null) eingabe.push('Sollstunden ungültig (z. B. 182.00)');
    const st = saetze
      // Zeile ohne Satz = leer (neue Person darf ohne Stundensatz gespeichert werden, QA 3b B7)
      .filter((s) => s.satz.trim())
      .map((s, i) => {
        const ab = parseMonat(s.ab);
        const satz = parseBetrag(s.satz);
        if (!ab) eingabe.push(`Stundensatz Zeile ${i + 1}: Monat als MM.JJJJ`);
        if (satz === null) eingabe.push(`Stundensatz Zeile ${i + 1}: Betrag ungültig`);
        return { abMonat: ab ?? '', satzRp: satz ?? 0 };
      });
    if (eingabe.length) return { p: null, eingabe };
    const vorher = personen.find((x) => x.id === id);
    const p: Person = {
      id,
      name: name.trim(),
      kuerzel: kuerzel.trim().toUpperCase(),
      sollstundenMonat: sollH!,
      stundensaetze: st.sort((a, b) => a.abMonat.localeCompare(b.abMonat)),
      aktiv,
    };
    if (rolle.trim()) p.rolle = rolle.trim();
    if (email.trim()) p.email = email.trim();
    if (teams.trim()) p.teamsUpn = teams.trim();
    if (vorher?.testdaten) p.testdaten = true;
    return { p, eingabe };
  }

  async function speichern(e: SubmitEvent) {
    e.preventDefault();
    const { p, eingabe } = bauePerson();
    if (!p) return void (fehler = eingabe);
    const r = pruefePerson(p, personen);
    fehler = r.fehler;
    warnungen = r.warnungen;
    if (r.fehler.length) return;
    // G1: Warnungen einmal bestätigen
    const k = JSON.stringify(r.warnungen);
    if (r.warnungen.length && k !== warnBestaetigt) return void (warnBestaetigt = k);
    laeuft = true;
    const ok = await app.personSpeichern(p);
    laeuft = false;
    if (ok) offen = false;
  }

  async function loeschen() {
    const p = personen.find((x) => x.id === id);
    if (!p) return;
    const sperre = pruefePersonLoeschen(p.id, buchungen, app.alleAufgaben(), app.alleCqVerweise());
    if (sperre) return void (fehler = [sperre]);
    if (!confirm(`${p.name} löschen?`)) return;
    if (await app.personLoeschen(p.id)) offen = false;
  }

  // Deep-Link #/personen/<id> öffnet die Person (QA 3b B7)
  let deepLinkOffen = '';
  $effect(() => {
    const r = app.route;
    if (r.seite !== 'personen' || !r.person || r.person === deepLinkOffen) return;
    const p = personen.find((x) => x.id === r.person);
    if (p) {
      deepLinkOffen = r.person;
      oeffnen(p);
    }
  });

  const teamsLink = (upn: string) => `https://teams.microsoft.com/l/chat/0/0?users=${encodeURIComponent(upn)}`;
</script>

<Seitenkopf pfad={[KRUME_PROJEKTE, 'Stammdaten']} titel="Personen">
  {#snippet aktionen()}
    <label class="check"><input type="checkbox" bind:checked={nurAktive} /> nur aktive</label>
    <button class="btn btn-primary" onclick={() => oeffnen()}><Icon name="plus" /> Person</button>
  {/snippet}
</Seitenkopf>

<section class="karte">
  {#if liste.length === 0}
    <p class="karte-inhalt muted">Noch keine Personen. «+ Person» legt eine an – sie steht dann in allen Projekten für Personalkosten zur Verfügung.</p>
  {:else}
    <table class="daten">
      <thead>
        <tr>
          <th>Kürzel</th>
          <th>Name</th>
          <th>Rolle</th>
          <th class="num">Soll h/Monat</th>
          <th class="num">Satz {formatMonat(heuteMonat)}</th>
          <th>Kontakt</th>
          <th class="num">Buchungen</th>
          <th class="num">Personalkosten CHF</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        {#each liste as p (p.id)}
          {@const satz = satzFuerMonat(p, heuteMonat)}
          {@const a = anzahl.get(p.id)}
          <tr class:inaktiv={!p.aktiv}>
            <td class="mono"><button class="link" onclick={() => oeffnen(p)} aria-label="{p.name} bearbeiten">{p.kuerzel}</button></td>
            <td>{p.name}</td>
            <td>{p.rolle ?? '–'}</td>
            <td class="num">{formatStunden(p.sollstundenMonat)}</td>
            <td class="num">{satz ? formatBetrag(satz.satzRp) : '–'}</td>
            <td class="kontakt">
              {#if p.email}<a href="mailto:{p.email}" title="E-Mail an {p.email}">E-Mail</a>{/if}
              {#if p.teamsUpn || p.email}<a href={teamsLink(p.teamsUpn ?? p.email ?? '')} target="_blank" rel="noopener noreferrer" title="Teams-Chat öffnen (externer Link)">Teams</a>{/if}
            </td>
            <td class="num">{a?.n ?? 0}</td>
            <td class="num">{formatBetrag(a?.rp ?? 0)}</td>
            <td>
              <span class="pille {p.aktiv ? 'pille-freigegeben' : 'pille-geplant'}">{p.aktiv ? 'aktiv' : 'inaktiv'}</span>
              {#if p.testdaten}<span class="pille pille-test">Testdaten</span>{/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
</section>
<p class="hinweis fuss">
  Personendaten bleiben im lokalen Datenordner. «E-Mail» und «Teams» öffnen nur einen Link in Outlook bzw. Teams – es wird nichts automatisch gesendet (D5, Stufe 1).
</p>

<Dialog offen={offen} titel={istNeu ? 'Neue Person' : `Person bearbeiten – ${name}`} onschliessen={() => (offen = false)} breite={640}>
  <form id="person-form" class="formular" onsubmit={speichern}>
    <div class="raster">
      <div class="feld breit"><label for="ps-name">Name *</label><input id="ps-name" bind:value={name} autocomplete="off" /></div>
      <div class="feld"><label for="ps-kz">Kürzel *</label><input id="ps-kz" bind:value={kuerzel} maxlength="6" autocomplete="off" /></div>
      <div class="feld"><label for="ps-rolle">Rolle</label><input id="ps-rolle" bind:value={rolle} placeholder="z. B. Engineering" /></div>
      <div class="feld"><label for="ps-soll">Sollstunden/Monat (100 %)</label><input id="ps-soll" class="num" bind:value={soll} inputmode="decimal" /></div>
      <div class="feld check-feld"><span class="label">Status</span><label class="check"><input type="checkbox" bind:checked={aktiv} /> aktiv</label></div>
      <div class="feld breit"><label for="ps-mail">E-Mail</label><input id="ps-mail" type="email" bind:value={email} autocomplete="off" /></div>
      <div class="feld"><label for="ps-teams">Teams (nur falls ≠ E-Mail)</label><input id="ps-teams" bind:value={teams} autocomplete="off" /></div>
    </div>

    <fieldset class="saetze">
      <legend>Stundensätze CHF (gültig ab Monat bis zum nächsten Eintrag)</legend>
      <table class="daten">
        <thead><tr><th>ab Monat</th><th class="num">Satz CHF/h</th><th></th></tr></thead>
        <tbody>
          {#each saetze as s, i (i)}
            <tr>
              <td><input bind:value={s.ab} placeholder="MM.JJJJ" aria-label="Gültig ab Monat, Zeile {i + 1}" /></td>
              <td><input class="num" bind:value={s.satz} inputmode="decimal" placeholder="0.00" aria-label="Stundensatz, Zeile {i + 1}" /></td>
              <td><button type="button" class="btn btn-sm" onclick={() => (saetze = saetze.filter((_, j) => j !== i))} aria-label="Stundensatz Zeile {i + 1} entfernen"><Icon name="x" size={12} /></button></td>
            </tr>
          {/each}
        </tbody>
      </table>
      <button type="button" class="btn btn-sm" onclick={() => (saetze = [...saetze, { ab: formatMonat(heuteMonat), satz: '' }])}><Icon name="plus" size={12} /> Satz ab Monat</button>
      <p class="hinweis">Gebuchte Personalkosten behalten ihren Satz. Ein neuer Satz gilt nur für neue Buchungen ab dem gewählten Monat.</p>
    </fieldset>

    {#each fehler as f}<p class="fehlertext" role="alert">✕ {f}</p>{/each}
    {#each warnungen as w}<p class="warntext" role="alert">⚠ {w}</p>{/each}
    {#if warnungen.length && warnBestaetigt}<p class="hinweis">Nochmals «Speichern» bestätigt die Warnung(en).</p>{/if}
  </form>
  {#snippet fuss()}
    {#if !istNeu}<button class="btn btn-danger links" type="button" onclick={loeschen}><Icon name="trash" size={14} /> Löschen</button>{/if}
    <button class="btn" type="button" onclick={() => (offen = false)}>Abbrechen</button>
    <button class="btn btn-primary" type="submit" form="person-form" disabled={laeuft}>Speichern</button>
  {/snippet}
</Dialog>

<style>
  .raster {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--sp-3);
  }
  .breit {
    grid-column: span 2;
  }
  .check {
    display: inline-flex;
    gap: var(--sp-1);
    align-items: center;
  }
  .check-feld .check {
    height: 34px;
  }
  .saetze {
    border: 1px solid var(--c-border);
    border-radius: var(--r-md);
    padding: var(--sp-2) var(--sp-3) var(--sp-3);
    margin: var(--sp-3) 0 0;
  }
  .saetze legend {
    font-weight: 600;
    padding: 0 var(--sp-1);
  }
  .saetze input {
    width: 100%;
  }
  .kontakt a {
    margin-right: var(--sp-2);
  }
  .link {
    border: 0;
    background: none;
    padding: 0;
    color: var(--c-primary);
    text-decoration: underline;
    cursor: pointer;
    font: inherit;
  }
  tr.inaktiv td {
    color: var(--c-text-muted);
  }
  .fuss {
    margin-top: var(--sp-3);
  }
  .links {
    margin-right: auto;
  }
</style>
