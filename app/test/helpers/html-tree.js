// Canonical, line-per-node dump of an HTML document, for snapshot tests that
// must not depend on how a renderer spells the markup.

import { Window } from 'happy-dom';

/**
 * Comments React's server renderer adds for hydration (`<!-- -->` between
 * adjacent text, `<!--$-->` around Suspense boundaries, and the
 * `<!--html-->`-style markers `@react-email/render` leaves behind). They carry
 * no meaning for a mail client.
 */
const REACT_MARKERS = new Set([' ', '$', '/$', 'html', 'head', 'body']);

/**
 * Dumps `html` as an indented tree: one element per line with its
 * attributes sorted by name, text as JSON strings (exact whitespace), and
 * comments other than React's hydration markers. Two documents with the same
 * dump have the same elements, attributes, inline styles, text and
 * conditional comments, however their serializer spelled them
 * (`<img/>` vs `<img />`, `cellPadding` vs `cellpadding`, `&#x27;` vs `'`).
 *
 * @param {string} html a complete document
 * @returns {string}
 */
export function htmlTree(html) {
  const window = new Window();
  try {
    const { document } = window;
    document.write(html);
    const lines = [];
    const { doctype } = document;
    if (doctype) {
      lines.push(
        `<!DOCTYPE ${doctype.name} "${doctype.publicId}" "${doctype.systemId}">`
      );
    }
    dump(document.documentElement, 0, lines);
    return lines.join('\n') + '\n';
  } finally {
    window.close();
  }
}

/**
 * @param {any} node
 * @param {number} depth
 * @param {string[]} lines
 */
function dump(node, depth, lines) {
  const indent = '  '.repeat(depth);
  const attrs = [...node.attributes]
    .map((attr) => `${attr.name}=${JSON.stringify(attr.value)}`)
    .sort();
  lines.push(
    `${indent}<${node.localName}${attrs.map((a) => ` ${a}`).join('')}>`
  );

  /** @type {string | null} pending text, merged across removed markers */
  let text = null;
  const flush = () => {
    if (text !== null && text !== '') {
      lines.push(`${indent}  ${JSON.stringify(text)}`);
    }
    text = null;
  };

  const children =
    node.localName === 'template' ? node.content.childNodes : node.childNodes;
  for (const child of children) {
    if (child.nodeType === 3) {
      text = (text ?? '') + child.data;
    } else if (child.nodeType === 8) {
      if (REACT_MARKERS.has(child.data)) continue;
      flush();
      lines.push(`${indent}  <!--${child.data}-->`);
    } else if (child.nodeType === 1) {
      flush();
      dump(child, depth + 1, lines);
    }
  }
  flush();
}
