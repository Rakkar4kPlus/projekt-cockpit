<script lang="ts">
  // Kurzanleitung: wird beim Build aus docs/kurzanleitung.md gebündelt (keine Netzabfrage).
  import { KRUME_PROJEKTE } from '../navigation';
  import Seitenkopf from '../components/Seitenkopf.svelte';
  import { markdownZuHtml } from '../markdown';
  import { APP_VERSION } from '../app.svelte';
  import quelle from '../../../docs/kurzanleitung.md?raw';

  // Inhalt stammt aus dem Repo und ist vollständig escaped (markdownZuHtml)
  const html = markdownZuHtml(quelle.replace(/^# .*\n/, ''));
</script>

<Seitenkopf pfad={[KRUME_PROJEKTE]} titel="Kurzanleitung" />

<article class="karte anleitung">
  {@html html}
  <p class="hinweis">Version {APP_VERSION}</p>
</article>

<style>
  .anleitung {
    padding: var(--sp-6) var(--sp-8);
    max-width: 920px;
    line-height: 1.55;
  }
  .anleitung :global(h2) {
    font-size: var(--fs-md);
    margin: var(--sp-6) 0 var(--sp-2);
    padding-top: var(--sp-4);
    border-top: 1px solid var(--c-border);
  }
  .anleitung :global(h2:first-of-type) {
    border-top: none;
    padding-top: 0;
  }
  .anleitung :global(h3) {
    font-size: var(--fs-base);
    margin: var(--sp-4) 0 var(--sp-2);
  }
  .anleitung :global(p),
  .anleitung :global(ul),
  .anleitung :global(ol) {
    margin: 0 0 var(--sp-3);
  }
  .anleitung :global(li) {
    margin-bottom: 4px;
  }
  .anleitung :global(code) {
    font-family: var(--mono);
    font-size: 0.92em;
    background: var(--c-surface-sunken);
    padding: 1px 4px;
    border-radius: var(--r-sm);
  }
  .anleitung :global(table) {
    border-collapse: collapse;
    margin: 0 0 var(--sp-3);
    font-size: var(--fs-table);
  }
  .anleitung :global(th),
  .anleitung :global(td) {
    border-bottom: 1px solid var(--c-border);
    padding: 6px var(--sp-3) 6px 0;
    text-align: left;
    vertical-align: top;
  }
  .anleitung :global(th) {
    color: var(--c-text-muted);
    font-size: var(--fs-sm);
  }
</style>
