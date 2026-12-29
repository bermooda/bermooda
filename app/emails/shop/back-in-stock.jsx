import config from '#/libs/config/index.js';
import EmailLayout, {
  Card,
  EmailButton,
  Text,
} from '#/emails/components/layout.jsx';
import { BUTTON_ROW_TOP } from '#/emails/components/styles.js';
import { emailT } from '#/emails/i18n.server.js';

/**
 * @param {import('remix/component').Handle<{
 *   locale?: string,
 *   brandName?: string,
 *   variant?: { sku?: string | null },
 * }>} handle
 */
export default function BackInStockEmail(handle) {
  return () => {
    const { locale = 'en', brandName, variant } = handle.props;
    const t = emailT(locale);
    const sku = variant?.sku ?? 'this item';
    const shopUrl = `${config.baseUrl}/search?q=${encodeURIComponent(sku)}`;

    return (
      <EmailLayout
        locale={locale}
        brandName={brandName}
        preview={t('backInStock.preview', { sku })}
        heading={t('backInStock.heading')}
        linkUrl={shopUrl}
      >
        <Card>
          <Text>{t('backInStock.body', { sku })}</Text>
          <EmailButton url={shopUrl} rowStyle={BUTTON_ROW_TOP}>
            {t('backInStock.cta')}
          </EmailButton>
        </Card>
      </EmailLayout>
    );
  };
}
