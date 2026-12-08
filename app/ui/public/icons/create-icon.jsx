// app/ui/public/icons/create-icon.jsx
// The component behind every generated icon (outline-24.js, solid-24.js,
// solid-20.js).

/**
 * The `<path>` elements of an icon body, as attribute maps. Bodies are
 * generated Heroicons markup: one or more `<path …></path>` with plain
 * attributes.
 *
 * @param {string} name
 * @param {string} body
 * @returns {Array<Record<string, string>>}
 */
function parsePaths(name, body) {
  const paths = [...body.matchAll(/<path\s([^>]*?)\s*(?:\/>|><\/path>)/g)];
  if (paths.map((m) => m[0]).join('') !== body) {
    throw new Error(`${name}: unexpected icon markup`);
  }
  return paths.map((m) =>
    Object.fromEntries(
      [...m[1].matchAll(/([\w:-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]])
    )
  );
}

/**
 * Creates an icon component that renders `<svg {...svg}>{body}</svg>`. Props
 * are `<svg>` attributes and win over the set's defaults, as with
 * @heroicons/react (`className`, `aria-hidden`, `style`, …).
 *
 * The paths are elements, not `innerHTML`, so an icon can be part of an
 * island's props (children, sortable rows): `unsafeHTML` does not survive
 * their serialization.
 *
 * @param {string} name the Heroicons export name, e.g. `Bars3Icon`
 * @param {Record<string, string>} svg the set's `<svg>` attributes
 * @param {string} body the inner markup (paths), trusted generated output
 * @returns {import('remix/component').Component<Record<string, unknown>>}
 */
export function createIcon(name, svg, body) {
  const paths = parsePaths(name, body);
  /** @param {import('remix/component').Handle<Record<string, unknown>>} handle */
  const Icon = (handle) => () => (
    <svg {...svg} {...handle.props}>
      {paths.map((attrs, index) => (
        <path key={index} {...attrs} />
      ))}
    </svg>
  );
  Object.defineProperty(Icon, 'name', { value: name });
  return Icon;
}
