<script lang="ts">
  // Microsoft Stufe 1 (D5): Aufgabe per Mail, im Teams-Chat oder als Kalendereintrag weitergeben.
  // Es wird nichts automatisch gesendet: Outlook/Teams öffnen sich mit vorbereitetem Text.
  import Icon from './Icon.svelte';
  import { app, routeZuHash } from '../app.svelte';
  import type { ProjektDaten } from '../../storage/repository';
  import type { Aufgabe } from '../../domain/types';
  import { aufgabeKalenderEintrag, aufgabeNachricht, mailtoLink, teamsAdresse, teamsChatLink } from '../../domain/benachrichtigung';
  import { kalenderHerunterladen, textKontext } from '../benachrichtigung';

  let { pd, a, ungespeichert = false }: { pd: ProjektDaten; a: Aufgabe; ungespeichert?: boolean } = $props();

  const person = $derived(a.verantwortlich ? app.stand?.personen.personen.find((p) => p.id === a.verantwortlich) : undefined);
  const nachricht = $derived(aufgabeNachricht(a, textKontext(pd)));
  const mail = $derived(mailtoLink(person?.email ? [person.email] : [], nachricht.betreff, nachricht.text));
  const teamsAn = $derived(teamsAdresse(person));
  const teams = $derived(teamsAn ? teamsChatLink([teamsAn], `${nachricht.betreff}\n\n${nachricht.text}`) : null);
  const mitTermin = $derived(!!aufgabeKalenderEintrag(a, textKontext(pd)));
</script>

<section aria-labelledby="wg-titel">
  <h3 id="wg-titel">Weitergeben</h3>
  <div class="reihe">
    <a class="btn btn-sm" href={mail.link}><Icon name="doc" size={13} /> Per Mail</a>
    {#if teams}
      <a class="btn btn-sm" href={teams.link} target="_blank" rel="noopener noreferrer"><Icon name="users" size={13} /> Teams-Chat<span class="sr-only"> (öffnet neues Fenster)</span></a>
    {:else}
      <button type="button" class="btn btn-sm" disabled aria-describedby="wg-hinweis"><Icon name="users" size={13} /> Teams-Chat</button>
    {/if}
    <button type="button" class="btn btn-sm" disabled={!mitTermin} aria-describedby={mitTermin ? undefined : 'wg-hinweis'} onclick={() => kalenderHerunterladen(pd, [a], `${a.nr}_${a.titel}`)}><Icon name="calendar" size={13} /> Kalender (.ics)</button>
  </div>
  <p class="hinweis" id="wg-hinweis">
    {#if !person}Ohne Verantwortliche: Mail ohne Empfänger, Teams nicht möglich.
    {:else if !person.email && !teamsAn}{person.name} hat keine E-Mail – in <a href={routeZuHash({ seite: 'personen', person: person.id })}>Personen</a> ergänzen.
    {:else}An {person.name}{person.email ? ` (${person.email})` : ''}.{/if}
    Outlook bzw. Teams öffnet sich mit vorbereitetem Text; gesendet wird erst mit Ihrem Klick.
    {#if mail.gekuerzt || teams?.gekuerzt}Text gekürzt (Länge).{/if}
    {#if ungespeichert}<strong>Es gilt der gespeicherte Stand.</strong>{/if}
    {#if !mitTermin}Kalender: kein Termin erfasst.{/if}
  </p>
</section>

<style>
  section {
    padding: var(--sp-3) var(--sp-4);
    border-bottom: 1px solid var(--c-border);
    display: flex;
    flex-direction: column;
    gap: var(--sp-2);
  }
  h3 {
    font-size: var(--fs-xs);
    letter-spacing: 0.9px;
    text-transform: uppercase;
    color: var(--c-text-muted);
    margin: 0;
  }
  .reihe {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sp-2);
  }
  .reihe a.btn {
    text-decoration: none;
  }
  .hinweis {
    margin: 0;
  }
</style>
