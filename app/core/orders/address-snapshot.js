// Client-safe helpers for order address snapshots.

/**
 * Orders store the address in `shippingAddressJson`; `shippingAddressSnapshot`
 * is the older name, still read for callers that pass it.
 *
 * @param {{ shippingAddressSnapshot?: string | object | null, shippingAddressJson?: string | null }} order
 */
export function parseShippingAddressSnapshot(order) {
  const snapshot = order?.shippingAddressSnapshot ?? order?.shippingAddressJson;
  if (typeof snapshot === 'string') {
    try {
      return JSON.parse(snapshot);
    } catch {
      return {};
    }
  }
  return snapshot ?? {};
}
