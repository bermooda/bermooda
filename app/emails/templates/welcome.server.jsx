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
} from '#/emails/components/styles';
import EmailSubheading from '#/emails/components/subheading';
import { emailT } from '#/emails/i18n.server';

/**
 * Welcome email after sign-up
 *
 * @param {import('remix/component').Handle<{
 *   locale?: string,
 *   name?: string,
 *   getStartedUrl: string,
 * }>} handle
 */
export default function WelcomeEmail(handle) {
  return () => {
    const { locale = 'en', name = 'there', getStartedUrl } = handle.props;
    const t = emailT(locale);
    const platformName = PLATFORM_NAME;

    return (
      <EmailLayout preview={t('authWelcome.preview', { name })}>
        <EmailHeading>
          {t('authWelcome.heading', { platformName })}
        </EmailHeading>
        <EmailSubheading>
          {t('authWelcome.subheading', { name })}
        </EmailSubheading>
        <Section className="dark-mode-bg" style={CARD_COMPACT}>
          <p className="dark-mode-text" style={TEXT}>
            {t('authWelcome.body')}
          </p>
          <ul className="dark-mode-text" style={LIST}>
            <li style={LIST_ITEM}>{t('authWelcome.list.profile')}</li>
            <li style={LIST_ITEM}>{t('authWelcome.list.dashboard')}</li>
            <li style={LIST_ITEM}>{t('authWelcome.list.build')}</li>
          </ul>
        </Section>
        <Section style={BUTTON_ROW}>
          <EmailButton url={getStartedUrl}>{t('authWelcome.cta')}</EmailButton>
        </Section>
        <EmailFooterLink url={getStartedUrl} />
      </EmailLayout>
    );
  };
}
