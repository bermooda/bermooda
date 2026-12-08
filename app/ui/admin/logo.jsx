// app/ui/admin/logo.jsx
// The bermooda logo in the page's color mode (port of
// app/components/ui/logo.jsx).

import { getColorMode } from '#/ui/app-context.jsx';
import { cx } from '#/ui/public/cx.js';

const LIGHT = '/assets/images/logo.svg';
const DARK = '/assets/images/logo-dark.svg';

/**
 * The logo for the color mode of the `theme` cookie. Without the cookie the
 * inline script in `Document` picks the mode in the browser, so both
 * variants are rendered and CSS shows the matching one (React swapped the
 * image after hydration).
 *
 * @param {import('remix/component').Handle<{ alt?: string, className?: string }>} handle
 */
export function Logo(handle) {
  return () => {
    const { alt = 'Logo', className = '' } = handle.props;
    const colorMode = getColorMode(handle);
    if (colorMode) {
      return (
        <img
          alt={alt}
          src={colorMode === 'dark' ? DARK : LIGHT}
          className={className}
        />
      );
    }
    return (
      <>
        <img alt={alt} src={LIGHT} className={cx(className, 'dark:hidden')} />
        <img
          alt={alt}
          src={DARK}
          className={cx(className, 'hidden dark:block')}
        />
      </>
    );
  };
}
