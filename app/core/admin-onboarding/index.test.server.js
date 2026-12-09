// app/core/admin-onboarding/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

// ---------------------------------------------------------------------------
// Mock prisma — hoisted before any module under test imports it
// ---------------------------------------------------------------------------

await mockModule(
  '#/libs/prisma.server.js',
  (() => {
    const tx = {
      user: { create: fn() },
      account: { create: fn() },
      setting: { create: fn() },
    };

    const prisma = {
      user: { count: fn() },
      setting: { findUnique: fn() },
      $transaction: fn((fn) => fn(tx)),
      _tx: tx,
    };

    return { default: prisma };
  })()
);

// ---------------------------------------------------------------------------
// Mock bcryptjs so tests don't pay the real cost of hashing
// ---------------------------------------------------------------------------

await mockModule('bcryptjs', {
  default: { hash: fn(async () => 'hashed_password') },
});

const { default: bcrypt } = await import('bcryptjs');
const { default: prisma } = await import('#/libs/prisma.server.js');
const {
  isOnboardingAvailable,
  validateOnboardingInput,
  createFirstAdmin,
  resolveAdminEntryMode,
  parseOnboardingFormData,
  onboardingFormFieldsForReplay,
  mapOnboardingActionError,
} = await import('#/core/admin-onboarding/index.server.js');
const { SETTING_KEYS } = await import('#/core/settings/keys.js');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const VALID_INPUT = {
  name: 'Alice Admin',
  email: 'alice@example.com',
  password: 'supersecret12',
  confirmPassword: 'supersecret12',
};

function makeUser(overrides = {}) {
  return {
    id: 'user_1',
    email: 'alice@example.com',
    name: 'Alice Admin',
    emailVerified: true,
    role: 'admin',
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
    ...overrides,
  };
}

beforeEach(() => {
  clearAllMocks();
  prisma.$transaction.mockImplementation((fn) => fn(prisma._tx));
  prisma._tx.user.create.mockResolvedValue(makeUser());
  prisma._tx.setting.create.mockResolvedValue({});
});

// ---------------------------------------------------------------------------
// isOnboardingAvailable
// ---------------------------------------------------------------------------

describe('isOnboardingAvailable', () => {
  it('returns true when no setup flag and no admin users exist', async () => {
    prisma.setting.findUnique.mockResolvedValue(null);
    prisma.user.count.mockResolvedValue(0);

    expect(await isOnboardingAvailable()).toBe(true);
  });

  it('returns false when the setup-complete flag is set', async () => {
    prisma.setting.findUnique.mockResolvedValue({
      key: SETTING_KEYS.ADMIN_SETUP_COMPLETE,
      value: 'true',
    });

    expect(await isOnboardingAvailable()).toBe(false);
    expect(prisma.user.count).not.toHaveBeenCalled();
  });

  it('returns false when an admin user already exists', async () => {
    prisma.setting.findUnique.mockResolvedValue(null);
    prisma.user.count.mockResolvedValue(1);

    expect(await isOnboardingAvailable()).toBe(false);
  });

  it('checks user count with role filter of admin', async () => {
    prisma.setting.findUnique.mockResolvedValue(null);
    prisma.user.count.mockResolvedValue(0);

    await isOnboardingAvailable();

    expect(prisma.user.count).toHaveBeenCalledWith({
      where: { role: 'admin' },
    });
  });
});

// ---------------------------------------------------------------------------
// validateOnboardingInput
// ---------------------------------------------------------------------------

