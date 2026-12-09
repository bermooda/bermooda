import { describe, it } from 'node:test';

import { expect } from 'remix/assert';
import { renderToString } from 'remix/component/server';

import { ErrorAlert, SuccessAlert } from '#/ui/admin/public/alert.jsx';

/** @param {any} node */
async function tags(node) {
  const html = await renderToString(<main>{node}</main>);
  return [...html.matchAll(/<(\w+)[\s>]/g)].map((match) => match[1]);
}

describe('admin alerts', () => {
  it('keep their slot without a message, so the form after them stays in place', async () => {
    for (const Alert of [ErrorAlert, SuccessAlert]) {
      const empty = await tags(
        <>
          <Alert message={null} />
          <form />
        </>
      );
      const shown = await tags(
        <>
          <Alert message="Something happened" />
          <form />
        </>
      );
      // Same element in the same position: a re-render morphs the alert in
      // and keeps the live form (and what was typed into it).
      expect(empty.slice(0, 3)).toEqual(['main', 'div', 'form']);
      expect(shown[1]).toBe('div');
      expect(shown.indexOf('form')).toBeGreaterThan(1);
    }
  });

  it('render the placeholder hidden and empty', async () => {
    const html = await renderToString(<ErrorAlert message="" />);
    expect(html).toBe('<div hidden></div>');
  });
});
