// app/core/admin-onboarding/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { Setting, User } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertRow } from '#/test/helpers/rows.js';

// ---------------------------------------------------------------------------
// Mock bcryptjs so tests don't pay the real cost of hashing
// ---------------------------------------------------------------------------

await mockModule('bcryptjs', {
  default: { hash: fn(async () => 'hashed_password') },
});

const { default: bcrypt } = await import('bcryptjs');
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

function markSetupComplete() {
  return insertRow(Setting, {
    key: SETTING_KEYS.ADMIN_SETUP_COMPLETE,
    value: 'true',
  });
}

/** @param {'admin' | 'staff'} role */
function insertUser(role) {
  return insertRow(User, { email: `${role}@example.com`, role });
}

beforeEach(async () => {
  await resetDatabase();
  clearAllMocks();
});

// ---------------------------------------------------------------------------
// isOnboardingAvailable
// ---------------------------------------------------------------------------

describe('isOnboardingAvailable', () => {
  it('returns true when no setup flag and no admin users exist', async () => {
    await insertUser('staff');

    expect(await isOnboardingAvailable()).toBe(true);
  });

  it('returns false when the setup-complete flag is set', async () => {
    await markSetupComplete();

    expect(await isOnboardingAvailable()).toBe(false);
  });

  it('returns false when an admin user already exists', async () => {
    await insertUser('admin');

    expect(await isOnboardingAvailable()).toBe(false);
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
  it('creates user and account, marks setup complete, returns user', async () => {
    const user = await createFirstAdmin(VALID_INPUT);

    expect(user).toMatchObject({
      email: 'alice@example.com',
      name: 'Alice Admin',
      emailVerified: true,
      role: 'admin',
    });
    // better-auth >= 1.7 signs in only when accountId is the user's id.
    expect(await db.query.account.findMany()).toMatchObject([
      {
        userId: user.id,
        accountId: user.id,
        providerId: 'credential',
        password: 'hashed_password',
      },
    ]);
    expect(
      await db.query.setting.findFirst({
        where: { key: SETTING_KEYS.ADMIN_SETUP_COMPLETE },
      })
    ).toMatchObject({ value: 'true' });
  });

  it('normalizes email to lowercase before saving', async () => {
    const user = await createFirstAdmin({
      ...VALID_INPUT,
      email: 'ALICE@EXAMPLE.COM',
    });

    expect(user.email).toBe('alice@example.com');
  });

  it('hashes the password with bcrypt cost 12', async () => {
    await createFirstAdmin(VALID_INPUT);

    expect(bcrypt.hash).toHaveBeenCalledWith(VALID_INPUT.password, 12);
  });

  it('throws ONBOARDING_UNAVAILABLE when setup flag is already set', async () => {
    await markSetupComplete();

    await expect(createFirstAdmin(VALID_INPUT)).rejects.toMatchObject({
      code: 'ONBOARDING_UNAVAILABLE',
    });
    expect(await db.$count(User)).toBe(0);
  });

  it('throws ONBOARDING_UNAVAILABLE when an admin already exists', async () => {
    await insertUser('admin');

    await expect(createFirstAdmin(VALID_INPUT)).rejects.toMatchObject({
      code: 'ONBOARDING_UNAVAILABLE',
    });
    expect(await db.$count(User)).toBe(1);
  });

  it('throws VALIDATION_ERROR with field errors when input is invalid', async () => {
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
    expect(await db.$count(User)).toBe(0);
  });

  it('can only run once', async () => {
    await createFirstAdmin(VALID_INPUT);

    await expect(
      createFirstAdmin({ ...VALID_INPUT, email: 'bob@example.com' })
    ).rejects.toMatchObject({
      code: 'ONBOARDING_UNAVAILABLE',
    });
    expect(await db.$count(User)).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// resolveAdminEntryMode
// ---------------------------------------------------------------------------

describe('resolveAdminEntryMode', () => {
  it('returns onboarding when setup is available', async () => {
    expect(await resolveAdminEntryMode()).toBe('onboarding');
  });

  it('returns login when setup is complete', async () => {
    await markSetupComplete();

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
