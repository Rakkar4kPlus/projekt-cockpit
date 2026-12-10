/**
 * Erzeugt fiktive Test-PDFs für die Belegerkennung (TESTDATEN – fiktiv).
 * Aufruf: node tests/fixtures/belege/erzeuge.cjs
 * Benötigt Playwright mit Chromium (nicht Teil der Projekt-Abhängigkeiten).
 * Alle Namen, Adressen, IBAN und UID sind erfunden (Nullen), keine echten Firmendaten.
 */
const { chromium } = require('playwright');
const path = require('node:path');

const STIL = `
  body { font-family: 'DejaVu Sans', Arial, sans-serif; font-size: 11pt; margin: 0; color: #111; }
  .test { color: #b00; font-weight: bold; border: 2px solid #b00; padding: 4px 8px; display: inline-block; }
  .kopf { display: flex; justify-content: space-between; }
  table { border-collapse: collapse; width: 100%; margin-top: 12px; }
  td { padding: 3px 4px; }
  td.r { text-align: right; }
  .summen td { border-top: 1px solid #999; }
  .zahlteil { margin-top: 40px; border-top: 1px dashed #333; padding-top: 10px; display: flex; gap: 40px; }
  .qr { width: 46mm; height: 46mm; border: 1px solid #333; display: flex; align-items: center; justify-content: center; }
`;

const CH_RECHNUNG = `<!doctype html><html><head><meta charset="utf-8"><style>${STIL}</style></head><body>
<p class="test">TESTDATEN – fiktiv</p>
<div class="kopf">
  <div><b>Muster Apparatebau AG</b><br>Werkstrasse 1 · 9999 Musterstadt<br>UID CHE-000.000.001 MWST</div>
  <div>An<br>Demo Projekt AG<br>Testweg 5<br>9998 Beispielhausen</div>
</div>
<h2>Rechnung</h2>
<table>
  <tr><td>Rechnung Nr.</td><td>R-2026-0815</td></tr>
  <tr><td>Rechnungsdatum</td><td>14.11.2026</td></tr>
  <tr><td>Ihre Bestell-Nr.</td><td>B-4711</td></tr>
</table>
<table>
  <tr><td>Pos</td><td>Bezeichnung</td><td class="r">Menge</td><td class="r">Preis</td><td class="r">Betrag</td></tr>
  <tr><td>1</td><td>Pumpe Typ X (fiktiv)</td><td class="r">2</td><td class="r">500.00</td><td class="r">1'000.00</td></tr>
  <tr><td>2</td><td>Montage pauschal</td><td class="r">1</td><td class="r">234.50</td><td class="r">234.50</td></tr>
  <tr class="summen"><td></td><td>Total exkl. MWST</td><td></td><td class="r">CHF</td><td class="r">1'234.50</td></tr>
  <tr><td></td><td>MWST 8.1 %</td><td></td><td class="r">CHF</td><td class="r">100.00</td></tr>
  <tr><td></td><td><b>Total inkl. MWST</b></td><td></td><td class="r">CHF</td><td class="r"><b>1'334.50</b></td></tr>
</table>
<p>Zahlbar innert 30 Tagen netto.</p>
<div class="zahlteil">
  <div class="qr">QR (fiktiv)</div>
  <div>
    <b>Zahlteil</b><br>Konto / Zahlbar an<br>CH00 0000 0000 0000 0000 1<br>Muster Apparatebau AG<br>Werkstrasse 1<br>9999 Musterstadt
    <br><br>Zahlbar durch<br>Demo Projekt AG<br>Testweg 5<br>9998 Beispielhausen
    <br><br>Währung&nbsp;&nbsp;&nbsp;Betrag<br>CHF&nbsp;&nbsp;&nbsp;1 334.50
  </div>
</div>
<p class="test">TESTDATEN – fiktiv</p>
</body></html>`;

const DE_RECHNUNG = `<!doctype html><html><head><meta charset="utf-8"><style>${STIL}</style></head><body>
<p class="test">TESTDATEN – fiktiv</p>
<div style="font-size:8pt">Demo Maschinen GmbH · Musterallee 12 · 99999 Beispielstadt</div>
<div style="margin-top:8px">Rechnungsempfänger:<br>Demo Projekt AG<br>Testweg 5<br>CH-9998 Beispielhausen</div>
<h2>Rechnung</h2>
<table style="width:60%">
  <tr><td>Rechnungsnummer:</td><td>2026/00042</td></tr>
  <tr><td>Rechnungsdatum:</td><td>01.12.2026</td></tr>
  <tr><td>Fällig am:</td><td>31.12.2026</td></tr>
</table>
<table>
  <tr><td>1</td><td>Ersatzteilset Demo (fiktiv)</td><td class="r">1.234,50 €</td></tr>
  <tr class="summen"><td></td><td>Nettobetrag</td><td class="r">1.234,50 €</td></tr>
  <tr><td></td><td>zzgl. 19 % USt</td><td class="r">234,56 €</td></tr>
  <tr><td></td><td><b>Gesamtbetrag</b></td><td class="r"><b>1.469,06 €</b></td></tr>
</table>
<p style="margin-top:30px;font-size:9pt">Bankverbindung: Demobank · IBAN: DE00 0000 0000 0000 0000 03 · USt-IdNr.: DE000000003</p>
<p class="test">TESTDATEN – fiktiv</p>
</body></html>`;

// «Scan»: nur ein Canvas-Bild, keine Textebene
const SCAN = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}</style></head><body>
<canvas id="c" width="1100" height="1400" style="width:180mm;height:229mm"></canvas>
<script>
  const c = document.getElementById('c').getContext('2d');
  c.fillStyle = '#f4f1ea'; c.fillRect(0, 0, 1100, 1400);
  c.fillStyle = '#b00'; c.font = 'bold 44px sans-serif'; c.fillText('TESTDATEN – fiktiv (Scan ohne Text)', 60, 90);
  c.fillStyle = '#222'; c.font = '32px sans-serif';
  const z = ['Muster Apparatebau AG', 'Rechnung Nr. R-2026-0999', 'Datum 20.11.2026', 'Total inkl. MWST CHF 540.50'];
  z.forEach((t, i) => c.fillText(t, 60, 200 + i * 60));
  for (let i = 0; i < 4000; i++) { c.fillStyle = 'rgba(0,0,0,0.05)'; c.fillRect(Math.random() * 1100, Math.random() * 1400, 2, 2); }
</script></body></html>`;

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const [name, html] of [
      ['ch-rechnung-testdaten.pdf', CH_RECHNUNG],
      ['de-rechnung-eur-testdaten.pdf', DE_RECHNUNG],
      ['scan-ohne-text-testdaten.pdf', SCAN],
    ]) {
      await page.setContent(html, { waitUntil: 'load' });
      await page.pdf({ path: path.join(__dirname, name), format: 'A4', margin: { top: '15mm', bottom: '15mm', left: '15mm', right: '15mm' }, printBackground: true });
      console.log('erzeugt:', name);
    }
  } finally {
    await browser.close();
  }
})();
