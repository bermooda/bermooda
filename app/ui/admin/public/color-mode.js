// app/ui/admin/public/color-mode.js
// The admin's light/dark toggle without React (port of the setters of
// app/hooks/use-color-mode.jsx): the same localStorage key, cookie and
// `dark` class. The inline script in `Document` applies the choice before
// first paint on the next page.

const THEME_KEY = 'theme';

/** Whether the page shows the dark color mode now. */
export function isDark() {
  return document.documentElement.classList.contains('dark');
}

/**
 * Switches between light and dark, remembers the choice for the browser
 * (localStorage) and the server (`theme` cookie), and announces it with an
 * `admin:color-mode` event.
 */
export function toggleColorMode() {
  const next = isDark() ? 'light' : 'dark';
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // Private mode: the cookie still carries the choice.
  }
  document.cookie = `theme=${next};path=/;max-age=31536000;SameSite=Lax`;
  document.documentElement.classList.toggle('dark', next === 'dark');
  window.dispatchEvent(new Event('admin:color-mode'));
}
