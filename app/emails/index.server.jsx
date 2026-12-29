import config, { PLATFORM_NAME } from '#/libs/config/index.js';
import logger from '#/utils/logger.server.js';
import { sendEmail } from '#/libs/email/index.server.js';
import {
  get as settingsGet,
  SETTING_KEYS,
} from '#/core/settings/index.server.js';
import { emailT } from '#/emails/i18n.server.js';
import { resolveAuthEmailLocale } from '#/emails/locale.server.js';
import { renderEmail } from '#/emails/render.server.js';
import AbandonedCartEmail from '#/emails/shop/abandoned-cart.jsx';
import BackInStockEmail from '#/emails/shop/back-in-stock.jsx';
import CustomerWelcomeEmail from '#/emails/shop/customer-welcome.jsx';
import ExportReadyEmail from '#/emails/shop/export-ready.jsx';
import OrderConfirmationEmail from '#/emails/shop/order-confirmation.jsx';
import OrderDeliveredEmail from '#/emails/shop/order-delivered.jsx';
import OrderRefundedEmail from '#/emails/shop/order-refunded.jsx';
import OrderShippedEmail from '#/emails/shop/order-shipped.jsx';
import PasswordResetAdminEmail from '#/emails/shop/password-reset-admin.jsx';
import PasswordResetCustomerEmail from '#/emails/shop/password-reset-customer.jsx';
import ReturnReceivedEmail from '#/emails/shop/return-received.jsx';
import StaffInviteEmail from '#/emails/shop/staff-invite.jsx';
import ResetPasswordTemplate from '#/emails/templates/reset-password.server.jsx';
import TwoFactorOtpTemplate from '#/emails/templates/two-factor-otp.server.jsx';
import VerifyEmailTemplate from '#/emails/templates/verify-email.server.jsx';
import WelcomeEmail from '#/emails/templates/welcome.server.jsx';

/**
 * Merchant shop brand for shop-facing email chrome. Falls back to the platform name.
 *
 * @returns {Promise<string>}
 */
async function resolveShopBrandName() {
  const name = await settingsGet(SETTING_KEYS.SHOP_NAME);
  if (typeof name === 'string' && name.trim()) return name.trim();
  return PLATFORM_NAME;
}

/**
 * Renders an email template (when given) and sends it via the active provider.
 *
 * @param {Object} options
 * @param {string} options.to
 * @param {string} options.subject
 * @param {import('remix/component').Component<any>} [options.template]
 * @param {Record<string, unknown>} [options.props] props of `template`
 * @param {string} [options.html] ready-made HTML, instead of a template
 * @param {string} [options.text]
 * @param {string} [options.logMessage]
 * @returns {Promise<{ success: true, data: import('#/libs/email-types.server.js').EmailSendResult }>}
 */
async function deliver({
  to,
  subject,
  template,
  props = {},
  html,
  text,
  logMessage,
}) {
  const renderedHtml =
    html ?? (template ? await renderEmail(template, props) : null);
  if (!renderedHtml) {
    throw new Error('Email requires either a template or html content');
  }

  /** @type {import('#/libs/email-types.server.js').EmailMessage} */
  const message = {
    from: config.email.fromNoReply,
    to,
    subject,
    html: renderedHtml,
  };
  if (text) message.text = text;

  const data = await sendEmail(message);

  if (logMessage) {
    logger.info({ to, subject }, logMessage);
  }

  return { success: true, data };
}

/**
 * Sends a welcome email to a newly registered user
 *
 * @param {Object} options - Email sending options
 * @param {string} options.email - Recipient email address
 * @param {string} options.name - Recipient's name
 * @param {string} [options.locale]
 * @returns {Promise<{ success: true, data: unknown }>}
 */
export async function sendWelcomeEmail({ email, name, locale }) {
  try {
    const resolvedLocale =
      locale ??
      (await resolveAuthEmailLocale({
        email,
        preferCustomerLocale: true,
      }));
    const t = emailT(resolvedLocale);
    return await deliver({
      to: email,
      subject: t('authWelcome.subject', { platformName: PLATFORM_NAME }),
      template: WelcomeEmail,
      props: {
        locale: resolvedLocale,
        name,
        getStartedUrl: `${config.baseUrl}${config.auth.customerCallbackUrl}`,
      },
      logMessage: 'Welcome email sent successfully',
    });
  } catch (error) {
    logger.error(error, 'Failed to send welcome email');
    throw error;
  }
}

