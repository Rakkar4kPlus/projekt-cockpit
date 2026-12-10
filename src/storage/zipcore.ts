/**
 * ZIP-Export/-Import (rein, ohne Dateisystem – testbar in Node).
 * Inhalt: alle Dateien des Datenordners (ohne .backup) + manifest.json mit SHA-256 je Datei.
 */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

export const MANIFEST = 'manifest.json';

export interface Manifest {
  format: 'projekt-cockpit-export';
  version: 1;
  exportiert: string;
  appVersion: string;
  dateien: { pfad: string; bytes: number; sha256: string }[];
}

export async function sha256(daten: Uint8Array): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', daten as BufferSource);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function erstelleZip(
  dateien: Map<string, Uint8Array>,
  meta: { exportiert: string; appVersion: string },
): Promise<Uint8Array> {
  const manifest: Manifest = {
    format: 'projekt-cockpit-export',
    version: 1,
    exportiert: meta.exportiert,
    appVersion: meta.appVersion,
    dateien: [],
  };
  const eintraege: Record<string, Uint8Array> = {};
  for (const [pfad, daten] of [...dateien].sort(([a], [b]) => a.localeCompare(b))) {
    if (pfad === MANIFEST) continue;
    manifest.dateien.push({ pfad, bytes: daten.byteLength, sha256: await sha256(daten) });
    eintraege[pfad] = daten;
  }
  eintraege[MANIFEST] = strToU8(JSON.stringify(manifest, null, 2));
  return zipSync(eintraege, { level: 6 });
}

export interface ZipPruefung {
  manifest: Manifest;
  dateien: Map<string, Uint8Array>;
  fehler: string[];
}

/** Entpackt und prüft Manifest + Hashes. Fehler werden gesammelt, nicht geworfen. */
export async function pruefeZip(zip: Uint8Array): Promise<ZipPruefung> {
  const fehler: string[] = [];
  let roh: Record<string, Uint8Array>;
  try {
    roh = unzipSync(zip);
  } catch (e) {
    throw new Error(`Datei ist kein gültiges ZIP: ${(e as Error).message}`);
  }
  const m = roh[MANIFEST];
  if (!m) throw new Error('manifest.json fehlt – kein Export des Projekt-Cockpits');
  const manifest = JSON.parse(strFromU8(m)) as Manifest;
  if (manifest.format !== 'projekt-cockpit-export') throw new Error('Unbekanntes Exportformat');
  const dateien = new Map<string, Uint8Array>();
  for (const [pfad, daten] of Object.entries(roh)) {
    if (pfad === MANIFEST || pfad.endsWith('/')) continue;
    if (pfad.split('/').some((t) => t === '..' || t === '')) {
      fehler.push(`Unzulässiger Pfad im ZIP: ${pfad}`);
      continue;
    }
    dateien.set(pfad, daten);
  }
  for (const d of manifest.dateien) {
    const daten = dateien.get(d.pfad);
    if (!daten) fehler.push(`Fehlt im ZIP: ${d.pfad}`);
    else if ((await sha256(daten)) !== d.sha256) fehler.push(`Prüfsumme falsch: ${d.pfad}`);
  }
  for (const p of dateien.keys())
    if (!manifest.dateien.some((d) => d.pfad === p)) fehler.push(`Nicht im Manifest: ${p}`);
  return { manifest, dateien, fehler };
}
