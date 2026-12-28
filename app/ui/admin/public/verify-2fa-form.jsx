// app/ui/admin/public/verify-2fa-form.jsx
// Island: the admin two-factor form (port of app/routes/admin/verify-2fa.jsx
// and app/components/auth/otp-input.jsx, same markup and classes). It talks
// to the Better Auth two-factor endpoints the way the React page's auth
// client did: it sends a code when the page loads, verifies the six digits,
// and resends with a 60-second cooldown.

import { clientEntry, on, ref } from 'remix/component';

import { ErrorAlert } from '#/ui/admin/public/alert.jsx';
import { buttonClassName } from '#/ui/public/button.jsx';

const DIGITS = 6;
const COOLDOWN_SECONDS = 60;

/**
 * @typedef {object} Verify2faLabels
 * @property {string} otpLabel
 * @property {string[]} otpDigitAria one per digit
 * @property {string} otpExpires
 * @property {string} trustDevice
 * @property {string} submit
 * @property {string} submitting
 * @property {string} resend
 * @property {string} resendCooldown with `{seconds}`
 * @property {string} sessionExpired
 * @property {string} incompleteCode
 * @property {string} invalidCode
 * @property {string} genericError
 * @property {string} resendFailed
 */

/**
 * POSTs JSON to a Better Auth endpoint.
 *
 * @param {string} url
 * @param {object} body
 * @returns {Promise<{ ok: boolean, message: string | null }>}
 */
async function post(url, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(body),
  });
  if (response.ok) return { ok: true, message: null };
  const payload = await response.json().catch(() => null);
  return {
    ok: false,
    message: typeof payload?.message === 'string' ? payload.message : null,
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   authBasePath: string,
 *   successHref: string,
 *   labels: Verify2faLabels,
 * }>} handle `authBasePath` is the admin Better Auth base path
 *   (`/admin/auth`); `successHref` where a verified admin goes
 */
