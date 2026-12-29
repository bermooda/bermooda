import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import config from '#/libs/config/index.js';
import logger from '#/utils/logger.server.js';
import db from '#/libs/db/index.server.js';
import { User } from '#/libs/db/schema/index.server.js';
import {
  registerProvider,
  setActiveProvider,
  unregisterProvider,
} from '#/libs/email/index.server.js';
import { warnAboutOpenSettings } from '#/core/bootstrap/open-settings.server.js';

import { resetDatabase } from '#/test/helpers/db.js';
import { restoreAllMocks, spyOn, stubEnv } from '#/test/helpers/mock.js';
import { insertRow } from '#/test/helpers/rows.js';

/** The warnings logged, cut to their first words. */
async function warnings() {
  const log = spyOn(logger, 'warn').mockImplementation(() => {});
  await warnAboutOpenSettings();
  return log.mock.calls.map(({ arguments: [message] }) =>
    message.split(' ').slice(0, 5).join(' ')
  );
}

const NO_MAIL_SERVER = 'email.smtp is not set in';
const NO_ADMIN = 'The shop has no admin';

beforeEach(async () => {
  restoreAllMocks();
  stubEnv('NODE_ENV', 'production');
  stubEnv('SETUP_TOKEN', '');
  config.email.smtp = undefined;
  await resetDatabase();
});

describe('warnAboutOpenSettings', () => {
  it('warns about a shop without a mail server and without an admin', async () => {
    expect(await warnings()).toEqual([NO_MAIL_SERVER, NO_ADMIN]);
  });

  it('warns about the open setup with a SETUP_TOKEN too', async () => {
    stubEnv('SETUP_TOKEN', 'a-random-token');
    expect(await warnings()).toEqual([NO_MAIL_SERVER, NO_ADMIN]);
  });

  it('is silent with a mail server and an admin', async () => {
    config.email.smtp = 'smtps://mail.test';
    await insertRow(User, {
      email: 'admin@shop.test',
      name: 'Admin',
      role: 'admin',
    });
    expect(await warnings()).toEqual([]);
  });

  it('is silent about the mail server when an email plugin is on', async () => {
    registerProvider('plugin', { send: async () => ({ success: true }) });
    setActiveProvider('plugin');
    try {
      expect(await warnings()).toEqual([NO_ADMIN]);
    } finally {
      unregisterProvider('plugin');
    }
  });

  it('does not fail without a working database', async () => {
    spyOn(db, '$count').mockRejectedValue(new Error('no such table: User'));
    expect(await warnings()).toEqual([NO_MAIL_SERVER]);
  });

  it('is silent in development', async () => {
    stubEnv('NODE_ENV', 'development');
    expect(await warnings()).toEqual([]);
  });
});
