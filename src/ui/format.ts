import { formatBetrag, formatProzentBp, formatDatum } from '../domain/money';
import type { Kennzahlen } from '../domain/kennzahlen';
import type { Status } from '../domain/types';

export { formatBetrag, formatDatum };

/** Ausschöpfung: «79.4 %», «n/a» (Budget 0 mit Verbrauch), «–» (0/0) */
export function formatQuote(k: Pick<Kennzahlen, 'ausschoepfungBp' | 'obligo' | 'ist'>): string {
  if (k.ausschoepfungBp === null) return k.obligo + k.ist !== 0 ? 'n/a' : '–';
  return formatProzentBp(k.ausschoepfungBp);
}

export const STATUS_TEXT: Record<Status, string> = {
  eroeffnet: 'Eröffnet',
  freigegeben: 'Freigegeben',
  teco: 'Techn. abgeschlossen',
  abgeschlossen: 'Abgeschlossen',
};

export const AMPEL_TEXT = { gruen: 'im Rahmen', orange: 'Achtung', rot: 'überschritten', neutral: 'kein Budget' } as const;

export function vorMinuten(d: Date | null, jetzt: Date): string {
  if (!d) return 'noch nicht gespeichert';
  const min = Math.floor((jetzt.getTime() - d.getTime()) / 60000);
  if (min < 1) return 'gespeichert gerade eben';
  if (min < 60) return `gespeichert vor ${min} Min.`;
  const h = Math.floor(min / 60);
  return `gespeichert vor ${h} Std.`;
}

/** 5d: Listen zeigen zuerst so viele Zeilen; «Weitere anzeigen» lädt nach (schnell auch bei Tausenden Einträgen). */
export const SEITE = 200;
