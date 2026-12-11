<script lang="ts">
  // Kostenverlauf: oben Ist je Monat (gestapelt: Rechnungen + Personal), unten kumuliertes Ist gegen Budget.
  // Zwei Diagramme mit gemeinsamer Zeitachse statt Doppelachse. Hover/Tastatur zeigt alle Werte des Monats;
  // dieselben Werte stehen in der Tabellenansicht (Tooltip ist nie die einzige Quelle).
  import type { MonatsKosten } from '../../domain/cockpit';
  import { formatBetrag } from '../../domain/money';
  import { formatMonat } from '../../domain/personal';
  import { achsenText, achsenTicks, balkenPfad, stapeln } from '../diagramm';

  let { daten, budget, basis }: { daten: MonatsKosten[]; budget: number; basis: string } = $props();

  const REIHEN = [
    { key: 'rechnungen', name: 'Rechnungen', farbe: 'var(--viz-1)' },
    { key: 'personal', name: 'Personal', farbe: 'var(--viz-2)' },
  ] as const;

  let breite = $state(0);
  let aktiv = $state<number | null>(null);
  let tabelle = $state(false);
  let svgEl = $state<SVGSVGElement>();

  const L = 72; // Platz Achsenbeschriftung
  const R = 12;
  const H1 = 220;
  const H2 = 150;
  const OBEN = 30;
  const UNTEN = 26;

  const n = $derived(daten.length);
  const plotB = $derived(Math.max(0, breite - L - R));
  const band = $derived(n ? plotB / n : 0);
  const balkenB = $derived(Math.max(2, Math.min(40, band * 0.6)));
  const xMitte = (i: number) => L + band * i + band / 2;
  const labelSchritt = $derived(Math.max(1, Math.ceil(58 / Math.max(band, 1))));

  // --- Diagramm 1: Monat gestapelt
  const ticks1 = $derived(
    achsenTicks(Math.min(0, ...daten.map((d) => Math.min(d.rechnungen, 0) + Math.min(d.personal, 0))), Math.max(0, ...daten.map((d) => Math.max(d.rechnungen, 0) + Math.max(d.personal, 0)))),
  );
  const y1 = (rp: number) => {
    const lo = ticks1[0]!;
    const hi = ticks1.at(-1)!;
    return OBEN + (H1 - OBEN - UNTEN) * (1 - (rp - lo) / (hi - lo || 1));
  };
  const stapel = $derived(daten.map((d) => stapeln([d.rechnungen, d.personal])));

  /** Segment mit 2 px Flächenabstand zum darunterliegenden Segment (nicht an der Grundlinie). */
  function segPfad(i: number, s: { von: number; bis: number; aussen: boolean }): string {
    const auf = s.bis > s.von;
    let yB = y1(s.von);
    if (s.von !== 0) yB += auf ? -1 : 1;
    let yE = y1(s.bis);
    if (s.von !== 0 && Math.abs(yE - yB) < 1) yE = yB + (auf ? -1 : 1);
    return balkenPfad(xMitte(i) - balkenB / 2, balkenB, yB, yE, s.aussen);
  }

  // --- Diagramm 2: kumuliert gegen Budget
  const ticks2 = $derived(achsenTicks(Math.min(0, ...daten.map((d) => d.kumuliert)), Math.max(budget, ...daten.map((d) => d.kumuliert))));
  const y2 = (rp: number) => {
    const lo = ticks2[0]!;
    const hi = ticks2.at(-1)!;
    return OBEN + (H2 - OBEN - UNTEN) * (1 - (rp - lo) / (hi - lo || 1));
  };
  const linie = $derived(daten.map((d, i) => `${i ? 'L' : 'M'}${xMitte(i).toFixed(1)},${y2(d.kumuliert).toFixed(1)}`).join(''));
  const letzte = $derived(daten.at(-1));

  // --- Interaktion
  function zeige(e: PointerEvent) {
    if (!n) return;
    if (!svgEl) return;
    const x = e.clientX - svgEl.getBoundingClientRect().left;
    const i = Math.floor((x - L) / (band || 1));
    aktiv = i >= 0 && i < n ? i : null;
  }
  function taste(e: KeyboardEvent) {
    if (!n) return;
    const a = aktiv ?? n - 1;
    const neu = e.key === 'ArrowLeft' ? a - 1 : e.key === 'ArrowRight' ? a + 1 : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null;
    if (neu === null) return;
    e.preventDefault();
    aktiv = Math.max(0, Math.min(n - 1, neu));
  }
  const tipX = $derived(aktiv === null ? 0 : Math.max(90, Math.min(breite - 90, xMitte(aktiv))));
  const d = $derived(aktiv === null ? null : daten[aktiv]);
  const restBudget = (k: number) => budget - k;
  const werteText = $derived.by(() => {
    const m = daten[aktiv ?? n - 1];
    return m
      ? `${formatMonat(m.monat)}: Rechnungen ${formatBetrag(m.rechnungen)}, Personal ${formatBetrag(m.personal)}, Total ${formatBetrag(m.total)}, kumuliert ${formatBetrag(m.kumuliert)} CHF`
      : '';
  });
  const zusammenfassung = $derived(
    n
      ? `Ist-Kosten je Monat von ${formatMonat(daten[0]!.monat)} bis ${formatMonat(letzte!.monat)}, kumuliert ${formatBetrag(letzte!.kumuliert)} CHF von ${formatBetrag(budget)} CHF Budget. Pfeiltasten wählen einen Monat; Werte auch in der Tabellenansicht.`
      : '',
  );
