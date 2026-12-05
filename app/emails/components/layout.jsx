import { PLATFORM_NAME } from '#/libs/config';
import EmailFooter from '#/emails/components/footer';
import EmailHead from '#/emails/components/head';
import EmailLogo from '#/emails/components/logo';
import { Body, Container, Preview } from '#/emails/components/primitives';
import EmailSeparator from '#/emails/components/separator';

/**
 * The document every email renders in: head, inbox preview, logo, content
 * and footer.
 *
 * @param {import('remix/component').Handle<{
 *   preview: string,
 *   brandName?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle
 */
export default function EmailLayout(handle) {
  return () => {
    const { children, preview, brandName = PLATFORM_NAME } = handle.props;
    return (
      <html className="white dark-mode" dir="ltr" lang="en">
        <EmailHead />
        <Body
          className="dark-mode"
          preview={<Preview text={preview} />}
          style='font-family:ui-sans-serif,system-ui,sans-serif,"Apple Color Emoji","Segoe UI Emoji","Segoe UI Symbol","Noto Color Emoji"'
        >
          <Container style="max-width:600px;border-radius:0.375rem;padding-right:1rem;padding-left:1rem;padding-bottom:2rem;padding-top:2rem">
            <EmailLogo brandName={brandName} />
            {children}
            <EmailSeparator />
            <EmailFooter brandName={brandName} />
          </Container>
        </Body>
      </html>
    );
  };
}
