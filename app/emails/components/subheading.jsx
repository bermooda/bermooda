/**
 * Greeting or summary under the heading.
 *
 * @param {import('remix/component').Handle<{ children?: import('remix/component').RemixNode }>} handle
 */
export default function EmailSubheading(handle) {
  return () => (
    <p
      className="dark-mode-text"
      style="font-size:1rem;line-height:1.5;margin-bottom:1rem;padding-bottom:1rem;padding-top:1rem;text-align:center;color:rgb(49,65,88);margin-top:16px"
    >
      {handle.props.children}
    </p>
  );
}
