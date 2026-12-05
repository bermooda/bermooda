import { Button } from '#/emails/components/primitives';

/**
 * Call-to-action button.
 *
 * @param {import('remix/component').Handle<{ url: string, children?: import('remix/component').RemixNode }>} handle
 */
export default function EmailButton(handle) {
  return () => (
    <Button
      href={handle.props.url}
      style="line-height:100%;text-decoration:none;display:block;max-width:100%;mso-padding-alt:0px;border-radius:0.375rem;background-color:rgb(79,57,246);padding-right:20px;padding-left:20px;padding-bottom:12px;padding-top:12px;font-weight:500;color:rgb(255,255,255);text-decoration-line:none"
    >
      {handle.props.children}
    </Button>
  );
}
