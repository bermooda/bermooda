import { PLATFORM_NAME } from '#/libs/config';
import EmailHeading from '#/emails/components/heading';
import EmailLayout from '#/emails/components/layout';
import { Section } from '#/emails/components/primitives';
import {
  CARD_COMPACT,
  TEXT_LEAD,
  TEXT_SPACED,
} from '#/emails/components/styles';
import EmailSubheading from '#/emails/components/subheading';
import { emailT } from '#/emails/i18n.server';

/** `m-0 rounded-lg bg-white px-4 py-6 font-mono text-4xl font-bold tracking-widest text-cyan-600` */
const OTP =
  'font-size:2.25rem;line-height:1.1111111111111112;margin:0px;border-radius:0.5rem;background-color:rgb(255,255,255);padding-right:1rem;padding-left:1rem;padding-bottom:1.5rem;padding-top:1.5rem;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,"Liberation Mono","Courier New",monospace;font-weight:700;letter-spacing:0.1em;color:rgb(0,146,184);margin-top:0px;margin-bottom:0px;margin-left:0px;margin-right:0px';
/** `my-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3` */
const NOTICE =
  'margin-bottom:1rem;margin-top:1rem;border-radius:0.5rem;border-style:solid;border-width:1px;border-color:rgb(254,230,133);background-color:rgb(255,251,235);padding-right:1rem;padding-left:1rem;padding-bottom:0.75rem;padding-top:0.75rem';
/** `m-0 text-sm font-semibold text-amber-800` */
const NOTICE_TITLE =
  'font-size:0.875rem;line-height:1.4285714285714286;margin:0px;font-weight:600;color:rgb(151,60,0);margin-top:0px;margin-bottom:0px;margin-left:0px;margin-right:0px';
/** `m-0 mt-2 text-sm text-amber-700` */
const NOTICE_BODY =
  'font-size:0.875rem;line-height:1.4285714285714286;margin:0px;margin-top:0.5rem;color:rgb(187,77,0);margin-bottom:0px;margin-left:0px;margin-right:0px';

/**
 * Email template for sending two-factor authentication OTP code
 *
 * @param {import('remix/component').Handle<{
 *   locale?: string,
 *   name?: string,
 *   otp: string,
 * }>} handle
 */
export default function TwoFactorOtpTemplate(handle) {
  return () => {
    const { locale = 'en', name = 'there', otp } = handle.props;
    const t = emailT(locale);
    const platformName = PLATFORM_NAME;

    return (
      <EmailLayout preview={t('authTwoFactor.preview', { platformName, otp })}>
        <EmailHeading>{t('authTwoFactor.heading')}</EmailHeading>
        <EmailSubheading>
          {t('authTwoFactor.subheading', { name })}
        </EmailSubheading>
        <Section className="dark-mode-bg" style={CARD_COMPACT}>
          <p className="dark-mode-text" style={TEXT_LEAD}>
            {t('authTwoFactor.body', { platformName })}
          </p>
          <Section style="text-align:center">
            <p className="dark-mode dark-text-cyan-400" style={OTP}>
              {otp}
            </p>
          </Section>
          <p className="dark-mode-text" style={TEXT_SPACED}>
            {t('authTwoFactor.expiry')}
          </p>
          <Section className="dark-mode-bg" style={NOTICE}>
            <p className="dark-mode-text" style={NOTICE_TITLE}>
              {t('authTwoFactor.securityTitle')}
            </p>
            <p className="dark-mode-text" style={NOTICE_BODY}>
              {t('authTwoFactor.securityBody', { platformName })}
            </p>
          </Section>
        </Section>
      </EmailLayout>
    );
  };
}