describe('validateOnboardingInput', () => {
  it('returns null for fully valid input', () => {
    expect(validateOnboardingInput(VALID_INPUT)).toBeNull();
  });

  it('accepts uppercase email and a 12-character password at the exact minimum', () => {
    expect(
      validateOnboardingInput({
        ...VALID_INPUT,
        email: 'Alice@Example.COM',
        password: '123456789012',
        confirmPassword: '123456789012',
      })
    ).toBeNull();
  });

  it('returns name error when name is missing', () => {
    const errors = validateOnboardingInput({ ...VALID_INPUT, name: '' });
    expect(errors).toHaveProperty('name');
    expect(errors.email).toBeUndefined();
  });

  it('returns name error when name is only whitespace', () => {
    const errors = validateOnboardingInput({ ...VALID_INPUT, name: '   ' });
    expect(errors).toHaveProperty('name');
  });

  it('returns email error when email is missing', () => {
    const errors = validateOnboardingInput({ ...VALID_INPUT, email: '' });
    expect(errors).toHaveProperty('email');
  });

  it('returns email error when email shape is invalid', () => {
    const errors = validateOnboardingInput({
      ...VALID_INPUT,
      email: 'not-an-email',
    });
    expect(errors).toHaveProperty('email');
  });

  it('returns password error when password is missing', () => {
    const errors = validateOnboardingInput({
      ...VALID_INPUT,
      password: '',
      confirmPassword: '',
    });
    expect(errors).toHaveProperty('password');
  });

  it('returns password error when password is shorter than 12 characters', () => {
    const errors = validateOnboardingInput({
      ...VALID_INPUT,
      password: 'short1',
      confirmPassword: 'short1',
    });
    expect(errors).toHaveProperty('password');
    expect(errors.password).toMatch(/12/);
  });

  it('returns confirmPassword error when confirmation is missing', () => {
    const errors = validateOnboardingInput({
      ...VALID_INPUT,
      confirmPassword: '',
    });
    expect(errors).toHaveProperty('confirmPassword');
  });

  it('returns confirmPassword error when passwords do not match', () => {
    const errors = validateOnboardingInput({
      ...VALID_INPUT,
      confirmPassword: 'different_password',
    });
    expect(errors).toHaveProperty('confirmPassword');
    expect(errors.confirmPassword).toMatch(/match/i);
  });

  it('can return multiple field errors at once', () => {
    const errors = validateOnboardingInput({
      name: '',
      email: 'bad',
      password: 'short',
      confirmPassword: '',
    });
    expect(errors).toHaveProperty('name');
    expect(errors).toHaveProperty('email');
    expect(errors).toHaveProperty('password');
    expect(errors).toHaveProperty('confirmPassword');
  });
});

// ---------------------------------------------------------------------------
// createFirstAdmin
// ---------------------------------------------------------------------------

