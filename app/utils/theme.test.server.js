import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { getThemeFromRequest } from '#/utils/theme.server.js';

/** @param {string | undefined} cookie */
function req(cookie) {
  return new Request('http://shop.example/', {
    headers: cookie === undefined ? {} : { Cookie: cookie },
  });
}

describe('getThemeFromRequest', () => {
  for (const [cookie, expected] of [
    [undefined, null],
    ['theme=dark', 'dark'],
    ['a=1; theme=light; b=2', 'light'],
    ['theme="dark"', 'dark'],
    ['theme=blue', null],
    ['admin_theme=dark', null],
    ['theme=%E0%A4%A', null],
  ]) {
    it(`reads ${JSON.stringify(cookie)} as ${JSON.stringify(expected)}`, () => {
      expect(getThemeFromRequest(req(cookie))).toBe(expected);
    });
  }
});
