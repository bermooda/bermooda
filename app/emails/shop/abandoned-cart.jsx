import config from '#/libs/config';
import { cartLineTotal } from '#/core/cart/lines';
import { formatPrice } from '#/core/currency/format';
import EmailButton from '#/emails/components/button';
import EmailFooterLink from '#/emails/components/footer-link';
import EmailHeading from '#/emails/components/heading';
import EmailLayout from '#/emails/components/layout';
import { Column, Row, Section } from '#/emails/components/primitives';
import {
  BUTTON_ROW_TOP,
  CARD,
  CELL_AMOUNT,
  CELL_TITLE,
  LINE_ROW_TIGHT,
  TEXT_MB_2,
  TEXT_SM_LABEL,
} from '#/emails/components/styles';
import EmailSubheading from '#/emails/components/subheading';
import { emailT } from '#/emails/i18n.server';

/**
 * @param {import('remix/component').Handle<{
 *   locale?: string,
 *   brandName?: string,
 *   name?: string,
 *   cartUrl?: string,
 *   lines?: Array<{ title: string, quantity: number, priceCentsSnapshot: number }>,
 *   currency?: string,
 * }>} handle
 */
export default function AbandonedCartEmail(handle) {
  return () => {
    const {
      locale = 'en',
      name = 'there',
      cartUrl,
      lines = [],
      currency = 'USD',
      brandName,
    } = handle.props;
    const t = emailT(locale);
    const url = cartUrl ?? `${config.baseUrl}/cart`;

    return (
      <EmailLayout brandName={brandName} preview={t('abandonedCart.preview')}>
        <EmailHeading>{t('abandonedCart.heading')}</EmailHeading>
        <EmailSubheading>
          {t('abandonedCart.subheading', { name })}
        </EmailSubheading>
        <Section className="dark-mode-bg" style={CARD}>
          <p className="dark-mode-text" style={TEXT_MB_2}>
            {t('abandonedCart.body')}
          </p>

          {lines.length > 0 && (
            <>
              <p className="dark-mode-text" style={TEXT_SM_LABEL}>
                {t('abandonedCart.items')}
              </p>
              {lines.map((line, i) => (
                <Row key={i} style={LINE_ROW_TIGHT}>
                  <Column className="dark-mode-text" style={CELL_TITLE}>
                    {line.title} × {line.quantity}
                  </Column>
                  <Column className="dark-mode-text" style={CELL_AMOUNT}>
                    {formatPrice(cartLineTotal(line), currency, locale)}
                  </Column>
                </Row>
              ))}
            </>
          )}

          <Section style={BUTTON_ROW_TOP}>
            <EmailButton url={url}>{t('abandonedCart.cta')}</EmailButton>
          </Section>
        </Section>
        <EmailFooterLink url={url} />
      </EmailLayout>
    );
  };
}
