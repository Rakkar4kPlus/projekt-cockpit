/**
 * pdf.js für die Vorschau – lazy geladen (eigener Chunk), Worker lokal gebündelt.
 * Keine CDN-, Font- oder cMap-URLs → keine externen Aufrufe.
 */
import type { PDFDocumentProxy } from 'pdfjs-dist';

let modul: Promise<typeof import('pdfjs-dist')> | null = null;

export function pdfjs(): Promise<typeof import('pdfjs-dist')> {
  modul ??= (async () => {
    const [p, w] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
    p.GlobalWorkerOptions.workerSrc = w.default;
    return p;
  })();
  return modul;
}

export async function oeffnePdf(daten: Uint8Array): Promise<PDFDocumentProxy> {
  const p = await pdfjs();
  // Kopie: pdf.js überträgt den Buffer an den Worker (danach wäre das Original leer)
  return p.getDocument({ data: daten.slice(), useSystemFonts: true }).promise;
}

/** Rendert eine Seite in ein Canvas (Breite in CSS-Pixel, scharf auf HiDPI). */
export async function rendereSeite(doc: PDFDocumentProxy, nr: number, canvas: HTMLCanvasElement, breite: number): Promise<void> {
  const seite = await doc.getPage(nr);
  const basis = seite.getViewport({ scale: 1 });
  const skala = breite / basis.width;
  const dpr = window.devicePixelRatio || 1;
  const vp = seite.getViewport({ scale: skala * dpr });
  canvas.width = Math.floor(vp.width);
  canvas.height = Math.floor(vp.height);
  canvas.style.width = `${Math.floor(vp.width / dpr)}px`;
  canvas.style.height = `${Math.floor(vp.height / dpr)}px`;
  await seite.render({ canvas, viewport: vp }).promise;
}
