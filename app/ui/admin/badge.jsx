// app/ui/admin/badge.jsx
// Status pills: the markup and class strings of
// app/components/admin/badge.jsx and order-status-badge.jsx, unchanged.

import { getT } from '#/ui/app-context';
import { cx } from '#/ui/public/cx';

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

/**
 * Badge tones of the order statuses.
 *
 * @type {Record<string, BadgeTone>}
 */
export const ORDER_STATUS_TONES = {
  pending: 'warn',
  pending_payment: 'warn',
  paid: 'accent',
  fulfilled: 'success',
  cancelled: 'danger',
  refunded: 'neutral',
};

/**
 * The badge of an order status (`admin.orders.status.<status>`, or the raw
 * status when the catalog has no label).
 *
 * @param {import('remix/component').Handle<{ status: string }>} handle
 */
export function OrderStatusBadge(handle) {
  return () => {
    const t = getT(handle);
    const { status } = handle.props;
    const labelKey = `admin.orders.status.${status}`;
    const label = t(labelKey);
    return (
      <Badge tone={ORDER_STATUS_TONES[status] ?? 'neutral'}>
        {label === labelKey ? status : label}
      </Badge>
    );
  };
}
