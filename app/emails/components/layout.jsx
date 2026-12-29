// The frame every email shares, and the blocks its content is built from.
// Mail clients ignore most stylesheets, so every style is inline; the class
// names only hook the dark-mode rules in DARK_MODE_CSS.

import { unsafeHTML } from 'remix/component';

import config, { PLATFORM_NAME } from '#/libs/config/index.js';
import {
  Body,
  Button,
  Container,
  Preview,
  Section,
} from '#/emails/components/primitives.jsx';
import { BUTTON_ROW, CARD, TEXT } from '#/emails/components/styles.js';

/** Dark-mode overrides for clients that support `prefers-color-scheme`. */
const DARK_MODE_CSS = `
            @media (prefers-color-scheme: dark) {
              .dark-mode { background-color: #16161e !important; color: #F9FAFB !important; }
              .dark-mode-text { color: #F9FAFB !important; }
              .dark-mode-text-secondary { color: #A1A1AA !important; }
              .dark-mode-heading { color: #F3F4F6 !important; }
              .dark-mode-bg { background-color: #242534 !important; }
              .dark-mode-border { border-color: #242534 !important; }
              .dark-mode-link { color: #93C5FD !important; }
              .dark-mode-logo { display: none !important; }
              .dark-mode-logo-dark { display: block !important; }
            }
          `;

const FONT_FAMILY =
  'font-family:ui-sans-serif,system-ui,sans-serif,"Apple Color Emoji","Segoe UI Emoji","Segoe UI Symbol","Noto Color Emoji"';
const CONTAINER =
  'max-width:600px;border-radius:0.375rem;padding-right:1rem;padding-left:1rem;padding-bottom:2rem;padding-top:2rem';
const LOGO =
  'outline:none;border:none;text-decoration:none;margin-right:auto;margin-left:auto;margin-bottom:0px;margin-top:0px';
const HEADING =
  'margin-top:2.5rem;margin-bottom:1.5rem;text-align:center;font-size:1.5rem;line-height:1.3333333333333333;font-weight:700;color:rgb(29,41,61)';
const SUBHEADING =
  'font-size:1rem;line-height:1.5;margin-bottom:1rem;padding-bottom:1rem;padding-top:1rem;text-align:center;color:rgb(49,65,88);margin-top:16px';
const FALLBACK_LINK =
  'font-size:0.875rem;line-height:1.4285714285714286;margin-top:1.5rem;padding-bottom:1rem;padding-top:1rem;color:rgb(49,65,88);margin-bottom:16px';
const LINK = 'color:rgb(79,57,246);text-decoration-line:none';
const SEPARATOR =
  'width:100%;border:none;border-top:1px solid #eaeaea;margin-bottom:1.5rem;margin-top:1.5rem;border-color:rgb(241,245,249)';
const COPYRIGHT =
  'font-size:0.875rem;line-height:1.4285714285714286;text-align:center;color:rgb(98,116,142);margin-top:16px;margin-bottom:16px';
const BUTTON =
  'line-height:100%;text-decoration:none;display:block;max-width:100%;mso-padding-alt:0px;border-radius:0.375rem;background-color:rgb(79,57,246);padding-right:20px;padding-left:20px;padding-bottom:12px;padding-top:12px;font-weight:500;color:rgb(255,255,255);text-decoration-line:none';

/**
 * The document every email renders in: head, inbox preview, logo, heading,
 * content, a fallback link for the call to action, and the copyright footer.
 *
 * @param {import('remix/component').Handle<{
 *   locale?: string,
 *   preview: string,
 *   heading: import('remix/component').RemixNode,
 *   subheading?: import('remix/component').RemixNode,
 *   linkUrl?: string,
 *   brandName?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle `linkUrl` is printed under the content for clients that block
 *   the button; set it to the button's URL.
 */
export default function EmailLayout(handle) {
  return () => {
    const {
      locale = 'en',
      children,
      preview,
      heading,
      subheading,
      linkUrl,
      brandName = PLATFORM_NAME,
    } = handle.props;
    const logoAlt = `${brandName} Logo`;
    // The fallback link and footer texts are English in every locale.
    const english = locale === 'en' ? undefined : 'en';
    return (
      <html className="white dark-mode" dir="ltr" lang={locale}>
        <head>
          <meta content="text/html; charset=UTF-8" httpEquiv="Content-Type" />
          <meta name="x-apple-disable-message-reformatting" />
          <meta name="color-scheme" content="light dark" />
          <meta name="supported-color-schemes" content="light dark" />
          <style innerHTML={unsafeHTML(DARK_MODE_CSS)} />
        </head>
        <Body
          className="dark-mode"
          preview={<Preview text={preview} />}
          style={FONT_FAMILY}
        >
          <Container style={CONTAINER}>
            <Section style="margin-top:1.25rem">
              <img
                className="dark-mode-logo"
                alt={logoAlt}
                height="50"
                src={`${config.baseUrl}/assets/images/logo.svg`}
                style={`display:block;${LOGO}`}
                width="50"
              />
              <img
                className="dark-mode-logo-dark"
                alt={logoAlt}
                height="50"
                src={`${config.baseUrl}/assets/images/logo-dark.svg`}
                style={`display:none;${LOGO}`}
                width="50"
              />
            </Section>
            <h1 className="dark-mode-heading" style={HEADING}>
              {heading}
            </h1>
            {subheading == null ? null : (
              <p className="dark-mode-text" style={SUBHEADING}>
                {subheading}
              </p>
            )}
            {children}
            {linkUrl == null ? null : (
              <p
                lang={english}
                className="dark-mode-text"
                style={FALLBACK_LINK}
              >
                If the button above doesn't work, you can also use this link:{' '}
                <a
                  href={linkUrl}
                  className="dark-mode-link"
                  style={LINK}
                  target="_blank"
                >
                  {linkUrl}
                </a>
              </p>
            )}
            <hr className="dark-mode-border" style={SEPARATOR} />
            <p
              lang={english}
              className="dark-mode-text-secondary"
              style={COPYRIGHT}
            >
              © {new Date().getFullYear()} {brandName}. All rights reserved.
            </p>
          </Container>
        </Body>
      </html>
    );
  };
}

/**
 * The tinted card the content sits in.
 *
 * @param {import('remix/component').Handle<{
 *   style?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle `style`: `CARD` (default), `CARD_COMPACT` or `CARD_SUCCESS`
 */
export function Card(handle) {
  return () => (
    <Section className="dark-mode-bg" style={handle.props.style ?? CARD}>
      {handle.props.children}
    </Section>
  );
}

/**
 * A paragraph in the body color.
 *
 * @param {import('remix/component').Handle<{
 *   style?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle `style`: one of the `TEXT*` constants, `TEXT` by default
 */
export function Text(handle) {
  return () => (
    <p className="dark-mode-text" style={handle.props.style ?? TEXT}>
      {handle.props.children}
    </p>
  );
}

/**
 * The call to action: a centered button.
 *
 * @param {import('remix/component').Handle<{
 *   url: string,
 *   rowStyle?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle `rowStyle`: the margins of its row, `BUTTON_ROW` by default
 */
export function EmailButton(handle) {
  return () => (
    <Section style={handle.props.rowStyle ?? BUTTON_ROW}>
      <Button href={handle.props.url} style={BUTTON}>
        {handle.props.children}
      </Button>
    </Section>
  );
}
