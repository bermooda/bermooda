// /admin/orders/:id: order detail (line items, payment, addresses,
// shipments, returns, refunds, notes) with its status transitions, and the
// `order.detail` plugin blocks.

import { createController } from 'remix/router';

import {
  handleAdminActionError,
  isDomainError,
} from '#/libs/api/admin-ui/index.server.js';
import { getAdminSlotBlockComponents } from '#/core/admin/slots/index.server.js';
import {
  addShipment,
  markDelivered,
  markShipped,
} from '#/core/orders/fulfillment.server.js';
import {
  loadOrderAdminDetailData,
  transitionOrderStatus,
  updateOrderNotes,
} from '#/core/orders/index.server.js';
import { createRefund } from '#/core/orders/refunds.server.js';
import {
  approveReturn,
  cancelReturn,
  completeReturn,
  receiveReturn,
} from '#/core/returns/index.server.js';

import { routes } from '#/routes.js';
import { AdminOrderPage } from '#/ui/admin/orders-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { renderStatusPage } from '#/ui/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { ok?: boolean, error?: string }, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  const order = await loadOrderAdminDetailData(context.params.id);
  if (!order) return renderStatusPage(context, 404);

  const slotBlocks = await getAdminSlotBlockComponents('order.detail', {
    order,
  });

  return renderAdminPage(
    context,
    AdminOrderPage,
    { order, slotBlocks, actionData },
    {
      heading: (t) =>
        t('admin.orders.detail.title', { number: order.orderNumber }),
      status,
    }
  );
}

/**
 * The shipment form's quantities (`ship-qty-<orderLineId>`), positive only.
 *
 * @param {FormData} formData
 */
function shipmentLines(formData) {
  const lines = [];
  for (const [key, value] of formData.entries()) {
    if (key.startsWith('ship-qty-')) {
      const quantity = parseInt(String(value), 10);
      if (quantity > 0) lines.push({ orderLineId: key.slice(9), quantity });
    }
  }
  return lines;
}

/**
 * Each intent: its work, and the message shown when it fails.
 *
 * @type {Record<string, {
 *   userMessage: string,
 *   run: (id: string, formData: FormData) => Promise<{ ok: false, error: string } | void>,
 * }>}
 */
const INTENTS = {
  'update-status': {
    userMessage: 'Could not update order status.',
    async run(id, formData) {
      try {
        await transitionOrderStatus(id, formData.get('status'));
      } catch (err) {
        if (err?.code === 'INVALID_ORDER_STATUS_TRANSITION') {
          return { ok: false, error: 'Invalid status transition.' };
        }
        throw err;
      }
    },
  },
  'add-shipment': {
    userMessage: 'Could not add shipment.',
    async run(id, formData) {
      const carrier = formData.get('carrier')?.toString().trim() || null;
      const trackingNumber =
        formData.get('trackingNumber')?.toString().trim() || null;
      const trackingUrl =
        formData.get('trackingUrl')?.toString().trim() || null;
      const lines = shipmentLines(formData);

      const shipment = await addShipment(id, {
        carrier,
        trackingNumber,
        trackingUrl,
        lines: lines.length > 0 ? lines : undefined,
      });
      await markShipped(shipment.id, { carrier, trackingNumber, trackingUrl });
    },
  },
  'mark-delivered': {
    userMessage: 'Could not mark shipment delivered.',
    async run(_id, formData) {
      const shipmentId = formData.get('shipmentId')?.toString();
      if (!shipmentId) return { ok: false, error: 'Missing shipmentId' };
      await markDelivered(shipmentId);
    },
  },
  'add-refund': {
    userMessage: 'Could not create refund.',
    async run(id, formData) {
      const amountCents = Number(formData.get('amountCents'));
      const reason = formData.get('reason')?.toString().trim() || null;
      await createRefund(id, { amountCents, reason });
    },
  },
  'approve-return': {
    userMessage: 'Could not approve return.',
    async run(_id, formData) {
      const resolution = formData.get('resolution')?.toString() || 'refund';
      await approveReturn(formData.get('returnId')?.toString(), {
        resolution,
      });
    },
  },
  'receive-return': {
    userMessage: 'Could not receive return.',
    async run(_id, formData) {
      await receiveReturn(formData.get('returnId')?.toString());
    },
  },
  'complete-return': {
    userMessage: 'Could not complete return.',
    async run(_id, formData) {
      const resolution = formData.get('resolution')?.toString() || undefined;
      await completeReturn(formData.get('returnId')?.toString(), {
        resolution,
      });
    },
  },
  'cancel-return': {
    userMessage: 'Could not cancel return.',
    async run(_id, formData) {
      await cancelReturn(formData.get('returnId')?.toString());
    },
  },
  'update-notes': {
    userMessage: 'Could not update notes.',
    async run(id, formData) {
      await updateOrderNotes(id, formData.get('notes')?.toString() ?? '');
    },
  },
};

/**
 * @param {import('remix/router').RequestContext} context
 * @param {FormData} formData
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
async function runIntent(context, formData) {
  const intent = formData.get('intent')?.toString() ?? '';
  const handler = Object.hasOwn(INTENTS, intent) ? INTENTS[intent] : null;
  if (!handler) return { ok: false, error: 'Unknown intent.' };

  try {
    return (await handler.run(context.params.id, formData)) ?? { ok: true };
  } catch (err) {
    if (isDomainError(err)) return { ok: false, error: err.message };
    // Logs and alerts; the page shows `userMessage`.
    return handleAdminActionError(err, {
      source: `admin.orders.${intent}`,
      intent,
      userMessage: handler.userMessage,
    });
  }
}

export default createController(routes.admin.orders.$id, {
  actions: {
    show: (context) => render(context),
    async action(context) {
      const formData = await context.request.formData();
      const result = await runIntent(context, formData);
      return render(context, {
        actionData: result,
        status: result.ok ? 200 : 400,
      });
    },
  },
});
