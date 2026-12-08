// app/ui/admin/public/badge.jsx
// The status pill: the markup and class strings of
// app/components/admin/badge.jsx, unchanged. In `public/` so islands can
// render it too.

import { cx } from '#/ui/public/cx.js';

/** @typedef {'neutral' | 'success' | 'warn' | 'danger' | 'accent'} BadgeTone */

/** @type {Record<BadgeTone, string>} */
const TONES = {
  neutral: 'bg-surface-2 text-text-muted',
  success: 'bg-success/15 text-success dark:bg-success/20',
  warn: 'bg-warn/15 text-warn dark:bg-warn/20',
  danger: 'bg-danger/15 text-danger dark:bg-danger/20',
  accent: 'bg-accent/15 text-accent dark:bg-accent/20',
};

/**
 * A small status pill; the color carries meaning.
 *
 * @param {import('remix/component').Handle<{
 *   tone?: BadgeTone,
 *   className?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle
 */
export function Badge(handle) {
  return () => {
    const { tone = 'neutral', className, children } = handle.props;
    return (
      <span
        className={cx(
          'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize',
          TONES[tone] ?? TONES.neutral,
          className
        )}
      >
        {children}
      </span>
    );
  };
}
