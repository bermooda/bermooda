import { PLATFORM_NAME } from '#/libs/config';
import EmailButton from '#/emails/components/button';
import EmailFooterLink from '#/emails/components/footer-link';
import EmailHeading from '#/emails/components/heading';
import EmailLayout from '#/emails/components/layout';
import { Section } from '#/emails/components/primitives';
import {
  BUTTON_ROW,
  CARD_COMPACT,
  LIST,
  LIST_ITEM,
  TEXT,
  TEXT_LEAD,
  TEXT_SPACED,
} from '#/emails/components/styles';
import EmailSubheading from '#/emails/components/subheading';
import { emailT } from '#/emails/i18n.server';

/**
 * Email template for verifying a new account's email address
 *
 * @param {import('remix/component').Handle<{
 *   locale?: string,
 *   name?: string,
 *   verificationUrl: string,
 * }>} handle
 */
export default function VerifyEmailTemplate(handle) {
  return () => {
    const { locale = 'en', name = 'there', verificationUrl } = handle.props;
    const t = emailT(locale);
    const platformName = PLATFORM_NAME;

    return (
      <EmailLayout preview={t('authVerify.preview', { platformName })}>
        <EmailHeading>{t('authVerify.heading', { platformName })}</EmailHeading>
        <EmailSubheading>
          {t('authVerify.subheading', { name })}
        </EmailSubheading>
        <Section className="dark-mode-bg" style={CARD_COMPACT}>
          <p className="dark-mode-text" style={TEXT_LEAD}>
            {t('authVerify.body')}
          </p>
          <Section style={BUTTON_ROW}>
            <EmailButton url={verificationUrl}>
              {t('authVerify.cta')}
            </EmailButton>
          </Section>
          <p className="dark-mode-text" style={TEXT_SPACED}>
            {t('authVerify.expiry')}
          </p>
          <p className="dark-mode-text" style={TEXT}>
            {t('authVerify.after')}
          </p>
          <ul className="dark-mode-text" style={LIST}>
            <li style={LIST_ITEM}>{t('authVerify.list.profile')}</li>
            <li style={LIST_ITEM}>{t('authVerify.list.dashboard')}</li>
            <li style={LIST_ITEM}>{t('authVerify.list.build')}</li>
          </ul>
        </Section>
        <EmailFooterLink url={verificationUrl} />
      </EmailLayout>
    );
  };
}
