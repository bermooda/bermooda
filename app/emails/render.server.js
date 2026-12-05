// app/emails/render.server.js
// Renders an email template component to the HTML string that is sent.

import { jsx } from 'remix/component/jsx-runtime';
import { renderToString } from 'remix/component/server';

/**
 * XHTML 1.0 Transitional: the doctype mail clients handle most consistently
 * (and the one the templates were first sent with).
 */
const DOCTYPE =
  '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">';

/**
 * Renders an email template with its props to a complete HTML document.
 *
 * @template P
 * @param {import('remix/component').Component<P>} Template a template from
 *   `app/emails/shop` or `app/emails/templates`
 * @param {P} props
 * @returns {Promise<string>}
 */
export async function renderEmail(Template, props) {
  return DOCTYPE + (await renderToString(jsx(Template, props)));
}
