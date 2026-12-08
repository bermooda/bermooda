// app/ui/admin/badge.jsx
// Status pills: the markup and class strings of
// app/components/admin/badge.jsx and order-status-badge.jsx, unchanged
// (`Badge` itself lives in `public/badge.jsx`, for islands).

import { Badge } from '#/ui/admin/public/badge.jsx';
import { getT } from '#/ui/app-context.jsx';

/** @typedef {import('#/ui/admin/public/badge.jsx').BadgeTone} BadgeTone */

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

/**
 * Badge tones of the return statuses (app/components/admin/
 * return-status-badge.jsx).
 *
 * @type {Record<string, BadgeTone>}
 */
export const RETURN_STATUS_TONES = {
  requested: 'warn',
  approved: 'accent',
  received: 'accent',
  refunded: 'success',
  exchanged: 'success',
  cancelled: 'neutral',
};

/**
 * The badge of a return status (`admin.returns.status.<status>`, or the raw
 * status when the catalog has no label).
 *
 * @param {import('remix/component').Handle<{ status: string }>} handle
 */
export function ReturnStatusBadge(handle) {
  return () => {
    const t = getT(handle);
    const { status } = handle.props;
    const labelKey = `admin.returns.status.${status}`;
    const label = t(labelKey);
    return (
      <Badge tone={RETURN_STATUS_TONES[status] ?? 'neutral'}>
        {label === labelKey ? status : label}
      </Badge>
    );
  };
}
