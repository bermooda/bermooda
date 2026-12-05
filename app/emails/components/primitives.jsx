// Remix components that emit the markup of the `@react-email/components`
// primitives the templates were first written with: layout tables with
// `role="presentation"`, `<p>` text and the bulletproof (MSO-padded) button.
// Inline styles are passed as finished CSS strings: email clients ignore
// stylesheets, so every visible style is inlined at render time.

import { unsafeHTML } from 'remix/component';

/**
 * @typedef {object} BoxProps
 * @property {string} [className]
 * @property {string} [style] inline CSS
 * @property {import('remix/component').RemixNode} [children]
 */

/**
 * Attributes every layout table carries so mail clients (Outlook in
 * particular) don't add spacing or announce the table to screen readers.
 */
const LAYOUT_TABLE = /** @type {const} */ ({
  align: 'center',
  width: '100%',
  border: '0',
  cellPadding: '0',
  cellSpacing: '0',
  role: 'presentation',
});

/**
 * A full-width block: a one-cell layout table.
 *
 * @param {import('remix/component').Handle<BoxProps>} handle
 */
export function Section(handle) {
  return () => {
    const { className, style, children } = handle.props;
    return (
      <table {...LAYOUT_TABLE} className={className} style={style}>
        <tbody>
          <tr>
            <td>{children}</td>
          </tr>
        </tbody>
      </table>
    );
  };
}

/**
 * A full-width row of {@link Column}s.
 *
 * @param {import('remix/component').Handle<BoxProps>} handle
 */
export function Row(handle) {
  return () => {
    const { className, style, children } = handle.props;
    return (
      <table {...LAYOUT_TABLE} className={className} style={style}>
        <tbody style="width:100%">
          <tr style="width:100%">{children}</tr>
        </tbody>
      </table>
    );
  };
}

/**
 * A cell of a {@link Row}.
 *
 * @param {import('remix/component').Handle<BoxProps>} handle
 */
export function Column(handle) {
  return () => {
    const { className, style, children } = handle.props;
    return (
      <td className={className} data-id="__react-email-column" style={style}>
        {children}
      </td>
    );
  };
}

/**
 * The outer page: centers the content column in a full-width table.
 * `preview` (a {@link Preview}) goes first, before any visible content.
 *
 * @param {import('remix/component').Handle<BoxProps & { preview?: import('remix/component').RemixNode }>} handle
 */
export function Body(handle) {
  return () => {
    const { className, style, preview, children } = handle.props;
    return (
      <body className={className}>
        {preview}
        <table
          border="0"
          width="100%"
          cellPadding="0"
          cellSpacing="0"
          role="presentation"
          align="center"
        >
          <tbody>
            <tr>
              <td style={style}>{children}</td>
            </tr>
          </tbody>
        </table>
      </body>
    );
  };
}

/**
 * The fixed-width content column inside {@link Body}.
 *
 * @param {import('remix/component').Handle<BoxProps>} handle
 */
export function Container(handle) {
  return () => {
    const { style, children } = handle.props;
    return (
      <table {...LAYOUT_TABLE} style={style}>
        <tbody>
          <tr style="width:100%">
            <td>{children}</td>
          </tr>
        </tbody>
      </table>
    );
  };
}

/** Longest preview text inbox lists show. */
const PREVIEW_MAX_LENGTH = 150;
/**
 * Invisible characters that pad the preview, so clients don't fill the
 * preview line with the start of the body.
 */
const PREVIEW_FILLER = ' ‌​‍‎‏﻿';

/**
 * Inbox preview text: hidden in the message, shown next to the subject.
 *
 * @param {import('remix/component').Handle<{ text: string }>} handle
 */
export function Preview(handle) {
  return () => {
    const text = handle.props.text.substring(0, PREVIEW_MAX_LENGTH);
    return (
      <div
        style="display:none;overflow:hidden;line-height:1px;opacity:0;max-height:0;max-width:0"
        data-skip-in-text="true"
      >
        {text}
        {text.length < PREVIEW_MAX_LENGTH ? (
          <div>{PREVIEW_FILLER.repeat(PREVIEW_MAX_LENGTH - text.length)}</div>
        ) : null}
      </div>
    );
  };
}

/**
 * Outlook (MSO) ignores padding on links, so the button is padded with hair
 * spaces inside conditional comments, sized for 20px × 12px padding.
 */
const MSO_PADDING_LEFT =
  '<!--[if mso]><i style="mso-font-width:500%;mso-text-raise:18" hidden>&#8202;&#8202;</i><![endif]-->';
const MSO_PADDING_RIGHT =
  '<!--[if mso]><i style="mso-font-width:500%" hidden>&#8202;&#8202;&#8203;</i><![endif]-->';

/**
 * A link that renders as a padded button in every client, Outlook included.
 *
 * @param {import('remix/component').Handle<BoxProps & { href: string }>} handle
 */
export function Button(handle) {
  return () => {
    const { href, style, children } = handle.props;
    return (
      <a href={href} style={style} target="_blank">
        <span innerHTML={unsafeHTML(MSO_PADDING_LEFT)} />
        <span style="max-width:100%;display:inline-block;line-height:120%;mso-padding-alt:0px;mso-text-raise:9px">
          {children}
        </span>
        <span innerHTML={unsafeHTML(MSO_PADDING_RIGHT)} />
      </a>
    );
  };
}
