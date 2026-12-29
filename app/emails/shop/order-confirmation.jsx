import config from '#/libs/config/index.js';
import { formatPrice } from '#/core/currency/format.js';
import EmailLayout, {
  Card,
  EmailButton,
  Text,
} from '#/emails/components/layout.jsx';
import { Column, Row } from '#/emails/components/primitives.jsx';
import {
  CELL_AMOUNT,
  CELL_AMOUNT_DISCOUNT,
  CELL_LABEL,
  CELL_TITLE,
  CELL_TOTAL,
  CELL_TOTAL_LABEL,
  LINE_ROW,
  STRONG,
  SUBTOTAL_ROW,
  TEXT_SM_MUTED,
  TOTAL_ROW,
} from '#/emails/components/styles.js';
import { emailT } from '#/emails/i18n.server.js';

/**
 * @param {import('remix/component').Handle<{
 *   locale?: string,
 *   brandName?: string,
 *   name?: string,
 *   orderNumber: string,
 *   orderUrl?: string,
 *   lines?: Array<{ title: string, quantity: number, priceCents: number, totalCents: number }>,
 *   subtotalCents?: number,
 *   shippingCents?: number,
 *   taxCents?: number,
 *   discountCents?: number,
 *   totalCents?: number,
 *   currency?: string,
 * }>} handle
 */
export default function OrderConfirmationEmail(handle) {
  return () => {
    const {
      locale = 'en',
      name = 'there',
      orderNumber,
      orderUrl,
      lines = [],
      subtotalCents = 0,
      shippingCents = 0,
      taxCents = 0,
      discountCents = 0,
      totalCents = 0,
      currency = 'USD',
      brandName,
    } = handle.props;
    const t = emailT(locale);
    const url = orderUrl ?? `${config.baseUrl}/account/orders`;
    const heading = t('orderConfirmation.heading');
    const price = (/** @type {number} */ cents) =>
      formatPrice(cents, currency, locale);

    return (
      <EmailLayout
        locale={locale}
        brandName={brandName}
        preview={`${heading} — ${orderNumber}`}
        heading={heading}
        subheading={t('orderConfirmation.subheading', { name })}
        linkUrl={url}
      >
        <Card>
          <Text style={TEXT_SM_MUTED}>
            {t('orderConfirmation.orderNumber')}:{' '}
            <strong style={STRONG}>{orderNumber}</strong>
          </Text>

          {lines.map((line, i) => (
            <Row key={i} style={LINE_ROW}>
              <Column className="dark-mode-text" style={CELL_TITLE}>
                {line.title} × {line.quantity}
              </Column>
              <Column className="dark-mode-text" style={CELL_AMOUNT}>
                {price(line.totalCents)}
              </Column>
            </Row>
          ))}

          <Row style={SUBTOTAL_ROW}>
            <Column className="dark-mode-text" style={CELL_LABEL}>
              {t('orderConfirmation.subtotal')}
            </Column>
            <Column className="dark-mode-text" style={CELL_AMOUNT}>
              {price(subtotalCents)}
            </Column>
          </Row>
          {shippingCents > 0 && (
            <Row>
              <Column className="dark-mode-text" style={CELL_LABEL}>
                {t('orderConfirmation.shipping')}
              </Column>
              <Column className="dark-mode-text" style={CELL_AMOUNT}>
                {price(shippingCents)}
              </Column>
            </Row>
          )}
          {taxCents > 0 && (
            <Row>
              <Column className="dark-mode-text" style={CELL_LABEL}>
                {t('orderConfirmation.tax')}
              </Column>
              <Column className="dark-mode-text" style={CELL_AMOUNT}>
                {price(taxCents)}
              </Column>
            </Row>
          )}
          {discountCents > 0 && (
            <Row>
              <Column className="dark-mode-text" style={CELL_LABEL}>
                {t('orderConfirmation.discount')}
              </Column>
              <Column className="dark-mode-text" style={CELL_AMOUNT_DISCOUNT}>
                -{price(discountCents)}
              </Column>
            </Row>
          )}
          <Row style={TOTAL_ROW}>
            <Column className="dark-mode-text" style={CELL_TOTAL_LABEL}>
              {t('orderConfirmation.total')}
            </Column>
            <Column className="dark-mode-text" style={CELL_TOTAL}>
              {price(totalCents)}
            </Column>
          </Row>
        </Card>

        <EmailButton url={url}>{t('orderConfirmation.cta')}</EmailButton>
      </EmailLayout>
    );
  };
}
