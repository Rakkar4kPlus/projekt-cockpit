<script lang="ts">
  // Modul «Sitzungen» (09-sitzungen-punchliste.md): Liste aller Sitzungen, Detail unter #/p/<nr>/sitzungen/<id>.
  import Seitenkopf from '../components/Seitenkopf.svelte';
  import Icon from '../components/Icon.svelte';
  import SitzungDetail from '../components/SitzungDetail.svelte';
  import { app, routeZuHash, type Route } from '../app.svelte';
  import { projektPfad } from '../navigation';
  import type { ProjektDaten } from '../../storage/repository';
  import type { Sitzung } from '../../domain/types';
  import { formatDatum } from '../../domain/money';
  import { anzahlOffenePendenzen, artVon, sitzungTitel, sortiereSitzungen, SITZUNG_STATUS_TEXT } from '../../domain/sitzungen';
  import { arten, folgeEntwurf } from '../sitzungen';

  let { pd, auswahl }: { pd: ProjektDaten; auswahl?: string } = $props();

  const pp = $derived({ ordner: pd.ordner, projektNr: pd.projekt.projektNr });
  const liste = $derived(sortiereSitzungen(pd.sitzungen.sitzungen));
  const artenListe = $derived(arten());
  let filterArt = $state('');
  const gefiltert = $derived(filterArt ? liste.filter((s) => s.art === filterArt) : liste);
  const vorhandeneArten = $derived([...new Set(liste.map((s) => s.art))]);
  const personen = $derived(new Map((app.stand?.personen.personen ?? []).map((p) => [p.id, p])));
  /** Vorlage für «neu» (Folgesitzung), nicht in der Adresse */
  let vorlage = $state<Sitzung | null>(null);

  function route(a?: string): Route {
    return { seite: 'projekt', ordner: pd.ordner, ansicht: 'sitzungen', ...(a ? { auswahl: a } : {}) };
  }
  function darfWechseln(): boolean {
    return !app.sitzungUngespeichert || confirm('Ungespeicherte Änderungen verwerfen?');
  }
  function neu() {
    if (!darfWechseln()) return;
    app.sitzungUngespeichert = false;
    vorlage = null;
    app.gehe(route('neu'));
  }
  function folge(s: Sitzung) {
    if (!darfWechseln()) return;
    app.sitzungUngespeichert = false;
    vorlage = folgeEntwurf(pd, s);
    app.gehe(route('neu'));
  }
  // Links ausserhalb fragen bei ungespeicherten Änderungen nach (wie Dokumente/Risiken)
  function linkKlick(e: MouseEvent) {
    if (!app.sitzungUngespeichert || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const a = (e.target as Element | null)?.closest?.('a[href^="#"]');
    if (!a) return;
    if (confirm('Ungespeicherte Änderungen verwerfen?')) app.sitzungUngespeichert = false;
    else {
      e.preventDefault();
      e.stopPropagation();
    }
  }
  const namen = (ids: readonly string[]) => ids.map((id) => personen.get(id)?.kuerzel || personen.get(id)?.name || '?').join(', ');
</script>

<svelte:window onclickcapture={linkKlick} />

{#if auswahl}
  {#key auswahl + (vorlage?.id ?? '')}
    <SitzungDetail {pd} sitzungId={auswahl} {vorlage} onfolge={folge} />
  {/key}
{:else}
  <Seitenkopf pfad={projektPfad(pp)} titel="Sitzungen" testdaten={pd.projekt.testdaten}>
    {#snippet aktionen()}
      <button class="btn btn-primary" onclick={neu} disabled={!!pd.sitzungenFehler}><Icon name="plus" /> Sitzung</button>
    {/snippet}
  </Seitenkopf>

  {#if pd.sitzungenFehler}
    <div class="banner banner-fehler" role="alert">
      <Icon name="alert" />
      <div><strong>sitzungen.json ist fehlerhaft – Sitzungen sind nur lesbar.</strong> {pd.sitzungenFehler}. Datei im Datenordner korrigieren (oder aus .backup/ wiederherstellen) und neu laden.</div>
    </div>
  {/if}

  {#if !liste.length}
    <div class="karte leer">
      <p><strong>Noch keine Sitzungen.</strong></p>
      <p class="muted">Hier halten Sie Jour fixe, Kick-off, Begehungen usw. fest: Teilnehmer, Punkte (Info, Beschluss, Pendenz) und den Stand der offenen Pendenzen. Pendenzen aus einer Sitzung erscheinen automatisch in der Planung.</p>
      <button class="btn btn-primary" onclick={neu} disabled={!!pd.sitzungenFehler}><Icon name="plus" /> Erste Sitzung erfassen</button>
    </div>
  {:else}
    {#if vorhandeneArten.length > 1}
      <div class="filter">
        <label for="sz-filter">Art</label>
        <select id="sz-filter" bind:value={filterArt}>
          <option value="">Alle ({liste.length})</option>
          {#each vorhandeneArten as k (k)}<option value={k}>{artVon(artenListe, k).name} ({liste.filter((s) => s.art === k).length})</option>{/each}
        </select>
      </div>
    {/if}
    <div class="karte">
      <table class="daten">
        <thead>
          <tr><th>Nr.</th><th>Datum</th><th>Sitzung</th><th>Teilnehmer</th><th class="num">Punkte</th><th class="num">Pendenzen offen</th><th>Status</th><th><span class="sr-only">Aktionen</span></th></tr>
        </thead>
        <tbody>
          {#each gefiltert as s (s.id)}
            {@const offen = anzahlOffenePendenzen(s, pd.planung.aufgaben)}
            <tr data-zeile={s.id}>
              <td class="mono"><a href={routeZuHash(route(s.id))}>{s.nr}</a></td>
              <td>{formatDatum(s.datum)}{#if s.zeit}<span class="muted">&nbsp; {s.zeit}</span>{/if}</td>
              <td><a href={routeZuHash(route(s.id))}>{sitzungTitel(s, artenListe)}</a>{#if s.titel}<span class="muted art">&nbsp;· {artVon(artenListe, s.art).name}</span>{/if}</td>
              <td class="tn">{namen(s.teilnehmer)}{#if s.extern?.length}<span class="muted">&nbsp;+{s.extern.length} extern</span>{/if}</td>
              <td class="num">{s.punkte.length}</td>
              <td class="num">{#if offen}<strong>{offen}</strong>{:else}<span class="muted">–</span>{/if}</td>
              <td><span class="pille" class:pille-abgeschlossen={s.status === 'abgeschlossen'} class:pille-eroeffnet={s.status === 'entwurf'}>{SITZUNG_STATUS_TEXT[s.status]}</span></td>
              <td class="aktion"><button class="btn btn-sm" onclick={() => folge(s)} disabled={!!pd.sitzungenFehler} title="Nächste Sitzung mit gleicher Art, Teilnehmern und Ort vorbereiten">Folgesitzung</button></td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
{/if}

<style>
  .leer {
    padding: var(--sp-6);
    max-width: 60ch;
  }
  .leer p {
    margin: 0 0 var(--sp-3);
  }
  .filter {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
    margin-bottom: var(--sp-3);
    font-size: var(--fs-sm);
  }
  .tn {
    max-width: 24ch;
  }
  .art {
    font-size: var(--fs-sm);
  }
  .aktion {
    text-align: right;
    white-space: nowrap;
  }
</style>
