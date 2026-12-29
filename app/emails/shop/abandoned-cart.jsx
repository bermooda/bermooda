import config from '#/libs/config/index.js';
import { cartLineTotal } from '#/core/cart/lines/index.js';
import { formatPrice } from '#/core/currency/format.js';
import EmailLayout, {
  Card,
  EmailButton,
  Text,
} from '#/emails/components/layout.jsx';
import { Column, Row } from '#/emails/components/primitives.jsx';
import {
  BUTTON_ROW_TOP,
  CELL_AMOUNT,
  CELL_TITLE,
  LINE_ROW_TIGHT,
  TEXT_MB_2,
  TEXT_SM_LABEL,
} from '#/emails/components/styles.js';
import { emailT } from '#/emails/i18n.server.js';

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
      <EmailLayout
        locale={locale}
        brandName={brandName}
        preview={t('abandonedCart.preview')}
        heading={t('abandonedCart.heading')}
        subheading={t('abandonedCart.subheading', { name })}
        linkUrl={url}
      >
        <Card>
          <Text style={TEXT_MB_2}>{t('abandonedCart.body')}</Text>

          {lines.length > 0 && (
            <>
              <Text style={TEXT_SM_LABEL}>{t('abandonedCart.items')}</Text>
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

          <EmailButton url={url} rowStyle={BUTTON_ROW_TOP}>
            {t('abandonedCart.cta')}
          </EmailButton>
        </Card>
      </EmailLayout>
    );
  };
}
