import { describe, it } from 'node:test';

import { expect } from 'remix/assert';
import { renderToString } from 'remix/component/server';

import { Field, Input, Select, Textarea } from '#/ui/public/form.jsx';

describe('Field', () => {
  it('describes its control with the error and marks it invalid', async () => {
    for (const Control of [Input, Select, Textarea]) {
      const html = await renderToString(
        <Field label="Code" htmlFor="code" hint="Short" error="Taken">
          <Control id="code" name="code" />
        </Field>
      );
      expect(html).toContain('<label for="code"');
      expect(html).toContain('aria-describedby="code-error"');
      expect(html).toContain('aria-invalid="true"');
      expect(html).toMatch(/<p id="code-error"[^>]*>Taken<\/p>/);
      expect(html).not.toContain('Short');
    }
  });

  it('describes its control with the hint', async () => {
    const html = await renderToString(
      <Field label="Code" htmlFor="code" hint="Short">
        <Input id="code" />
        <Input id="other" />
      </Field>
    );
    expect(html.match(/aria-describedby="code-hint"/g)).toHaveLength(1);
    expect(html).toMatch(/<p id="code-hint"[^>]*>Short<\/p>/);
    expect(html).not.toContain('aria-invalid');
  });

  it('lets attributes on the control win', async () => {
    const html = await renderToString(
      <Field label="Code" htmlFor="code" error="Taken">
        <Input id="code" aria-describedby="mine" />
      </Field>
    );
    expect(html).toContain('aria-describedby="mine"');
    expect(html).not.toContain('aria-describedby="code-error"');
  });

  it('is a named group without htmlFor', async () => {
    const html = await renderToString(
      <Field label="Categories">
        <label>
          <input type="checkbox" /> Hats
        </label>
      </Field>
    );
    const id = /role="group" aria-labelledby="([^"]+)"/.exec(html)?.[1];
    expect(html).toContain(`<span id="${id}"`);
    expect(html).not.toContain('<label for');
  });
});
