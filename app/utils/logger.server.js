import pino from 'pino';

const CREDENTIAL_KEYS = [
  'password',
  'token',
  'secret',
  'apiKey',
  'authorization',
  'cookie',
  'set-cookie',
  'pass',
  'newPassword',
  'confirmPassword',
  'accessToken',
  'refreshToken',
  'idToken',
  'botToken',
  'cartToken',
  'guestToken',
  'clientSecret',
  'accessKey',
  'secretKey',
  'secretAccessKey',
  'rawKey',
  'x-setup-token',
  'x-health-token',
];

/**
 * Credential-shaped keys are censored at the top level of a log object and one
 * level down (for example `{ headers }` or `{ body }`).
 */
export const LOG_REDACT_PATHS = CREDENTIAL_KEYS.flatMap((key) => [
  `["${key}"]`,
  `*["${key}"]`,
]);

/**
 * Creates and configures a pino logger instance
 *
 * @param {pino.DestinationStream} [destination] - Output stream (tests); ignored in development, which pretty-prints
 * @returns {pino.Logger} Configured logger instance
 */
export function createLogger(destination) {
  const isDevelopment = process.env.NODE_ENV === 'development';
  const isProduction = process.env.NODE_ENV === 'production';

  // pino throws on a level it does not know; the startup check reports it.
  const level = process.env.LOG_LEVEL ?? '';
  const isKnownLevel =
    level === 'silent' || Object.hasOwn(pino.levels.values, level);

  const baseConfig = {
    level: isKnownLevel ? level : isDevelopment ? 'debug' : 'info',
    name: process.env.APP_HANDLE || 'bermooda',
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: { paths: LOG_REDACT_PATHS, censor: '[REDACTED]' },
  };

  if (isDevelopment) {
    // In development, use pretty printing for better readability
    return pino({
      ...baseConfig,
      transport: {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'HH:MM:ss Z',
          ignore: 'pid,hostname',
        },
      },
    });
  }

  if (isProduction) {
    // In production, use structured JSON logging
    return pino(
      {
        ...baseConfig,
        formatters: {
          level: (label) => {
            return { level: label };
          },
        },
      },
      destination
    );
  }

  // Default configuration for other environments. A test process reports to the
  // runner on stdout, and pino writes past `process.stdout`: a line could land
  // in the middle of a long failure report, and the runner then waits forever.
  if (process.env.NODE_TEST_CONTEXT) destination ??= pino.destination(2);
  return pino(baseConfig, destination);
}

/**
 * Configured logger instance
 */
const logger = createLogger();

export default logger;
