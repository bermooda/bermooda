/**
 * Page title.
 *
 * @param {import('remix/component').Handle<{ children?: import('remix/component').RemixNode }>} handle
 */
export default function EmailHeading(handle) {
  return () => (
    <h1
      className="dark-mode-heading"
      style="margin-top:2.5rem;margin-bottom:1.5rem;text-align:center;font-size:1.5rem;line-height:1.3333333333333333;font-weight:700;color:rgb(29,41,61)"
    >
      {handle.props.children}
    </h1>
  );
}
