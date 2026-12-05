/**
 * Fallback link under a button, for clients that block it.
 *
 * @param {import('remix/component').Handle<{ url: string }>} handle
 */
export default function EmailFooterLink(handle) {
  return () => {
    const { url } = handle.props;
    return (
      <p
        className="dark-mode-text"
        style="font-size:0.875rem;line-height:1.4285714285714286;margin-top:1.5rem;padding-bottom:1rem;padding-top:1rem;color:rgb(49,65,88);margin-bottom:16px"
      >
        If the button above doesn't work, you can also use this link:{' '}
        <a
          href={url}
          className="dark-mode-link"
          style="color:rgb(79,57,246);text-decoration-line:none"
          target="_blank"
        >
          {url}
        </a>
      </p>
    );
  };
}
