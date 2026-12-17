// Hash-Routing (K1). Rein, ohne Browser-APIs – getestet in routen.test.ts.

export type EinstellungenTab = 'allgemein' | 'vorlagen' | 'datenordner';
export type PlanungTab = 'zeitplan' | 'aufgaben' | 'board';
export type DokTab = 'matrix' | 'liste' | 'abweichungen' | 'punchliste' | 'systeme';
export type RisTab = 'register' | 'matrix';
export type ProjektAnsicht = 'cockpit' | 'baum' | 'belege' | 'personal' | 'protokoll' | 'planung' | 'dokumente' | 'risiken' | 'sitzungen';

/** K1: «uebersicht» = Projektliste (#/projekte); Ansicht baum/belege/personal = Register im Bereich «Kosten». */
export type Route =
  | { seite: 'uebersicht' }
  | { seite: 'einstellungen'; tab?: EinstellungenTab }
  | { seite: 'hilfe' }
  | { seite: 'lieferanten' }
  | { seite: 'personen'; person?: string }
  | { seite: 'geplant'; modul: string }
  | {
      seite: 'projekt';
      ordner: string;
      ansicht: ProjektAnsicht;
      /** baum: gewähltes Element; belege (Liste): Elementfilter; belege/neu: vorbelegtes Element */
      element?: string;
      beleg?: string;
      monat?: string;
      /** belege/neu: Rechnung zu dieser Bestellung vorbelegen */
      bestellung?: string;
      /** planung: Register (ohne = Standard) */
      planTab?: PlanungTab;
      /** planung: gewählte Aufgabe (Detail-Panel) oder «neu» */
      aufgabe?: string;
      /** dokumente: Register (ohne = Matrix) */
      dokTab?: DokTab;
      /** dokumente: gewähltes Dokument (matrix/liste) bzw. System (systeme) oder «neu» */
      auswahl?: string;
      /** dokumente/…/neu: Vorbelegung System (Id oder «projekt») und Typ */
      system?: string;
      typ?: string;
      /** dokumente/abweichungen/neu: Vorbelegung Dokument */
      dok?: string;
      /** risiken: Register (ohne = Register); gewähltes Risiko in «auswahl»; sitzungen: gewählte Sitzung oder «neu» */
      risTab?: RisTab;
    };

/** Liest einen Hash; alte Adressen (Phase 1–4: #/uebersicht, #/vorlagen, #/p/x/baum|belege|personal) werden umgedeutet. */
export function parseHash(h: string): Route {
  const [pfad = '', query = ''] = h.replace(/^#\/?/, '').split('?');
  const q = new URLSearchParams(query);
  const t = pfad.split('/').map((x) => {
    try {
      return decodeURIComponent(x);
    } catch {
      return x;
    }
  });
  const p = (ordner: string, ansicht: ProjektAnsicht, zusatz?: string): Route => {
    const z = zusatz || undefined;
    if (ansicht === 'belege') {
      const el = q.get('element');
      const best = q.get('bestellung');
      return { seite: 'projekt', ordner, ansicht, ...(z ? { beleg: z } : {}), ...(el ? { element: el } : {}), ...(best && z === 'neu' ? { bestellung: best } : {}) };
    }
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
    case 'uebersicht-projekte': // E1: Übersicht und Projektliste sind eine Seite
      return { seite: 'uebersicht' };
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
        case 'planung': {
          const tab = t[3] === 'zeitplan' || t[3] === 'aufgaben' || t[3] === 'board' ? t[3] : undefined;
          return { seite: 'projekt', ordner: o, ansicht: 'planung', ...(tab ? { planTab: tab } : {}), ...(tab && t[4] ? { aufgabe: t[4] } : {}) };
        }
        case 'dokumente': {
          const tab = t[3] === 'matrix' || t[3] === 'liste' || t[3] === 'abweichungen' || t[3] === 'punchliste' || t[3] === 'systeme' ? t[3] : undefined;
          const a = tab ? t[4] || undefined : undefined;
          const sy = q.get('system');
          const ty = q.get('typ');
          const dk = q.get('dok');
          return {
            seite: 'projekt',
            ordner: o,
            ansicht: 'dokumente',
            ...(tab ? { dokTab: tab } : {}),
            ...(a ? { auswahl: a } : {}),
            ...(a === 'neu' && sy ? { system: sy } : {}),
            ...(a === 'neu' && ty ? { typ: ty } : {}),
            ...(a === 'neu' && dk ? { dok: dk } : {}),
          };
        }
        case 'risiken': {
          const tab = t[3] === 'register' || t[3] === 'matrix' ? t[3] : undefined;
          const a = tab ? t[4] || undefined : undefined;
          return { seite: 'projekt', ordner: o, ansicht: 'risiken', ...(tab ? { risTab: tab } : {}), ...(a ? { auswahl: a } : {}) };
        }
        case 'protokoll': // F4: heisst «Änderungen»; alte Adresse bleibt gültig
        case 'aenderungen':
          return p(o, 'protokoll');
        case 'sitzungen':
          return { seite: 'projekt', ordner: o, ansicht: 'sitzungen', ...(t[3] ? { auswahl: t[3] } : {}) };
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
        case 'belege': {
          const q = new URLSearchParams();
          if (r.element) q.set('element', r.element);
          if (r.bestellung && r.beleg === 'neu') q.set('bestellung', r.bestellung);
          const qs = q.toString();
          return `${basis}/kosten/belege${r.beleg ? '/' + e(r.beleg) : ''}${qs ? '?' + qs : ''}`;
        }
        case 'personal':
          return `${basis}/kosten/personal${r.monat ? '/' + e(r.monat) : ''}`;
        case 'planung':
          return `${basis}/planung${r.planTab ? '/' + r.planTab + (r.aufgabe ? '/' + e(r.aufgabe) : '') : ''}`;
        case 'dokumente': {
          if (!r.dokTab) return `${basis}/dokumente`;
          const q = new URLSearchParams();
          if (r.auswahl === 'neu' && r.system) q.set('system', r.system);
          if (r.auswahl === 'neu' && r.typ) q.set('typ', r.typ);
          if (r.auswahl === 'neu' && r.dok) q.set('dok', r.dok);
          const qs = q.toString();
          return `${basis}/dokumente/${r.dokTab}${r.auswahl ? '/' + e(r.auswahl) : ''}${qs ? '?' + qs : ''}`;
        }
        case 'protokoll':
          return `${basis}/aenderungen`;
        case 'sitzungen':
          return `${basis}/sitzungen${r.auswahl ? '/' + e(r.auswahl) : ''}`;
        case 'risiken':
          return `${basis}/risiken${r.risTab ? '/' + r.risTab + (r.auswahl ? '/' + e(r.auswahl) : '') : ''}`;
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

