// Brotkrumen-Bausteine (K1): «Projekte › <Nr> › Kosten › …», jeweils verlinkt.
import { routeZuHash, type ProjektAnsicht } from './routen';

export interface Krume {
  text: string;
  href?: string;
  /** markiert die Projektnummer (für document.title) */
  projekt?: boolean;
}

export const KRUME_PROJEKTE: Krume = { text: 'Projekte', href: routeZuHash({ seite: 'uebersicht' }) };

/** Pfad bis zum Projekt; mit `kosten` zusätzlich «Kosten» (verlinkt auf das Register Struktur). */
export function projektPfad(p: { ordner: string; projektNr: string }, ...rest: (Krume | 'kosten')[]): Krume[] {
  const ziel = (ansicht: ProjektAnsicht) => routeZuHash({ seite: 'projekt', ordner: p.ordner, ansicht });
  return [
    KRUME_PROJEKTE,
    { text: p.projektNr, href: ziel('cockpit'), projekt: true },
    ...rest.map((k) => (k === 'kosten' ? { text: 'Kosten', href: ziel('baum') } : k)),
  ];
}
