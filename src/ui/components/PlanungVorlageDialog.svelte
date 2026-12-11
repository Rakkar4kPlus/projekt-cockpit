<script lang="ts">
  // Planung P3: Vorlage anwenden (ab Startdatum, Vorschau) bzw. aktuelle Struktur als eigene Vorlage speichern.
  import Dialog from './Dialog.svelte';
  import { app } from '../app.svelte';
  import type { ProjektDaten } from '../../storage/repository';
  import { formatDatum, heuteIso, parseDatum, zeitstempel } from '../../domain/money';
  import { neueId } from '../../domain/struktur';
  import { aufArbeitstag, istArbeitstag, keinArbeitstagGrund, wirksamesEnde } from '../../domain/planung';
  import { planAlsVorlage, pruefePlanungVorlage, vorlageAnwenden, vorlageAnwendbar, vorlagenName } from '../../domain/planungVorlage';

  let { pd, modus, onschliessen }: { pd: ProjektDaten; modus: 'anwenden' | 'speichern' | null; onschliessen: () => void } = $props();

  const vorlagen = $derived(app.planungVorlagen());
  let gewaehlt = $state(app.planungVorlagen()[0]?.name ?? '');
  let startText = $state(formatDatum(aufArbeitstag(heuteIso(app.jetzt))));
  let bezeichnung = $state('');
  let beschreibung = $state('');
  let fehler = $state('');
  let laeuft = $state(false);

  const vorlage = $derived(vorlagen.find((v) => v.name === gewaehlt) ?? vorlagen[0]);
  const start = $derived(parseDatum(startText));
  const anwendbar = $derived(vorlageAnwendbar(pd.planung.aufgaben));
  const vorschau = $derived.by(() => {
    if (!vorlage || !start) return null;
    try {
      let n = 0;
      const a = vorlageAnwenden(vorlage, start, () => `v${n++}`, '');
      const phasen = a
        .filter((x) => x.art === 'phase')
        .map((p) => {
          const k = a.filter((x) => x.parentId === p.id);
          const s = k.map((x) => x.start ?? x.datum!).sort()[0];
          const e = k.map((x) => wirksamesEnde(x)!).sort().pop();
          return { nr: p.nr, titel: p.titel, start: s, ende: e, anzahl: k.length };
        });
      const ende = a.map((x) => wirksamesEnde(x)).filter((x): x is string => !!x).sort().pop();
      return { phasen, ende, anzahl: a.length };
    } catch (e) {
      return { fehler: (e as Error).message };
    }
  });

  async function anwenden(ev: SubmitEvent) {
    ev.preventDefault();
    fehler = '';
    if (!vorlage) return;
    if (!start) return void (fehler = 'Startdatum: ungültiges Datum (TT.MM.JJJJ)');
    if (!anwendbar) return void (fehler = 'Der Plan enthält bereits Phasen, Vorgänge oder Meilensteine.');
    const jetzt = zeitstempel();
    let neu;
    try {
      neu = vorlageAnwenden(vorlage, start, neueId, jetzt, !!pd.projekt.testdaten);
    } catch (e) {
      return void (fehler = (e as Error).message);
    }
    laeuft = true;
    const ok = await app.planungSchreiben(
      pd.ordner,
      [...pd.planung.aufgaben, ...neu],
      neu.map((a) => ({ objekt: 'aufgabe' as const, objektId: a.id, aktion: 'erstellt' as const, neu: a })),
      `Vorlage «${vorlage.bezeichnung}» angewendet: ${neu.length} Einträge ab ${formatDatum(start)}`,
    );
    laeuft = false;
    if (ok) onschliessen();
  }

  async function speichern(ev: SubmitEvent) {
    ev.preventDefault();
    fehler = '';
    if (!bezeichnung.trim()) return void (fehler = 'Bezeichnung eingeben');
    const name = vorlagenName(bezeichnung);
    const da = vorlagen.find((v) => v.name === name);
    if (da && !confirm(`Vorlage «${da.bezeichnung}» überschreiben?`)) return;
    const v = planAlsVorlage(pd.planung.aufgaben, name, bezeichnung, beschreibung);
    if (!v.zeilen.length) return void (fehler = 'Der Plan enthält keine Phasen, Vorgänge oder Meilensteine.');
    const f = pruefePlanungVorlage(v); // QA P3 B3: nur gültige Vorlagen schreiben
    if (f.length) return void (fehler = `Plan lässt sich so nicht als Vorlage speichern: ${f.join('; ')}`);
    laeuft = true;
    const ok = await app.speicherePlanungVorlage(v);
    laeuft = false;
    if (ok) onschliessen();
  }