export const Verify2faForm = clientEntry(
  import.meta.url,
  function Verify2faForm(handle) {
    /** @type {string[]} */
    let otp = Array(DIGITS).fill('');
    let trustDevice = false;
    let loading = false;
    let errorMessage = '';
    let cooldown = 0;
    /** @type {ReturnType<typeof setInterval> | undefined} */
    let timer;
    /** @type {HTMLInputElement[]} */
    const inputs = [];

    const endpoint = (path) =>
      `${handle.props.authBasePath}/two-factor/${path}`;

    function stopTimer() {
      clearInterval(timer);
      timer = undefined;
    }
    handle.signal.addEventListener('abort', stopTimer);

    function startCooldown() {
      cooldown = COOLDOWN_SECONDS;
      stopTimer();
      timer = setInterval(() => {
        cooldown -= 1;
        if (cooldown <= 0) {
          cooldown = 0;
          stopTimer();
        }
        handle.update();
      }, 1000);
    }

    /** @param {string} message */
    function fail(message) {
      errorMessage = message;
      handle.update();
    }

    // The first code goes out when the page loads (React: a mount effect).
    handle.queueTask(async () => {
      try {
        const { ok } = await post(endpoint('send-otp'), {});
        if (!ok) fail(handle.props.labels.sessionExpired);
      } catch {
        fail(handle.props.labels.sessionExpired);
      }
    });

    /**
     * @param {number} index
     * @param {HTMLInputElement} input
     */
    function change(index, input) {
      const value = input.value;
      if (value && !/^\d$/.test(value)) {
        input.value = otp[index]; // digits only, as the controlled input did
        return;
      }
      otp = otp.map((digit, i) => (i === index ? value : digit));
      handle.update();
      if (value && index < DIGITS - 1) inputs[index + 1]?.focus();
    }

    /**
     * @param {number} index
     * @param {KeyboardEvent} event
     */
    function keydown(index, event) {
      if (event.key === 'Backspace') {
        if (!otp[index] && index > 0) inputs[index - 1]?.focus();
      } else if (event.key === 'ArrowLeft' && index > 0) {
        inputs[index - 1]?.focus();
      } else if (event.key === 'ArrowRight' && index < DIGITS - 1) {
        inputs[index + 1]?.focus();
      }
    }

    /** @param {ClipboardEvent} event */
    function paste(event) {
      event.preventDefault();
      const pasted = event.clipboardData?.getData('text').trim() ?? '';
      if (!/^\d{6}$/.test(pasted)) return;
      otp = pasted.split('');
      handle.update();
      inputs[DIGITS - 1]?.focus();
    }

    /** @param {SubmitEvent} event */
    async function verify(event) {
      event.preventDefault();
      const { labels, successHref } = handle.props;
      const code = otp.join('');
      if (code.length !== DIGITS) {
        fail(labels.incompleteCode);
        inputs[otp.indexOf('')]?.focus();
        return;
      }
      loading = true;
      errorMessage = '';
      handle.update();
      try {
        const { ok, message } = await post(endpoint('verify-otp'), {
          code,
          trustDevice,
        });
        if (ok) {
          window.location.replace(successHref);
          return;
        }
        errorMessage = message || labels.invalidCode;
      } catch {
        errorMessage = labels.genericError;
      }
      loading = false;
      otp = Array(DIGITS).fill('');
      // The fields were disabled while verifying, which drops their focus.
      handle.queueTask(() => inputs[0]?.focus());
      handle.update();
    }

    async function resend() {
      if (cooldown > 0) return;
      const { labels } = handle.props;
      errorMessage = '';
      startCooldown();
      handle.update();
      try {
        const { ok } = await post(endpoint('send-otp'), {});
        if (ok) return;
      } catch {
        // reported below
      }
      stopTimer();
      cooldown = 0;
      fail(labels.resendFailed);
    }

    return () => {
      const { labels } = handle.props;
      return (
        <>
          <ErrorAlert message={errorMessage} />

          <form
            className="space-y-6"
            mix={on('submit', (event) => verify(event))}
          >
            <div role="group" aria-labelledby="otp-label">
              <label
                id="otp-label"
                htmlFor="otp-0"
                className="text-text block text-sm/6 font-medium"
              >
                {labels.otpLabel}
              </label>
              <div className="mt-2 flex justify-between gap-2">
                {otp.map((digit, index) => (
                  <input
                    key={index}
                    id={`otp-${index}`}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={digit}
                    disabled={loading}
                    className="bg-surface text-text border-border focus:border-accent focus:ring-accent/40 block w-full rounded-md border px-3 py-3 text-center text-2xl font-semibold outline-none focus:ring-2"
                    aria-label={labels.otpDigitAria[index]}
                    autoComplete={index === 0 ? 'one-time-code' : 'off'}
                    mix={[
                      ref((node) => {
                        // The first digit gets focus once it is in the page
                        // (React: a mount effect).
                        if (index === 0 && !inputs[0]) node.focus();
                        inputs[index] = node;
                      }),
                      on('input', (event) =>
                        change(index, event.currentTarget)
                      ),
                      on('keydown', (event) => keydown(index, event)),
                      ...(index === 0 ? [on('paste', paste)] : []),
                    ]}
                  />
                ))}
              </div>
              <p className="text-text-muted mt-2 text-xs">
                {labels.otpExpires}
              </p>
            </div>

            <div className="flex items-center">
              <input
                id="trust-device"
                name="trust-device"
                type="checkbox"
                checked={trustDevice}
                disabled={loading}
                className="border-border text-accent focus:ring-accent/40 bg-surface h-4 w-4 rounded border"
                mix={on('change', (event) => {
                  trustDevice = event.currentTarget.checked;
                  handle.update();
                })}
              />
              <label
                htmlFor="trust-device"
                className="text-text ml-2 block text-sm"
              >
                {labels.trustDevice}
              </label>
            </div>

            <div>
              <button
                type="submit"
                disabled={loading}
                className={buttonClassName('primary', 'w-full')}
              >
                {loading ? labels.submitting : labels.submit}
              </button>
            </div>
          </form>

          <div className="mt-6 text-center">
            <button
              type="button"
              disabled={cooldown > 0}
              className="text-accent text-sm font-medium hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-50"
              mix={on('click', () => resend())}
            >
              {cooldown > 0
                ? labels.resendCooldown.replace('{seconds}', String(cooldown))
                : labels.resend}
            </button>
          </div>
        </>
      );
    };
  }
);
