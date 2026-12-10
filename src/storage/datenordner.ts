/**
 * Dateizugriff im gewählten Datenordner.
 *
 * Schreiben (robust):
 *  1. Konfliktprüfung: lastModified der Datei = Wert beim letzten Lesen/Schreiben? Sonst KonfliktFehler.
 *  2. Bisherige Datei nach .backup/<pfad>.bak kopieren.
 *  3. createWritable(): Chrome/Edge schreibt in eine temporäre Datei (*.crswap) und ersetzt
 *     das Original erst bei close() → atomar. Bei Fehler abort(), Original bleibt unverändert.
 *  4. Neues lastModified merken.
 */

export class KonfliktFehler extends Error {
  constructor(public readonly pfad: string) {
    super(`Die Datei «${pfad}» wurde ausserhalb des Projekt-Cockpits geändert.`);
    this.name = 'KonfliktFehler';
  }
}

export const BACKUP_ORDNER = '.backup';

function teile(pfad: string): string[] {
  const t = pfad.split('/').filter(Boolean);
  if (t.some((x) => x === '..' || x === '.')) throw new Error(`Ungültiger Pfad: ${pfad}`);
  return t;
}

export class Datenordner {
  /** pfad → lastModified beim letzten Lesen/Schreiben */
  private bekannt = new Map<string, number>();

  constructor(public readonly root: FileSystemDirectoryHandle) {}

  get name(): string {
    return this.root.name;
  }

  async ordner(pfad: string, anlegen = false): Promise<FileSystemDirectoryHandle> {
    let d = this.root;
    for (const t of teile(pfad)) d = await d.getDirectoryHandle(t, { create: anlegen });
    return d;
  }

  private async datei(pfad: string, anlegen: boolean): Promise<FileSystemFileHandle> {
    const t = teile(pfad);
    const name = t.pop();
    if (!name) throw new Error('Leerer Pfad');
    const d = await this.ordner(t.join('/'), anlegen);
    return d.getFileHandle(name, { create: anlegen });
  }

  async existiert(pfad: string): Promise<boolean> {
    try {
      await this.datei(pfad, false);
      return true;
    } catch {
      return false;
    }
  }

  async ordnerExistiert(pfad: string): Promise<boolean> {
    try {
      await this.ordner(pfad, false);
      return true;
    } catch {
      return false;
    }
  }

  async istLeer(): Promise<boolean> {
    for await (const _ of this.root.keys()) return false;
    return true;
  }

  async liesText(pfad: string): Promise<string> {
    const f = await (await this.datei(pfad, false)).getFile();
    this.bekannt.set(pfad, f.lastModified);
    return f.text();
  }

  async liesJson<T>(pfad: string): Promise<T> {
    const text = await this.liesText(pfad);
    try {
      return JSON.parse(text) as T;
    } catch (e) {
      throw new Error(`«${pfad}» ist kein gültiges JSON: ${(e as Error).message}`);
    }
  }

  async liesBytes(pfad: string): Promise<Uint8Array> {
    const f = await (await this.datei(pfad, false)).getFile();
    return new Uint8Array(await f.arrayBuffer());
  }

  /** true, wenn die Datei seit dem letzten Lesen/Schreiben extern geändert wurde. */
  async externGeaendert(pfad: string): Promise<boolean> {
    const vorher = this.bekannt.get(pfad);
    if (vorher === undefined) return false;
    try {
      const f = await (await this.datei(pfad, false)).getFile();
      return f.lastModified !== vorher;
    } catch {
      return true; // gelöscht
    }
  }

  async schreibe(pfad: string, inhalt: string | Uint8Array, opts: { erzwingen?: boolean; backup?: boolean } = {}): Promise<void> {
    const existiert = await this.existiert(pfad);
    if (existiert && !opts.erzwingen && (await this.externGeaendert(pfad))) throw new KonfliktFehler(pfad);
    if (existiert && opts.backup !== false && !pfad.startsWith(BACKUP_ORDNER + '/')) {
      try {
        const alt = await this.liesBytes(pfad);
        await this.schreibeRoh(`${BACKUP_ORDNER}/${pfad}.bak`, alt);
      } catch {
        /* Backup ist best effort */
      }
    }
    await this.schreibeRoh(pfad, inhalt);
    const f = await (await this.datei(pfad, false)).getFile();
    this.bekannt.set(pfad, f.lastModified);
  }

  async schreibeJson(pfad: string, daten: unknown, opts: { erzwingen?: boolean } = {}): Promise<void> {
    await this.schreibe(pfad, JSON.stringify(daten, null, 2) + '\n', opts);
  }

  private async schreibeRoh(pfad: string, inhalt: string | Uint8Array): Promise<void> {
    const h = await this.datei(pfad, true);
    const w = await h.createWritable({ keepExistingData: false });
    try {
      await w.write(typeof inhalt === 'string' ? inhalt : new Blob([inhalt as BlobPart]));
      await w.close();
    } catch (e) {
      try {
        await w.abort();
      } catch {
        /* ignorieren */
      }
      throw e;
    }
  }

  async loesche(pfad: string, rekursiv = false): Promise<void> {
    const t = teile(pfad);
    const name = t.pop();
    if (!name) return;
    const d = await this.ordner(t.join('/'), false);
    await d.removeEntry(name, { recursive: rekursiv });
    this.bekannt.delete(pfad);
  }

  /** Unterordner-Namen eines Ordners. */
  async unterordner(pfad: string): Promise<string[]> {
    const out: string[] = [];
    try {
      const d = await this.ordner(pfad, false);
      for await (const [name, h] of d.entries()) if (h.kind === 'directory') out.push(name);
    } catch {
      /* Ordner fehlt */
    }
    return out.sort();
  }

  /** Dateinamen eines Ordners. */
  async dateien(pfad: string): Promise<string[]> {
    const out: string[] = [];
    try {
      const d = await this.ordner(pfad, false);
      for await (const [name, h] of d.entries()) if (h.kind === 'file') out.push(name);
    } catch {
      /* Ordner fehlt */
    }
    return out.sort();
  }

  /** Alle Dateien rekursiv (relative Pfade), optional mit Ausschluss von Top-Level-Ordnern. */
  async alleDateien(ausschliessen: string[] = []): Promise<string[]> {
    const out: string[] = [];
    const lauf = async (d: FileSystemDirectoryHandle, prefix: string) => {
      for await (const [name, h] of d.entries()) {
        const p = prefix ? `${prefix}/${name}` : name;
        if (!prefix && ausschliessen.includes(name)) continue;
        if (name.endsWith('.crswap')) continue;
        if (h.kind === 'directory') await lauf(h as FileSystemDirectoryHandle, p);
        else out.push(p);
      }
    };
    await lauf(this.root, '');
    return out.sort();
  }

  vergiss(): void {
    this.bekannt.clear();
  }
}
