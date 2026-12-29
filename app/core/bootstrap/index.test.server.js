import { afterEach, beforeEach, describe, it, mock } from 'node:test';

import { expect } from 'remix/assert';

import {
  expectCalledWith,
  expectNotCalledWith,
  match,
} from '#/test/helpers/expect.js';
import { fn, importFresh, mockModule } from '#/test/helpers/mock.js';

const sideEffectImports = {
  eventsJobLoaded: fn(),
};

// Counts the loads of the domain event job module: Node reads a mocked module's
// exports each time it is imported.
mock.module('#/core/events/job.server.js', {
  exports: {
    get queueEmit() {
      sideEffectImports.eventsJobLoaded();
      return fn();
    },
  },
});
await mockModule('#/core/payments/index.server.js', {
  registerProvider: fn(),
});
await mockModule('#/core/settings/index.server.js', {
  seedDefaults: fn().mockResolvedValue(undefined),
});
await mockModule('#/core/shipping/index.server.js', {
  registerProvider: fn(),
  flatRateProvider: { name: 'Flat Rate' },
});
await mockModule('#/core/shipping/pickup/index.server.js', {
  pickupProvider: { name: 'Store Pickup' },
});
await mockModule('#/core/tax/index.server.js', {
  registerProvider: fn(),
  simplePercentProvider: { name: 'Simple Percent' },
  automaticTaxProvider: { name: 'Automatic Tax' },
});
await mockModule('#/core/tax/taxjar.server.js', {
  taxJarProvider: { name: 'TaxJar' },
});
await mockModule('#/utils/logger.server.js', {
  default: { info: fn(), warn: fn(), error: fn() },
});
await mockModule('#/core/events/index.server.js', { on: fn() });
await mockModule('#/core/address-validation/index.server.js', {
  registerProvider: fn(),
  noopProvider: { name: 'No-op' },
});
await mockModule('#/core/payments/manual/index.server.js', {
  manualProvider: { name: 'Manual' },
});
const mockIsPaypalConfigured = fn(() => false);
await mockModule('#/core/payments/paypal/index.server.js', {
  paypalProvider: { name: 'PayPal' },
  isPaypalConfigured: mockIsPaypalConfigured,
});
await mockModule('#/core/payments/stripe.server.js', {
  stripeProvider: { name: 'Stripe' },
  stripeElementProvider: { name: 'Card on site' },
});
await mockModule('#/core/payments/klarna.server.js', {
  klarnaProvider: { name: 'Klarna' },
});
await mockModule('#/core/webhooks/index.server.js', {
  registerWebhookSubscribers: fn(),
});
await mockModule('#/core/webhooks/job.server.js', {
  startWebhookRetries: fn(),
});
await mockModule('#/core/audit/index.server.js', {
  registerAuditSubscribers: fn(),
});
await mockModule('#/core/loyalty/index.server.js', {
  registerLoyaltySubscribers: fn(),
});
await mockModule('#/core/channels/index.server.js', {
  seedDefaultChannel: fn().mockResolvedValue(undefined),
});
await mockModule('#/core/orders/index.server.js', {
  registerPaymentEventHandlers: fn(),
});
await mockModule('#/emails/index.server.jsx', {
  sendCampaignEmail: fn(),
});
await mockModule('#/core/back-in-stock/index.server.js', {
  registerBackInStockSubscribers: fn(),
});
await mockModule('#/emails/job.server.js', {
  queueAbandonedCart: fn(),
});
await mockModule('#/libs/auth/customer/index.server.js', {
  setOnCustomerRegistered: fn(),
});
await mockModule('#/core/rbac/index.server.js', {
  seedRolePermissions: fn().mockResolvedValue(undefined),
});
await mockModule('#/core/marketing/index.server.js', {
  seedDefaultAbandonedCartSequences: fn().mockResolvedValue(undefined),
});
await mockModule('#/core/marketing/job.server.js', {
  queueAbandonedCartSequence: fn(),
});
await mockModule('#/core/shipping/carrier/index.server.js', {
  carrierProvider: { name: 'Carrier' },
});
await mockModule('#/core/search/index.server.js', {
  registerProvider: fn(),
  dbProvider: { name: 'Database' },
});
await mockModule('#/core/plugins/index.server.js', {
  discoverPlugins: fn(),
  enablePersistedPlugins: fn().mockResolvedValue(undefined),
});
await mockModule('#/core/themes/index.server.js', { discoverThemes: fn() });

