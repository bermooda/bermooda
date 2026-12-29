import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  ANNOUNCER_ID,
  reportNavigation,
} from '#/ui/public/navigation-feedback.js';

/** An element that records whether it was focused. */
const element = (textContent = '', visible = true) => ({
  textContent,
  focused: false,
  focus() {
    this.focused = true;
  },
  checkVisibility: () => visible,
});

describe('reportNavigation', () => {
  let page;
  let announcer;
  let doc;

  beforeEach(() => {
    page = {};
    announcer = { textContent: 'before' };
    doc = {
      title: 'Orders — Admin',
      querySelectorAll: (selector) => page[selector] ?? [],
      getElementById: (id) => (id === ANNOUNCER_ID ? announcer : null),
    };
  });

  const INVALID = 'main [aria-invalid="true"]';
  const ALERT = 'main [role="alert"]';
  const STATUS = 'main [role="status"]:not(:empty)';

  it('focuses the first visible invalid field after a submission', () => {
    const hidden = element('', false);
    const field = element();
    const alert = element('Failed');
    page = { [INVALID]: [hidden, field], [ALERT]: [alert] };
    reportNavigation(doc, { submitted: true, pageChanged: false });
    expect(field.focused).toBe(true);
    expect(hidden.focused).toBe(false);
    expect(alert.focused).toBe(false);
    // The focused element is read; nothing else talks over it.
    expect(announcer.textContent).toBe('before');
  });

  it('focuses the error message without an invalid field', () => {
    const alert = element('Wrong password');
    page = { [ALERT]: [alert] };
    reportNavigation(doc, { submitted: true, pageChanged: false });
    expect(alert.focused).toBe(true);
    expect(alert.tabIndex).toBe(-1);
  });

  it('announces the status message of a successful submission', () => {
    page = { [STATUS]: [element(' Settings saved. ')] };
    reportNavigation(doc, { submitted: true, pageChanged: true });
    expect(announcer.textContent).toBe('Settings saved.');
  });

  it('announces the title of another page, and leaves its alerts alone', () => {
    const alert = element('Low stock');
    page = { [ALERT]: [alert] };
    reportNavigation(doc, { submitted: false, pageChanged: true });
    expect(announcer.textContent).toBe('Orders — Admin');
    expect(alert.focused).toBe(false);
  });
});
