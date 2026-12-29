// app/core/bootstrap/index.server.js
// Server startup bootstrap: registers all built-in providers, themes, and event
// subscribers exactly once per process. Call registerBuiltins() from
// server.js at startup (before any request is handled).
//
// Extension pattern for downstream workstreams:
//   - W1: import registerSearchProvider and call it here
//   - W3: import registerPaypalProvider etc. and call here
//   - W6: import registerAuditSubscribers and call here
// Never rewrite this file to add new calls; add them at the bottom of
// registerBuiltins() only if they must run before any request.

import logger from '#/utils/logger.server.js';
import { setOnCustomerRegistered } from '#/libs/auth/customer/index.server.js';
import { registerProvider as registerAddressValidation } from '#/core/address-validation/index.server.js';
import { noopProvider } from '#/core/address-validation/index.server.js';
import { registerAuditSubscribers } from '#/core/audit/index.server.js';
import { registerBackInStockSubscribers } from '#/core/back-in-stock/index.server.js';
import { seedDefaultChannel } from '#/core/channels/index.server.js';
import { on } from '#/core/events/index.server.js';
import { queueEmit } from '#/core/events/job.server.js';
import { registerLoyaltySubscribers } from '#/core/loyalty/index.server.js';
import { seedDefaultAbandonedCartSequences } from '#/core/marketing/index.server.js';
import { queueAbandonedCartSequence } from '#/core/marketing/job.server.js';
import { registerPaymentEventHandlers } from '#/core/orders/index.server.js';
import { registerProvider as registerPayment } from '#/core/payments/index.server.js';
import { klarnaProvider } from '#/core/payments/klarna.server.js';
import { manualProvider } from '#/core/payments/manual/index.server.js';
import {
  isPaypalConfigured,
  paypalProvider,
} from '#/core/payments/paypal/index.server.js';
import {
  stripeElementProvider,
  stripeProvider,
} from '#/core/payments/stripe.server.js';
import {
  discoverPlugins,
  enablePersistedPlugins,
} from '#/core/plugins/index.server.js';
import { seedRolePermissions } from '#/core/rbac/index.server.js';
import { dbProvider as dbSearchProvider } from '#/core/search/index.server.js';
import { registerProvider as registerSearch } from '#/core/search/index.server.js';
import { seedDefaults } from '#/core/settings/index.server.js';
import { carrierProvider } from '#/core/shipping/carrier/index.server.js';
import { registerProvider as registerShipping } from '#/core/shipping/index.server.js';
import { flatRateProvider } from '#/core/shipping/index.server.js';
import { pickupProvider } from '#/core/shipping/pickup/index.server.js';
import { registerProvider as registerTax } from '#/core/tax/index.server.js';
import {
  simplePercentProvider,
  automaticTaxProvider,
} from '#/core/tax/index.server.js';
import { taxJarProvider } from '#/core/tax/taxjar.server.js';
import { discoverThemes } from '#/core/themes/index.server.js';
import { registerWebhookSubscribers } from '#/core/webhooks/index.server.js';
import { startWebhookRetries } from '#/core/webhooks/job.server.js';

let _bootstrapped = false;

/**
 * Register all built-in providers, the default theme, and domain event
 * subscribers. Idempotent — safe to call multiple times (subsequent calls
 * are no-ops).
 */
