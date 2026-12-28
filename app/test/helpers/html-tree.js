// Canonical, line-per-node dump of an HTML document, for snapshot tests that
// must not depend on how a renderer spells the markup.

/** Elements without an end tag. */
const VOID = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
]);

/** Elements whose content is text up to their end tag. */
const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title']);

/** Named character references the renderers emit. */
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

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
 * The parser covers the markup our renderers produce (well-formed elements,
 * void elements, raw-text elements, comments and a doctype); it does not
 * repair broken markup the way a browser does.
 *
 * @param {string} html a complete document
 * @returns {string}
 */
export function htmlTree(html) {
  const { doctype, root } = parse(html);
  const lines = [];
  if (doctype) {
    lines.push(
      `<!DOCTYPE ${doctype.name} "${doctype.publicId}" "${doctype.systemId}">`
    );
  }
  const documentElement = root.children.find(
    (child) => child.type === 'element'
  );
  if (documentElement) dump(documentElement, 0, lines);
  return lines.join('\n') + '\n';
}

/**
 * @typedef {{ type: 'text', data: string }
 *   | { type: 'comment', data: string }
 *   | { type: 'element', name: string, attributes: Array<[string, string]>, children: Node[] }} Node
 */

/** @param {string} text */
function decode(text) {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (match, ref) => {
    if (ref[0] === '#') {
      const code =
        ref[1] === 'x' || ref[1] === 'X'
          ? parseInt(ref.slice(2), 16)
          : parseInt(ref.slice(1), 10);
      return String.fromCodePoint(code);
    }
    return NAMED[ref.toLowerCase()] ?? match;
  });
}

/**
 * Parses `html`; `root` holds the document element (see `htmlTree`).
 *
 * @param {string} html
 */
export function parse(html) {
  /** @type {{ name: string, publicId: string, systemId: string } | null} */
  let doctype = null;
  /** @type {Node & { type: 'element' }} */
  const root = { type: 'element', name: '#root', attributes: [], children: [] };
  const stack = [root];
  const parent = () => stack[stack.length - 1];
  let i = 0;

  /** @param {string} data */
  const pushText = (data) => {
    if (data) parent().children.push({ type: 'text', data });
  };

  while (i < html.length) {
    if (html.startsWith('<!--', i)) {
      const end = html.indexOf('-->', i + 4);
      const stop = end === -1 ? html.length : end;
      parent().children.push({
        type: 'comment',
        // Decoded, as happy-dom (the parser this replaced) did.
        data: decode(html.slice(i + 4, stop)),
      });
      i = stop + 3;
    } else if (/^<!doctype/i.test(html.slice(i, i + 9))) {
      const end = html.indexOf('>', i);
      const body = html.slice(i + 9, end).trim();
      const [, name = 'html', publicId = '', systemId = ''] =
        /^(\S+)(?:\s+PUBLIC\s+"([^"]*)"(?:\s+"([^"]*)")?)?/i.exec(body) ?? [];
      doctype = { name: name.toLowerCase(), publicId, systemId };
      i = end + 1;
    } else if (html.startsWith('</', i)) {
      const end = html.indexOf('>', i);
      const name = html
        .slice(i + 2, end)
        .trim()
        .toLowerCase();
      const open = stack.findLastIndex((node) => node.name === name);
      if (open > 0) stack.length = open;
      i = end + 1;
    } else if (html[i] === '<' && /[a-z]/i.test(html[i + 1] ?? '')) {
      const tag = /^<([a-zA-Z][\w-]*)/.exec(html.slice(i));
      const name = tag[1].toLowerCase();
      i += tag[0].length;
      /** @type {Array<[string, string]>} */
      const attributes = [];
      const attribute =
        /^\s*([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/;
      let match;
      while ((match = attribute.exec(html.slice(i)))) {
        const value = match[2] ?? match[3] ?? match[4] ?? '';
        const attrName = match[1].toLowerCase();
        if (!attributes.some(([existing]) => existing === attrName)) {
          attributes.push([attrName, decode(value)]);
        }
        i += match[0].length;
      }
      const close = /^\s*\/?>/.exec(html.slice(i));
      i += close ? close[0].length : 0;
      /** @type {Node & { type: 'element' }} */
      const element = { type: 'element', name, attributes, children: [] };
      parent().children.push(element);
      if (VOID.has(name)) continue;
      if (RAW_TEXT.has(name)) {
        const end = html.toLowerCase().indexOf(`</${name}`, i);
        const stop = end === -1 ? html.length : end;
        const text = html.slice(i, stop);
        if (text) {
          element.children.push({
            type: 'text',
            data: name === 'script' || name === 'style' ? text : decode(text),
          });
        }
        i = html.indexOf('>', stop) + 1 || html.length;
        continue;
      }
      stack.push(element);
    } else {
      const next = html.indexOf('<', i + 1);
      const stop = next === -1 ? html.length : next;
      pushText(decode(html.slice(i, stop)));
      i = stop;
    }
  }
  return { doctype, root };
}

/**
 * @param {Node & { type: 'element' }} node
 * @param {number} depth
 * @param {string[]} lines
 */
function dump(node, depth, lines) {
  const indent = '  '.repeat(depth);
  const attrs = node.attributes
    .map(([name, value]) => `${name}=${JSON.stringify(value)}`)
    .sort();
  lines.push(`${indent}<${node.name}${attrs.map((a) => ` ${a}`).join('')}>`);

  /** @type {string | null} pending text, merged across removed markers */
  let text = null;
  const flush = () => {
    if (text !== null && text !== '') {
      lines.push(`${indent}  ${JSON.stringify(text)}`);
    }
    text = null;
  };

  for (const child of node.children) {
    if (child.type === 'text') {
      text = (text ?? '') + child.data;
    } else if (child.type === 'comment') {
      if (REACT_MARKERS.has(child.data)) continue;
      flush();
      lines.push(`${indent}  <!--${child.data}-->`);
    } else {
      flush();
      dump(child, depth + 1, lines);
    }
  }
  flush();
}
