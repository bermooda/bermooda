// app/core/bootstrap/open-settings.server.js
// Startup warnings that need the database or the enabled plugins. The other
// settings are checked before anything loads (`#/libs/config/check.server.js`).

import config from '#/libs/config/index.js';
import logger from '#/utils/logger.server.js';
import { getActiveProviderId } from '#/libs/email/index.server.js';
import { isOnboardingAvailable } from '#/core/admin-onboarding/index.server.js';

/**
 * Warn about a setup anyone can finish and about email without a mail server.
 * Call it once `whenReady()` has enabled the plugins.
 *
 * @returns {Promise<void>}
 */
export async function warnAboutOpenSettings() {
  if (['development', 'test'].includes(process.env.NODE_ENV)) return;

  if (getActiveProviderId() === 'nodemailer' && !config.email.smtp) {
    logger.warn(
      'email.smtp is not set in bermooda.config.js and no email plugin is on, so emails go to a mail server on this machine (localhost:587).'
    );
  }

  try {
    // SETUP_TOKEN guards the setup API only, not the form on /admin.
    if (await isOnboardingAvailable()) {
      logger.warn(
        'The shop has no admin yet, and /admin lets its first visitor create one. Create yours now, before the shop is public.'
      );
    }
  } catch {
    // Without a working database the bootstrap has already logged why.
  }
}
