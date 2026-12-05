import config from '#/libs/config';
import { formatPrice } from '#/core/currency/format';
import EmailButton from '#/emails/components/button';
import EmailFooterLink from '#/emails/components/footer-link';
import EmailHeading from '#/emails/components/heading';
import EmailLayout from '#/emails/components/layout';
import { Column, Row, Section } from '#/emails/components/primitives';
import {
  BUTTON_ROW,
  CARD,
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
} from '#/emails/components/styles';
import EmailSubheading from '#/emails/components/subheading';
import { emailT } from '#/emails/i18n.server';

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
        brandName={brandName}
        preview={`${heading} — ${orderNumber}`}
      >
        <EmailHeading>{heading}</EmailHeading>
        <EmailSubheading>
          {t('orderConfirmation.subheading', { name })}
        </EmailSubheading>

        <Section className="dark-mode-bg" style={CARD}>
          <p className="dark-mode-text" style={TEXT_SM_MUTED}>
            {t('orderConfirmation.orderNumber')}:{' '}
            <strong style={STRONG}>{orderNumber}</strong>
          </p>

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
        </Section>

        <Section style={BUTTON_ROW}>
          <EmailButton url={url}>{t('orderConfirmation.cta')}</EmailButton>
        </Section>
        <EmailFooterLink url={url} />
      </EmailLayout>
    );
  };
}
