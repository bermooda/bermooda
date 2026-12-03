// Port of app/hooks/use-color-mode.jsx without React: same storage key,
// cookie, and class behavior.
const THEME_KEY = 'theme';

function resolved(mode) {
  if (mode === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }
  return mode === 'dark' ? 'dark' : 'light';
}

export function isDark() {
  return document.documentElement.classList.contains('dark');
}

export function toggleColorMode() {
  const next = isDark() ? 'light' : 'dark';
  localStorage.setItem(THEME_KEY, next);
  document.cookie = `theme=${resolved(next)};path=/;max-age=31536000;SameSite=Lax`;
  document.documentElement.classList.toggle('dark', resolved(next) === 'dark');
  window.dispatchEvent(new Event('admin:color-mode'));
}
