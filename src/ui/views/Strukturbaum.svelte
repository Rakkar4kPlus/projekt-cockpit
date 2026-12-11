<script lang="ts">
  // Strukturbaum (Hauptansicht, wie SAP-Projektstruktur) als ARIA-treegrid mit Tastaturbedienung.
  import { projektPfad } from '../navigation';
  import KostenTabs from '../components/KostenTabs.svelte';
  import Seitenkopf from '../components/Seitenkopf.svelte';
  import AmpelIcon from '../components/AmpelIcon.svelte';
  import Icon from '../components/Icon.svelte';
  import DetailPanel from '../components/DetailPanel.svelte';
  import { app } from '../app.svelte';
  import type { ProjektDaten } from '../../storage/repository';
  import { baueIndex, effektiverStatus, elementAendern } from '../../domain/struktur';
  import { formatBetrag, formatQuote, STATUS_TEXT } from '../format';
  import { formatProzentBp, parseBetrag } from '../../domain/money';

  let { pd, elementId }: { pd: ProjektDaten; elementId?: string } = $props();
  const pp = $derived({ ordner: pd.ordner, projektNr: pd.projekt.projektNr });

  const idx = $derived(baueIndex(pd.projekt.elemente));
  const kz = $derived(app.kennzahlen(pd));
  let zu = $state(new Set<string>());
  let nurAuffaellige = $state(false);
  let fokusId = $state<string | null>(null);
  let tabelle: HTMLTableElement | undefined = $state();
  /** 5b/K3: Suche nach Nummer (auch Kurznummer «789.10») oder Bezeichnung */
  let suche = $state('');
  const q = $derived(suche.trim().toLowerCase());

  /** Sichtbare Zeilen: Eltern zugeklappt → Kinder verborgen. */
  const zeilen = $derived.by(() => {
    const out: { id: string; ebene: number; blatt: boolean }[] = [];
    const auffaellig = (id: string) => {
      const k = kz.get(id);
      return !!k && (k.ampel === 'orange' || k.ampel === 'rot' || (k.abweichung !== undefined && k.abweichung !== 0));
    };
    const passt = (id: string) => {
      const e = idx.byId.get(id);
      return !!e && `${e.nummer} ${e.bezeichnung}`.toLowerCase().includes(q);
    };
    const filtern = nurAuffaellige || q !== '';
    const relevant = new Set<string>();
    if (filtern) {
      for (const e of idx.reihenfolge) {
        if (nurAuffaellige && !auffaellig(e.id)) continue;
        if (q && !passt(e.id)) continue;
        let p: string | null = e.id;
        while (p) {
          relevant.add(p);
          p = idx.byId.get(p)?.parentId ?? null;
        }
      }
    }
    const lauf = (id: string, ebene: number) => {
      if (filtern && !relevant.has(id)) return;
      const blatt = idx.istBlatt(id);
      out.push({ id, ebene, blatt });
      if (q || !zu.has(id)) for (const c of idx.kinder.get(id) ?? []) lauf(c.id, ebene + 1);
    };
    if (idx.wurzel) lauf(idx.wurzel.id, 1);
    return out;
  });

  const ausgewaehlt = $derived(elementId && idx.byId.has(elementId) ? elementId : null);

  function waehle(id: string | null) {
    app.gehe({ seite: 'projekt', ordner: pd.ordner, ansicht: 'baum', element: id ?? undefined });
  }

  function umschalten(id: string) {
    const n = new Set(zu);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    zu = n;
  }

  function alleAuf() {
    zu = new Set();
  }
  function alleZu() {
    zu = new Set(idx.reihenfolge.filter((e) => !idx.istBlatt(e.id) && e.parentId !== null).map((e) => e.id));
  }

  // ---- 5b: Budget direkt in der Tabelle (Doppelklick oder F2; Enter/Tab = speichern und nächstes Blatt, Esc = abbrechen)
  let edit = $state<{ id: string; text: string } | null>(null);
  let editFeld: HTMLInputElement | undefined = $state();

  function budgetStart(id: string) {
    if (!idx.istBlatt(id)) return;
    const e = idx.byId.get(id);
    if (!e) return;
    // QA B3: mit Nachträgen zeigt die Zelle Original + Nachträge – dort im Detail-Panel bearbeiten
    if (e.nachtraege?.length) return waehle(id);
    edit = { id, text: formatBetrag(e.budgetOriginalRp ?? 0) };
    queueMicrotask(() => {
      editFeld?.focus();
      editFeld?.select();
    });
  }

  async function budgetUebernehmen(richtung: -1 | 0 | 1, verlassen = false) {
    const ed = edit;
    if (!ed) return;
    const rp = parseBetrag(ed.text);
    if (rp === null || rp < 0) {
      // QA B6: beim Verlassen des Feldes verwerfen statt den Fokus festzuhalten
      if (verlassen) {
        edit = null;
        app.melde('fehler', `Budget nicht geändert: ungültiger Betrag «${ed.text}»`);
      } else {
        app.melde('fehler', `Budget: ungültiger Betrag «${ed.text}» (z. B. 145'000.00)`);
        editFeld?.focus();
      }
      return;
    }
    const e = idx.byId.get(ed.id);
    edit = null;
    if (e && rp !== (e.budgetOriginalRp ?? 0)) {
      const ok = await app.aendereProjekt(
        pd.ordner,
        (p) => ({ ...p, elemente: elementAendern(p.elemente, ed.id, { budgetOriginalRp: rp }) }),
        [{ objekt: 'budget', objektId: ed.id, aktion: 'budget-geaendert', alt: { budgetOriginalRp: e.budgetOriginalRp }, neu: { budgetOriginalRp: rp } }],
      );
      if (!ok) return;
    }
    if (richtung === 0) {
      // QA B4: wurde inzwischen ein anderes Feld geöffnet, den Fokus nicht wegnehmen
      if (edit === null && !verlassen) fokussiere(ed.id);
      return;
    }
    const blaetter = zeilen.filter((z) => z.blatt);
    const i = blaetter.findIndex((z) => z.id === ed.id);
    const naechstes = blaetter[i + richtung];
    if (naechstes) budgetStart(naechstes.id);
    else fokussiere(ed.id);
  }

  function budgetTaste(ev: KeyboardEvent) {
    ev.stopPropagation(); // Zeilen-Tastatursteuerung nicht auslösen
    if (ev.key === 'Enter') {
      ev.preventDefault();
      void budgetUebernehmen(ev.shiftKey ? -1 : 1);
    } else if (ev.key === 'Tab') {
      ev.preventDefault();
      void budgetUebernehmen(ev.shiftKey ? -1 : 1);
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      const id = edit?.id;
      edit = null;
      if (id) fokussiere(id);
    }
  }

  function fokussiere(id: string) {
    fokusId = id;
    queueMicrotask(() => tabelle?.querySelector<HTMLElement>(`tr[data-id="${CSS.escape(id)}"]`)?.focus());
  }

  function taste(e: KeyboardEvent, i: number) {
    const z = zeilen[i];
    if (!z) return;
    const ziel = (n: number) => {
      const t = zeilen[Math.max(0, Math.min(zeilen.length - 1, n))];
      if (t) fokussiere(t.id);
    };
    switch (e.key) {
      case 'ArrowDown':
        ziel(i + 1);
        break;
      case 'ArrowUp':
        ziel(i - 1);
        break;
      case 'Home':
        ziel(0);
        break;
      case 'End':
        ziel(zeilen.length - 1);
        break;
      case 'ArrowRight':
        if (!z.blatt && zu.has(z.id)) umschalten(z.id);
        else if (!z.blatt) ziel(i + 1);
        break;
      case 'ArrowLeft':
        if (!z.blatt && !zu.has(z.id)) umschalten(z.id);
        else {
          const p = idx.byId.get(z.id)?.parentId;
          if (p) fokussiere(p);
        }
        break;
      case 'Enter':
      case ' ':
        waehle(z.id);
        break;
      case 'F2':
        budgetStart(z.id);
        break;
      default:
        return;
    }
    e.preventDefault();
  }

  const wurzelK = $derived(idx.wurzel ? kz.get(idx.wurzel.id) : undefined);
