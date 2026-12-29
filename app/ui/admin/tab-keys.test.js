import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { moveTab, nextTabIndex } from '#/ui/admin/public/tab-keys.js';

describe('nextTabIndex', () => {
  it('moves with the arrows, around the ends, and with Home and End', () => {
    expect(nextTabIndex('ArrowRight', 0, 3)).toBe(1);
    expect(nextTabIndex('ArrowRight', 2, 3)).toBe(0);
    expect(nextTabIndex('ArrowLeft', 0, 3)).toBe(2);
    expect(nextTabIndex('Home', 2, 3)).toBe(0);
    expect(nextTabIndex('End', 0, 3)).toBe(2);
    expect(nextTabIndex('Enter', 0, 3)).toBe(-1);
  });
});

describe('moveTab', () => {
  /** Presses a key on the first of three tabs; returns what happened. */
  function press(key, modifiers = {}) {
    const log = [];
    const tabs = [0, 1, 2].map((i) => ({
      click: () => log.push(`click ${i}`),
      focus: () => log.push(`focus ${i}`),
    }));
    moveTab({
      key,
      ...modifiers,
      target: tabs[0],
      currentTarget: { querySelectorAll: () => tabs },
      preventDefault: () => log.push('prevented'),
    });
    return log.join(', ');
  }

  it('selects and focuses the next tab', () => {
    expect(press('ArrowRight')).toBe('prevented, click 1, focus 1');
  });

  it('leaves other keys and shortcuts to the browser', () => {
    expect(press('Tab')).toBe('');
    expect(press('ArrowLeft', { altKey: true })).toBe('');
  });
});