</script>

<section class="karte viz" aria-labelledby="kv-titel">
  <div class="karte-kopf">
    <h2 id="kv-titel">Kostenverlauf <span class="hinweis">· Ist je Monat, CHF {basis}</span></h2>
    <div class="kopf-rechts">
      {#if !tabelle}
        <ul class="legende" aria-label="Legende">
          {#each REIHEN as r (r.key)}<li><span class="key" style="background:{r.farbe}"></span>{r.name}</li>{/each}
        </ul>
      {/if}
      <button class="btn btn-sm" aria-pressed={tabelle} onclick={() => (tabelle = !tabelle)}>{tabelle ? 'Diagramm' : 'Tabelle'}</button>
    </div>
  </div>

  {#if !n}
    <p class="karte-inhalt muted">Noch keine Ist-Kosten (Rechnungen oder Personalkosten) erfasst.</p>
  {:else if tabelle}
    <div class="karte-inhalt tabelle-wrap">
      <table class="daten">
        <caption class="sr-only">Ist-Kosten je Monat in CHF {basis}</caption>
        <thead><tr><th>Monat</th><th class="num">Rechnungen</th><th class="num">Personal</th><th class="num">Total</th><th class="num">Kumuliert</th><th class="num">Budget − kumuliert</th></tr></thead>
        <tbody>
          {#each daten as m (m.monat)}
            <tr>
              <td>{formatMonat(m.monat)}</td>
              <td class="num">{formatBetrag(m.rechnungen)}</td>
              <td class="num">{formatBetrag(m.personal)}</td>
              <td class="num">{formatBetrag(m.total)}</td>
              <td class="num">{formatBetrag(m.kumuliert)}</td>
              <td class="num" class:neg={restBudget(m.kumuliert) < 0}>{formatBetrag(restBudget(m.kumuliert))}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else}
    <div class="plot" bind:clientWidth={breite}>
      {#if breite > 0}
        <div
          class="fokus"
          role="slider"
          aria-valuemin={0}
          aria-valuemax={n - 1}
          aria-valuenow={aktiv ?? n - 1}
          aria-valuetext={werteText}
          aria-label={zusammenfassung}
          aria-roledescription="Diagramm, Monat wählen"
          tabindex="0"
          onpointermove={zeige}
          onpointerleave={() => (aktiv = null)}
          onkeydown={taste}
          onfocus={() => (aktiv ??= n - 1)}
          onblur={() => (aktiv = null)}
        >
        <svg bind:this={svgEl} width={breite} height={H1 + H2} aria-hidden="true">
          <!-- Diagramm 1 -->
          <text class="titel" x={L} y="11">Ist je Monat</text>
          {#each ticks1 as t (t)}
            <line class={t === 0 ? 'null' : 'gitter'} x1={L} x2={breite - R} y1={y1(t)} y2={y1(t)} />
            <text class="achse" x={L - 8} y={y1(t) + 4} text-anchor="end">{achsenText(t)}</text>
          {/each}
          {#if aktiv !== null}<rect class="spur" x={L + band * aktiv} y={OBEN} width={band} height={H1 - OBEN - UNTEN} />{/if}
          {#each stapel as segs, i (daten[i]!.monat)}
            {#each segs as s (s.reihe)}
              <path d={segPfad(i, s)} fill={REIHEN[s.reihe]!.farbe} />
            {/each}
          {/each}
          {#if letzte && letzte.total > 0}
            <text class="wert" x={xMitte(n - 1)} y={y1(Math.max(0, letzte.rechnungen) + Math.max(0, letzte.personal)) - 6} text-anchor="middle">{achsenText(letzte.total)}</text>
          {/if}
          {#each daten as m, i (m.monat)}
            {#if (n - 1 - i) % labelSchritt === 0}
              <text class="achse" x={xMitte(i)} y={H1 - 8} text-anchor="middle">{formatMonat(m.monat)}</text>
            {/if}
          {/each}

          <!-- Diagramm 2 -->
          <g transform="translate(0,{H1})">
            <text class="titel" x={L} y="11">Kumuliertes Ist gegen Budget</text>
            {#each ticks2 as t (t)}
              <line class={t === 0 ? 'null' : 'gitter'} x1={L} x2={breite - R} y1={y2(t)} y2={y2(t)} />
              <text class="achse" x={L - 8} y={y2(t) + 4} text-anchor="end">{achsenText(t)}</text>
            {/each}
            {#if budget > 0}
              <line class="budget" x1={L} x2={breite - R} y1={y2(budget)} y2={y2(budget)} />
              <text class="budget-t" x={breite - R} y={y2(budget) - 5} text-anchor="end">Budget {achsenText(budget)}</text>
            {/if}
            {#if aktiv !== null}<line class="cross" x1={xMitte(aktiv)} x2={xMitte(aktiv)} y1={OBEN} y2={H2 - UNTEN} />{/if}
            <path class="linie" d={linie} />
            {#if aktiv !== null && d}
              <circle class="punkt" cx={xMitte(aktiv)} cy={y2(d.kumuliert)} r="4.5" />
            {:else if letzte}
              <circle class="punkt" cx={xMitte(n - 1)} cy={y2(letzte.kumuliert)} r="4.5" />
            {/if}
            {#if letzte && aktiv === null}
              <text class="wert" x={Math.min(xMitte(n - 1), breite - R - 4)} y={y2(letzte.kumuliert) + (y2(letzte.kumuliert) - y2(budget) < 18 && budget > 0 ? 18 : -10)} text-anchor="end">{achsenText(letzte.kumuliert)}</text>
            {/if}
            {#each daten as m, i (m.monat)}
              {#if (n - 1 - i) % labelSchritt === 0}
                <text class="achse" x={xMitte(i)} y={H2 - 8} text-anchor="middle">{formatMonat(m.monat)}</text>
              {/if}
            {/each}
          </g>
        </svg>
        </div>
        {#if d}
          <div class="tooltip" style="left:{tipX}px" aria-hidden="true">
            <strong>{formatMonat(d.monat)}</strong>
            <div class="zeile"><span class="key" style="background:var(--viz-1)"></span><b class="num">{formatBetrag(d.rechnungen)}</b><span>Rechnungen</span></div>
            <div class="zeile"><span class="key" style="background:var(--viz-2)"></span><b class="num">{formatBetrag(d.personal)}</b><span>Personal</span></div>
            <div class="zeile"><span class="key leer"></span><b class="num">{formatBetrag(d.total)}</b><span>Total Monat</span></div>
            <div class="zeile"><span class="key linie-key"></span><b class="num">{formatBetrag(d.kumuliert)}</b><span>kumuliert</span></div>
          </div>
        {/if}
      {/if}
    </div>
  {/if}
</section>

<style>
  .viz {
    /* Datenfarben (validiert: CVD ΔE 23.6, Kontrast ≥ 3:1 auf Weiss); nicht mit Ampel-/Statusfarben verwechselbar */
    --viz-1: #1f5faf;
    --viz-2: #00a888;
    --viz-kum: #34507a;
  }
  h2 .hinweis {
    font-weight: 400;
  }
  .kopf-rechts {
    display: flex;
    align-items: center;
    gap: var(--sp-4);
  }
  .legende {
    display: flex;
    gap: var(--sp-3);
    list-style: none;
    margin: 0;
    padding: 0;
    font-size: var(--fs-sm);
    color: var(--c-text-muted);
  }
  .legende li {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .key {
    width: 10px;
    height: 10px;
    border-radius: 2px;
    display: inline-block;
    flex: none;
  }
  .key.leer {
    background: none;
  }
  .key.linie-key {
    height: 2px;
    background: var(--viz-kum);
    border-radius: 1px;
  }
  .plot {
    position: relative;
    padding: var(--sp-2) var(--sp-2) 0;
  }
  .fokus {
    border-radius: var(--r-sm);
  }
  svg {
    display: block;
    overflow: visible;
  }
  .fokus:focus-visible {
    outline: 2px solid var(--c-focus);
    outline-offset: 2px;
    border-radius: var(--r-sm);
  }
  .gitter {
    stroke: var(--c-border);
    stroke-width: 1;
  }
  .null {
    stroke: var(--c-border-strong);
    stroke-width: 1;
  }
  .achse {
    font-size: var(--fs-xs);
    fill: var(--c-text-muted);
    font-variant-numeric: tabular-nums;
  }
  .titel {
    font-size: var(--fs-sm);
    font-weight: 600;
    fill: var(--c-text);
  }
  .wert {
    font-size: var(--fs-sm);
    font-weight: 600;
    fill: var(--c-text);
    font-variant-numeric: tabular-nums;
  }
  .spur {
    fill: var(--c-surface-sunken);
    opacity: 0.6;
  }
  .cross {
    stroke: var(--c-border-strong);
    stroke-width: 1;
  }
  .budget {
    stroke: var(--c-text-muted);
    stroke-width: 1.5;
    stroke-dasharray: 5 4;
  }
  .budget-t {
    font-size: var(--fs-xs);
    fill: var(--c-text-muted);
  }
  .linie {
    fill: none;
    stroke: var(--viz-kum);
    stroke-width: 2;
    stroke-linejoin: round;
  }
  .punkt {
    fill: var(--viz-kum);
    stroke: var(--c-surface);
    stroke-width: 2;
  }
  .tooltip {
    position: absolute;
    top: 8px;
    transform: translateX(-50%);
    background: var(--c-surface);
    border: 1px solid var(--c-border);
    border-radius: var(--r-md);
    box-shadow: var(--shadow-float);
    padding: var(--sp-2) var(--sp-3);
    font-size: var(--fs-sm);
    pointer-events: none;
    min-width: 170px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .zeile {
    display: grid;
    grid-template-columns: 10px auto 1fr;
    align-items: center;
    gap: 6px;
  }
  .zeile b {
    text-align: right;
  }
  .zeile span:last-child {
    color: var(--c-text-muted);
  }
  .tabelle-wrap {
    overflow-x: auto;
    max-height: 380px;
  }
</style>
