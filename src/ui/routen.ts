// Hash-Routing (K1). Rein, ohne Browser-APIs – getestet in routen.test.ts.

export type EinstellungenTab = 'allgemein' | 'vorlagen' | 'datenordner';
export type ProjektAnsicht = 'cockpit' | 'baum' | 'belege' | 'personal' | 'protokoll' | 'planung';

/** K1: «uebersicht» = Projektliste (#/projekte); Ansicht baum/belege/personal = Register im Bereich «Kosten». */
export type Route =
  | { seite: 'uebersicht' }
  | { seite: 'einstellungen'; tab?: EinstellungenTab }
  | { seite: 'hilfe' }
  | { seite: 'lieferanten' }
  | { seite: 'personen'; person?: string }
  | { seite: 'geplant'; modul: string }
  | { seite: 'projekt'; ordner: string; ansicht: ProjektAnsicht; element?: string; beleg?: string; monat?: string };

/** Liest einen Hash; alte Adressen (Phase 1–4: #/uebersicht, #/vorlagen, #/p/x/baum|belege|personal) werden umgedeutet. */
export function parseHash(h: string): Route {
  const t = h.replace(/^#\/?/, '').split('/').map((x) => {
    try {
      return decodeURIComponent(x);
    } catch {
      return x;
    }
  });
  const p = (ordner: string, ansicht: ProjektAnsicht, zusatz?: string): Route => {
    const z = zusatz || undefined;
    if (ansicht === 'belege') return { seite: 'projekt', ordner, ansicht, ...(z ? { beleg: z } : {}) };
    if (ansicht === 'personal') return { seite: 'projekt', ordner, ansicht, ...(z ? { monat: z } : {}) };
    if (ansicht === 'baum') return { seite: 'projekt', ordner, ansicht, ...(z ? { element: z } : {}) };
    return { seite: 'projekt', ordner, ansicht };
  };
  switch (t[0]) {
    case 'einstellungen': {
      const tab = t[1] === 'vorlagen' || t[1] === 'datenordner' ? t[1] : 'allgemein';
      return { seite: 'einstellungen', tab };
    }
    case 'vorlagen':
      return { seite: 'einstellungen', tab: 'vorlagen' };
    case 'hilfe':
      return { seite: 'hilfe' };
    case 'lieferanten':
      return { seite: 'lieferanten' };
    case 'personen':
      return t[1] ? { seite: 'personen', person: t[1] } : { seite: 'personen' };
    case 'geplant':
      return { seite: 'geplant', modul: t[1] ?? '' };
    case 'p': {
      const o = t[1];
      if (!o) return { seite: 'uebersicht' };
      switch (t[2]) {
        case 'kosten':
          if (t[3] === 'belege') return p(o, 'belege', t[4]);
          if (t[3] === 'personal') return p(o, 'personal', t[4]);
          return p(o, 'baum', t[3]);
        case 'baum':
        case 'belege':
        case 'personal':
          return p(o, t[2], t[3]);
        case 'protokoll':
        case 'planung':
          return p(o, t[2]);
        default:
          return p(o, 'cockpit');
      }
    }
    default:
      return { seite: 'uebersicht' };
  }
}

export function routeZuHash(r: Route): string {
  const e = encodeURIComponent;
  switch (r.seite) {
    case 'uebersicht':
      return '#/projekte';
    case 'projekt': {
      const basis = `#/p/${e(r.ordner)}`;
      switch (r.ansicht) {
        case 'baum':
          return `${basis}/kosten${r.element ? '/' + e(r.element) : ''}`;
        case 'belege':
          return `${basis}/kosten/belege${r.beleg ? '/' + e(r.beleg) : ''}`;
        case 'personal':
          return `${basis}/kosten/personal${r.monat ? '/' + e(r.monat) : ''}`;
        default:
          return `${basis}/${r.ansicht}`;
      }
    }
    case 'einstellungen':
      return r.tab && r.tab !== 'allgemein' ? `#/einstellungen/${r.tab}` : '#/einstellungen';
    case 'geplant':
      return `#/geplant/${e(r.modul)}`;
    case 'personen':
      return r.person ? `#/personen/${e(r.person)}` : '#/personen';
    default:
      return `#/${r.seite}`;
  }
}

