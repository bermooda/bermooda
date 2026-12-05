import { PLATFORM_NAME } from '#/libs/config';

/**
 * Copyright line.
 *
 * @param {import('remix/component').Handle<{ brandName?: string }>} handle
 */
export default function EmailFooter(handle) {
  return () => {
    const { brandName = PLATFORM_NAME } = handle.props;
    return (
      <p
        className="dark-mode-text-secondary"
        style="font-size:0.875rem;line-height:1.4285714285714286;text-align:center;color:rgb(98,116,142);margin-top:16px;margin-bottom:16px"
      >
        © {new Date().getFullYear()} {brandName}. All rights reserved.
      </p>
    );
  };
}