/**
 * Sends a verification email to a newly registered user
 *
 * @param {Object} options - Email sending options
 * @param {string} options.email - Recipient email address
 * @param {string} options.name - Recipient's name
 * @param {string} options.verificationUrl - The URL for email verification
 * @param {string} [options.locale]
 * @returns {Promise<{ success: true, data: unknown }>}
 */
export async function sendVerificationEmail({
  email,
  name,
  verificationUrl,
  locale,
}) {
  try {
    const resolvedLocale =
      locale ??
      (await resolveAuthEmailLocale({
        email,
        preferCustomerLocale: true,
      }));
    const t = emailT(resolvedLocale);
    return await deliver({
      to: email,
      subject: t('authVerify.subject'),
      template: VerifyEmailTemplate,
      props: { locale: resolvedLocale, name, verificationUrl },
      logMessage: 'Verification email sent successfully',
    });
  } catch (error) {
    logger.error(error, 'Failed to send verification email');
    throw error;
  }
}

/**
 * Sends a password reset email to a user
 *
 * @param {Object} options - Email sending options
 * @param {string} options.email - Recipient email address
 * @param {string} options.name - Recipient's name
 * @param {string} options.resetUrl - The URL for password reset
 * @param {string} [options.locale]
 * @returns {Promise<{ success: true, data: unknown }>}
 */
export async function sendPasswordResetEmail({
  email,
  name,
  resetUrl,
  locale,
}) {
  try {
    const resolvedLocale =
      locale ??
      (await resolveAuthEmailLocale({
        email,
        preferCustomerLocale: true,
      }));
    const t = emailT(resolvedLocale);
    return await deliver({
      to: email,
      subject: t('authResetPassword.subject'),
      template: ResetPasswordTemplate,
      props: { locale: resolvedLocale, name, resetUrl },
      logMessage: 'Password reset email sent successfully',
    });
  } catch (error) {
    logger.error(error, 'Failed to send password reset email');
    throw error;
  }
}

/**
 * Sends a two-factor authentication OTP code email
 *
 * @param {Object} options - Email sending options
 * @param {string} options.email - Recipient email address
 * @param {string} options.name - Recipient's name
 * @param {string} options.otp - The 6-digit OTP code
 * @param {string} [options.locale]
 * @returns {Promise<{ success: true, data: unknown }>}
 */
export async function sendTwoFactorOtpEmail({ email, name, otp, locale }) {
  try {
    const firstName = name.split(' ')[0];
    const resolvedLocale =
      locale ??
      (await resolveAuthEmailLocale({
        email,
        preferCustomerLocale: false,
      }));
    const t = emailT(resolvedLocale);

    return await deliver({
      to: email,
      subject: t('authTwoFactor.subject'),
      template: TwoFactorOtpTemplate,
      props: { locale: resolvedLocale, name: firstName, otp },
      logMessage: 'Two-factor OTP email sent successfully',
    });
  } catch (error) {
    logger.error(error, 'Failed to send two-factor OTP email');
    throw error;
  }
}

// ─── Shop emails ──────────────────────────────────────────────────────────────

/**
 * @param {Object} options
 * @param {string} options.email
 * @param {string} [options.locale]
 * @returns {Promise<{ success: true, data: unknown }>}
 */
export async function sendOrderConfirmationEmail({
  email,
  locale = 'en',
  ...props
}) {
  try {
    const brandName = await resolveShopBrandName();
    const t = emailT(locale);
    return await deliver({
      to: email,
      subject: t('orderConfirmation.subject'),
      template: OrderConfirmationEmail,
      props: { locale, brandName, ...props },
      logMessage: 'Order confirmation email sent successfully',
    });
  } catch (error) {
    logger.error(error, 'Failed to send order confirmation email');
    throw error;
  }
}

/**
 * @param {Object} options
 * @param {string} options.email
 * @param {string} [options.locale]
 * @returns {Promise<{ success: true, data: unknown }>}
 */
