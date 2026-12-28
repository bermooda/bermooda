import { PLATFORM_NAME } from '#/libs/config/index.js';
import EmailLayout, {
  Card,
  EmailButton,
  Text,
} from '#/emails/components/layout.jsx';
import { TEXT_SM_MUTED } from '#/emails/components/styles.js';
import { emailT } from '#/emails/i18n.server.js';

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
      <EmailLayout
        locale={locale}
        preview={t('staffInvite.preview', { platformName })}
        heading={t('staffInvite.heading', { platformName })}
        subheading={t('staffInvite.subheading', { name, platformName })}
        linkUrl={inviteUrl}
      >
        <Card>
          <Text>{t('staffInvite.body')}</Text>
          <EmailButton url={inviteUrl}>{t('staffInvite.cta')}</EmailButton>
          <Text style={TEXT_SM_MUTED}>{t('staffInvite.warning')}</Text>
        </Card>
      </EmailLayout>
    );
  };
}
