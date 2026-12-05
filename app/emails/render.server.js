// app/emails/render.server.js
// Renders an email template component to the HTML string that is sent.

import { render } from '@react-email/render';
import { createElement } from 'react';

/**
 * Renders an email template with its props to a complete HTML document.
 *
 * @template P
 * @param {(props: P) => unknown} Template a template from `app/emails/shop`
 *   or `app/emails/templates`
 * @param {P} props
 * @returns {Promise<string>}
 */
export function renderEmail(Template, props) {
  return render(createElement(/** @type {any} */ (Template), props));
}
