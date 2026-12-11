import { describe, expect, it } from 'vitest';
import anleitung from '../../docs/kurzanleitung.md?raw';
import { markdownZuHtml } from './markdown';

describe('Markdown (Kurzanleitung)', () => {
  it('MD-01 Überschriften, Absatz, fett, Code', () => {
    expect(markdownZuHtml('# Titel\n\nText **fett** und `code`.')).toBe('<h1>Titel</h1>\n<p>Text <strong>fett</strong> und <code>code</code>.</p>');
  });
  it('MD-02 HTML wird escaped', () => {
    expect(markdownZuHtml('<script>alert(1)</script>')).toBe('<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>');
  });
  it('MD-03 Listen mit Unterpunkten und Tabellen', () => {
    expect(markdownZuHtml('- a\n- b\n  - c')).toBe('<ul><li>a</li><li>b<br>• c</li></ul>');
    expect(markdownZuHtml('1. x\n2. y')).toBe('<ol><li>x</li><li>y</li></ol>');
    expect(markdownZuHtml('| A | B |\n|---|---|\n| 1 | 2 |')).toBe('<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>');
  });
  it('MD-04 Kurzanleitung rendert ohne Rohmarkdown-Reste', () => {
    const html = markdownZuHtml(anleitung);
    expect(html).toContain('<h1>Kurzanleitung Projekt-Cockpit</h1>');
    expect(html).not.toMatch(/\*\*|^#|\|---/m);
  });
});