export async function sendOrderShippedEmail({
  email,
  locale = 'en',
  ...props
}) {
  try {
    const brandName = await resolveShopBrandName();
    const t = emailT(locale);
    return await deliver({
      to: email,
      subject: t('orderShipped.subject'),
      template: OrderShippedEmail,
      props: { locale, brandName, ...props },
      logMessage: 'Order shipped email sent successfully',
    });
  } catch (error) {
    logger.error(error, 'Failed to send order shipped email');
    throw error;
  }
}

/**
 * @param {Object} options
 * @param {string} options.email
 * @param {string} [options.locale]
 * @returns {Promise<{ success: true, data: unknown }>}
 */
export async function sendOrderDeliveredEmail({
  email,
  locale = 'en',
  ...props
}) {
  try {
    const brandName = await resolveShopBrandName();
    const t = emailT(locale);
    return await deliver({
      to: email,
      subject: t('orderDelivered.subject'),
      template: OrderDeliveredEmail,
      props: { locale, brandName, ...props },
      logMessage: 'Order delivered email sent successfully',
    });
  } catch (error) {
    logger.error(error, 'Failed to send order delivered email');
    throw error;
  }
}

/**
 * @param {Object} options
 * @param {string} options.email
 * @param {string} [options.locale]
 * @returns {Promise<{ success: true, data: unknown }>}
 */
export async function sendOrderRefundedEmail({
  email,
  locale = 'en',
  ...props
}) {
  try {
    const brandName = await resolveShopBrandName();
    const t = emailT(locale);
    return await deliver({
      to: email,
      subject: t('orderRefunded.subject'),
      template: OrderRefundedEmail,
      props: { locale, brandName, ...props },
      logMessage: 'Order refunded email sent successfully',
    });
  } catch (error) {
    logger.error(error, 'Failed to send order refunded email');
    throw error;
  }
}

/**
 * @param {Object} options
 * @param {string} options.email
 * @param {string} [options.locale]
 * @returns {Promise<{ success: true, data: unknown }>}
 */
export async function sendReturnReceivedEmail({
  email,
  locale = 'en',
  ...props
}) {
  try {
    const brandName = await resolveShopBrandName();
    const t = emailT(locale);
    return await deliver({
      to: email,
      subject: t('returnReceived.subject'),
      template: ReturnReceivedEmail,
      props: { locale, brandName, ...props },
      logMessage: 'Return received email sent successfully',
    });
  } catch (error) {
    logger.error(error, 'Failed to send return received email');
    throw error;
  }
}

/**
 * @param {Object} options
 * @param {string} options.email
 * @param {string} [options.locale]
 * @param {string} options.name
 * @param {string} options.resetUrl
 * @returns {Promise<{ success: true, data: unknown }>}
 */
export async function sendPasswordResetAdminEmail({
  email,
  locale = 'en',
  name,
  resetUrl,
}) {
  try {
    const t = emailT(locale);
    return await deliver({
      to: email,
      subject: t('passwordResetAdmin.subject'),
      template: PasswordResetAdminEmail,
      props: { locale, name, resetUrl },
      logMessage: 'Admin password reset email sent successfully',
    });
  } catch (error) {
    logger.error(error, 'Failed to send admin password reset email');
    throw error;
  }
}

/**
 * Sends an invite email so a new staff member can create their password.
 *
 * @param {Object} options
 * @param {string} options.email
 * @param {string} [options.locale]
 * @param {string} options.name
 * @param {string} options.inviteUrl
 * @returns {Promise<{ success: true, data: unknown }>}
 */
export async function sendStaffInviteEmail({
  email,
  locale = 'en',
  name,
  inviteUrl,
}) {
  try {
    const t = emailT(locale);
    return await deliver({
      to: email,
      subject: t('staffInvite.subject', { platformName: PLATFORM_NAME }),
      template: StaffInviteEmail,
      props: { locale, name, inviteUrl },
      logMessage: 'Staff invite email sent successfully',
    });
  } catch (error) {
    logger.error(error, 'Failed to send staff invite email');
    throw error;
  }
}

/**
 * @param {Object} options
 * @param {string} options.email
 * @param {string} [options.locale]
 * @param {string} options.name
 * @param {string} options.resetUrl
 * @returns {Promise<{ success: true, data: unknown }>}
 */
