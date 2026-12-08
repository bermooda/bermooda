// app/ui/admin/stat.jsx
// Metric tile of dashboards and list summaries: the markup and class strings
// of app/components/admin/stat.jsx, unchanged.

import { cx } from '#/ui/public/cx.js';

/**
 * @param {import('remix/component').Handle<{
 *   label: string,
 *   value: import('remix/component').RemixNode,
 *   hint?: import('remix/component').RemixNode,
 *   icon?: import('remix/component').Component<any>,
 *   className?: string,
 * }>} handle `icon` is a kit icon (`#/ui/public/icons/outline-24`) shown
 *   beside the label
 */
export function Stat(handle) {
  return () => {
    const { label, value, hint, icon: Icon, className } = handle.props;
    return (
      <div
        className={cx(
          'border-border bg-surface rounded-xl border px-4 py-3 shadow-xs',
          className
        )}
      >
        <p className="text-text-muted flex items-center gap-1.5 text-xs font-medium tracking-wide uppercase">
          {Icon ? (
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : null}
          <span className="truncate">{label}</span>
        </p>
        <p className="text-text mt-1 text-2xl font-semibold tracking-tight tabular-nums">
          {value}
        </p>
        {hint ? <p className="text-text-muted mt-0.5 text-xs">{hint}</p> : null}
      </div>
    );
  };
}
