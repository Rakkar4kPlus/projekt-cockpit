/**
 * Stufe 1: Text mit pdf.js (lokal gebündelter Worker, keine CDN-/Font-/cMap-URLs)
 * + Mustererkennung (analysiereText). Vorschläge sind nur Vorschläge (Regel 8).
 */
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { analysiereText } from './parser';
import type { ExtraktErgebnis, ExtraktKontext, Extractor } from './types';
import { istOhneText, textAusDokument } from './zeilen';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export class PdfJsRegexExtractor implements Extractor {
  readonly id = 'pdfjs-regex';

  async extrahiere(pdf: ArrayBuffer, kontext: ExtraktKontext): Promise<ExtraktErgebnis> {
    // Kopie: pdf.js überträgt den Buffer an den Worker (Original bliebe sonst leer).
    // Keine cMap-/Font-/wasm-URLs → keine externen Aufrufe; pdf.js 6 nutzt kein eval mehr.
    const aufgabe = pdfjs.getDocument({ data: new Uint8Array(pdf.slice(0)), useSystemFonts: true });
    try {
      const text = await textAusDokument(await aufgabe.promise);
      const ohneText = istOhneText(text);
      return { text, ohneText, vorschlaege: ohneText ? [] : analysiereText(text, kontext) };
    } finally {
      await aufgabe.destroy();
    }
  }
}