describe('bootstrap.server', () => {
  /** The bootstrap module the current test runs against. */
  let bootstrapModule;
  let registerBuiltins;
  let __resetBootstrap;
  let registerPayment;
  let registerShipping;
  let registerTax;
  let registerSearch;
  let registerAddressValidation;
  let discoverThemes;
  let registerPaymentEventHandlers;
  let registerAuditSubscribers;
  let registerBackInStockSubscribers;
  let registerLoyaltySubscribers;
  let setOnCustomerRegistered;
  let savedEnv;

  beforeEach(async () => {
    savedEnv = {
      KLARNA_API_KEY: process.env.KLARNA_API_KEY,
      TAXJAR_API_KEY: process.env.TAXJAR_API_KEY,
      CARRIER_API_KEY: process.env.CARRIER_API_KEY,
      NODE_ENV: process.env.NODE_ENV,
    };
    delete process.env.KLARNA_API_KEY;
    delete process.env.TAXJAR_API_KEY;
    delete process.env.CARRIER_API_KEY;

    sideEffectImports.eventsJobLoaded.mockClear();

    // A fresh bootstrap module, so each test starts unregistered.
    const bootstrap = await importFresh('#/core/bootstrap/index.server.js');
    bootstrapModule = bootstrap;
    const payments = await import('#/core/payments/index.server.js');
    const shipping = await import('#/core/shipping/index.server.js');
    const tax = await import('#/core/tax/index.server.js');
    const search = await import('#/core/search/index.server.js');
    const themes = await import('#/core/themes/index.server.js');
    const orders = await import('#/core/orders/index.server.js');
    const audit = await import('#/core/audit/index.server.js');
    const backInStock = await import('#/core/back-in-stock/index.server.js');
    const loyalty = await import('#/core/loyalty/index.server.js');

    registerBuiltins = bootstrap.registerBuiltins;
    __resetBootstrap = bootstrap.__resetBootstrap;
    registerPayment = payments.registerProvider;
    registerShipping = shipping.registerProvider;
    registerTax = tax.registerProvider;
    registerSearch = search.registerProvider;
    discoverThemes = themes.discoverThemes;
    registerPaymentEventHandlers = orders.registerPaymentEventHandlers;
    registerAuditSubscribers = audit.registerAuditSubscribers;
    registerBackInStockSubscribers = backInStock.registerBackInStockSubscribers;
    registerLoyaltySubscribers = loyalty.registerLoyaltySubscribers;

    const customerAuth = await import('#/libs/auth/customer/index.server.js');
    setOnCustomerRegistered = customerAuth.setOnCustomerRegistered;

    const addressValidation =
      await import('#/core/address-validation/index.server.js');
    registerAddressValidation = addressValidation.registerProvider;
  });

  afterEach(() => {
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  it('registers all built-in providers and event handlers on first call', () => {
    registerBuiltins();

    expectCalledWith(registerPayment, 'stripe', match.any(Object));
    expectCalledWith(registerPayment, 'stripe_element', match.any(Object));
    expectCalledWith(registerPayment, 'paypal', match.any(Object));
    expectCalledWith(registerPayment, 'manual', match.any(Object));
    expectNotCalledWith(registerPayment, 'klarna', match.any(Object));
    expectCalledWith(registerShipping, 'flat_rate', match.any(Object));
    expectCalledWith(registerShipping, 'pickup', match.any(Object));
    expectNotCalledWith(registerShipping, 'carrier', match.any(Object));
    expectCalledWith(registerTax, 'simple_percent', match.any(Object));
    expectCalledWith(registerTax, 'automatic', match.any(Object));
    expectNotCalledWith(registerTax, 'taxjar', match.any(Object));
    expectCalledWith(registerSearch, 'db', match.any(Object));
    expectCalledWith(registerAddressValidation, 'noop', match.any(Object));
    expect(discoverThemes).toHaveBeenCalledTimes(1);
    expect(registerPaymentEventHandlers).toHaveBeenCalledTimes(1);
    expect(registerAuditSubscribers).toHaveBeenCalledTimes(1);
    expect(registerBackInStockSubscribers).toHaveBeenCalledTimes(1);
    expect(registerLoyaltySubscribers).toHaveBeenCalledTimes(1);
    expectCalledWith(setOnCustomerRegistered, match.any(Function));
  });

  it('loads the domain event queue job during bootstrap module import', () => {
    expect(sideEffectImports.eventsJobLoaded).toHaveBeenCalledTimes(1);
  });

  it('registers stub providers when env keys are set', () => {
    process.env.KLARNA_API_KEY = 'test-klarna';
    process.env.TAXJAR_API_KEY = 'test-taxjar';
    process.env.CARRIER_API_KEY = 'test-carrier';

    registerBuiltins();

    expectCalledWith(registerPayment, 'klarna', match.any(Object));
    expectCalledWith(registerShipping, 'carrier', match.any(Object));
    expectCalledWith(registerTax, 'taxjar', match.any(Object));
  });

  it('offers no simulated payment providers in production', () => {
    process.env.NODE_ENV = 'production';
    process.env.KLARNA_API_KEY = 'test-klarna';

    registerBuiltins();

    expectCalledWith(registerPayment, 'stripe', match.any(Object));
    expectNotCalledWith(registerPayment, 'paypal', match.any(Object));
    expectNotCalledWith(registerPayment, 'klarna', match.any(Object));
  });

  it('registers PayPal in production when it is configured', () => {
    process.env.NODE_ENV = 'production';
    mockIsPaypalConfigured.mockReturnValueOnce(true);

    registerBuiltins();

    expectCalledWith(registerPayment, 'paypal', match.any(Object));
  });

  it('is idempotent — second call is a no-op', () => {
    registerBuiltins();
    registerBuiltins();

    expect(registerPayment).toHaveBeenCalledTimes(4);
    expect(registerPaymentEventHandlers).toHaveBeenCalledTimes(1);
  });

  it('re-registers after __resetBootstrap', () => {
    registerBuiltins();
    __resetBootstrap();
    registerBuiltins();

    expect(registerPayment).toHaveBeenCalledTimes(8);
    expect(registerPaymentEventHandlers).toHaveBeenCalledTimes(2);
  });

  it('whenReady runs initializeAsync once and shares the promise', async () => {
    const bootstrap = bootstrapModule;
    const plugins = await import('#/core/plugins/index.server.js');

    const first = bootstrap.whenReady();
    const second = bootstrap.whenReady();
    expect(first).toBe(second);
    await first;
    expect(plugins.enablePersistedPlugins).toHaveBeenCalledTimes(1);
  });

  it('whenReady waits for theme and plugin discovery before enabling plugins', async () => {
    const bootstrap = bootstrapModule;
    const plugins = await import('#/core/plugins/index.server.js');
    const themes = await import('#/core/themes/index.server.js');
    /** @type {string[]} */
    const calls = [];
    themes.discoverThemes.mockImplementation(async () => {
      await Promise.resolve();
      calls.push('themes');
    });
    plugins.discoverPlugins.mockImplementation(async () => {
      calls.push('plugins');
    });
    plugins.enablePersistedPlugins.mockImplementation(async () => {
      calls.push('enable');
    });

    bootstrap.registerBuiltins();
    await bootstrap.whenReady();

    expect(calls).toEqual(['themes', 'plugins', 'enable']);
  });

  it('whenReady rejects when discovery fails', async () => {
    const bootstrap = bootstrapModule;
    const plugins = await import('#/core/plugins/index.server.js');
    plugins.discoverPlugins.mockRejectedValueOnce(
      new Error('Duplicate plugin slug "dup"')
    );

    bootstrap.registerBuiltins();

    await expect(bootstrap.whenReady()).rejects.toThrow(
      /Duplicate plugin slug/
    );
    expect(plugins.enablePersistedPlugins).not.toHaveBeenCalled();
  });
});