export function registerBuiltins() {
  if (_bootstrapped) return;
  _bootstrapped = true;

  const isProduction = process.env.NODE_ENV === 'production';

  // Payment providers
  registerPayment('stripe', stripeProvider);
  registerPayment('stripe_element', stripeElementProvider);
  // Outside production, an unconfigured PayPal simulates its checkout.
  if (isPaypalConfigured() || !isProduction) {
    registerPayment('paypal', paypalProvider);
  } else if (process.env.PAYPAL_CLIENT_ID) {
    logger.error(
      'PayPal is disabled: set PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET and PAYPAL_WEBHOOK_ID'
    );
  }
  registerPayment('manual', manualProvider);
  // A stub that takes no payment, so never in production.
  if (process.env.KLARNA_API_KEY && !isProduction) {
    registerPayment('klarna', klarnaProvider);
  }

  // Address validation — built-in no-op; Google/Loqate via plugin
  registerAddressValidation('noop', noopProvider);

  // Shipping providers
  registerShipping('flat_rate', flatRateProvider);
  registerShipping('pickup', pickupProvider);
  if (process.env.CARRIER_API_KEY) {
    registerShipping('carrier', carrierProvider);
  }

  // Tax providers
  registerTax('simple_percent', simplePercentProvider);
  registerTax('automatic', automaticTaxProvider);
  if (process.env.TAXJAR_API_KEY) {
    registerTax('taxjar', taxJarProvider);
  }

  // Search providers — W1: built-in DB provider (SQLite LIKE; Postgres ilike via W8)
  registerSearch('db', dbSearchProvider);

  // Domain-event subscribers
  // W0-4: payment events → order status transitions
  // W0-5: payment.refunded → inventory restoration (see orders module)
  registerPaymentEventHandlers({ on });

  // W2: fan out domain events to outbound webhook subscriptions
  registerWebhookSubscribers({ on });

  // W6: audit log subscribes to domain events
  registerAuditSubscribers({ on });

  // W7: back-in-stock notifications on inventory restock
  registerBackInStockSubscribers({ on });

  // W9: loyalty points + referral rewards on order confirmation
  registerLoyaltySubscribers({ on });

  setOnCustomerRegistered((payload) => {
    queueEmit('customer.registered', payload);
  });

  // Discover installed themes and plugins (app/themes/, app/plugins/).
  // whenReady() waits for it; a discovery error rejects whenReady().
  _discovery = discoverExtensions();

  logger.info('Bootstrap complete: built-in providers registered');
}

/** @type {Promise<void> | null} */
let _discovery = null;

/**
 * Imports and registers the installed themes, then the installed plugins.
 *
 * @returns {Promise<void>}
 */
async function discoverExtensions() {
  await discoverThemes();
  await discoverPlugins();
  logger.info('Extensions discovered');
}

/** Interval between abandoned-cart sequence job runs (15 minutes). */
export const ABANDONED_CART_SEQUENCE_INTERVAL_MS = 15 * 60 * 1000;

/** @type {ReturnType<typeof setInterval> | null} */
let _abandonedCartSequenceTimer = null;

/**
 * Start the periodic abandoned-cart sequence scheduler.
 * Idempotent. Skipped in test environments.
 */
export function startAbandonedCartSequenceScheduler() {
  if (process.env.NODE_ENV === 'test') return;
  if (_abandonedCartSequenceTimer) return;

  queueAbandonedCartSequence();
  _abandonedCartSequenceTimer = setInterval(() => {
    queueAbandonedCartSequence();
  }, ABANDONED_CART_SEQUENCE_INTERVAL_MS);

  if (typeof _abandonedCartSequenceTimer.unref === 'function') {
    _abandonedCartSequenceTimer.unref();
  }
}

/**
 * Async bootstrap tasks that require DB access (seed defaults, enable
 * persisted plugins, schedulers). Await `whenReady()` / the returned promise
 * before serving traffic so enabled plugins are wired for the first request.
 *
 * @returns {Promise<void>}
 */
export async function initializeAsync() {
  try {
    await seedDefaults();
    await seedRolePermissions();
    await enablePersistedPlugins();
    await seedDefaultChannel();
    await seedDefaultAbandonedCartSequences();
    startAbandonedCartSequenceScheduler();
    startWebhookRetries();
    logger.info('Async bootstrap complete: RBAC seeded, plugins enabled');
  } catch (err) {
    logger.error({ err }, 'Async bootstrap failed');
  }
}

/** @type {Promise<void> | null} */
let _readyPromise = null;

/**
 * Returns a shared promise that resolves when extension discovery (started
 * by `registerBuiltins`) and then `initializeAsync` finish. Call from the
 * server entry before handling the first request. It rejects when discovery
 * fails (a duplicate slug, a missing package.json, a module that throws on
 * import), so the server does not start without its extensions.
 *
 * @returns {Promise<void>}
 */
export function whenReady() {
  if (!_readyPromise) {
    _readyPromise = (_discovery ?? Promise.resolve()).then(initializeAsync);
  }
  return _readyPromise;
}

// Exported for testing only.
export { _bootstrapped as _isBootstrapped };

/** Reset bootstrap state. Test use only — never call in production. */
export function __resetBootstrap() {
  _bootstrapped = false;
  _discovery = null;
  _readyPromise = null;
  if (_abandonedCartSequenceTimer) {
    clearInterval(_abandonedCartSequenceTimer);
    _abandonedCartSequenceTimer = null;
  }
}
