// app/ui/admin/public/alert.jsx
// The admin's error and success alerts: the markup and class strings of
// app/components/ui/alert.jsx, unchanged. In `public/` so islands (the 2FA
// form) render them too.
//
// Without a message they render an empty hidden `<div>`, not nothing. A
// re-render that adds the alert then morphs that `<div>` in place, so the
// siblings after it (the form) keep their position and are matched to their
// live elements: typed values survive an error re-render. Without the
// placeholder, Remix pairs siblings by position and the form is recreated.
// Render the alert unconditionally and pass `null` for no message.
//
// After a form submission, `#/ui/public/navigation-feedback.js` focuses the
// error or announces the success message.

/**
 * An error message with an icon. Renders a hidden placeholder without a
 * `message`.
 *
 * @param {import('remix/component').Handle<{ message?: string | null }>} handle
 */
export function ErrorAlert(handle) {
  return () => {
    const { message } = handle.props;
    if (!message) return <div hidden />;
    return (
      <div
        role="alert"
        className="bg-danger/10 border-danger/30 mb-4 rounded-md border p-4"
      >
        <div className="flex">
          <div className="shrink-0">
            <svg
              className="text-danger h-5 w-5"
              viewBox="0 0 20 20"
              fill="currentColor"
              aria-hidden="true"
            >
              <path
                fillRule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.28 7.22a.75.75 0 00-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 101.06 1.06L10 11.06l1.72 1.72a.75.75 0 101.06-1.06L11.06 10l1.72-1.72a.75.75 0 00-1.06-1.06L10 8.94 8.28 7.22z"
                clipRule="evenodd"
              />
            </svg>
          </div>
          <div className="ml-3">
            <p className="text-danger text-sm/6 font-medium">{message}</p>
          </div>
        </div>
      </div>
    );
  };
}

/**
 * A success message with an icon. Renders a hidden placeholder without a
 * `message`.
 *
 * @param {import('remix/component').Handle<{ message?: string | null }>} handle
 */
export function SuccessAlert(handle) {
  return () => {
    const { message } = handle.props;
    if (!message) return <div hidden />;
    return (
      <div
        role="status"
        className="bg-success/10 border-success/30 mb-4 rounded-md border p-4 shadow-xs"
      >
        <div className="flex">
          <div className="shrink-0">
            <svg
              className="text-success h-5 w-5"
              viewBox="0 0 20 20"
              fill="currentColor"
              aria-hidden="true"
            >
              <path
                fillRule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z"
                clipRule="evenodd"
              />
            </svg>
          </div>
          <div className="ml-3">
            <p className="text-success text-sm/6 font-medium">{message}</p>
          </div>
        </div>
      </div>
    );
  };
}
