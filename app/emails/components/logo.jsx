import config, { PLATFORM_NAME } from '#/libs/config';
import { Section } from '#/emails/components/primitives';

const LOGO_STYLE =
  'outline:none;border:none;text-decoration:none;margin-right:auto;margin-left:auto;margin-bottom:0px;margin-top:0px';

/**
 * Shop logo, with a light variant that dark-mode clients swap in.
 *
 * @param {import('remix/component').Handle<{ brandName?: string }>} handle
 */
export default function EmailLogo(handle) {
  return () => {
    const { brandName = PLATFORM_NAME } = handle.props;
    return (
      <Section style="margin-top:1.25rem">
        <img
          className="dark-mode-logo"
          alt={`${brandName} Logo`}
          height="50"
          src={`${config.baseUrl}/assets/images/logo.svg`}
          style={`display:block;${LOGO_STYLE}`}
          width="50"
        />
        <img
          className="dark-mode-logo-dark"
          alt={`${brandName} Logo`}
          height="50"
          src={`${config.baseUrl}/assets/images/logo-dark.svg`}
          style={`display:none;${LOGO_STYLE}`}
          width="50"
        />
      </Section>
    );
  };
}
