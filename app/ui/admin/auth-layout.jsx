// app/ui/admin/auth-layout.jsx
// The centered card of the admin sign-in and password pages (port of
// app/components/auth/auth-layout.jsx, same markup and classes).

import { Logo } from '#/ui/admin/logo.jsx';
import { getT } from '#/ui/app-context.jsx';

/**
 * Logo, heading, optional subtitle and the card around `children`.
 *
 * @param {import('remix/component').Handle<{
 *   title: string,
 *   subtitle?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle
 */
export function AuthLayout(handle) {
  return () => {
    const { title, subtitle, children } = handle.props;
    const t = getT(handle);
    return (
      <main className="bg-bg flex min-h-full flex-1 flex-col justify-center px-4 py-12 sm:px-6 lg:px-8">
        <div className="sm:mx-auto sm:w-full sm:max-w-md">
          <a href="/">
            <Logo
              alt={t('admin.auth.logoAlt')}
              className="mx-auto h-14 w-auto"
            />
          </a>
          <h1 className="text-text mt-8 text-center text-2xl/9 font-bold tracking-tight">
            {title}
          </h1>
          {subtitle ? (
            <p className="text-text-muted mt-2 text-center text-sm">
              {subtitle}
            </p>
          ) : null}
        </div>

        <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
          <div className="border-border bg-surface rounded-2xl border p-6 shadow-xs sm:p-8">
            {children}
          </div>
        </div>
      </main>
    );
  };
}
