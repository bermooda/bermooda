// app/ui/admin/card.jsx
// Content panels: the markup and class strings of
// app/components/admin/card.jsx, unchanged.

import { cx } from '#/ui/public/cx.js';

/**
 * A surface with a hairline border; `padded` (default) adds the inner
 * padding.
 *
 * @param {import('remix/component').Handle<{
 *   padded?: boolean,
 *   className?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle
 */
export function Card(handle) {
  return () => {
    const { padded = true, className, children } = handle.props;
    return (
      <div
        className={cx(
          'border-border bg-surface rounded-xl border shadow-xs',
          padded && 'p-4 sm:p-6',
          className
        )}
      >
        {children}
      </div>
    );
  };
}

/**
 * The top of a card: title, description and actions. Renders nothing
 * without any of them.
 *
 * @param {import('remix/component').Handle<{
 *   title?: import('remix/component').RemixNode,
 *   description?: import('remix/component').RemixNode,
 *   action?: import('remix/component').RemixNode,
 *   className?: string,
 * }>} handle
 */
export function CardHeader(handle) {
  return () => {
    const { title, description, action, className } = handle.props;
    if (!title && !description && !action) return null;
    return (
      <div
        className={cx(
          'mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between',
          className
        )}
      >
        <div className="min-w-0">
          {title ? (
            <h2 className="text-text text-sm font-semibold tracking-tight">
              {title}
            </h2>
          ) : null}
          {description ? (
            <p className="text-text-muted mt-1 text-sm leading-relaxed">
              {description}
            </p>
          ) : null}
        </div>
        {action ? (
          <div className="flex shrink-0 items-center gap-2">{action}</div>
        ) : null}
      </div>
    );
  };
}
