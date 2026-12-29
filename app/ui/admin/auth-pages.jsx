// app/ui/admin/auth-pages.jsx
// The admin sign-in, onboarding and password pages: ports of the React route
// components in app/routes/admin/{index,forgot-password,reset-password,
// verify-2fa}.jsx with the same markup and classes. The forms post to their
// own URL; the handlers in app/routes/admin/ re-render them with
// `actionData`.

import { AuthLayout } from '#/ui/admin/auth-layout.jsx';
import { ErrorAlert, SuccessAlert } from '#/ui/admin/public/alert.jsx';
import { Verify2faForm } from '#/ui/admin/public/verify-2fa-form.jsx';
import { getT } from '#/ui/app-context.jsx';
import { PendingButton } from '#/ui/public/pending-button.jsx';

const INPUT =
  'bg-surface text-text border-border placeholder:text-text-muted focus:border-accent focus:ring-accent/40 block w-full rounded-md border px-3 py-1.5 text-base outline-none focus:ring-2 sm:text-sm/6';
const LABEL = 'text-text block text-sm/6 font-medium';
const LINK = 'text-accent font-semibold hover:opacity-80';
const BACK_LINK = 'text-accent text-sm font-medium hover:opacity-80';

/**
 * Sign-in form (`/admin` when an admin exists). Posts `_intent=login`.
 *
 * @param {import('remix/component').Handle<{
 *   onboarded?: boolean,
 *   error?: string | null,
 *   email?: string,
 * }>} handle
 */
export function AdminLoginPage(handle) {
  return () => {
    const { onboarded, error, email = '' } = handle.props;
    const t = getT(handle);
    return (
      <AuthLayout title={t('admin.auth.login.title')}>
        <SuccessAlert
          message={onboarded ? t('admin.auth.login.onboardedSuccess') : null}
        />
        <ErrorAlert message={error} />

        {/* No focus reset after the submission: the 2FA page focuses its
            first digit, as the React page did after a full page load. */}
        <form method="post" className="space-y-6" data-rmx-reset-focus="manual">
          <input type="hidden" name="_intent" value="login" />
          <div>
            <label htmlFor="email" className={LABEL}>
              {t('admin.auth.login.email')}
            </label>
            <div className="mt-2">
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                className={INPUT}
                defaultValue={email}
                required
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="password" className={LABEL}>
                {t('admin.auth.login.password')}
              </label>
              <div className="text-sm">
                <a href="/admin/forgot-password" className={LINK}>
                  {t('admin.auth.login.forgotPassword')}
                </a>
              </div>
            </div>
            <div className="mt-2">
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                className={INPUT}
                required
              />
            </div>
          </div>

          <div>
            <PendingButton className="w-full">
              {t('admin.auth.login.submit')}
            </PendingButton>
          </div>
        </form>
      </AuthLayout>
    );
  };
}

/**
 * First-admin onboarding form (`/admin` before any admin exists).
 *
 * @param {import('remix/component').Handle<{
 *   actionData?: {
 *     error?: string,
 *     fieldErrors?: Record<string, string>,
 *     fields?: Record<string, string>,
 *   },
 * }>} handle
 */
export function AdminOnboardingPage(handle) {
  return () => {
    const t = getT(handle);
    const actionData = handle.props.actionData;
    const fieldErrors = actionData?.fieldErrors ?? {};
    const fields = actionData?.fields ?? {};

    /**
     * @param {{ id: string, name: string, type: string, autoComplete: string, label: string, value?: string }} field
     */
    const field = ({ id, name, type, autoComplete, label, value }) => (
      <div>
        <label htmlFor={id} className={LABEL}>
          {label}
        </label>
        <div className="mt-2">
          <input
            id={id}
            name={name}
            type={type}
            autoComplete={autoComplete}
            defaultValue={value}
            required
            aria-invalid={fieldErrors[name] ? 'true' : undefined}
            aria-describedby={fieldErrors[name] ? `${id}-error` : undefined}
            className={INPUT}
          />
          {fieldErrors[name] ? (
            <p id={`${id}-error`} className="text-danger mt-1 text-sm">
              {fieldErrors[name]}
            </p>
          ) : null}
        </div>
      </div>
    );

    return (
      <AuthLayout
        title={t('admin.auth.onboarding.title')}
        subtitle={t('admin.auth.onboarding.subtitle')}
      >
        <ErrorAlert message={actionData?.error} />

        <form method="post" className="space-y-6">
          <input type="hidden" name="_intent" value="onboard" />
          {field({
            id: 'name',
            name: 'name',
            type: 'text',
            autoComplete: 'name',
            label: t('admin.auth.onboarding.fullName'),
            value: fields.name ?? '',
          })}
          {field({
            id: 'ob-email',
            name: 'email',
            type: 'email',
            autoComplete: 'email',
            label: t('admin.auth.onboarding.email'),
            value: fields.email ?? '',
          })}
          {field({
            id: 'ob-password',
            name: 'password',
            type: 'password',
            autoComplete: 'new-password',
            label: t('admin.auth.onboarding.password'),
          })}
          {field({
            id: 'ob-confirm-password',
            name: 'confirmPassword',
            type: 'password',
            autoComplete: 'new-password',
            label: t('admin.auth.onboarding.confirmPassword'),
          })}
          <div>
            <PendingButton className="w-full">
              {t('admin.auth.onboarding.submit')}
            </PendingButton>
          </div>
        </form>
      </AuthLayout>
    );
  };
}

/**
 * Forgot-password form, or the "check your email" message after it.
 *
 * @param {import('remix/component').Handle<{
 *   actionData?: { success?: boolean, error?: string, email?: string },
 * }>} handle
 */
