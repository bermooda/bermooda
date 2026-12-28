import { afterEach, beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

// Mock the logger to avoid pino transport setup in tests.
await mockModule('#/utils/logger.server.js', {
  default: {
    error: fn(),
    warn: fn(),
  },
});

await mockModule('#/libs/alerting/index.server.js', {
  sendErrorAlert: fn(),
});

await mockModule('#/core/events/job.server.js', {
  queueEmit: fn(),
});

// Import after mock is registered.
const {
  dispatchHandlers,
  emitBefore,
  deny,
  HookAbortError,
  isHookAbort,
  on,
  off,
  _handlers,
} = await import('#/core/events/index.server.js');
const { queueEmit } = await import('#/core/events/job.server.js');
const { sendErrorAlert } = await import('#/libs/alerting/index.server.js');

/** Flush microtasks so fire-and-forget post-hook handlers can settle. */
async function flushEmit() {
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
}

describe('event bus', () => {
  beforeEach(() => {
    // Clear all registered handlers between tests.
    _handlers.clear();
  });

  afterEach(() => {
    clearAllMocks();
  });

  describe('on + dispatchHandlers', () => {
    it('calls a registered handler with the payload', async () => {
      const handler = fn();
      on('order.created', handler);

      dispatchHandlers('order.created', { orderId: 1 });
      await flushEmit();

      expect(handler).toHaveBeenCalledTimes(1);
      expect(handler).toHaveBeenCalledWith({ orderId: 1 });
    });

    it('does not call handlers registered for a different event', async () => {
      const handler = fn();
      on('order.created', handler);

      dispatchHandlers('customer.registered', { customerId: 42 });
      await flushEmit();

      expect(handler).not.toHaveBeenCalled();
    });

    it('dispatching an event with no handlers does not throw', () => {
      expect(() => dispatchHandlers('no.handlers', {})).not.toThrow();
    });

    it('does not hold up a caller that does not await it', async () => {
      let resolveHandler;
      const handlerDone = new Promise((resolve) => {
        resolveHandler = resolve;
      });
      on('order.created', async () => {
        await handlerDone;
      });

      const started = Date.now();
      dispatchHandlers('order.created', {});
      const elapsed = Date.now() - started;

      expect(elapsed).toBeLessThan(20);
      resolveHandler();
      await flushEmit();
    });
  });

  describe('awaiting post-hooks', () => {
    it('resolves once every handler has settled', async () => {
      const calls = [];
      let release;
      const gate = new Promise((resolve) => {
        release = resolve;
      });
      on('order.created', async () => {
        await gate;
        calls.push('handled');
      });

      const dispatched = dispatchHandlers('order.created', {}).then(() =>
        calls.push('dispatched')
      );
      await flushEmit();
      expect(calls).toEqual([]);

      release();
      await dispatched;
      expect(calls).toEqual(['handled', 'dispatched']);
    });

    it('resolves when a handler fails, and alerts without the payload', async () => {
      const boom = new Error('boom');
      on('order.created', async () => {
        throw boom;
      });

      await dispatchHandlers('order.created', { email: 'buyer@example.com' });

      expect(sendErrorAlert).toHaveBeenCalledTimes(1);
      const [alert] = sendErrorAlert.mock.calls[0].arguments;
      expect(alert.message).toContain('order.created');
      expect(alert.stack).toBe(boom.stack);
      expect(alert.metadata).toEqual({ event: 'order.created' });
      expect(JSON.stringify(alert)).not.toContain('buyer@example.com');
    });

    it('stops waiting for a handler that hangs, and alerts', async () => {
      const other = fn();
      on('order.created', () => new Promise(() => {}));
      on('order.created', other);

      await dispatchHandlers('order.created', {}, { timeoutMs: 20 });

      expect(other).toHaveBeenCalledTimes(1);
      expect(sendErrorAlert).toHaveBeenCalledTimes(1);
      const [alert] = sendErrorAlert.mock.calls[0].arguments;
      expect(alert.message).toContain('timeout');
    });
  });

  describe('parallel post-hook dispatch', () => {
    it('starts all handlers without waiting for earlier ones to finish', async () => {
      const calls = [];
      let releaseSlow;
      const slowGate = new Promise((resolve) => {
        releaseSlow = resolve;
      });

      on('order.created', async () => {
        await slowGate;
        calls.push('slow');
      });
      on('order.created', () => {
        calls.push('fast');
      });

      dispatchHandlers('order.created', {});
      await flushEmit();

      expect(calls).toEqual(['fast']);
      releaseSlow();
      await flushEmit();
      expect(calls).toEqual(['fast', 'slow']);
    });
  });

  describe('error isolation — post-hooks', () => {
    it('dispatchHandlers runs registered handlers and isolates failures', async () => {
      const ok = fn();
      on('order.created', () => {
        throw new Error('boom');
      });
      on('order.created', ok);

      dispatchHandlers('order.created', { orderId: '1' });
      await flushEmit();

      expect(ok).toHaveBeenCalled();
    });

    it('catches a throwing handler and still calls other handlers', async () => {
      const afterHandler = fn();

      on('order.created', () => {
        throw new Error('handler boom');
      });
      on('order.created', afterHandler);

      expect(() =>
        dispatchHandlers('order.created', { orderId: 99 })
      ).not.toThrow();
      await flushEmit();
      expect(afterHandler).toHaveBeenCalledTimes(1);
    });

    it('logs the error when a handler throws', async () => {
      const { default: logger } = await import('#/utils/logger.server.js');

      on('payment.refunded', () => {
        throw new Error('refund error');
      });

      dispatchHandlers('payment.refunded', {});
      await flushEmit();

      expect(logger.error).toHaveBeenCalledTimes(1);
      expectCalledWith(
        logger.error,
        match.objectContaining({
          event: 'payment.refunded',
          err: match.any(Error),
        }),
        match.any(String)
      );
    });
  });

  describe('off — handler deregistration', () => {
    it('removes a registered handler', async () => {
      const calls = [];
      const handler = () => calls.push(1);
      on('test.off', handler);
      off('test.off', handler);
      dispatchHandlers('test.off', {});
      await flushEmit();
      expect(calls).toHaveLength(0);
    });

    it('only removes the matching reference', async () => {
      const calls = [];
      const h1 = () => calls.push(1);
      const h2 = () => calls.push(2);
      on('test.off2', h1);
      on('test.off2', h2);
      off('test.off2', h1);
      dispatchHandlers('test.off2', {});
      await flushEmit();
      expect(calls).toEqual([2]);
    });

    it('is a no-op for an unregistered event', () => {
      expect(() => off('nonexistent', () => {})).not.toThrow();
    });
  });

  describe('emitBefore — blocking parallel filter pipeline', () => {
    it('runs all registered handlers and returns the payload', async () => {
      const calls = [];
      on('before.shipment.create', () => calls.push('first'));
      on('before.shipment.create', () => calls.push('second'));

      const payload = { orderId: 'order_1' };
      const result = await emitBefore('shipment.create', payload);

      expect(calls).toEqual(['first', 'second']);
      expect(result).toBe(payload);
    });

    it('resolves and returns the payload when no handlers are registered', async () => {
      const payload = { orderId: 'order_1' };
      await expect(emitBefore('shipment.create', payload)).resolves.toBe(
        payload
      );
    });

    it('runs handlers in parallel while still awaiting all before returning', async () => {
      const calls = [];
      let releaseFirst;
      const firstGate = new Promise((resolve) => {
        releaseFirst = resolve;
      });

      on('before.shipment.create', async () => {
        await firstGate;
        calls.push('first');
      });
      on('before.shipment.create', () => {
        calls.push('second');
      });

      const pending = emitBefore('shipment.create', { orderId: 'order_1' });
      await flushEmit();
      expect(calls).toEqual(['second']);

      releaseFirst();
      await pending;
      expect(calls).toEqual(['second', 'first']);
    });

    it('propagates HookAbortError from deny() but still runs later handlers', async () => {
      const afterHandler = fn();
      on('before.shipment.ship', () => {
        deny('Order is on fraud hold', { code: 'HOLD_CHECK' });
      });
      on('before.shipment.ship', afterHandler);

      await expect(
        emitBefore('shipment.ship', { orderId: 'order_1' })
      ).rejects.toBeInstanceOf(HookAbortError);
      expect(afterHandler).toHaveBeenCalledTimes(1);
    });

    it('queues hook.blocked via queueEmit when a handler vetoes', async () => {
      on('before.shipment.create', () => {
        deny('Blocked', { code: 'HOLD_CHECK', pluginId: 'hold-check' });
      });

      await expect(
        emitBefore('shipment.create', { orderId: 'order_1' })
      ).rejects.toBeInstanceOf(HookAbortError);

      expect(queueEmit).toHaveBeenCalledWith('hook.blocked', {
        event: 'before.shipment.create',
        code: 'HOLD_CHECK',
        pluginId: 'hold-check',
        reason: 'Blocked',
        orderId: 'order_1',
      });
    });

    it('prefers the first-registered HookAbortError when multiple handlers fail', async () => {
      on('before.shipment.create', () => {
        deny('First veto', { code: 'HOLD_CHECK' });
      });
      on('before.shipment.create', () => {
        deny('Second veto', { code: 'COMPLIANCE_HOLD' });
      });

      await expect(
        emitBefore('shipment.create', { orderId: 'order_1' })
      ).rejects.toMatchObject({
        reason: 'First veto',
        code: 'HOLD_CHECK',
      });
    });

    it('prefers HookAbortError over a plain Error from another handler', async () => {
      on('before.shipment.create', () => {
        throw new Error('filter crash');
      });
      on('before.shipment.create', () => {
        deny('Blocked', { code: 'HOLD_CHECK' });
      });

      await expect(
        emitBefore('shipment.create', { orderId: 'order_1' })
      ).rejects.toMatchObject({
        reason: 'Blocked',
        code: 'HOLD_CHECK',
      });
    });

    it('logs a warning when a handler vetoes via deny()', async () => {
      const { default: logger } = await import('#/utils/logger.server.js');

      on('before.shipment.create', () => {
        deny('Blocked', { code: 'HOLD_CHECK', pluginId: 'hold-check' });
      });

      await expect(
        emitBefore('shipment.create', { orderId: 'order_1' })
      ).rejects.toBeInstanceOf(HookAbortError);

      expectCalledWith(
        logger.warn,
        match.objectContaining({
          event: 'before.shipment.create',
          code: 'HOLD_CHECK',
          pluginId: 'hold-check',
          reason: 'Blocked',
        }),
        'action blocked by before-hook'
      );
    });

    it('propagates a plain Error and still runs later handlers (fail-closed)', async () => {
      const afterHandler = fn();
      on('before.refund.create', () => {
        throw new Error('filter crash');
      });
      on('before.refund.create', afterHandler);

      await expect(
        emitBefore('refund.create', { orderId: 'order_1' })
      ).rejects.toThrow('filter crash');
      expect(afterHandler).toHaveBeenCalledTimes(1);
    });

    it('logs an error when a non-veto handler throws', async () => {
      const { default: logger } = await import('#/utils/logger.server.js');

      on('before.order.cancel', () => {
        throw new Error('broken filter');
      });

      await expect(
        emitBefore('order.cancel', { orderId: 'order_1' })
      ).rejects.toThrow('broken filter');

      expectCalledWith(
        logger.error,
        match.objectContaining({ event: 'before.order.cancel' }),
        'before-hook handler error — aborting action'
      );
    });
  });

  describe('HookAbortError helpers', () => {
    it('isHookAbort returns true for HookAbortError instances', () => {
      expect(isHookAbort(new HookAbortError('blocked'))).toBe(true);
      expect(isHookAbort({ blocked: true })).toBe(true);
      expect(isHookAbort(new Error('nope'))).toBe(false);
    });
  });

  describe('checkout.* events use the normal post-hook isolation path', () => {
    it('swallows errors when a handler on a checkout.* event throws', async () => {
      on('checkout.completed', () => {
        throw new Error('checkout failure');
      });

      expect(() => dispatchHandlers('checkout.completed', {})).not.toThrow();
      await flushEmit();
    });

    it('continues dispatch after an error in a checkout.* event', async () => {
      const afterHandler = fn();

      on('checkout.started', () => {
        throw new Error('checkout started failure');
      });
      on('checkout.started', afterHandler);

      expect(() => dispatchHandlers('checkout.started', {})).not.toThrow();
      await flushEmit();
      expect(afterHandler).toHaveBeenCalledTimes(1);
    });

    it('dispatches successfully when no checkout.* handler throws', async () => {
      const handler = fn();
      on('checkout.completed', handler);

      dispatchHandlers('checkout.completed', { total: 100 });
      await flushEmit();
      expect(handler).toHaveBeenCalledWith({ total: 100 });
    });
  });
});
