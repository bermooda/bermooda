import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sideEffectImports = vi.hoisted(() => ({
  eventsJobLoaded: vi.fn(),
}));

vi.mock('#/core/events/index.server.js', () => ({ on: vi.fn() }));
vi.mock('#/libs/auth/customer/index.server.js', () => ({
  setOnCustomerRegistered: vi.fn(),
}));
vi.mock('#/core/orders/index.server.js', () => ({
  registerPaymentEventHandlers: vi.fn(),
}));
vi.mock('#/core/payments/index.server.js', () => ({
  registerProvider: vi.fn(),
}));
vi.mock('#/core/address-validation/index.server.js', () => ({
  registerProvider: vi.fn(),
  noopProvider: { name: 'No-op' },
}));
vi.mock('#/core/payments/manual/index.server.js', () => ({
  manualProvider: { name: 'Manual' },
}));
vi.mock('#/core/payments/paypal/index.server.js', () => ({
  paypalProvider: { name: 'PayPal' },
}));
vi.mock('#/core/payments/stripe.server.js', () => ({
  stripeProvider: { name: 'Stripe' },
  stripeElementProvider: { name: 'Card on site' },
}));
vi.mock('#/core/payments/klarna.server.js', () => ({
  klarnaProvider: { name: 'Klarna' },
}));
vi.mock('#/core/webhooks/index.server.js', () => ({
  registerWebhookSubscribers: vi.fn(),
}));
vi.mock('#/core/audit/index.server.js', () => ({
  registerAuditSubscribers: vi.fn(),
}));
vi.mock('#/core/back-in-stock/index.server.js', () => ({
  registerBackInStockSubscribers: vi.fn(),
}));
vi.mock('#/core/loyalty/index.server.js', () => ({
  registerLoyaltySubscribers: vi.fn(),
}));
vi.mock('#/core/plugins/index.server.js', () => ({
  discoverPlugins: vi.fn(),
  enablePersistedPlugins: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('#/core/rbac/index.server.js', () => ({
  seedRolePermissions: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('#/core/settings/index.server.js', () => ({
  seedDefaults: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('#/core/channels/index.server.js', () => ({
  seedDefaultChannel: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('#/core/marketing/job.server.js', () => ({
  queueAbandonedCartSequence: vi.fn(),
}));
vi.mock('#/core/marketing/index.server.js', () => ({
  seedDefaultAbandonedCartSequences: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('#/emails/index.server.jsx', () => ({
  sendCampaignEmail: vi.fn(),
}));
vi.mock('#/emails/job.server.js', () => ({
  queueAbandonedCart: vi.fn(),
}));
vi.mock('#/core/shipping/index.server.js', () => ({
  registerProvider: vi.fn(),
  flatRateProvider: { name: 'Flat Rate' },
}));
vi.mock('#/core/shipping/carrier/index.server.js', () => ({
  carrierProvider: { name: 'Carrier' },
}));
vi.mock('#/core/shipping/pickup/index.server.js', () => ({
  pickupProvider: { name: 'Store Pickup' },
}));
vi.mock('#/core/tax/index.server.js', () => ({
  registerProvider: vi.fn(),
  simplePercentProvider: { name: 'Simple Percent' },
  automaticTaxProvider: { name: 'Automatic Tax' },
}));
vi.mock('#/core/tax/taxjar.server.js', () => ({
  taxJarProvider: { name: 'TaxJar' },
}));
vi.mock('#/core/search/index.server.js', () => ({
  registerProvider: vi.fn(),
  dbProvider: { name: 'Database' },
}));
vi.mock('#/core/themes/index.server.js', () => ({ discoverThemes: vi.fn() }));
vi.mock('#/utils/logger.server.js', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

describe('bootstrap.server', () => {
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
    };
    delete process.env.KLARNA_API_KEY;
    delete process.env.TAXJAR_API_KEY;
    delete process.env.CARRIER_API_KEY;

    vi.resetModules();
    sideEffectImports.eventsJobLoaded.mockClear();
    vi.doMock('#/core/events/job.server.js', () => {
      sideEffectImports.eventsJobLoaded();
      return { queueEmit: vi.fn() };
    });

    const bootstrap = await import('#/core/bootstrap/index.server.js');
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

    expect(registerPayment).toHaveBeenCalledWith('stripe', expect.any(Object));
    expect(registerPayment).toHaveBeenCalledWith(
      'stripe_element',
      expect.any(Object)
    );
    expect(registerPayment).toHaveBeenCalledWith('paypal', expect.any(Object));
    expect(registerPayment).toHaveBeenCalledWith('manual', expect.any(Object));
    expect(registerPayment).not.toHaveBeenCalledWith(
      'klarna',
      expect.any(Object)
    );
    expect(registerShipping).toHaveBeenCalledWith(
      'flat_rate',
      expect.any(Object)
    );
    expect(registerShipping).toHaveBeenCalledWith('pickup', expect.any(Object));
    expect(registerShipping).not.toHaveBeenCalledWith(
      'carrier',
      expect.any(Object)
    );
    expect(registerTax).toHaveBeenCalledWith(
      'simple_percent',
      expect.any(Object)
    );
    expect(registerTax).toHaveBeenCalledWith('automatic', expect.any(Object));
    expect(registerTax).not.toHaveBeenCalledWith('taxjar', expect.any(Object));
    expect(registerSearch).toHaveBeenCalledWith('db', expect.any(Object));
    expect(registerAddressValidation).toHaveBeenCalledWith(
      'noop',
      expect.any(Object)
    );
    expect(discoverThemes).toHaveBeenCalledOnce();
    expect(registerPaymentEventHandlers).toHaveBeenCalledOnce();
    expect(registerAuditSubscribers).toHaveBeenCalledOnce();
    expect(registerBackInStockSubscribers).toHaveBeenCalledOnce();
    expect(registerLoyaltySubscribers).toHaveBeenCalledOnce();
    expect(setOnCustomerRegistered).toHaveBeenCalledWith(expect.any(Function));
  });

  it('loads the domain event queue job during bootstrap module import', () => {
    expect(sideEffectImports.eventsJobLoaded).toHaveBeenCalledOnce();
  });

  it('registers stub providers when env keys are set', () => {
    process.env.KLARNA_API_KEY = 'test-klarna';
    process.env.TAXJAR_API_KEY = 'test-taxjar';
    process.env.CARRIER_API_KEY = 'test-carrier';

    registerBuiltins();

    expect(registerPayment).toHaveBeenCalledWith('klarna', expect.any(Object));
    expect(registerShipping).toHaveBeenCalledWith(
      'carrier',
      expect.any(Object)
    );
    expect(registerTax).toHaveBeenCalledWith('taxjar', expect.any(Object));
  });

  it('is idempotent — second call is a no-op', () => {
    registerBuiltins();
    registerBuiltins();

    expect(registerPayment).toHaveBeenCalledTimes(4);
    expect(registerPaymentEventHandlers).toHaveBeenCalledOnce();
  });

  it('re-registers after __resetBootstrap', () => {
    registerBuiltins();
    __resetBootstrap();
    registerBuiltins();

    expect(registerPayment).toHaveBeenCalledTimes(8);
    expect(registerPaymentEventHandlers).toHaveBeenCalledTimes(2);
  });

  it('whenReady runs initializeAsync once and shares the promise', async () => {
    const bootstrap = await import('#/core/bootstrap/index.server.js');
    const plugins = await import('#/core/plugins/index.server.js');

    const first = bootstrap.whenReady();
    const second = bootstrap.whenReady();
    expect(first).toBe(second);
    await first;
    expect(plugins.enablePersistedPlugins).toHaveBeenCalledOnce();
  });

  it('whenReady waits for theme and plugin discovery before enabling plugins', async () => {
    const bootstrap = await import('#/core/bootstrap/index.server.js');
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
    const bootstrap = await import('#/core/bootstrap/index.server.js');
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
