/**
 * Minimaler Markdown-Renderer für die eingebaute Kurzanleitung (eine Quelle: docs/kurzanleitung.md).
 * Unterstützt: #/##/###, Absätze, Listen (- und 1.), Tabellen, **fett**, `Code`. Alles wird zuerst HTML-escaped.
 */
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function inline(t: string): string {
  return esc(t)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

const zellen = (z: string) =>
  z
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());

export function markdownZuHtml(md: string): string {
  const zeilen = md.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let i = 0;
  while (i < zeilen.length) {
    const z = zeilen[i]!;
    const h = /^(#{1,3})\s+(.*)$/.exec(z);
    if (h) {
      const n = h[1]!.length;
      out.push(`<h${n}>${inline(h[2]!)}</h${n}>`);
      i++;
    } else if (/^\s*\|/.test(z)) {
      const block: string[] = [];
      while (i < zeilen.length && /^\s*\|/.test(zeilen[i]!)) block.push(zeilen[i++]!);
      const [kopf, , ...rest] = block;
      out.push(
        `<table><thead><tr>${zellen(kopf!).map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rest
          .map((r) => `<tr>${zellen(r).map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`)
          .join('')}</tbody></table>`,
      );
    } else if (/^\s*(-|\d+\.)\s+/.test(z)) {
      const geordnet = /^\s*\d+\./.test(z);
      const items: string[] = [];
      while (i < zeilen.length && (/^\s*(-|\d+\.)\s+/.test(zeilen[i]!) || /^\s{2,}\S/.test(zeilen[i]!))) {
        const l = zeilen[i++]!;
        if (/^\s*(-|\d+\.)\s+/.test(l) && !/^\s{2,}/.test(l)) items.push(l.replace(/^\s*(-|\d+\.)\s+/, ''));
        else if (items.length) items[items.length - 1] += `\n${l.trim().replace(/^(-|\d+\.)\s+/, '• ')}`;
      }
      const tag = geordnet ? 'ol' : 'ul';
      out.push(`<${tag}>${items.map((t) => `<li>${t.split('\n').map(inline).join('<br>')}</li>`).join('')}</${tag}>`);
    } else if (z.trim() === '') {
      i++;
    } else {
      const p: string[] = [];
      while (i < zeilen.length && zeilen[i]!.trim() !== '' && !/^(#{1,3}\s|\s*\||\s*(-|\d+\.)\s)/.test(zeilen[i]!)) p.push(zeilen[i++]!);
      out.push(`<p>${p.map(inline).join('<br>')}</p>`);
    }
  }
  return out.join('\n');
}
