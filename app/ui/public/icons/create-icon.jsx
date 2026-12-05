// app/ui/public/icons/create-icon.jsx
// The component behind every generated icon (outline-24.js, solid-24.js,
// solid-20.js).

import { unsafeHTML } from 'remix/component';

/**
 * Creates an icon component that renders `<svg {...svg}>{body}</svg>`. Props
 * are `<svg>` attributes and win over the set's defaults, as with
 * @heroicons/react (`className`, `aria-hidden`, `style`, …).
 *
 * @param {string} name the Heroicons export name, e.g. `Bars3Icon`
 * @param {Record<string, string>} svg the set's `<svg>` attributes
 * @param {string} body the inner markup (paths), trusted generated output
 * @returns {import('remix/component').Component<Record<string, unknown>>}
 */
export function createIcon(name, svg, body) {
  const innerHTML = unsafeHTML(body);
  /** @param {import('remix/component').Handle<Record<string, unknown>>} handle */
  const Icon = (handle) => () => (
    <svg {...svg} {...handle.props} innerHTML={innerHTML} />
  );
  Object.defineProperty(Icon, 'name', { value: name });
  return Icon;
}