</script>

<Seitenkopf pfad={projektPfad(pp, 'kosten')} titel="Kostenstruktur" testdaten={pd.projekt.testdaten} />
<KostenTabs {pd} aktiv="baum" />

<div class="werkzeug">
  <button class="btn" onclick={alleAuf}><Icon name="expand" /> Alle auf</button>
  <button class="btn" onclick={alleZu}><Icon name="collapse" /> Alle zu</button>
  <span class="trenner"></span>
  <input class="suche" type="search" bind:value={suche} placeholder="Element suchen, z. B. 789.10" aria-label="Element suchen (Nummer oder Bezeichnung)" />
  <label class="check"><input type="checkbox" bind:checked={nurAuffaellige} /> nur Abweichungen / Ampel ≠ grün</label>
  <span class="info hinweis">
    CHF <strong>{app.config?.vergleichsbasis}</strong> · % = (Obligo + Ist) / Budget · Budget: Klick auf Betrag oder F2
  </span>
</div>

<div class="flaeche" class:mit-panel={!!ausgewaehlt}>
  <div class="karte tabelle-rahmen">
    <!-- treegrid auf <table> ist gemäss WAI-ARIA APG (Treegrid Pattern) zulässig -->
    <!-- svelte-ignore a11y_no_noninteractive_element_to_interactive_role -->
    <table class="daten baum" role="treegrid" aria-label="Kostenstruktur {pd.projekt.projektNr}" bind:this={tabelle}>
      <thead>
        <tr>
          <th scope="col">Nummer</th>
          <th scope="col">Bezeichnung</th>
          <th scope="col" class="num">Budget</th>
          <th scope="col" class="num">offeriert</th>
          <th scope="col" class="num">Obligo</th>
          <th scope="col" class="num">Ist</th>
          <th scope="col" class="num">Rest</th>
          <th scope="col" class="num" title="(Obligo + Ist) / Budget">%</th>
          <th scope="col" class="num spalte-istq" title="Ist / Budget">Ist-%</th>
          <th scope="col">Ampel</th>
          <th scope="col" class="spalte-status">Status</th>
        </tr>
      </thead>
      <tbody>
        {#each zeilen as z, i (z.id)}
          {@const e = idx.byId.get(z.id)!}
          {@const k = kz.get(z.id)!}
          {@const st = effektiverStatus(idx, z.id)}
          <tr
            data-id={z.id}
            class:oben={!z.blatt}
            class:wahl={ausgewaehlt === z.id}
            aria-level={z.ebene}
            aria-expanded={z.blatt ? undefined : !zu.has(z.id)}
            aria-selected={ausgewaehlt === z.id}
            tabindex={(fokusId ?? zeilen[0]?.id) === z.id ? 0 : -1}
            onclick={() => waehle(z.id)}
            onkeydown={(ev) => taste(ev, i)}
            onfocus={() => (fokusId = z.id)}
          >
            <td class="nummer" style="padding-left: {8 + (z.ebene - 1) * 16}px">
              {#if !z.blatt}
                <button
                  class="chevron"
                  tabindex="-1"
                  aria-hidden="true"
                  onclick={(ev) => {
                    ev.stopPropagation();
                    umschalten(z.id);
                  }}><Icon name={zu.has(z.id) ? 'chevronRight' : 'chevronDown'} size={14} /></button
                >
              {:else}<span class="chevron-platz"></span>{/if}
              {e.nummer}
            </td>
            <td class="bez">
              {e.bezeichnung}
              {#if k.abweichung !== undefined && k.abweichung !== 0}
                <span class="pille pille-warn" title="Budget-Vorgabe {formatBetrag(k.vorgabe ?? 0)} ≠ Summe {formatBetrag(k.budget)}">
                  <Icon name="alert" size={11} /> Abw. {k.abweichung > 0 ? '+' : ''}{formatBetrag(k.abweichung)}
                </span>
              {/if}
            </td>
            <td
              class="num"
              class:budget-edit={z.blatt}
              onclick={(ev) => {
                if (!z.blatt) return;
                ev.stopPropagation(); // Klick auf den Betrag eines Blatts = direkt erfassen (Panel bleibt zu)
                budgetStart(z.id);
              }}
              title={z.blatt ? (e.nachtraege?.length ? 'Budget mit Nachträgen – Klick öffnet das Detail-Panel' : 'Klick oder F2: Budget direkt erfassen') : undefined}
            >
              {#if edit && edit.id === z.id}
                <input
                  class="num budget-feld"
                  bind:this={editFeld}
                  bind:value={edit.text}
                  inputmode="decimal"
                  aria-label="Originalbudget {e.nummer}"
                  title={e.nachtraege?.length ? 'Originalbudget; Nachträge im Detail-Panel' : undefined}
                  onkeydown={budgetTaste}
                  onclick={(ev) => ev.stopPropagation()}
                  onblur={() => edit?.id === z.id && budgetUebernehmen(0, true)}
                />
              {:else}{formatBetrag(k.budget)}{/if}
            </td>
            <td class="num muted">{k.offeriert ? formatBetrag(k.offeriert) : '–'}</td>
            <td class="num">{formatBetrag(k.obligo)}</td>
            <td class="num">{formatBetrag(k.ist)}</td>
            <td class="num" class:neg={k.rest < 0}>{formatBetrag(k.rest)}</td>
            <td class="num">{formatQuote(k)}</td>
            <td class="num muted spalte-istq">{k.istQuoteBp === null ? '–' : formatProzentBp(k.istQuoteBp)}</td>
            <td class="ampel">
              <AmpelIcon ampel={k.ampel} />
              {#if !z.blatt && k.roteBlaetter > 0 && k.ampel !== 'rot'}
                <span class="rote-blaetter" title="{k.roteBlaetter} Element(e) darunter über Budget">{k.roteBlaetter}× rot</span>
              {/if}
            </td>
            <td class="spalte-status">
              {#if st !== 'freigegeben'}<span class="pille pille-{st}" title={st !== e.status ? 'vom übergeordneten Element geerbt' : undefined}>{STATUS_TEXT[st]}</span>{/if}
            </td>
          </tr>
        {:else}
          <tr><td colspan="11" class="muted">Keine Elemente für diesen Filter.</td></tr>
        {/each}
      </tbody>
      {#if wurzelK}
        <tfoot>
          <tr>
            <td colspan="2">Total Projekt</td>
            <td class="num">{formatBetrag(wurzelK.budget)}</td>
            <td class="num muted">{formatBetrag(wurzelK.offeriert)}</td>
            <td class="num">{formatBetrag(wurzelK.obligo)}</td>
            <td class="num">{formatBetrag(wurzelK.ist)}</td>
            <td class="num" class:neg={wurzelK.rest < 0}>{formatBetrag(wurzelK.rest)}</td>
            <td class="num">{formatQuote(wurzelK)}</td>
            <td class="spalte-istq"></td>
            <td></td>
            <td class="spalte-status"></td>
          </tr>
        </tfoot>
      {/if}
    </table>
  </div>

  {#if ausgewaehlt}
    <DetailPanel {pd} elementId={ausgewaehlt} onschliessen={() => waehle(null)} />
  {/if}
</div>

<style>
  .ampel {
    white-space: nowrap;
  }
  .suche {
    height: 32px;
    width: 220px;
  }
  .budget-edit {
    cursor: text;
  }
  .budget-feld {
    width: 120px;
    height: 26px;
    padding: 0 6px;
    text-align: right;
  }
  .rote-blaetter {
    margin-left: 4px;
    font-size: var(--fs-xs);
    font-weight: 600;
    color: var(--c-danger-text);
  }
  .werkzeug {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
    margin-bottom: var(--sp-3);
    flex-wrap: wrap;
  }
  .trenner {
    width: 1px;
    height: 24px;
    background: var(--c-border);
    margin: 0 var(--sp-2);
  }
  .check {
    display: inline-flex;
    gap: var(--sp-2);
    align-items: center;
    font-size: var(--fs-sm);
  }
  .info {
    margin-left: auto;
  }
  .flaeche {
    display: grid;
    grid-template-columns: 1fr;
    gap: var(--sp-4);
    align-items: start;
  }
  .flaeche.mit-panel {
    grid-template-columns: 1fr 340px;
  }
  /* Panel offen: Ist-% und Status ausblenden (beides steht im Panel), damit die Ampel sichtbar bleibt */
  .flaeche.mit-panel :global(.spalte-istq) {
    display: none;
  }
  @media (max-width: 1599px) {
    /* E5: unter 1600 px schwebt das Detail-Panel über der Tabelle */
    .flaeche.mit-panel {
      grid-template-columns: 1fr;
    }
  }
  /* 1280 px: Ist-% ausblenden, damit Ampel und Status sichtbar bleiben */
  @media (max-width: 1439px) {
    .flaeche :global(.spalte-istq) {
      display: none;
    }
    .baum :global(th),
    .baum :global(td) {
      padding-left: 6px;
      padding-right: 6px;
    }
  }
  .tabelle-rahmen {
    overflow: auto;
    min-width: 0;
  }
  .baum tbody tr {
    cursor: pointer;
  }
  .baum tbody tr:focus-visible {
    outline: 2px solid var(--c-focus);
    outline-offset: -2px;
  }
  .baum tr.oben td {
    font-weight: 600;
  }
  .baum tr.wahl td {
    background: var(--c-primary-soft);
  }
  .baum tr.wahl td:first-child {
    box-shadow: inset 3px 0 0 var(--c-primary);
  }
  .nummer {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .bez {
    min-width: 160px;
  }
  .bez .pille {
    margin-left: var(--sp-2);
    vertical-align: middle;
  }
  .chevron {
    border: 0;
    background: none;
    padding: 0;
    width: 18px;
    color: var(--c-text-muted);
    cursor: pointer;
    vertical-align: middle;
  }
  .chevron-platz {
    display: inline-block;
    width: 18px;
  }
  tfoot td {
    font-weight: 700;
    height: 34px;
    padding: 0 var(--sp-2);
    border-top: 2px solid var(--c-border-strong);
    background: var(--c-surface-alt);
  }
</style>
