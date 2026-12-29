import EmailLayout, {
  Card,
  EmailButton,
  Text,
} from '#/emails/components/layout.jsx';
import { TEXT_SM_MUTED } from '#/emails/components/styles.js';
import { emailT } from '#/emails/i18n.server.js';

/**
 * Sent to the recipient of a scheduled export after each run.
 *
 * @param {import('remix/component').Handle<{
 *   locale?: string,
 *   brandName?: string,
 *   label: string,
 *   rowCount: number,
 *   downloadUrl: string,
 * }>} handle
 */
export default function ExportReadyEmail(handle) {
  return () => {
    const {
      locale = 'en',
      brandName,
      label,
      rowCount,
      downloadUrl,
    } = handle.props;
    const t = emailT(locale);

    return (
      <EmailLayout
        brandName={brandName}
        preview={t('exportReady.preview', { label })}
        heading={t('exportReady.heading')}
        subheading={label}
        linkUrl={downloadUrl}
      >
        <Card>
          <Text>{t('exportReady.body', { count: rowCount })}</Text>
          <EmailButton url={downloadUrl}>{t('exportReady.cta')}</EmailButton>
          <Text style={TEXT_SM_MUTED}>{t('exportReady.note')}</Text>
        </Card>
      </EmailLayout>
    );
  };
}
