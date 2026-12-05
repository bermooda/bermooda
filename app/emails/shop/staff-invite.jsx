import { PLATFORM_NAME } from '#/libs/config';
import EmailButton from '#/emails/components/button';
import EmailFooterLink from '#/emails/components/footer-link';
import EmailHeading from '#/emails/components/heading';
import EmailLayout from '#/emails/components/layout';
import { Section } from '#/emails/components/primitives';
import {
  BUTTON_ROW,
  CARD,
  TEXT,
  TEXT_SM_MUTED,
} from '#/emails/components/styles';
import EmailSubheading from '#/emails/components/subheading';
import { emailT } from '#/emails/i18n.server';

/**
 * Sent when a staff member is invited to create their password.
 *
 * @param {import('remix/component').Handle<{
 *   locale?: string,
 *   name?: string,
 *   inviteUrl: string,
 * }>} handle
 */
export default function StaffInviteEmail(handle) {
  return () => {
    const { locale = 'en', name = 'there', inviteUrl } = handle.props;
    const t = emailT(locale);
    const platformName = PLATFORM_NAME;

    return (
      <EmailLayout preview={t('staffInvite.preview', { platformName })}>
        <EmailHeading>
          {t('staffInvite.heading', { platformName })}
        </EmailHeading>
        <EmailSubheading>
          {t('staffInvite.subheading', { name, platformName })}
        </EmailSubheading>
        <Section className="dark-mode-bg" style={CARD}>
          <p className="dark-mode-text" style={TEXT}>
            {t('staffInvite.body')}
          </p>
          <Section style={BUTTON_ROW}>
            <EmailButton url={inviteUrl}>{t('staffInvite.cta')}</EmailButton>
          </Section>
          <p className="dark-mode-text" style={TEXT_SM_MUTED}>
            {t('staffInvite.warning')}
          </p>
        </Section>
        <EmailFooterLink url={inviteUrl} />
      </EmailLayout>
    );
  };
}
