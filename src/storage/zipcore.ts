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

// ---------------------------------------------------------------- Projekte hinzufügen (AB2)

/** Dateien, die ein Projektordner enthalten darf (ausser PDFs unter dokumente/). */
export const PROJEKT_DATEIEN = ['projekt.json', 'belege.json', 'personalkosten.json', 'protokoll.json', 'planung.json', 'dokumente.json', 'risiken.json', 'sitzungen.json'] as const;

export interface ProjektImport {
  ordner: string;
  projektNr: string;
  bezeichnung: string;
  /** Pfade relativ zum Datenordner (projekte/<ordner>/…) */
  dateien: Map<string, Uint8Array>;
  /** gesetzt = wird nicht hinzugefügt */
  hinderungsgrund?: string;
}

export interface ProjektZipPruefung {
  projekte: ProjektImport[];
  fehler: string[];
}

/**
 * Prüft ein ZIP mit Projektordnern («projekte/<Nr>/projekt.json» …, auch mit vorangestelltem Ordner).
 * Ein Vollexport (mit manifest.json) wird ebenfalls angenommen; übernommen werden nur die Projektordner.
 * Bestehende Ordner werden nie überschrieben (Hinderungsgrund).
 */
export async function pruefeProjektZip(zip: Uint8Array, vorhandeneOrdner: readonly string[]): Promise<ProjektZipPruefung> {
  let roh: Record<string, Uint8Array>;
  try {
    roh = unzipSync(zip);
  } catch (e) {
    throw new Error(`Datei ist kein gültiges ZIP: ${(e as Error).message}`);
  }
  const fehler: string[] = [];
  const m = roh[MANIFEST];
  if (m) {
    try {
      const manifest = JSON.parse(strFromU8(m)) as Manifest;
      for (const d of manifest.dateien ?? []) {
        const daten = roh[d.pfad];
        if (daten && (await sha256(daten)) !== d.sha256) fehler.push(`Prüfsumme falsch: ${d.pfad}`);
      }
    } catch {
      fehler.push('manifest.json nicht lesbar');
    }
  }
  const je = new Map<string, Map<string, Uint8Array>>();
  for (const [pfad, daten] of Object.entries(roh)) {
    if (pfad.endsWith('/')) continue;
    const t = pfad.split('/');
    const i = t.indexOf('projekte');
    if (i < 0 || t.length < i + 3) continue; // nicht Teil eines Projektordners (z. B. config.json)
    const rest = t.slice(i + 2);
    const ordner = t[i + 1]!;
    if (t.some((x) => x === '..' || x === '') || ordner.startsWith('.')) {
      fehler.push(`Unzulässiger Pfad im ZIP: ${pfad}`);
      continue;
    }
    const zulaessig = (rest.length === 1 && (PROJEKT_DATEIEN as readonly string[]).includes(rest[0]!)) || (rest.length === 2 && rest[0] === 'dokumente' && /\.pdf$/i.test(rest[1]!));
    if (!zulaessig) {
      fehler.push(`Unbekannte Datei übersprungen: ${pfad}`);
      continue;
    }
    if (!je.has(ordner)) je.set(ordner, new Map());
    je.get(ordner)!.set(`projekte/${ordner}/${rest.join('/')}`, daten);
  }
  const vorhanden = new Set(vorhandeneOrdner.map((o) => o.toLowerCase()));
  const projekte: ProjektImport[] = [];
  for (const [ordner, dateien] of je) {
    const pj = dateien.get(`projekte/${ordner}/projekt.json`);
    const imp: ProjektImport = { ordner, projektNr: ordner, bezeichnung: '', dateien };
    if (!pj) imp.hinderungsgrund = 'projekt.json fehlt';
    else {
      try {
        const p = JSON.parse(strFromU8(pj)) as { schemaVersion?: unknown; projektNr?: unknown; bezeichnung?: unknown; elemente?: unknown };
        if (p.schemaVersion !== 1) imp.hinderungsgrund = `projekt.json: Schema-Version ${String(p.schemaVersion)} nicht unterstützt`;
        else if (typeof p.projektNr !== 'string' || !Array.isArray(p.elemente)) imp.hinderungsgrund = 'projekt.json: Projektnummer oder Struktur fehlt';
        else {
          imp.projektNr = p.projektNr;
          imp.bezeichnung = typeof p.bezeichnung === 'string' ? p.bezeichnung : '';
        }
      } catch {
        imp.hinderungsgrund = 'projekt.json ist kein gültiges JSON';
      }
      for (const [pfad, d] of dateien) {
        if (imp.hinderungsgrund || !pfad.endsWith('.json')) continue;
        try {
          const j = JSON.parse(strFromU8(d)) as { schemaVersion?: unknown };
          if (j.schemaVersion !== 1) imp.hinderungsgrund = `${pfad.split('/').pop()}: Schema-Version ${String(j.schemaVersion)} nicht unterstützt`;
        } catch {
          imp.hinderungsgrund = `${pfad.split('/').pop()} ist kein gültiges JSON`;
        }
      }
    }
    if (!imp.hinderungsgrund && vorhanden.has(ordner.toLowerCase())) imp.hinderungsgrund = `Ordner «${ordner}» existiert bereits – wird nicht überschrieben`;
    projekte.push(imp);
  }
  projekte.sort((a, b) => a.ordner.localeCompare(b.ordner, 'de-CH', { numeric: true }));
  if (!projekte.length && !fehler.length) fehler.push('Keine Projektordner gefunden (erwartet: projekte/<Nummer>/projekt.json)');
  return { projekte, fehler };
}