export async function sendPasswordResetCustomerEmail({
  email,
  locale = 'en',
  name,
  resetUrl,
}) {
  try {
    const brandName = await resolveShopBrandName();
    const t = emailT(locale);
    return await deliver({
      to: email,
      subject: t('passwordResetCustomer.subject'),
      template: PasswordResetCustomerEmail,
      props: { locale, name, resetUrl, brandName },
      logMessage: 'Customer password reset email sent successfully',
    });
  } catch (error) {
    logger.error(error, 'Failed to send customer password reset email');
    throw error;
  }
}

/**
 * @param {Object} options
 * @param {string} options.email
 * @param {string} [options.locale]
 * @param {string} options.name
 * @param {string} [options.accountUrl]
 * @returns {Promise<{ success: true, data: unknown }>}
 */
export async function sendCustomerWelcomeEmail({
  email,
  locale = 'en',
  name,
  accountUrl,
}) {
  try {
    const shopName = await resolveShopBrandName();
    const t = emailT(locale);
    return await deliver({
      to: email,
      subject: t('customerWelcome.subject', { shopName }),
      template: CustomerWelcomeEmail,
      props: { locale, name, accountUrl, shopName },
      logMessage: 'Customer welcome email sent successfully',
    });
  } catch (error) {
    logger.error(error, 'Failed to send customer welcome email');
    throw error;
  }
}

/**
 * @param {Object} options
 * @param {string} options.email
 * @param {string} [options.locale]
 * @returns {Promise<{ success: true, data: unknown }>}
 */
export async function sendAbandonedCartEmail({
  email,
  locale = 'en',
  ...props
}) {
  try {
    const brandName = await resolveShopBrandName();
    const t = emailT(locale);
    return await deliver({
      to: email,
      subject: t('abandonedCart.subject'),
      template: AbandonedCartEmail,
      props: { locale, brandName, ...props },
      logMessage: 'Abandoned cart email sent successfully',
    });
  } catch (error) {
    logger.error(error, 'Failed to send abandoned cart email');
    throw error;
  }
}

/**
 * @param {Object} options
 * @param {string} options.to
 * @param {object} options.variant
 * @param {string} [options.locale]
 * @returns {Promise<{ success: true, data: unknown }>}
 */
export async function sendBackInStockEmail({ to, variant, locale = 'en' }) {
  try {
    const brandName = await resolveShopBrandName();
    const t = emailT(locale);
    return await deliver({
      to,
      subject: t('backInStock.subject'),
      template: BackInStockEmail,
      props: { locale, brandName, variant },
      logMessage: 'Back-in-stock email sent successfully',
    });
  } catch (error) {
    logger.error(error, 'Failed to send back-in-stock email');
    throw error;
  }
}

/**
 * @param {Object} options
 * @param {string} options.to
 * @param {string} options.subject
 * @param {string} options.bodyHtml
 * @param {string} [options.name]
 * @returns {Promise<{ success: true, data: unknown }>}
 */
export async function sendCampaignEmail({ to, subject, bodyHtml, name }) {
  try {
    const html = bodyHtml.replace(/\{\{name\}\}/g, name ?? 'there');
    return await deliver({
      to,
      subject,
      html,
      logMessage: 'Campaign email sent successfully',
    });
  } catch (error) {
    logger.error(error, 'Failed to send campaign email');
    throw error;
  }
}

/**
 * Tells the recipient of a scheduled export that a run can be downloaded. The
 * link needs an admin sign-in; the CSV, which may hold customer data, is not
 * in the email.
 *
 * @param {Object} options
 * @param {string} options.email
 * @param {string} [options.locale]
 * @param {string} options.label
 * @param {string} options.runId
 * @param {number} options.rowCount
 * @returns {Promise<{ success: true, data: unknown }>}
 */
export async function sendExportReadyEmail({
  email,
  locale = 'en',
  label,
  runId,
  rowCount,
}) {
  try {
    const brandName = await resolveShopBrandName();
    const t = emailT(locale);
    return await deliver({
      to: email,
      subject: t('exportReady.subject', { label }),
      template: ExportReadyEmail,
      props: {
        locale,
        label,
        rowCount,
        brandName,
        downloadUrl: `${config.baseUrl}/admin/reports/export?runId=${encodeURIComponent(runId)}`,
      },
      logMessage: 'Export ready email sent successfully',
    });
  } catch (error) {
    logger.error(error, 'Failed to send export ready email');
    throw error;
  }
}
