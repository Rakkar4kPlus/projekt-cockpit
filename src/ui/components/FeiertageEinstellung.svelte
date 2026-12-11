<script lang="ts">
  // Q1: Feiertage für die Planung (Arbeitstage = Mo–Fr ohne gewählte Feiertage). Gespeichert in config.json.
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { formatDatum, heuteIso, parseDatum } from '../../domain/money';
  import { FEIERTAG_REGELN, STANDARD_FEIERTAG_EINSTELLUNG, feiertageImJahr, type FeiertagEinstellung } from '../../domain/feiertage';

  const c = $derived(app.config!);
  let regeln = $state<string[]>([]);
  let zusatz = $state<{ datum: string; text: string }[]>([]);
  let fehler = $state('');

  function laden(e: FeiertagEinstellung) {
    regeln = [...e.regeln];
    zusatz = e.zusatz.map((z) => ({ datum: formatDatum(z.datum), text: z.text }));
    fehler = '';
  }
  // QA P4 B1: nur neu laden, wenn sich die gespeicherte Einstellung inhaltlich ändert (nicht bei jedem Speichern anderswo)
  let geladen = '';
  $effect(() => {
    const e = app.config?.feiertage ?? STANDARD_FEIERTAG_EINSTELLUNG;
    const j = JSON.stringify(e);
    if (j === geladen) return;
    geladen = j;
    laden(e);
  });

  /** Formular → Einstellung; null bei ungültigem Datum (fehler gesetzt). */
  function ausFormular(): FeiertagEinstellung | null {
    const z: FeiertagEinstellung['zusatz'] = [];
    for (const x of zusatz) {
      if (!x.datum.trim() && !x.text.trim()) continue;
      const d = parseDatum(x.datum);
      if (!d) {
        fehler = `Zusätzlicher Tag «${x.datum}»: ungültiges Datum (TT.MM.JJJJ)`;
        return null;
      }
      z.push({ datum: d, text: x.text.trim() });
    }
    z.sort((a, b) => a.datum.localeCompare(b.datum));
    return { regeln: FEIERTAG_REGELN.map((r) => r.id).filter((id) => regeln.includes(id)), zusatz: z };
  }

  const jahr = $derived(Number(heuteIso(app.jetzt).slice(0, 4)));
  const vorschau = $derived.by(() => {
    const e: FeiertagEinstellung = {
      regeln,
      zusatz: zusatz.map((x) => ({ datum: parseDatum(x.datum) ?? '', text: x.text })).filter((x) => x.datum),
    };
    const wt = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
    return [jahr, jahr + 1].map((j) => ({
      jahr: j,
      tage: [...feiertageImJahr(j, e)]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([d, t]) => ({ d, t, wt: wt[new Date(`${d}T00:00:00Z`).getUTCDay()]!, wochenende: [0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay()) })),
    }));
  });

  function umschalten(id: string) {
    regeln = regeln.includes(id) ? regeln.filter((x) => x !== id) : [...regeln, id];
  }

  async function speichern(ev: SubmitEvent) {
    ev.preventDefault();
    fehler = '';
    const e = ausFormular();
    if (!e) return;
    await app.speichereConfig({ ...c, feiertage: e });
  }
</script>

<form class="karte breit" onsubmit={speichern} aria-labelledby="ft-titel">
  <div class="karte-kopf">
    <h2 id="ft-titel">Feiertage (Planung)</h2>
    <div class="knoepfe">
      <button type="button" class="btn btn-sm" onclick={() => laden(STANDARD_FEIERTAG_EINSTELLUNG)}>Standard</button>
      <button type="button" class="btn btn-sm" onclick={() => laden(c.feiertage ?? STANDARD_FEIERTAG_EINSTELLUNG)}>Zurücksetzen</button>
      <button type="submit" class="btn btn-primary btn-sm">Speichern</button>
    </div>
  </div>
  <div class="karte-inhalt">
    <p class="hinweis">
      Arbeitstage = Montag bis Freitag ohne die gewählten Feiertage. Gilt für Dauern (AT), Vorlagen und den Verschiebe-Vorschlag.
      Bestehende Termine bleiben unverändert; ihre Dauer in AT wird neu gezählt.
    </p>
    <div class="spalten">
      <fieldset>
        <legend class="label">Feiertage (jedes Jahr)</legend>
        {#each FEIERTAG_REGELN as r (r.id)}
          <label class="check"><input type="checkbox" checked={regeln.includes(r.id)} onchange={() => umschalten(r.id)} /> {r.text}</label>
        {/each}
      </fieldset>
      <div>
        <h3 class="label">Zusätzliche freie Tage</h3>
        <p class="hinweis">z. B. Betriebsferien, kantonale Feiertage, Brückentage</p>
        {#each zusatz as z, i (i)}
          <div class="zusatz">
            <input bind:value={z.datum} placeholder="TT.MM.JJJJ" aria-label="Datum, Zeile {i + 1}" size="11" />
            <input bind:value={z.text} placeholder="Bezeichnung" aria-label="Bezeichnung, Zeile {i + 1}" />
            <button type="button" class="btn btn-sm" onclick={() => (zusatz = zusatz.filter((_, j) => j !== i))} aria-label="Zeile {i + 1} entfernen"><Icon name="x" size={12} /></button>
          </div>
        {/each}
        <button type="button" class="btn btn-sm" onclick={() => (zusatz = [...zusatz, { datum: '', text: '' }])}><Icon name="plus" size={12} /> Tag hinzufügen</button>
      </div>
      <div>
        {#each vorschau as v (v.jahr)}
          <h3 class="label">Vorschau {v.jahr}</h3>
          <ul class="liste">
            {#each v.tage as t (t.d)}<li class:muted={t.wochenende}><span class="mono">{t.wt} {formatDatum(t.d)}</span> {t.t}{t.wochenende ? ' (Wochenende)' : ''}</li>{:else}<li class="muted">keine</li>{/each}
          </ul>
        {/each}
      </div>
    </div>
    {#if fehler}<p class="fehlertext" role="alert">{fehler}</p>{/if}
  </div>
</form>

<style>
  .breit {
    grid-column: 1 / -1;
  }
  .knoepfe {
    display: flex;
    gap: var(--sp-2);
  }
  .spalten {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: var(--sp-6);
    align-items: start;
  }
  fieldset {
    border: 0;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .label {
    font-size: var(--fs-sm);
    font-weight: 600;
    color: var(--c-text-muted);
    margin: 0 0 var(--sp-2);
  }
  .check {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .zusatz {
    display: flex;
    gap: var(--sp-2);
    margin-bottom: var(--sp-2);
  }
  .zusatz input:nth-child(2) {
    flex: 1;
    min-width: 0;
  }
  .liste {
    list-style: none;
    margin: 0 0 var(--sp-4);
    padding: 0;
    font-size: var(--fs-sm);
  }
  .liste li {
    padding: 2px 0;
  }
  .hinweis {
    margin: 0 0 var(--sp-3);
  }
</style>
