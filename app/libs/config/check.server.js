// app/libs/config/check.server.js
// Checks the settings when server.js starts: logs every problem at once and, in
// production, exits when one makes the shop unsafe or unable to work.
// Development and tests run on defaults and example values and are not checked.

import rootConfig from '#bermooda.config';

import { checkSettings } from '#/libs/config/environment.server.js';
import logger from '#/utils/logger.server.js';

const nodeEnv = process.env.NODE_ENV;

if (nodeEnv !== 'development' && nodeEnv !== 'test') {
  const isProduction = nodeEnv === 'production';
  if (!isProduction) {
    logger.warn(
      'NODE_ENV is not "production": a shop that takes orders needs it (`npm start` sets it). Problems below would stop it then.'
    );
  }

  let stops = 0;
  for (const { level, name, message } of checkSettings(
    process.env,
    rootConfig
  )) {
    if (level === 'stop' && isProduction) {
      stops += 1;
      logger.error(`${name} ${message}`);
    } else {
      logger.warn(`${name} ${message}`);
    }
  }
  if (stops > 0) {
    logger.error(
      `bermooda did not start: fix the ${stops === 1 ? 'error' : `${stops} errors`} above. docs/configuration.md describes every setting.`
    );
    process.exit(1);
  }
}