export function AdminForgotPasswordPage(handle) {
  return () => {
    const t = getT(handle);
    const actionData = handle.props.actionData;

    if (actionData?.success) {
      return (
        <AuthLayout title={t('admin.auth.forgot.successTitle')}>
          <SuccessAlert message={t('admin.auth.forgot.successMessage')} />
          <div className="mt-6 text-center">
            <a href="/admin/login" className={BACK_LINK}>
              {t('admin.auth.forgot.returnToLogin')}
            </a>
          </div>
        </AuthLayout>
      );
    }

    return (
      <AuthLayout
        title={t('admin.auth.forgot.title')}
        subtitle={t('admin.auth.forgot.subtitle')}
      >
        <ErrorAlert message={actionData?.error} />

        <form method="post" className="space-y-6">
          <div>
            <label htmlFor="email" className={LABEL}>
              {t('admin.auth.forgot.email')}
            </label>
            <div className="mt-2">
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                className={INPUT}
                defaultValue={actionData?.email ?? ''}
              />
            </div>
          </div>
          <div>
            <PendingButton className="w-full">
              {t('admin.auth.forgot.submit')}
            </PendingButton>
          </div>
        </form>

        <p className="text-text-muted mt-10 text-center text-sm/6">
          {t('admin.auth.forgot.rememberPassword')}{' '}
          <a href="/admin/login" className={LINK}>
            {t('admin.auth.forgot.loginLink')}
          </a>
        </p>
      </AuthLayout>
    );
  };
}

/**
 * Reset-password form for `token`, its success message, or the failure
 * message (missing or expired token).
 *
 * @param {import('remix/component').Handle<{
 *   token: string | null,
 *   error?: string | null,
 *   actionData?: { success?: boolean, error?: string, passwordError?: string },
 * }>} handle `passwordError` is shown under the fields (mismatch, too
 *   short), `error` replaces the form
 */
export function AdminResetPasswordPage(handle) {
  return () => {
    const t = getT(handle);
    const { token, actionData } = handle.props;

    if (actionData?.success) {
      return (
        <AuthLayout title={t('admin.auth.reset.successTitle')}>
          <SuccessAlert message={t('admin.auth.reset.successMessage')} />
          <div className="mt-6 text-center">
            <a href="/admin/login" className={BACK_LINK}>
              {t('admin.auth.reset.goToLogin')}
            </a>
          </div>
        </AuthLayout>
      );
    }

    const error = handle.props.error || actionData?.error;
    if (error) {
      return (
        <AuthLayout title={t('admin.auth.reset.failedTitle')}>
          <ErrorAlert
            message={t('admin.auth.reset.failedMessage', { error })}
          />
          <div className="mt-6 text-center">
            <a href="/admin/forgot-password" className={BACK_LINK}>
              {t('admin.auth.reset.requestNewLink')}
            </a>
          </div>
        </AuthLayout>
      );
    }

    const passwordError = actionData?.passwordError;
    return (
      <AuthLayout
        title={t('admin.auth.reset.title')}
        subtitle={t('admin.auth.reset.subtitle')}
      >
        <form method="post">
          <input type="hidden" name="token" value={token ?? ''} />
          <div className="space-y-4">
            <div>
              <label
                htmlFor="password"
                className="text-text block text-sm leading-6 font-medium"
              >
                {t('admin.auth.reset.password')}
              </label>
              <div className="mt-2">
                <input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  required
                  aria-invalid={passwordError ? 'true' : undefined}
                  aria-describedby={
                    passwordError ? 'password-error' : undefined
                  }
                  className={INPUT}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="confirmPassword"
                className="text-text block text-sm leading-6 font-medium"
              >
                {t('admin.auth.reset.confirmPassword')}
              </label>
              <div className="mt-2">
                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  required
                  aria-invalid={passwordError ? 'true' : undefined}
                  aria-describedby={
                    passwordError ? 'password-error' : undefined
                  }
                  className={INPUT}
                />
              </div>
            </div>

            {passwordError ? (
              <p id="password-error" className="text-danger text-sm">
                {passwordError}
              </p>
            ) : null}
          </div>

          <div className="mt-6">
            <PendingButton className="w-full">
              {t('admin.auth.reset.submit')}
            </PendingButton>
          </div>
        </form>
      </AuthLayout>
    );
  };
}

/**
 * Two-factor page: the `Verify2faForm` island and the way back to sign-in.
 *
 * @param {import('remix/component').Handle<{ authBasePath: string, successHref: string }>} handle
 */
export function AdminVerify2faPage(handle) {
  return () => {
    const t = getT(handle);
    const k = (key) => t(`admin.auth.verify2fa.${key}`);
    return (
      <AuthLayout title={k('title')} subtitle={k('subtitle')}>
        <Verify2faForm
          authBasePath={handle.props.authBasePath}
          successHref={handle.props.successHref}
          labels={{
            otpLabel: k('otpLabel'),
            otpDigitAria: Array.from({ length: 6 }, (_, i) =>
              t('admin.auth.verify2fa.otpDigitAria', { n: i + 1 })
            ),
            otpExpires: k('otpExpires'),
            trustDevice: k('trustDevice'),
            submit: k('submit'),
            submitting: k('submitting'),
            resend: k('resend'),
            resendCooldown: t('admin.auth.verify2fa.resendCooldown', {
              seconds: '{seconds}',
            }),
            sessionExpired: k('sessionExpired'),
            incompleteCode: k('incompleteCode'),
            invalidCode: k('invalidCode'),
            genericError: k('genericError'),
            resendFailed: k('resendFailed'),
          }}
        />

        <div className="mt-6 text-center">
          <a
            href="/admin/login"
            className="text-text-muted hover:text-text text-sm font-medium"
          >
            {k('backToLogin')}
          </a>
        </div>
      </AuthLayout>
    );
  };
}