</script>

<Dialog offen={modus === 'anwenden'} titel="Planungsvorlage anwenden" {onschliessen} breite={620}>
  <form id="vl-anwenden" class="formular" onsubmit={anwenden} novalidate>
    {#if !anwendbar}
      <p class="fehlertext" role="alert">Der Plan enthält bereits Phasen, Vorgänge oder Meilensteine. Eine Vorlage lässt sich nur auf einen leeren Zeitplan anwenden (Pendenzen dürfen bestehen).</p>
    {/if}
    <div class="zeile2">
      <div class="feld"><label for="vl-vorlage">Vorlage</label>
        <select id="vl-vorlage" bind:value={gewaehlt}>
          {#each vorlagen as v (v.name)}<option value={v.name}>{v.bezeichnung}</option>{/each}
        </select>
      </div>
      <div class="feld"><label for="vl-start">Projektstart</label><input id="vl-start" bind:value={startText} placeholder="TT.MM.JJJJ" /></div>
    </div>
    {#if vorlage?.beschreibung}<p class="hinweis">{vorlage.beschreibung}</p>{/if}
    {#if start && !istArbeitstag(start)}<p class="warntext">⚠ Start ist kein Arbeitstag ({keinArbeitstagGrund(start)}) – die Vorlage beginnt am {formatDatum(aufArbeitstag(start))}.</p>{/if}
    {#if vorschau && 'fehler' in vorschau}
      <p class="fehlertext">{vorschau.fehler}</p>
    {:else if vorschau}
      <table class="daten vorschau">
        <caption class="sr-only">Vorschau der Phasen</caption>
        <thead><tr><th>Nr.</th><th>Phase</th><th>Einträge</th><th>Start</th><th>Ende</th></tr></thead>
        <tbody>
          {#each vorschau.phasen as p (p.nr)}
            <tr><td class="mono">{p.nr}</td><td>{p.titel}</td><td class="mono">{p.anzahl}</td><td class="mono">{formatDatum(p.start)}</td><td class="mono">{formatDatum(p.ende)}</td></tr>
          {/each}
        </tbody>
      </table>
      <p><strong>{vorschau.anzahl} Einträge, Ende {formatDatum(vorschau.ende)}.</strong> <span class="hinweis">Dauern sind Startwerte und danach frei änderbar; Abhängigkeiten werden mit übernommen.</span></p>
    {:else}
      <p class="fehlertext">Startdatum: ungültiges Datum (TT.MM.JJJJ)</p>
    {/if}
    {#if fehler}<p class="fehlertext" role="alert">{fehler}</p>{/if}
  </form>
  {#snippet fuss()}
    <button class="btn" onclick={onschliessen}>Abbrechen</button>
    <button class="btn btn-primary" type="submit" form="vl-anwenden" disabled={laeuft || !anwendbar || !start || !vorschau || 'fehler' in vorschau}>Anwenden</button>
  {/snippet}
</Dialog>

<Dialog offen={modus === 'speichern'} titel="Als Planungsvorlage speichern" {onschliessen} breite={520}>
  <form id="vl-speichern" class="formular" onsubmit={speichern} novalidate>
    <p class="hinweis">Gespeichert werden Phasen, Vorgänge (Dauer in AT), Meilensteine und Abhängigkeiten – ohne Daten, Personen, Status und Pendenzen. Datei: vorlagen/{vorlagenName(bezeichnung || 'eigene')}.json</p>
    <div class="feld"><label for="vl-bez">Bezeichnung</label><input id="vl-bez" bind:value={bezeichnung} placeholder="z. B. C&Q Reinraum" /></div>
    <div class="feld"><label for="vl-beschr">Beschreibung (optional)</label><input id="vl-beschr" bind:value={beschreibung} /></div>
    {#if fehler}<p class="fehlertext" role="alert">{fehler}</p>{/if}
  </form>
  {#snippet fuss()}
    <button class="btn" onclick={onschliessen}>Abbrechen</button>
    <button class="btn btn-primary" type="submit" form="vl-speichern" disabled={laeuft}>Speichern</button>
  {/snippet}
</Dialog>

<style>
  .zeile2 {
    display: grid;
    grid-template-columns: 1fr 160px;
    gap: var(--sp-3);
  }
  .vorschau {
    margin: var(--sp-2) 0;
  }
  .warntext {
    color: var(--c-warn-text);
    margin: 0;
  }
  p {
    margin: var(--sp-2) 0;
  }
</style>