describe('createFirstAdmin', () => {
  function setAvailable(flag = null, count = 0) {
    prisma.setting.findUnique.mockResolvedValue(flag);
    prisma.user.count.mockResolvedValue(count);
  }

  it('creates user and account, marks setup complete, returns user', async () => {
    setAvailable();
    const user = makeUser();
    prisma._tx.user.create.mockResolvedValue(user);

    const result = await createFirstAdmin(VALID_INPUT);

    expect(result).toEqual(user);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);

    expectCalledWith(prisma._tx.user.create, {
      data: match.objectContaining({
        email: 'alice@example.com',
        name: 'Alice Admin',
        emailVerified: true,
        role: 'admin',
      }),
    });

    // better-auth >= 1.7 signs in only when accountId is the user's id.
    expectCalledWith(prisma._tx.account.create, {
      data: {
        userId: 'user_1',
        accountId: 'user_1',
        providerId: 'credential',
        password: 'hashed_password',
      },
    });

    expectCalledWith(prisma._tx.setting.create, {
      data: match.objectContaining({
        key: SETTING_KEYS.ADMIN_SETUP_COMPLETE,
      }),
    });
  });

  it('normalizes email to lowercase before saving', async () => {
    setAvailable();

    await createFirstAdmin({ ...VALID_INPUT, email: 'ALICE@EXAMPLE.COM' });

    const call = prisma._tx.user.create.mock.calls[0].arguments[0];
    expect(call.data.email).toBe('alice@example.com');
  });

  it('hashes the password with bcrypt cost 12', async () => {
    setAvailable();

    await createFirstAdmin(VALID_INPUT);

    expect(bcrypt.hash).toHaveBeenCalledWith(VALID_INPUT.password, 12);
  });

  it('throws ONBOARDING_UNAVAILABLE when setup flag is already set', async () => {
    setAvailable({
      key: SETTING_KEYS.ADMIN_SETUP_COMPLETE,
      value: 'true',
    });

    await expect(createFirstAdmin(VALID_INPUT)).rejects.toMatchObject({
      code: 'ONBOARDING_UNAVAILABLE',
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('throws ONBOARDING_UNAVAILABLE when an admin already exists', async () => {
    setAvailable(null, 1);

    await expect(createFirstAdmin(VALID_INPUT)).rejects.toMatchObject({
      code: 'ONBOARDING_UNAVAILABLE',
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('throws VALIDATION_ERROR with field errors when input is invalid', async () => {
    setAvailable();

    const invalidInput = {
      name: '',
      email: 'bad-email',
      password: 'short',
      confirmPassword: 'different',
    };

    const err = await createFirstAdmin(invalidInput).catch((e) => e);

    expect(err.code).toBe('VALIDATION_ERROR');
    expect(err.errors).toHaveProperty('name');
    expect(err.errors).toHaveProperty('email');
    expect(err.errors).toHaveProperty('password');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('re-checks availability on every call', async () => {
    // First call: available → succeeds
    setAvailable();
    await createFirstAdmin(VALID_INPUT);
    expect(prisma.setting.findUnique).toHaveBeenCalledTimes(1);

    clearAllMocks();
    prisma.$transaction.mockImplementation((fn) => fn(prisma._tx));
    prisma._tx.user.create.mockResolvedValue(makeUser());
    prisma._tx.setting.create.mockResolvedValue({});

    // Second call: now unavailable → throws
    setAvailable({
      key: SETTING_KEYS.ADMIN_SETUP_COMPLETE,
      value: 'true',
    });
    await expect(createFirstAdmin(VALID_INPUT)).rejects.toMatchObject({
      code: 'ONBOARDING_UNAVAILABLE',
    });
    expect(prisma.setting.findUnique).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// resolveAdminEntryMode
// ---------------------------------------------------------------------------

describe('resolveAdminEntryMode', () => {
  it('returns onboarding when setup is available', async () => {
    prisma.setting.findUnique.mockResolvedValue(null);
    prisma.user.count.mockResolvedValue(0);

    expect(await resolveAdminEntryMode()).toBe('onboarding');
  });

  it('returns login when setup is complete', async () => {
    prisma.setting.findUnique.mockResolvedValue({
      key: SETTING_KEYS.ADMIN_SETUP_COMPLETE,
      value: 'true',
    });

    expect(await resolveAdminEntryMode()).toBe('login');
  });
});

// ---------------------------------------------------------------------------
// parseOnboardingFormData
// ---------------------------------------------------------------------------

describe('parseOnboardingFormData', () => {
  it('reads onboarding fields from FormData', () => {
    const formData = new FormData();
    formData.set('_intent', 'onboard');
    formData.set('name', 'Alice');
    formData.set('email', 'alice@example.com');
    formData.set('password', 'secret');
    formData.set('confirmPassword', 'secret');

    expect(parseOnboardingFormData(formData)).toEqual({
      intent: 'onboard',
      name: 'Alice',
      email: 'alice@example.com',
      password: 'secret',
      confirmPassword: 'secret',
    });
  });
});

// ---------------------------------------------------------------------------
// onboardingFormFieldsForReplay
// ---------------------------------------------------------------------------

describe('onboardingFormFieldsForReplay', () => {
  it('returns only non-sensitive fields', () => {
    expect(
      onboardingFormFieldsForReplay({
        name: 'Alice',
        email: 'alice@example.com',
      })
    ).toEqual({
      name: 'Alice',
      email: 'alice@example.com',
    });
  });
});

// ---------------------------------------------------------------------------
// mapOnboardingActionError
// ---------------------------------------------------------------------------

describe('mapOnboardingActionError', () => {
  it('maps ONBOARDING_UNAVAILABLE to 409', () => {
    const error = Object.assign(new Error('unavailable'), {
      code: 'ONBOARDING_UNAVAILABLE',
    });

    expect(
      mapOnboardingActionError(error, { name: 'Alice', email: 'a@b.com' })
    ).toEqual({
      status: 409,
      body: { error: 'Setup is already complete. Please sign in.' },
    });
  });

  it('maps VALIDATION_ERROR to 422 with replay fields', () => {
    const error = Object.assign(new Error('invalid'), {
      code: 'VALIDATION_ERROR',
      errors: { name: 'Name is required.' },
    });

    expect(
      mapOnboardingActionError(error, { name: '', email: 'a@b.com' })
    ).toEqual({
      status: 422,
      body: {
        fieldErrors: { name: 'Name is required.' },
        fields: { name: '', email: 'a@b.com' },
      },
    });
  });

  it('returns null for unexpected errors', () => {
    expect(
      mapOnboardingActionError(new Error('boom'), {
        name: 'Alice',
        email: 'a@b.com',
      })
    ).toBeNull();
  });
});
