/**
 * Minimaler XLSX-Writer (Office Open XML, SpreadsheetML) ohne zusätzliche Abhängigkeit – nur fflate.
 * Ein Arbeitsblatt je Tabelle; Kopfzeile fett und fixiert; Beträge als Zahl mit Format #,##0.00
 * (Excel zeigt sie im Gebietsschema des Nutzers, in CH mit Apostroph). Zahlen werden als exakter
 * Dezimal-String geschrieben (kein Float im Code).
 */
import { strToU8, zipSync } from 'fflate';
import { zelleText, type Tabelle, type Zelle } from '../domain/export';

const esc = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // in XML 1.0 unzulässige Steuerzeichen entfernen
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

/** Spaltenbuchstaben: 0 → A, 25 → Z, 26 → AA. */
export function spalte(i: number): string {
  let s = '';
  let n = i + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** Blattname: max. 31 Zeichen, ohne : \ / ? * [ ], eindeutig. */
function blattNamen(namen: string[]): string[] {
  const gesehen = new Set<string>();
  return namen.map((n) => {
    let b = n.replace(/[:\\/?*[\]]/g, '-').slice(0, 31) || 'Tabelle';
    let k = 2;
    while (gesehen.has(b.toLowerCase())) b = `${b.slice(0, 28)}_${k++}`;
    gesehen.add(b.toLowerCase());
    return b;
  });
}

// Stile: 0 Standard · 1 Kopf fett · 2 Betrag #,##0.00 · 3 Ganzzahl · 4 Prozentzahl 0.00
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="0.00"/><numFmt numFmtId="165" formatCode="0.000000"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="6">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function zelleXml(z: Zelle, ref: string, kopf = false): string {
  if (!z) return '';
  if (z.t === 's') return `<c r="${ref}" t="inlineStr"${kopf ? ' s="1"' : ''}><is><t xml:space="preserve">${esc(z.v)}</t></is></c>`;
  const stil = z.t === 'chf' ? 2 : z.t === 'int' ? 3 : z.t === 'kurs' ? 5 : 4;
  return `<c r="${ref}" s="${stil}"><v>${zelleText(z)}</v></c>`;
}

function blattXml(t: Tabelle): string {
  const zeilen: string[] = [];
  zeilen.push(`<row r="1">${t.spalten.map((x, i) => zelleXml({ t: 's', v: x }, `${spalte(i)}1`, true)).join('')}</row>`);
  t.zeilen.forEach((r, j) => {
    const nr = j + 2;
    zeilen.push(`<row r="${nr}">${r.map((z, i) => zelleXml(z, `${spalte(i)}${nr}`)).join('')}</row>`);
  });
  const breiten = t.spalten
    .map((x, i) => {
      const max = Math.min(60, Math.max(x.length, ...t.zeilen.slice(0, 500).map((r) => zelleText(r[i] ?? null).length)) + 2);
      return `<col min="${i + 1}" max="${i + 1}" width="${max}" customWidth="1"/>`;
    })
    .join('');
  const letzte = `${spalte(Math.max(0, t.spalten.length - 1))}${t.zeilen.length + 1}`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${breiten}</cols>
<sheetData>${zeilen.join('')}</sheetData>
<autoFilter ref="A1:${letzte}"/>
</worksheet>`;
}

/** Erstellt eine XLSX-Datei mit einem Blatt je Tabelle. */
export function erstelleXlsx(tabellen: Tabelle[]): Uint8Array {
  if (!tabellen.length) throw new Error('Keine Tabelle für den Export');
  const namen = blattNamen(tabellen.map((t) => t.name));
  const dateien: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${tabellen.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n')}
</Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>${namen.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>
<definedNames>${tabellen.map((t, i) => `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${esc(namen[i]!.replace(/'/g, "''"))}'!$A$1:$${spalte(Math.max(0, t.spalten.length - 1))}$${t.zeilen.length + 1}</definedName>`).join('')}</definedNames>
</workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${tabellen.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('\n')}
<Relationship Id="rId${tabellen.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`),
    'xl/styles.xml': strToU8(STYLES),
  };
  tabellen.forEach((t, i) => (dateien[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(blattXml(t))));
  return zipSync(dateien, { level: 6 });
}
