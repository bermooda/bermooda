// app/ui/public/navigation-feedback.js
// Tells keyboard and screen reader users what a client navigation did. A full
// page load moves focus to the new page and reads its title; a client
// navigation (`run()` in entry.js) replaces the page silently.
//
// - After a form submission the page came back with an error for: focus goes
//   to the first invalid field (`aria-invalid="true"`, whose
//   `aria-describedby` reads the message), else to the first
//   `role="alert"`.
// - After any other submission: the page's first `role="status"` message
//   ("Settings saved") is announced.
// - After a navigation to another page: its title is announced.
//
// Announcements go to the `#page-announcer` live region of `Document`.

export const ANNOUNCER_ID = 'page-announcer';

/**
 * The first element matching `selector` that the user can see.
 *
 * @param {Document} doc
 * @param {string} selector
 * @returns {HTMLElement | undefined}
 */
function firstVisible(doc, selector) {
  return /** @type {HTMLElement[]} */ ([
    ...doc.querySelectorAll(selector),
  ]).find((element) => element.checkVisibility());
}

/**
 * Focuses or announces the outcome of a finished client navigation.
 *
 * @param {Document} doc
 * @param {{ submitted: boolean, pageChanged: boolean }} navigation
 */
export function reportNavigation(doc, { submitted, pageChanged }) {
  let message = pageChanged ? doc.title : '';
  if (submitted) {
    const invalid = firstVisible(doc, 'main [aria-invalid="true"]');
    const alert = invalid ?? firstVisible(doc, 'main [role="alert"]');
    if (alert) {
      if (!invalid) alert.tabIndex = -1;
      alert.focus();
      return;
    }
    const status = firstVisible(doc, 'main [role="status"]:not(:empty)');
    message = status?.textContent?.trim() || message;
  }
  const announcer = doc.getElementById(ANNOUNCER_ID);
  if (announcer) announcer.textContent = message;
}

/** Reports every client navigation of the page (browsers without the
 * Navigation API load pages in full and need nothing). */
export function announceNavigations() {
  const navigation = /** @type {any} */ (window).navigation;
  if (!navigation) return;

  let submitted = false;
  let from = window.location.pathname;
  navigation.addEventListener('navigate', (event) => {
    submitted = Boolean(event.formData);
    from = window.location.pathname;
  });
  navigation.addEventListener('navigatesuccess', () => {
    const pageChanged = window.location.pathname !== from;
    if (submitted || pageChanged) {
      reportNavigation(document, { submitted, pageChanged });
    }
    submitted = false;
  });
}
