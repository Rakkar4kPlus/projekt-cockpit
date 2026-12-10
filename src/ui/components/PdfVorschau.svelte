<script lang="ts">
  // PDF-Vorschau mit Zoom; ohne PDF: Ablagezone für Drag & Drop bzw. Dateiauswahl.
  import Icon from './Icon.svelte';
  import { oeffnePdf, rendereSeite } from '../pdf';
  import type { PDFDocumentProxy } from 'pdfjs-dist';

  let {
    daten,
    dateiname = '',
    ondatei,
    hinweis = '',
  }: { daten: Uint8Array | null; dateiname?: string; ondatei?: (f: File) => void; hinweis?: string } = $props();

  let doc = $state<PDFDocumentProxy | null>(null);
  let fehler = $state('');
  let zoom = $state(100);
  let seiten = $state(0);
  let breite = $state(560);
  let ueber = $state(false);
  let container: HTMLDivElement | undefined = $state();
  let eingabe: HTMLInputElement | undefined = $state();

  $effect(() => {
    const d = daten;
    fehler = '';
    doc = null;
    seiten = 0;
    if (!d) return;
    let abgebrochen = false;
    oeffnePdf(d)
      .then((x) => {
        if (abgebrochen) return void x.loadingTask.destroy();
        doc = x;
        seiten = x.numPages;
      })
      .catch((e) => (fehler = `PDF kann nicht angezeigt werden: ${(e as Error).message}`));
    return () => {
      abgebrochen = true;
    };
  });

  $effect(() => {
    const d = doc;
    const w = Math.floor(((breite - 32) * zoom) / 100);
    if (!d || !container) return;
    const canvases = container.querySelectorAll('canvas');
    canvases.forEach((c, i) => void rendereSeite(d, i + 1, c, w).catch(() => {}));
  });

  function drop(e: DragEvent) {
    e.preventDefault();
    ueber = false;
    const f = e.dataTransfer?.files?.[0];
    if (f) ondatei?.(f);
  }
  function gewaehlt(e: Event) {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    if (f) ondatei?.(f);
    if (eingabe) eingabe.value = '';
  }
</script>

<div class="vorschau" bind:clientWidth={breite}>
  <div class="leiste">
    <button class="btn btn-sm dunkel" onclick={() => (zoom = Math.max(50, zoom - 10))} aria-label="Verkleinern" disabled={!doc}>−</button>
    <span class="zoom">{zoom} %</span>
    <button class="btn btn-sm dunkel" onclick={() => (zoom = Math.min(250, zoom + 10))} aria-label="Vergrössern" disabled={!doc}>+</button>
    <span class="name" title={dateiname}>{dateiname}</span>
    {#if seiten}<span class="seiten">{seiten} Seite{seiten > 1 ? 'n' : ''}</span>{/if}
  </div>
  {#if daten}
    <div class="seiten-flaeche" bind:this={container}>
      {#if fehler}<p class="fehler" role="alert">{fehler}</p>{/if}
      {#each Array(seiten) as _, i (i)}
        <canvas aria-label="PDF Seite {i + 1}"></canvas>
      {/each}
    </div>
  {:else}
    <div
      class="ablage"
      class:ueber
      role="button"
      tabindex="0"
      aria-label="PDF hier ablegen oder klicken zum Auswählen"
      ondragover={(e) => {
        e.preventDefault();
        ueber = true;
      }}
      ondragleave={() => (ueber = false)}
      ondrop={drop}
      onclick={() => eingabe?.click()}
      onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), eingabe?.click())}
    >
      <Icon name="upload" size={32} />
      <strong>PDF hierher ziehen</strong>
      <span>oder klicken zum Auswählen</span>
      {#if hinweis}<span class="hinweis-text">{hinweis}</span>{/if}
      <input bind:this={eingabe} type="file" accept="application/pdf,.pdf" class="sr-only" tabindex="-1" onchange={gewaehlt} />
    </div>
  {/if}
</div>

<style>
  .vorschau {
    background: #525d6b;
    border-radius: var(--r-lg);
    display: flex;
    flex-direction: column;
    min-height: 0;
    height: 100%;
    overflow: hidden;
  }
  .leiste {
    display: flex;
    align-items: center;
    gap: var(--sp-2);
    padding: var(--sp-2) var(--sp-3);
    background: #3b4552;
    color: #e6ebf1;
    font-size: var(--fs-sm);
  }
  .dunkel {
    background: #4a5563;
    color: #fff;
    border-color: #6b7685;
    min-width: 28px;
    justify-content: center;
  }
  .zoom {
    min-width: 48px;
    text-align: center;
  }
  .name {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-align: right;
  }
  .seiten-flaeche {
    flex: 1;
    overflow: auto;
    padding: var(--sp-4);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--sp-4);
  }
  canvas {
    background: #fff;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
  }
  .fehler {
    color: #fff;
  }
  .ablage {
    flex: 1;
    margin: var(--sp-4);
    border: 2px dashed #9aa6b4;
    border-radius: var(--r-lg);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--sp-2);
    color: #e6ebf1;
    cursor: pointer;
    text-align: center;
    padding: var(--sp-6);
    min-height: 320px;
  }
  .ablage.ueber,
  .ablage:hover {
    background: rgba(255, 255, 255, 0.06);
    border-color: #fff;
  }
  .ablage:focus-visible {
    outline-color: var(--c-focus-on-dark);
  }
  .hinweis-text {
    font-size: var(--fs-sm);
    color: #c9d3e0;
    max-width: 320px;
  }
</style>
