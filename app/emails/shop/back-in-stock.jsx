import config from '#/libs/config';
import EmailButton from '#/emails/components/button';
import EmailFooterLink from '#/emails/components/footer-link';
import EmailHeading from '#/emails/components/heading';
import EmailLayout from '#/emails/components/layout';
import { Section } from '#/emails/components/primitives';
import { BUTTON_ROW_TOP, CARD, TEXT } from '#/emails/components/styles';
import { emailT } from '#/emails/i18n.server';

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
        brandName={brandName}
        preview={t('backInStock.preview', { sku })}
      >
        <EmailHeading>{t('backInStock.heading')}</EmailHeading>
        <Section className="dark-mode-bg" style={CARD}>
          <p className="dark-mode-text" style={TEXT}>
            {t('backInStock.body', { sku })}
          </p>
          <Section style={BUTTON_ROW_TOP}>
            <EmailButton url={shopUrl}>{t('backInStock.cta')}</EmailButton>
          </Section>
        </Section>
        <EmailFooterLink url={shopUrl} />
      </EmailLayout>
    );
  };
}
