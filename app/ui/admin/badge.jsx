// app/ui/admin/badge.jsx
// Status pills: the markup and class strings of
// app/components/admin/badge.jsx and order-status-badge.jsx, unchanged
// (`Badge` itself lives in `public/badge.jsx`, for islands).

import { Badge } from '#/ui/admin/public/badge';
import { getT } from '#/ui/app-context';

/** @typedef {import('#/ui/admin/public/badge').BadgeTone} BadgeTone */

export { Badge };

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
